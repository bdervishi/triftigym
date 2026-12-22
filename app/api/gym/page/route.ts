import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { AMENITY_KEYS, GYM_PHOTO_BUCKET } from "@/lib/domain/gym-page";

// Photos and amenities of a studio page (migration 0033 checks that the caller owns the studio or is an admin).
// Files go straight from the browser to Supabase Storage through a signed upload URL, then they are registered.
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("amenities"), gym_id: z.guid(), amenities: z.array(z.enum(AMENITY_KEYS)).max(40) }),
  z.object({ action: z.literal("upload_url"), gym_id: z.guid() }),
  z.object({ action: z.literal("register"), gym_id: z.guid(), path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/) }),
  z.object({ action: z.literal("cover"), photo_id: z.guid() }),
  z.object({ action: z.literal("delete"), photo_id: z.guid() }),
]);
const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

function failure(error: { code?: string; message?: string }) {
  if (["42883", "PGRST202"].includes(error.code ?? "")) return answer({ error: "Die Datenbank-Migration 0033 fehlt noch in Supabase." }, 503);
  if (error.code === "42501") return answer({ error: "Fotos und Ausstattung ändern nur Inhaber und Gymora-Admins." }, 403);
  if (error.message === "photo_limit") return answer({ error: "Es sind schon acht Fotos gespeichert. Bitte zuerst eines löschen." }, 409);
  if (error.code === "22023") return answer({ error: "Bitte prüfe die Angaben." }, 400);
  console.error("gym_page.change_failed", { code: error.code });
  return answer({ error: "Das hat nicht geklappt. Bitte später erneut versuchen." }, 503);
}

async function removeFile(path: string) {
  try {
    const { error } = await createAdminSupabaseClient().storage.from(GYM_PHOTO_BUCKET).remove([path]);
    if (error) throw error;
  } catch (error) { console.error("gym_page.file_removal_failed", { message: error instanceof Error ? error.message : "unknown" }); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return answer({ error: "Ungültiger Ursprung." }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return answer({ error: "Bitte prüfe die Angaben." }, 400);
  const body = parsed.data;
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return answer({ error: "Bitte melde dich an." }, 401);

  if (body.action === "amenities") {
    const { error } = await supabase.rpc("set_gym_amenities", { p_gym_id: body.gym_id, p_amenities: body.amenities });
    return error ? failure(error) : answer({ saved: true });
  }
  if (body.action === "upload_url") {
    // The storage policy refuses the link for anyone who may not edit this studio.
    const path = `${body.gym_id}/${randomUUID()}.jpg`;
    const { data, error } = await supabase.storage.from(GYM_PHOTO_BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      console.error("gym_page.upload_url_failed", { message: error?.message });
      return answer({ error: "Das Foto konnte nicht hochgeladen werden." }, 502);
    }
    return answer({ path, token: data.token, bucket: GYM_PHOTO_BUCKET });
  }
  if (body.action === "register") {
    const { data, error } = await supabase.rpc("add_gym_photo", { p_gym_id: body.gym_id, p_path: body.path });
    // Raised only after the database checked the caller and that the path is new: do not leave the file behind.
    if (error?.message === "photo_limit") await removeFile(body.path);
    return error ? failure(error) : answer({ id: data }, 201);
  }
  if (body.action === "cover") {
    const { error } = await supabase.rpc("set_gym_cover_photo", { p_photo_id: body.photo_id });
    return error ? failure(error) : answer({ saved: true });
  }
  const { data: path, error } = await supabase.rpc("remove_gym_photo", { p_photo_id: body.photo_id });
  if (error) return failure(error);
  if (typeof path === "string") await removeFile(path);
  return answer({ deleted: true });
}
