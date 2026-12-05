import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { sendDriverLink } from "@/lib/dispatch";
import { isSmsConfigured } from "@/lib/notify";
import { digits, findDriverByPhone } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/** 접속 링크 다시 받기: 관제에 등록된(승인) 번호면 문자로 전용 링크를 보낸다. 등록 여부는 알려주지 않는다. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string };
  const phone = digits(body.phone ?? "");
  if (!/^01\d{8,9}$/.test(phone)) return NextResponse.json({ error: "휴대폰 번호를 확인해 주세요." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (!isSmsConfigured()) return NextResponse.json({ error: "지금은 문자 발송 준비 중이에요. 꽃페이 관제에 접속 링크를 요청해 주세요(카톡으로 보내드려요)." }, { status: 503 });
  if ((await rateLimitedShared(`kdlink:${clientIp(req)}`, 5, 600)) || (await rateLimitedShared(`kdlink:p:${phone}`, 3, 600))) {
    return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });
  }
  try {
    const svc = await createServiceRoleClient();
    const d = (await findDriverByPhone(svc, phone)).find((x) => x.status === "approved" && x.is_active);
    if (d) await sendDriverLink({ name: d.name, phone: d.phone, access_token: d.access_token });
  } catch (e) {
    console.error("[kd link]", e);
  }
  return NextResponse.json({ ok: true, message: "등록된 기사님 번호라면 접속 링크를 문자로 보냈어요." });
}
