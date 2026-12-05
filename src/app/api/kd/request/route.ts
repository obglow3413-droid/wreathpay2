import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyAdmin } from "@/lib/notify";
import { cookieHeader, digits, findDriverByPhone } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/**
 * 기사 접속 승인 요청(문자 시스템 전 임시 구조): 처음 접속하는 기사가 이름·번호·호루 차량번호를 넣으면
 * '승인 대기' 기사로 등록하고 바로 대기 화면으로 들어간다. 관제(배차 관제 > 기사 관리)에서 승인하면 자동으로 대시보드가 열린다.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { name?: string; phone?: string; vehicleNumber?: string; horu?: boolean };
  const name = String(body.name ?? "").trim().slice(0, 30);
  const phone = digits(body.phone ?? "");
  const vehicleNumber = String(body.vehicleNumber ?? "").trim().slice(0, 20);
  if (name.length < 2) return NextResponse.json({ error: "이름을 입력해 주세요." }, { status: 400 });
  if (!/^01\d{8,9}$/.test(phone)) return NextResponse.json({ error: "휴대폰 번호를 확인해 주세요." }, { status: 400 });
  if (digits(vehicleNumber).length < 4) return NextResponse.json({ error: "호루 차량번호를 전부 입력해 주세요. (예: 12가 3456)" }, { status: 400 });
  if (!body.horu) return NextResponse.json({ error: "꽃페이는 화환 전용 호루 차량만 배차해요." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`kdreq:${clientIp(req)}`, 5, 3600)) return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    if ((await findDriverByPhone(svc, phone)).some((d) => d.status !== "rejected")) {
      return NextResponse.json({ error: "이미 등록된 번호예요. 차량번호 뒤 4자리로 들어와 주세요." }, { status: 409 });
    }
    const { data: created, error } = await svc
      .from("drivers")
      .insert({ name, phone, vehicle_number: vehicleNumber, vehicle_type: "호루", status: "pending", is_active: false })
      .select("access_token")
      .single();
    if (error || !created) throw error;
    await notifyAdmin(`[꽃페이 관제] 기사 접속 승인 요청 · ${name} ${phone} · 호루 ${vehicleNumber} → 배차 관제에서 승인`);
    const res = NextResponse.json({ ok: true });
    res.headers.append("Set-Cookie", cookieHeader(created.access_token));
    return res;
  } catch (e) {
    console.error("[kd request]", e);
    return NextResponse.json({ error: "요청을 저장하지 못했어요." }, { status: 500 });
  }
}
