import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ORDER_STATUSES } from "@/lib/camera/orders";
import { purgeOrderPhotos } from "@/lib/camera/photos";
import { cameraVatPercent } from "@/lib/camera/vat";

// Camera package: catalogue, studio requests and the order pipeline. Runs with the caller's session;
// RLS limits studios to their own orders, and only platform admins may quote, plan and edit the catalogue.
// Phase 2 (migration 0021): installers see assigned orders and report through installer_report(); acceptance
// protocol; installer companies. Without 0021 the phase 1 data is served and phase 2 actions answer 503.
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
  z.object({ action: z.literal("admin_setup_paid"), order_id: z.guid(), paid: z.boolean() }),
  z.object({ action: z.literal("admin_assign"), order_id: z.guid(), installer_id: z.guid().nullable() }),
  z.object({ action: z.literal("installer_create"), name: z.string().trim().min(2).max(120), contact_email: z.union([z.email().max(200), z.literal("")]).default(""), phone: text(40).default("") }),
  z.object({ action: z.literal("installer_update"), installer_id: z.guid(), name: z.string().trim().min(2).max(120).optional(), contact_email: z.union([z.email().max(200), z.literal("")]).optional(), phone: text(40).optional(), active: z.boolean().optional() }),
  z.object({ action: z.literal("installer_link"), installer_id: z.guid(), email: z.email().max(200) }),
  z.object({ action: z.literal("installer_unlink"), installer_id: z.guid(), user_id: z.guid() }),
  z.object({ action: z.literal("installer_report"), order_id: z.guid(), step: z.enum(["site_visit_done", "installation_done"]), message: text(1800).default("") }),
  z.object({
    action: z.literal("acceptance_prepare"), order_id: z.guid(), notes: text(2000).default(""),
    checks: z.array(z.object({
      camera: z.string().trim().min(1).max(80), stream_stable: z.boolean(), zones_visible: z.boolean(), no_taboo_zones: z.boolean(), worker_online: z.boolean(), display_ok: z.boolean().nullable(),
    })).min(1).max(50),
  }),
  z.object({ action: z.literal("acceptance_sign"), order_id: z.guid(), signed_name: z.string().trim().min(2).max(120) }),
]);

const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const RPC_ERRORS: Record<string, number> = {
  not_authenticated: 401, forbidden: 403, owner_required: 403, not_found: 404, package_not_found: 404,
  order_open: 409, not_quoted: 409, not_withdrawable: 409, invalid_action: 400,
  invalid_status: 409, invalid_step: 400, not_installed: 409, already_signed: 409, acceptance_missing: 409, checks_open: 409,
  setup_paid_by_stripe: 409, invalid_name: 400, invalid_checks: 400,
};
const ORDER_COLUMNS = "id,gym_id,package_id,status,device_count,floor_area_m2,ceiling_height_m,network_ready,display_wanted,pose_wanted,preferred_period,contact_name,contact_phone,message,quote_setup,quote_monthly,quote_currency,quote_note,quoted_at,accepted_at,installer_name,site_visit_at,installation_at,live_at,created_at,updated_at,gyms(name,city)";
const PHASE2_ORDER_COLUMNS = ORDER_COLUMNS.replace(",gyms(", ",installer_id,billing_status,gyms(");
// Undefined column / function: migration 0021 not applied yet.
const PHASE2_MISSING = new Set(["42703", "PGRST204", ...MISSING]);
const PHASE2_ACTIONS = ["admin_assign", "installer_create", "installer_update", "installer_link", "installer_unlink", "installer_report", "acceptance_prepare", "acceptance_sign"] as const;
type Row = Record<string, unknown>;
const first = <T,>(value: T | T[] | null | undefined) => (Array.isArray(value) ? value[0] ?? null : value ?? null);
const PACKAGE_COLUMNS = "id,name,tagline,cameras,max_devices,features,setup_price,monthly_price,rent_monthly_price,rent_months,currency,sort,active";
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const changes = (body: Record<string, unknown>, keys: string[]) => Object.fromEntries(keys.filter(key => body[key] !== undefined).map(key => [key, body[key]]));

