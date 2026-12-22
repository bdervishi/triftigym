import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// Camera worker keys of one studio, for its owner and admins (migration 0031 checks the role).
// POST answers with the key once; afterwards only its last four characters are known.
const noStore = { "Cache-Control": "private, no-store" };
const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });

function failure(error: { code?: string; message?: string }) {
  if (["42883", "PGRST202"].includes(error.code ?? "")) return answer({ error: "Die Datenbank-Migration 0031 fehlt noch in Supabase." }, 503);
  if (error.code === "42501") return answer({ error: "Kamera-Schlüssel verwalten nur Studio-Inhaber und Gymora-Admins." }, 403);
  if (error.message?.includes("too_many_keys")) return answer({ error: "Es sind schon fünf Schlüssel aktiv. Bitte zuerst einen sperren." }, 409);
  console.error("camera_keys.failed", { code: error.code });
  return answer({ error: "Das hat nicht geklappt. Bitte später erneut versuchen." }, 503);
}

async function run(fn: string, field: "p_gym_id" | "p_key_id", id: unknown) {
  const parsed = z.guid().safeParse(id);
  if (!parsed.success) return answer({ error: "Ungültige Angabe." }, 400);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return answer({ error: "Bitte melde dich an." }, 401);
  const { data, error } = await supabase.rpc(fn, { [field]: parsed.data });
  return error ? failure(error) : data;
}
const sameOrigin = (request: Request) => request.headers.get("origin") === new URL(request.url).origin;

export async function GET(request: Request) {
  const result = await run("list_camera_worker_keys", "p_gym_id", new URL(request.url).searchParams.get("gym_id"));
  return result instanceof NextResponse ? result : answer({ keys: result ?? [] });
}
export async function POST(request: Request) {
  if (!sameOrigin(request)) return answer({ error: "Ungültiger Ursprung." }, 403);
  const body = await request.json().catch(() => null) as { gym_id?: unknown } | null;
  const result = await run("create_camera_worker_key", "p_gym_id", body?.gym_id);
  return result instanceof NextResponse ? result : answer({ created: result }, 201);
}
export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return answer({ error: "Ungültiger Ursprung." }, 403);
  const body = await request.json().catch(() => null) as { key_id?: unknown } | null;
  const result = await run("revoke_camera_worker_key", "p_key_id", body?.key_id);
  return result instanceof NextResponse ? result : answer({ revoked: true });
}
