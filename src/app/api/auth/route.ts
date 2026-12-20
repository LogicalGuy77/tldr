import crypto from "node:crypto";
import { cookies } from "next/headers";
import {
  encodeSession,
  getServerSession,
  SESSION_COOKIE_NAME,
  type UserSession,
} from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getServerSession();
  return Response.json({ user });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      email?: string;
      name?: string;
      guest?: boolean;
    };

    const isGuest = Boolean(body.guest);
    const email = isGuest
      ? "guest@tldr.studio"
      : (body.email ?? "").trim().toLowerCase();
    const rawName = isGuest
      ? "Guest Reviewer"
      : (body.name ?? "").trim() || email.split("@")[0] || "Builder";

    if (!isGuest && (!email || !email.includes("@"))) {
      return Response.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const session: UserSession = {
      id: crypto.randomBytes(6).toString("hex"),
      name: rawName.slice(0, 40),
      email: email.slice(0, 80),
      role: isGuest ? "guest" : "member",
      signedInAt: new Date().toISOString(),
    };

    const token = encodeSession(session);
    const store = await cookies();
    store.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });

    return Response.json({ user: session });
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE() {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
  return Response.json({ signedOut: true });
}