export async function GET() {
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const [profile, packages, models, phase2Orders, events, staff, setup] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase.from("camera_packages").select(PACKAGE_COLUMNS).order("sort"),
    supabase.from("camera_models").select("id,manufacturer,model,specs,notes,status").order("manufacturer").order("model"),
    supabase.from("camera_orders").select(PHASE2_ORDER_COLUMNS).order("created_at", { ascending: false }).limit(200),
    supabase.from("camera_order_events").select("id,order_id,kind,status,message,internal,created_at").order("created_at").limit(2000),
    supabase.from("gym_staff").select("gym_id,role").eq("user_id", user.id),
    // Apart from the orders query, so orders keep loading before migration 0032.
    supabase.from("camera_orders").select("id,setup_paid_at,setup_paid_via").limit(200).order("created_at", { ascending: false }),
  ]);
  const setupPaid = new Map(((setup.error ? [] : setup.data ?? []) as Row[]).map(({ id, ...paid }) => [id as string, paid]));
  const phase2 = !PHASE2_MISSING.has(phase2Orders.error?.code ?? "");
  const orders = phase2 ? phase2Orders : await supabase.from("camera_orders").select(ORDER_COLUMNS).order("created_at", { ascending: false }).limit(200);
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
  const ownGyms = new Set(gyms.map(gym => gym.id));
  const extra = phase2 ? await phase2Data(supabase, admin) : null;
  const sites = new Map((extra?.sites ?? []).map(site => [site.order_id as string, site]));

  return json({
    available: true,
    admin,
    packages: packages.data ?? [],
    models: models.data ?? [],
    orders: ((orders.data ?? []) as unknown as Row[]).map(({ gyms: gymJoin, ...order }) => {
      const site = sites.get(order.id as string);
      const gym = (first(gymJoin as Row | Row[] | null) ?? (site ? { name: site.gym_name, city: site.city } : null)) as Row | null;
      const row: Row = { ...order, ...setupPaid.get(order.id as string), gym, site: site ? { address: site.address, postal_code: site.postal_code, city: site.city } : null };
      // Installers see the job, not the studio's commercial terms.
      if (!admin && !ownGyms.has(order.gym_id as string)) for (const key of ["quote_setup", "quote_monthly", "quote_note", "billing_status", "setup_paid_at", "setup_paid_via"]) delete row[key];
      return row;
    }),
    events: events.data ?? [],
    gyms,
    phase2,
    vat_percent: cameraVatPercent(),
    ...(extra ? { installer: extra.installer, installers: extra.installers, acceptances: extra.acceptances, alerts: extra.alerts, photo_counts: extra.photoCounts } : {}),
  });
}

async function phase2Data(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, admin: boolean) {
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [installer, sites, acceptances, alerts, photos, installers] = await Promise.all([
    supabase.rpc("is_installer"),
    supabase.rpc("camera_order_sites"),
    supabase.from("camera_acceptances").select("order_id,checks,notes,prepared_at,signed_name,signed_at"),
    supabase.from("camera_alerts").select("id,gym_id,camera_id,started_at,resolved_at,email_sent,gym_cameras(name),gyms(name)").or(`resolved_at.is.null,started_at.gte.${since}`).order("started_at", { ascending: false }).limit(100),
    supabase.from("camera_order_photos").select("order_id").limit(2000),
    admin ? supabase.from("installers").select("id,name,contact_email,phone,active,installer_members(user_id,profiles(email,full_name))").order("name") : Promise.resolve({ data: [], error: null }),
  ]);
  const photoCounts: Record<string, number> = {};
  for (const row of (photos.data ?? []) as Row[]) photoCounts[row.order_id as string] = (photoCounts[row.order_id as string] ?? 0) + 1;
  return {
    installer: installer.data === true,
    sites: (Array.isArray(sites.data) ? sites.data : []) as Row[],
    acceptances: acceptances.data ?? [],
    alerts: ((alerts.data ?? []) as Row[]).map(({ gym_cameras: camera, gyms: gym, ...alert }) => ({
      ...alert, camera_name: (first(camera as Row | Row[] | null)?.name as string) ?? "Kamera", gym_name: (first(gym as Row | Row[] | null)?.name as string) ?? "",
    })),
    photoCounts,
    installers: ((installers.data ?? []) as Row[]).map(({ installer_members: members, ...item }) => ({
      ...item,
      members: ((members ?? []) as Row[]).map(member => {
        const person = first(member.profiles as Row | Row[] | null);
        return { user_id: member.user_id, email: (person?.email as string) ?? "", name: (person?.full_name as string) ?? null };
      }),
    })),
  };
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "invalid_origin" }, 403);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_payload", fields: Object.keys(z.flattenError(parsed.error).fieldErrors) }, 400);
  const body = parsed.data;

  if (isPhase2(body)) return phase2Action(supabase, body);

  if (body.action === "request" || body.action === "respond") {
    const { data, error } = body.action === "request"
      ? await supabase.rpc("request_camera_package", {
        p_gym_id: body.gym_id, p_package_id: body.package_id, p_device_count: body.device_count, p_floor_area_m2: body.floor_area_m2,
        p_ceiling_height_m: body.ceiling_height_m, p_network_ready: body.network_ready, p_display_wanted: body.display_wanted, p_pose_wanted: body.pose_wanted,
        p_preferred_period: body.preferred_period, p_contact_name: body.contact_name, p_contact_phone: body.contact_phone, p_message: body.message,
      })
      : await supabase.rpc("respond_camera_order", { p_order_id: body.order_id, p_action: body.decision, p_message: body.message });
    if (error) return failure(error, body.action);
    if (body.action === "respond" && data === "cancelled") await purgeOrderPhotos(body.order_id);
    return body.action === "request" ? json({ order_id: data }, 201) : json({ status: data });
  }

  if (body.action === "admin_setup_paid") {
    const { error } = await supabase.rpc("set_camera_setup_paid", { p_order_id: body.order_id, p_paid: body.paid });
    if (MISSING.has(error?.code ?? "")) return json({ error: "setup_fee_not_installed" }, 503);
    return error ? failure(error, body.action) : json({ ok: true });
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
  if (body.action === "admin_update" && (body.status === "live" || body.status === "cancelled")) await purgeOrderPhotos(body.order_id);
  return json({ ok: true, id: rows[0]?.id ?? null }, body.action === "model_create" || body.action === "admin_note" ? 201 : 200);
}

