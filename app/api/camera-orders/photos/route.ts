import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MAX_PHOTOS } from "@/lib/camera/orders";
import { PHOTO_BUCKET, PHOTO_TYPES, removePhotoObjects } from "@/lib/camera/photos";

// Site photos of a camera order (migration 0021). Runs with the caller's session: the database functions and the
// storage policies decide who may see (studio, admins, assigned installer) and change (studio while requested or
// quoted, admins) them. Files go straight from the browser to Supabase Storage through a signed upload URL.
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("upload_url"), order_id: z.guid(), content_type: z.enum(Object.keys(PHOTO_TYPES) as [keyof typeof PHOTO_TYPES]) }),
  z.object({ action: z.literal("register"), order_id: z.guid(), path: z.string().max(300).regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/) }),
  z.object({ action: z.literal("delete"), photo_id: z.guid() }),
]);
const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const RPC_ERRORS: Record<string, number> = { not_authenticated: 401, not_found: 404, photos_locked: 409, photo_limit: 409, invalid_path: 400 };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const orderId = z.guid();

export async function GET(request: Request) {
  const parsed = orderId.safeParse(new URL(request.url).searchParams.get("order_id"));
  if (!parsed.success) return json({ error: "invalid_payload" }, 400);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const [rows, editable] = await Promise.all([
    supabase.from("camera_order_photos").select("id,path,created_at").eq("order_id", parsed.data).order("created_at"),
    supabase.rpc("can_edit_camera_photos", { p_order_id: parsed.data }),
  ]);
  if (rows.error) return failure(rows.error);
  const photos = (rows.data ?? []) as { id: string; path: string; created_at: string }[];
  let urls = new Map<string, string>();
  if (photos.length) {
    const { data: signed, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(photos.map(photo => photo.path), 900);
    if (error) console.error("camera photo urls failed", error.message);
    urls = new Map((signed ?? []).flatMap(item => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as [string, string]] : [])));
  }
  return json({ photos: photos.map(photo => ({ ...photo, url: urls.get(photo.path) ?? null })), editable: editable.data === true, max: MAX_PHOTOS });
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "invalid_origin" }, 403);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: "unauthorized" }, 401);
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_payload", fields: Object.keys(z.flattenError(parsed.error).fieldErrors) }, 400);
  const body = parsed.data;

  if (body.action === "upload_url") {
    const [editable, count] = await Promise.all([
      supabase.rpc("can_edit_camera_photos", { p_order_id: body.order_id }),
      supabase.from("camera_order_photos").select("id").eq("order_id", body.order_id),
    ]);
    if (editable.error) return failure(editable.error);
    if (editable.data !== true) return json({ error: "photos_locked" }, 409);
    if ((count.data ?? []).length >= MAX_PHOTOS) return json({ error: "photo_limit" }, 409);
    const path = `${body.order_id}/${randomUUID()}.${PHOTO_TYPES[body.content_type]}`;
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("camera photo upload url failed", error?.message);
      return json({ error: "photo_upload_failed" }, 502);
    }
    return json({ path: data.path ?? path, token: data.token, bucket: PHOTO_BUCKET });
  }

  if (body.action === "register") {
    if (!body.path.startsWith(`${body.order_id}/`)) return json({ error: "invalid_path" }, 400);
    const { data, error } = await supabase.rpc("add_camera_order_photo", { p_order_id: body.order_id, p_path: body.path });
    if (error) {
      // The studio's own upload was refused (limit reached or no longer editable): do not leave the file behind.
      // Only for these errors, which the database raises after it checked the caller belongs to the order, and
      // never for a path that is already registered.
      if (error.message === "photo_limit" || error.message === "photos_locked") {
        const { data: known } = await supabase.from("camera_order_photos").select("id").eq("path", body.path);
        if (!(known ?? []).length) await removePhotoObjects([body.path]);
      }
      return failure(error);
    }
    return json({ id: data }, 201);
  }

  const { data: path, error } = await supabase.rpc("remove_camera_order_photo", { p_photo_id: body.photo_id });
  if (error) return failure(error);
  if (typeof path === "string") await removePhotoObjects([path]);
  return json({ ok: true });
}

function failure(error: { code?: string; message?: string }) {
  const code = error.code ?? "";
  if (MISSING.has(code)) return json({ error: "phase2_not_installed" }, 503);
  const known = RPC_ERRORS[error.message ?? ""];
  if (known) return json({ error: error.message }, known);
  if (code === "42501") return json({ error: "forbidden" }, 403);
  if (code === "22P02" || code === "22023") return json({ error: "invalid_payload" }, 400);
  console.error("camera photo action failed", error);
  return json({ error: "camera_action_failed" }, 500);
}
