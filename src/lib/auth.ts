import crypto from "node:crypto";
import { cookies } from "next/headers";

export interface UserSession {
  id: string;
  name: string;
  email: string;
  role: "member" | "guest";
  signedInAt: string;
}

const COOKIE_NAME = "tldr_session";
const SECRET = process.env.AUTH_SECRET?.trim() || "tldr-studio-session-secret-v1";

function signPayload(payloadB64: string): string {
  return crypto
    .createHmac("sha256", SECRET)
    .update(payloadB64)
    .digest("base64url");
}

export function encodeSession(session: UserSession): string {
  const b64 = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  const sig = signPayload(b64);
  return `${b64}.${sig}`;
}

export function decodeSession(token: string | undefined): UserSession | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = signPayload(b64);
  if (sig !== expected) return null;
  try {
    const parsed = JSON.parse(Buffer.from(b64, "base64url").toString("utf8")) as UserSession;
    if (!parsed.email || !parsed.name) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<UserSession | null> {
  const store = await cookies();
  return decodeSession(store.get(COOKIE_NAME)?.value);
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;