type Action = z.infer<typeof actionSchema>;
type Phase2Action = Extract<Action, { action: (typeof PHASE2_ACTIONS)[number] }>;
const isPhase2 = (body: Action): body is Phase2Action => (PHASE2_ACTIONS as readonly string[]).includes(body.action);
async function phase2Action(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, body: Phase2Action) {
  switch (body.action) {
    case "installer_report": {
      const { data, error } = await supabase.rpc("installer_report", { p_order_id: body.order_id, p_step: body.step, p_message: body.message });
      return error ? failure(error, body.action, true) : json({ status: data });
    }
    case "acceptance_prepare": {
      const { error } = await supabase.rpc("prepare_camera_acceptance", { p_order_id: body.order_id, p_checks: body.checks, p_notes: body.notes });
      return error ? failure(error, body.action, true) : json({ ok: true });
    }
    case "acceptance_sign": {
      const { data, error } = await supabase.rpc("sign_camera_acceptance", { p_order_id: body.order_id, p_signed_name: body.signed_name });
      if (error) return failure(error, body.action, true);
      await purgeOrderPhotos(body.order_id);
      return json({ status: data });
    }
    case "installer_link": {
      // Admin-only: profiles are visible to admins, so a non-admin never finds another account.
      const { data: profile } = await supabase.from("profiles").select("role").eq("id", (await supabase.auth.getUser()).data.user?.id ?? "").maybeSingle();
      if (profile?.role !== "platform_admin") return json({ error: "forbidden" }, 403);
      const { data: account, error: lookup } = await supabase.from("profiles").select("id").ilike("email", body.email.toLowerCase()).limit(1).maybeSingle();
      if (lookup) return failure(lookup, body.action, true);
      if (!account?.id) return json({ error: "account_not_found" }, 404);
      const result = await supabase.from("installer_members").insert({ installer_id: body.installer_id, user_id: account.id }).select("id");
      if (result.error) return result.error.code === "23505" ? json({ error: "already_linked" }, 409) : failure(result.error, body.action, true);
      return (result.data ?? []).length ? json({ ok: true, user_id: account.id }, 201) : json({ error: "forbidden" }, 403);
    }
    default: {
      const result = body.action === "admin_assign"
        ? await assignInstaller(supabase, body)
        : body.action === "installer_create"
          ? await supabase.from("installers").insert({ name: body.name, contact_email: body.contact_email, phone: body.phone }).select("id")
          : body.action === "installer_update"
            ? await updateInstaller(supabase, body)
            : body.action === "installer_unlink"
              ? await supabase.from("installer_members").delete().eq("installer_id", body.installer_id).eq("user_id", body.user_id).select("id")
              : null;
      if (!result) return json({ error: "invalid_payload" }, 400);
      if (result.error) return failure(result.error, body.action, true);
      const rows = Array.isArray(result.data) ? result.data : [];
      if (!rows.length) return json({ error: "forbidden" }, 403);
      return json({ ok: true, id: rows[0]?.id ?? null }, body.action === "installer_create" ? 201 : 200);
    }
  }
}

// The free-text installer name follows the assigned company so older views keep showing it.
async function assignInstaller(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, body: Extract<Action, { action: "admin_assign" }>) {
  let update: Row = { installer_id: body.installer_id, installer_name: "" };
  if (body.installer_id) {
    const { data: company } = await supabase.from("installers").select("name").eq("id", body.installer_id).maybeSingle();
    if (!company?.name) return { data: [], error: null };
    update = { ...update, installer_name: company.name };
  }
  return supabase.from("camera_orders").update(update).eq("id", body.order_id).select("id");
}

async function updateInstaller(supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>, body: Extract<Action, { action: "installer_update" }>) {
  const update = changes(body, ["name", "contact_email", "phone", "active"]);
  if (!Object.keys(update).length) return { data: null, error: { code: "22023", message: "nothing_to_update" } };
  return supabase.from("installers").update(update).eq("id", body.installer_id).select("id");
}

function failure(error: { code?: string; message?: string }, action: string, phase2 = false) {
  const code = error.code ?? "";
  if (phase2 && PHASE2_MISSING.has(code)) return json({ error: "phase2_not_installed" }, 503);
  if (MISSING.has(code)) return json({ error: "camera_not_installed" }, 503);
  const known = RPC_ERRORS[error.message ?? ""];
  if (known) return json({ error: error.message }, known);
  if (code === "23514" && error.message === "quote_incomplete") return json({ error: "quote_incomplete" }, 400);
  if (code === "23505") return json({ error: "duplicate_model" }, 409);
  if (code === "42501") return json({ error: "forbidden" }, 403);
  if (code === "23514" || code === "22P02" || code === "23503" || code === "22023") return json({ error: "invalid_payload" }, 400);
  console.error("camera order action failed", action, error);
  return json({ error: "camera_action_failed" }, 500);
}
