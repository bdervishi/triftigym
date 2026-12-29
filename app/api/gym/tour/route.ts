import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_TOUR_SCENES, TOUR_BUCKET, tourFiles, tourSceneSchema, type Tour } from "@/lib/domain/tour";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { withPictures } from "@/lib/tour/load";

// The 360° tour of a studio (migration 0044 checks that the caller owns the studio or is an admin).
// Pictures go straight from the browser to Supabase Storage; the tour itself is saved as a whole.
export const dynamic = "force-dynamic";
const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("upload_url"), gymId: z.guid() }).strict(),
  z.object({ action: z.literal("save"), gymId: z.guid(), published: z.boolean(), scenes: z.array(tourSceneSchema).max(MAX_TOUR_SCENES) }).strict(),
]);

function failure(error: { code?: string; message?: string }) {
  if (["42883", "PGRST202"].includes(error.code ?? "")) return answer({ error: "Der Rundgang ist noch nicht eingerichtet. Bitte die Migration 0044 in Supabase einspielen." }, 503);
  if (error.code === "42501") return answer({ error: "Den Rundgang bearbeiten nur Inhaber und Gymora-Admins." }, 403);
  if (error.message === "tour_empty") return answer({ error: "Lade zuerst ein 360°-Foto hoch, bevor du den Rundgang veröffentlichst." }, 409);
  if (error.code === "22023") return answer({ error: "Bitte prüfe die Angaben. Jeder Bereich braucht einen Namen mit 2 bis 40 Zeichen." }, 400);
  console.error("gym_tour.failed", { code: error.code });
  return answer({ error: "Das hat nicht geklappt. Bitte versuche es noch einmal." }, 503);
}

/** Deletes pictures no saved area uses any more. Fresh ones stay: they may belong to a change in another window. */
async function removeUnused(gymId: string, sceneIds: string[]) {
  try {
    const bucket = createAdminSupabaseClient().storage.from(TOUR_BUCKET);
    const { data, error } = await bucket.list(gymId, { limit: 200 });
    if (error) throw error;
    const used = new Set(sceneIds.flatMap(id => Object.values(tourFiles(gymId, id))));
    const old = (data ?? []).filter(file => file.id && !used.has(`${gymId}/${file.name}`) && Date.now() - Date.parse(file.created_at ?? "") > 3_600_000).map(file => `${gymId}/${file.name}`);
    if (old.length) { const removed = await bucket.remove(old); if (removed.error) throw removed.error; }
  } catch (error) { console.error("gym_tour.cleanup_failed", { message: error instanceof Error ? error.message : "unknown" }); }
}

export async function GET(request: Request) {
  const id = z.guid().safeParse(new URL(request.url).searchParams.get("gymId"));
  if (!id.success) return answer({ error: "Studio nicht gefunden." }, 404);
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return answer({ error: "Bitte melde dich an." }, 401);
    const { data, error } = await db.rpc("gym_tour_for_editor", { p_gym_id: id.data });
    return error ? failure(error) : answer({ tour: await withPictures(db, data as Tour) });
  } catch { return failure({}); }
}

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return answer({ error: "Ungültiger Ursprung." }, 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure({ code: "22023" });
  const body = parsed.data;
  try {
    const db = await createServerSupabaseClient();
    const { data: { user } } = await db.auth.getUser();
    if (!user) return answer({ error: "Bitte melde dich an." }, 401);
    if (body.action === "upload_url") {
      const id = randomUUID(), files = tourFiles(body.gymId, id), bucket = db.storage.from(TOUR_BUCKET);
      // The storage policy refuses the links for anyone who may not edit this studio.
      const [full, preview] = await Promise.all([bucket.createSignedUploadUrl(files.full), bucket.createSignedUploadUrl(files.preview)]);
      if (!full.data || !preview.data) { console.error("gym_tour.upload_url_failed", { message: (full.error ?? preview.error)?.message }); return answer({ error: "Das Foto konnte nicht hochgeladen werden." }, 502); }
      return answer({ id, bucket: TOUR_BUCKET, full: { path: files.full, token: full.data.token }, preview: { path: files.preview, token: preview.data.token } });
    }
    const { error } = await db.rpc("save_gym_tour", { p_gym_id: body.gymId, p_published: body.published, p_scenes: body.scenes });
    if (error) return failure(error);
    await removeUnused(body.gymId, body.scenes.map(scene => scene.id));
    return answer({ saved: true });
  } catch { return failure({}); }
}
