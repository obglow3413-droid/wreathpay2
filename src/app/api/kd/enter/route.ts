import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { cookieHeader, digits, findDriverByPhone } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/**
 * 기사 앱 들어가기: 휴대폰 번호 + 호루 차량번호 뒤 4자리가 맞으면 들어간다(승인 전이면 대기 화면).
 * (문자 없이 들어가는 방법. 차량번호 4자리로 남의 번호 도용을 막는다)
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string; plate?: string };
  const phone = digits(body.phone ?? "");
  const plate = digits(body.plate ?? "");
  if (!/^01\d{8,9}$/.test(phone)) return NextResponse.json({ error: "휴대폰 번호를 확인해 주세요." }, { status: 400 });
  if (!/^\d{4}$/.test(plate)) return NextResponse.json({ error: "차량번호 뒤 4자리 숫자를 넣어 주세요." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if ((await rateLimitedShared(`kdenter:${clientIp(req)}`, 10, 600)) || (await rateLimitedShared(`kdenter:p:${phone}`, 6, 600))) {
    return NextResponse.json({ error: "시도가 너무 많아요. 10분 뒤에 다시 해주세요." }, { status: 429 });
  }
  try {
    const svc = await createServiceRoleClient();
    const all = await findDriverByPhone(svc, phone);
    // 승인된 기사 + 승인 대기 중인 기사(대기 화면으로 들어감). 처음 보는 번호면 접속 승인 요청 단계로.
    const rows = all.filter((d) => d.status === "approved" || d.status === "pending" || d.status === "suspended");
    if (!rows.length) {
      if (all.some((d) => d.status === "rejected")) return NextResponse.json({ error: "접속이 승인되지 않은 번호예요. 꽃페이 관제에 문의해 주세요." }, { status: 403 });
      return NextResponse.json({ needsRequest: true, error: "처음 접속하시는 번호예요. 이름과 차량번호를 넣고 접속 승인을 요청해 주세요." }, { status: 404 });
    }
    const { data } = await svc.from("drivers").select("id, vehicle_number, access_token").in("id", rows.map((r) => r.id));
    const d = (data ?? []).find((x) => digits(x.vehicle_number ?? "").endsWith(plate));
    if (!d) return NextResponse.json({ error: "차량번호 뒤 4자리가 등록된 정보와 달라요." }, { status: 401 });
    const res = NextResponse.json({ ok: true });
    res.headers.append("Set-Cookie", cookieHeader(d.access_token));
    return res;
  } catch (e) {
    console.error("[kd enter]", e);
    return NextResponse.json({ error: "들어가지 못했어요. 잠시 후 다시 해주세요." }, { status: 500 });
  }
}
