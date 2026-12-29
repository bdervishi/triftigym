import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { GYM_PHOTO_BUCKET, type GymPage } from "@/lib/domain/gym-page";

// One studio as members see it. Reads with the caller's session: row level security shows approved studios to
// everyone signed in, and studios in review only to their own team.
const noStore = { "Cache-Control": "private, no-store" };
const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const COLUMNS = "id,name,slug,description,address,postal_code,city,gym_locations(opening_hours,created_at)";
type Row = Record<string, unknown> & { gym_locations?: { opening_hours: GymPage["openingHours"] | null; created_at: string }[] };

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.guid().safeParse((await params).id);
  if (!id.success) return answer({ error: "Studio nicht gefunden." }, 404);
  try {
    const supabase = await createServerSupabaseClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return answer({ error: "Bitte melde dich an." }, 401);
    const read = (columns: string) => supabase.from("gyms").select(columns).eq("id", id.data).maybeSingle();
    let result = await read(`${COLUMNS},phone,website,amenities`);
    // Before migration 0033 (amenities) or 0028 (phone, website): the page shows what there is.
    const ready = result.error?.code !== "42703";
    if (!ready) result = await read(`${COLUMNS},phone,website`);
    if (result.error?.code === "42703") result = await read(COLUMNS);
    if (result.error) throw new Error(result.error.code);
    const gym = result.data as unknown as Row | null;
    if (!gym) return answer({ error: "Studio nicht gefunden." }, 404);
    const [photoRows, counts, tour] = ready ? await Promise.all([
      supabase.from("gym_photos").select("id,path,is_cover").eq("gym_id", id.data).order("is_cover", { ascending: false }).order("created_at"),
      supabase.rpc("gym_device_counts", { p_gym_id: id.data }),
      // Before migration 0044 this is an error without data: no tour.
      supabase.from("gym_tours").select("gym_id").eq("gym_id", id.data).eq("published", true).maybeSingle(),
    ]) : [{ data: [] }, { data: [] }, { data: null }];
    const photos = (photoRows.data ?? []) as { id: string; path: string; is_cover: boolean }[];
    let urls = new Map<string, string>();
    if (photos.length) {
      const { data: signed, error } = await supabase.storage.from(GYM_PHOTO_BUCKET).createSignedUrls(photos.map(photo => photo.path), 3600);
      if (error) console.error("gym_page.photo_urls_failed", error.message);
      urls = new Map((signed ?? []).flatMap(item => (item.path && item.signedUrl ? [[item.path, item.signedUrl] as [string, string]] : [])));
    }
    const text = (key: string) => String(gym[key] ?? "");
    const main = [...(gym.gym_locations ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
    const page: GymPage = {
      id: id.data, name: text("name"), description: text("description"), address: text("address"), postalCode: text("postal_code"), city: text("city"), phone: text("phone"), website: text("website"),
      openingHours: main?.opening_hours ?? {}, amenities: Array.isArray(gym.amenities) ? gym.amenities as string[] : [],
      photos: photos.map(photo => ({ id: photo.id, url: urls.get(photo.path) ?? null, cover: photo.is_cover })), devices: Array.isArray(counts.data) ? counts.data : [], tour: tour.data ? `/rundgang/${text("slug")}` : null,
    };
    return answer({ gym: page, ready });
  } catch (error) {
    console.error("gym_page.failed", { message: error instanceof Error ? error.message : "unknown" });
    return answer({ error: "Das Studio konnte nicht geladen werden." }, 503);
  }
}
