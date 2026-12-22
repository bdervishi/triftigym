import { NextResponse } from "next/server";
import { z } from "zod";
import { getStripe } from "@/lib/stripe";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { cameraTaxMode } from "@/lib/camera/vat";
import { swissVatRateId } from "@/lib/camera/vat-stripe";

// Monthly fee of a camera package, plus its one-time setup fee while that is unpaid (migration 0032): the studio owner starts a Stripe Checkout in subscription mode. Price comes from
// the accepted quote (price_data), not from a Stripe price object. The webhook recognises these sessions and
// subscriptions by metadata.kind = 'camera_package' and keeps them away from member subscriptions.
// The quote is a net price: Swiss VAT is added on top (STRIPE_CAMERA_TAX_MODE, see lib/camera/vat.ts), and the
// billing address is required so Stripe's invoices name the studio as recipient.
const schema = z.object({ order_id: z.guid() }).strict();
const RPC_ERRORS: Record<string, number> = { not_authenticated: 401, not_found: 404, owner_required: 403, not_accepted: 409, billing_active: 409, no_monthly_price: 409 };
const MISSING = new Set(["42883", "PGRST202", "42P01", "PGRST205"]);
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "invalid_origin" }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_payload" }, 400);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!appUrl || !process.env.STRIPE_SECRET_KEY) return json({ error: "billing_not_configured" }, 503);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);

  const { data, error } = await supabase.rpc("camera_billing_checkout", { p_order_id: parsed.data.order_id });
  if (error) {
    if (MISSING.has(error.code ?? "")) return json({ error: "phase2_not_installed" }, 503);
    const known = RPC_ERRORS[error.message ?? ""];
    if (known) return json({ error: error.message }, known);
    console.error("camera.checkout_check_failed", error);
    return json({ error: "camera_action_failed" }, 500);
  }
  const order = data as { order_id: string; gym_id: string; gym_name: string | null; package_name: string; quote_monthly: number; quote_currency: string; stripe_customer_id: string | null; quote_setup?: number | null };
  try {
    const base = appUrl.replace(/\/+$/, "");
    const setup = Math.round(Number(order.quote_setup ?? 0) * 100);
    // setup_amount tells the webhook that this payment includes the setup fee.
    const metadata = { kind: "camera_package", order_id: order.order_id, gym_id: order.gym_id, ...(setup > 0 ? { setup_amount: (setup / 100).toFixed(2) } : {}) };
    const stripe = getStripe();
    const tax = cameraTaxMode();
    const taxRateId = tax === "rate" ? await swissVatRateId(stripe) : null;
    const item = (name: string, amount: number, monthly: boolean) => ({
      quantity: 1,
      price_data: {
        currency: order.quote_currency.toLowerCase(),
        unit_amount: amount,
        ...(monthly ? { recurring: { interval: "month" as const } } : {}),
        product_data: { name, ...(order.gym_name ? { description: order.gym_name } : {}) },
        ...(tax === "automatic" ? { tax_behavior: "exclusive" as const } : {}),
      },
      ...(taxRateId ? { tax_rates: [taxRateId] } : {}),
    });
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      // Stripe puts a one-time item on the first invoice only.
      line_items: [
        item(`Gymora Kamera-Paket ${order.package_name}`, Math.round(Number(order.quote_monthly) * 100), true),
        ...(setup > 0 ? [item(`Einrichtung Kamera-Paket ${order.package_name} (einmalig)`, setup, false)] : []),
      ],
      ...(tax === "automatic" ? { automatic_tax: { enabled: true } } : {}),
      billing_address_collection: "required",
      // An existing customer keeps the address entered here, so later invoices carry it too.
      ...(order.stripe_customer_id ? { customer_update: { address: "auto" as const } } : {}),
      client_reference_id: order.order_id,
      ...(order.stripe_customer_id ? { customer: order.stripe_customer_id } : { customer_email: user.email }),
      success_url: `${base}/gym/kameras?billing=success`,
      cancel_url: `${base}/gym/kameras?billing=cancelled`,
      subscription_data: { metadata },
      metadata,
    });
    if (!session.url) throw new Error("checkout_session_without_url");
    return json({ url: session.url });
  } catch (failure) {
    console.error("camera.checkout_failed", { message: failure instanceof Error ? failure.message : "unknown" });
    return json({ error: "checkout_failed" }, 502);
  }
}
