import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { PIN_RE, cookieHeader, digits, findDriverByPhone, verifyPin } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/** 기사 앱 로그인: 전화번호 + 비밀번호 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string; pin?: string };
  const phone = digits(body.phone ?? "");
  const pin = String(body.pin ?? "");
  if (phone.length < 10 || !PIN_RE.test(pin)) return NextResponse.json({ error: "전화번호와 비밀번호(숫자 4~6자리)를 확인해 주세요." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`kdlogin:${clientIp(req)}`, 10, 600) || (await rateLimitedShared(`kdlogin:p:${phone}`, 8, 600))) {
    return NextResponse.json({ error: "시도가 너무 많아요. 10분 뒤에 다시 해주세요." }, { status: 429 });
  }
  try {
    const svc = await createServiceRoleClient();
    const rows = await findDriverByPhone(svc, phone);
    const d = rows.find((r) => r.pin_hash && verifyPin(pin, r.pin_hash));
    if (!d) return NextResponse.json({ error: "전화번호 또는 비밀번호가 맞지 않아요." }, { status: 401 });
    if (d.status === "rejected") return NextResponse.json({ error: "가입이 승인되지 않았어요. 관제에 문의해 주세요." }, { status: 403 });
    const res = NextResponse.json({ ok: true, status: d.status });
    res.headers.append("Set-Cookie", cookieHeader(d.access_token));
    return res;
  } catch (e) {
    console.error("[kd login]", e);
    return NextResponse.json({ error: "로그인하지 못했어요." }, { status: 500 });
  }
}
