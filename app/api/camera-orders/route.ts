import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ORDER_STATUSES } from "@/lib/camera/orders";

// Camera package: catalogue, studio requests and the order pipeline. Runs with the caller's session;
// RLS limits studios to their own orders, and only platform admins may quote, plan and edit the catalogue.
const text = (max: number) => z.string().trim().max(max);
const price = z.number().min(0).max(1_000_000);
const when = z.iso.datetime({ offset: true }).nullable();
const modelFields = { manufacturer: z.string().trim().min(2).max(60), model: z.string().trim().min(1).max(80), specs: text(200), notes: text(500), status: z.enum(["testing", "approved", "retired"]) };

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request"), gym_id: z.guid(), package_id: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/),
    device_count: z.number().int().min(1).max(500), floor_area_m2: z.number().int().min(10).max(100_000).nullable(), ceiling_height_m: z.number().min(2).max(20).nullable(),
    network_ready: z.boolean(), display_wanted: z.boolean(), pose_wanted: z.boolean(), preferred_period: text(100),
    contact_name: z.string().trim().min(2).max(120), contact_phone: z.string().trim().min(5).max(40).regex(/^[+0-9 ()/.-]+$/), message: text(2000),
  }),
  z.object({ action: z.literal("respond"), order_id: z.guid(), decision: z.enum(["accept", "decline", "withdraw"]), message: text(2000).default("") }),
  z.object({
    action: z.literal("admin_update"), order_id: z.guid(), status: z.enum(ORDER_STATUSES).optional(),
    quote_setup: price.nullable().optional(), quote_monthly: price.nullable().optional(), quote_note: text(2000).optional(),
    installer_name: text(120).optional(), site_visit_at: when.optional(), installation_at: when.optional(),
  }),
  z.object({ action: z.literal("admin_note"), order_id: z.guid(), message: z.string().trim().min(1).max(2000), internal: z.boolean() }),
  z.object({
    action: z.literal("package_update"), package_id: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/), tagline: text(160).optional(),
    setup_price: price.optional(), monthly_price: price.optional(), rent_monthly_price: price.nullable().optional(), active: z.boolean().optional(),
  }),
  z.object({ action: z.literal("model_create"), ...modelFields }),
  z.object({ action: z.literal("model_update"), model_id: z.guid(), ...z.object(modelFields).partial().shape }),
  z.object({ action: z.literal("model_delete"), model_id: z.guid() }),
]);

