import { NextResponse } from "next/server";
import { cookieHeader } from "@/lib/driverSession";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.headers.append("Set-Cookie", cookieHeader(null));
  return res;
}
