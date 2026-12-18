import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Tokens at rest are encrypted with AES-256-GCM; the OAuth state is signed with HMAC-SHA256.

export type StravaTokens = { access_token: string; refresh_token: string };

export function encryptTokens(tokens: StravaTokens, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(tokens), "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Null when the text was not made with this key or was changed. */
export function decryptTokens(text: string, key: Buffer): StravaTokens | null {
  const [version, iv, tag, body] = text.split(".");
  if (version !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const plain = Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plain) as Partial<StravaTokens>;
    return typeof parsed.access_token === "string" && typeof parsed.refresh_token === "string"
      ? { access_token: parsed.access_token, refresh_token: parsed.refresh_token }
      : null;
  } catch {
    return null;
  }
}

export type StravaState = { user: string; consent: string; onlyMe: boolean; exp: number; nonce: string };

const stateKey = (secret: string) => createHmac("sha256", "gymora-strava-state").update(secret).digest();

/** Signed, short-lived OAuth state: who connects, with which consent. Valid for 10 minutes. */
export function signState(state: Omit<StravaState, "exp" | "nonce">, secret: string, now = Date.now()): string {
  const full: StravaState = { ...state, exp: Math.floor(now / 1000) + 600, nonce: randomBytes(9).toString("base64url") };
  const payload = Buffer.from(JSON.stringify(full)).toString("base64url");
  const signature = createHmac("sha256", stateKey(secret)).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyState(text: string, secret: string, now = Date.now()): StravaState | null {
  const [payload, signature] = text.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(createHmac("sha256", stateKey(secret)).update(payload).digest("base64url"));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as StravaState;
    if (typeof state.user !== "string" || typeof state.consent !== "string" || typeof state.exp !== "number") return null;
    return state.exp * 1000 >= now ? { ...state, onlyMe: state.onlyMe === true } : null;
  } catch {
    return null;
  }
}