const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const RPC_ERRORS: Record<string, number> = {
  not_authenticated: 401, forbidden: 403, owner_required: 403, not_found: 404, package_not_found: 404,
  order_open: 409, not_quoted: 409, not_withdrawable: 409, invalid_action: 400,
};
const ORDER_COLUMNS = "id,gym_id,package_id,status,device_count,floor_area_m2,ceiling_height_m,network_ready,display_wanted,pose_wanted,preferred_period,contact_name,contact_phone,message,quote_setup,quote_monthly,quote_currency,quote_note,quoted_at,accepted_at,installer_name,site_visit_at,installation_at,live_at,created_at,updated_at,gyms(name,city)";
const PACKAGE_COLUMNS = "id,name,tagline,cameras,max_devices,features,setup_price,monthly_price,rent_monthly_price,rent_months,currency,sort,active";
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const changes = (body: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter(key => body[key] !== undefined).map(key => [key, body[key]]));

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const [profile, packages, models, orders, events, staff] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("camera_packages").select(PACKAGE_COLUMNS).order("sort"),
    supabase.from("camera_models").select("id,manufacturer,model,specs,notes,status").order("manufacturer").order("model"),
    supabase.from("camera_orders").select(ORDER_COLUMNS).order("created_at", { ascending: false }).limit(200),
    supabase.from("camera_order_events").select("id,order_id,kind,status,message,internal,created_at").order("created_at").limit(2000),
    supabase.from("gym_staff").select("gym_id,role").eq("user_id", user.id),
  ]);
  if ([packages, models, orders, events].some(result => MISSING.has(result.error?.code ?? ""))) return json({ available: false });
  if (packages.error || models.error || orders.error || events.error) {
    console.error("camera orders query failed", packages.error ?? models.error ?? orders.error ?? events.error);
    return json({ error: "camera_orders_unavailable" }, 503);
  }
  const admin = profile.data?.role === "platform_admin";
  const staffRoles = new Map((staff.data ?? []).map(row => [row.gym_id as string, row.role as string]));
  // Studios the caller may request for: admins all, otherwise staff memberships and owned studios.
  const gymQuery = supabase.from("gyms").select("id,name,city,owner_id").order("name");
  const { data: gymRows } = admin ? await gymQuery : await gymQuery.or(`owner_id.eq.${user.id}${staffRoles.size ? `,id.in.(${[...staffRoles.keys()].join(",")})` : ""}`);
  const gyms = (gymRows ?? []).map(gym => ({ id: gym.id, name: gym.name, city: gym.city, owner: admin || gym.owner_id === user.id || staffRoles.get(gym.id) === "gym_owner" }));
  return json({
    available: true,
    admin,
    packages: packages.data ?? [],
    models: models.data ?? [],
    orders: (orders.data ?? []).map(({ gyms: gymJoin, ...order }) => ({ ...order, gym: Array.isArray(gymJoin) ? gymJoin[0] ?? null : gymJoin ?? null })),
    events: events.data ?? [],
    gyms,
  });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "invalid_origin" }, 403);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_payload", fields: Object.keys(z.flattenError(parsed.error).fieldErrors) }, 400);
  const body = parsed.data;

  if (body.action === "request" || body.action === "respond") {
    const { data, error } = body.action === "request"
      ? await supabase.rpc("request_camera_package", {
        p_gym_id: body.gym_id, p_package_id: body.package_id, p_device_count: body.device_count, p_floor_area_m2: body.floor_area_m2,
        p_ceiling_height_m: body.ceiling_height_m, p_network_ready: body.network_ready, p_display_wanted: body.display_wanted, p_pose_wanted: body.pose_wanted,
        p_preferred_period: body.preferred_period, p_contact_name: body.contact_name, p_contact_phone: body.contact_phone, p_message: body.message,
      })
      : await supabase.rpc("respond_camera_order", { p_order_id: body.order_id, p_action: body.decision, p_message: body.message });
    if (error) return failure(error, body.action);
    return body.action === "request" ? json({ order_id: data }, 201) : json({ status: data });
  }

  const EDITABLE: Partial<Record<typeof body.action, string[]>> = {
    admin_update: ["status", "quote_setup", "quote_monthly", "quote_note", "installer_name", "site_visit_at", "installation_at"],
    package_update: ["tagline", "setup_price", "monthly_price", "rent_monthly_price", "active"],
    model_update: ["manufacturer", "model", "specs", "notes", "status"],
  };
  const editable = EDITABLE[body.action];
  if (editable && !Object.keys(changes(body, editable)).length) return json({ error: "invalid_payload", fields: ["nothing_to_update"] }, 400);

  // Admin actions: RLS lets only platform admins change rows, so zero changed rows means "not allowed or not there".
  const result = body.action === "admin_update"
    ? await supabase.from("camera_orders").update(changes(body, EDITABLE.admin_update ?? [])).eq("id", body.order_id).select("id")
    : body.action === "admin_note"
      ? await supabase.from("camera_order_events").insert({ order_id: body.order_id, kind: "note", message: body.message, internal: body.internal, actor_id: user.id }).select("id")
      : body.action === "package_update"
        ? await supabase.from("camera_packages").update(changes(body, EDITABLE.package_update ?? [])).eq("id", body.package_id).select("id")
        : body.action === "model_create"
          ? await supabase.from("camera_models").insert(changes(body, ["manufacturer", "model", "specs", "notes", "status"])).select("id")
          : body.action === "model_update"
            ? await supabase.from("camera_models").update(changes(body, EDITABLE.model_update ?? [])).eq("id", body.model_id).select("id")
            : await supabase.from("camera_models").delete().eq("id", body.model_id).select("id");
  if (result.error) return failure(result.error, body.action);
  const rows = Array.isArray(result.data) ? result.data : [];
  if (!rows.length) return json({ error: "forbidden" }, 403);
  return json({ ok: true, id: rows[0]?.id ?? null }, body.action === "model_create" || body.action === "admin_note" ? 201 : 200);
}

function failure(error: { code?: string; message?: string }, action: string) {
  const code = error.code ?? "";
  if (MISSING.has(code)) return json({ error: "camera_not_installed" }, 503);
  const known = RPC_ERRORS[error.message ?? ""];
  if (known) return json({ error: error.message }, known);
  if (code === "23514" && error.message === "quote_incomplete") return json({ error: "quote_incomplete" }, 400);
  if (code === "23505") return json({ error: "duplicate_model" }, 409);
  if (code === "42501") return json({ error: "forbidden" }, 403);
  if (code === "23514" || code === "22P02" || code === "23503") return json({ error: "invalid_payload" }, 400);
  console.error("camera order action failed", action, error);
  return json({ error: "camera_action_failed" }, 500);
}
