import { createAdminSupabaseClient } from "@/lib/supabase/admin";

/** Private Supabase Storage bucket for site photos; objects live under '<order_id>/<file>'. */
export const PHOTO_BUCKET = "camera-order-photos";
export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;

/**
 * Deletes every stored photo of an order (after it went live or was cancelled). Uses the service role because
 * the studio may no longer delete them itself; failures are logged, never thrown, so the status change stands.
 */
export async function purgeOrderPhotos(orderId: string) {
  try {
    const storage = createAdminSupabaseClient().storage.from(PHOTO_BUCKET);
    const { data, error } = await storage.list(orderId, { limit: 100 });
    if (error) throw error;
    const paths = (data ?? []).filter(item => item.name).map(item => `${orderId}/${item.name}`);
    if (paths.length) {
      const removed = await storage.remove(paths);
      if (removed.error) throw removed.error;
    }
    return paths.length;
  } catch (error) {
    console.error("camera photos purge failed", orderId, error instanceof Error ? error.message : error);
    return -1;
  }
}

/** Removes single objects with the service role (rows were already deleted by the database function). */
export async function removePhotoObjects(paths: string[]) {
  if (!paths.length) return;
  try {
    const { error } = await createAdminSupabaseClient().storage.from(PHOTO_BUCKET).remove(paths);
    if (error) throw error;
  } catch (error) {
    console.error("camera photo removal failed", error instanceof Error ? error.message : error);
  }
}
