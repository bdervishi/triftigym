import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { TOUR_BUCKET, tourFiles, type Tour } from "@/lib/domain/tour";
import { DEMO_TOUR, DEMO_TOUR_SLUG } from "@/lib/tour/demo";

type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;
/** Adds links to the pictures. They run out after six hours, long enough for an open tab during a presentation. */
export async function withPictures(client: Client, tour: Tour): Promise<Tour> {
  if (!tour.scenes.length) return tour;
  const files = tour.scenes.map(scene => tourFiles(tour.gymId, scene.id));
  const { data, error } = await client.storage.from(TOUR_BUCKET).createSignedUrls(files.flatMap(file => [file.full, file.preview]), 6 * 3600);
  if (error) console.error("gym_tour.urls_failed", { message: error.message });
  const urls = new Map((data ?? []).map(item => [item.path, item.signedUrl || null]));
  return { ...tour, scenes: tour.scenes.map((scene, index) => ({ ...scene, url: urls.get(files[index].full) ?? null, previewUrl: urls.get(files[index].preview) ?? null })) };
}

/** The tour behind /rundgang/<slug>: the sample, a published tour, or a draft for the people who may edit it. */
export async function loadTour(slug: string): Promise<{ tour: Tour; draft: boolean } | null> {
  if (slug === DEMO_TOUR_SLUG) return { tour: DEMO_TOUR, draft: false };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return null;
  const admin = createAdminSupabaseClient();
  const found = await admin.rpc("public_gym_tour", { p_slug: slug });
  if (found.data) return { tour: await withPictures(admin, found.data as Tour), draft: false };
  // Also the case before migration 0044: then neither function exists.
  const own = await createServerSupabaseClient();
  const { data: { user } } = await own.auth.getUser();
  if (!user) return null;
  const { data } = await own.rpc("gym_tour_for_editor", { p_slug: slug });
  return data && (data as Tour).scenes.length ? { tour: await withPictures(own, data as Tour), draft: true } : null;
}
