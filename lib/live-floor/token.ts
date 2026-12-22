import { timingSafeEqual } from "node:crypto";

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string } | null }> };
/** The studio's own key (checked in the database), or the shared token, which the server compares itself. */
export type WorkerCredential = { key: string } | { key: null };

const STUDIO_KEY = /^gymcam_[0-9a-f]{48}$/;
const MISSING_FUNCTION = new Set(["42883", "PGRST202"]);

/** Reads the camera worker's bearer token; null when it is neither a studio key nor the shared LIVE_FLOOR_INGEST_TOKEN. */
export function workerCredential(request: Request): WorkerCredential | null {
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (STUDIO_KEY.test(provided)) return { key: provided };
  const expected = process.env.LIVE_FLOOR_INGEST_TOKEN;
  if (!expected || !provided) return null;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b) ? { key: null } : null;
}

/** Null when the worker may report for this camera, otherwise the HTTP status and error code to answer. */
export async function refuseWorker(db: Rpc, credential: WorkerCredential, cameraId: string): Promise<{ status: number; error: string } | null> {
  const { data, error } = await db.rpc("check_camera_worker", { p_camera_id: cameraId, p_key: credential.key });
  if (error) {
    // Before migration 0031 there are no studio keys, only the shared token.
    if (MISSING_FUNCTION.has(error.code ?? "")) return credential.key ? { status: 401, error: "unauthorized" } : null;
    throw new Error("camera_worker_check_failed");
  }
  if (data === "ok") return null;
  return data === "wrong_gym" ? { status: 403, error: "camera_of_other_studio" } : { status: 401, error: "unauthorized" };
}
