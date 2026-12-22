import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { isCameraPackageEvent } from "@/lib/camera/billing";
import { sendOpenMemberMails } from "@/lib/member-mails";
import { applyInvoiceCredit, returnInvoiceCredit } from "@/lib/domain/invoice-credit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!signature || !secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 400 });
  const payload = await request.text();
  let event;
  try { event = getStripe().webhooks.constructEvent(payload, signature, secret); } catch { return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 }); }
  try {
    const supabase = createAdminSupabaseClient();
    const payloadHash = createHash("sha256").update(payload).digest("hex");
    const camera = isCameraPackageEvent(event.data.object);
    // Both steps are repeatable, so they run before the event is recorded as processed.
    if (!camera && event.type === "invoice.created") await applyInvoiceCredit(event.data.object, { db: supabase, stripe: getStripe });
    if (!camera && (event.type === "invoice.voided" || event.type === "invoice.deleted")) await returnInvoiceCredit(event.data.object.id, event.type, supabase);
    const fn = camera ? "apply_camera_billing_event" : "apply_stripe_event";
    const { data: applied, error } = await supabase.rpc(fn, { p_event_id: event.id, p_type: event.type, p_hash: payloadHash, p_object: event.data.object, p_created: event.created });
    if (error) throw new Error("Atomic event processing failed");
    // The database noted welcome, failed payment or cancellation; what cannot be sent now, the cron job sends later.
    if (!camera && applied !== false && (event.type.startsWith("customer.subscription.") || event.type === "invoice.payment_failed")) await sendOpenMemberMails(supabase);
    return NextResponse.json({ received: true, duplicate: applied === false });
  } catch (error) { console.error("stripe.webhook_failed", { eventType: event.type, message: error instanceof Error ? error.message : "unknown" }); return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 }); }
}
