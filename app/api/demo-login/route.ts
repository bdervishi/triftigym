import { NextResponse } from "next/server";

export async function POST() {
  const response = NextResponse.json({ error: "Der Demo-Zugang wurde deaktiviert. Bitte melde dich mit deinem persönlichen Konto an." }, { status: 410 });
  response.cookies.set("trifti_demo_session", "", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 });
  return response;
}
