import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyCustomerAppointment } from "@/lib/dispatch";
import { ownedJob } from "@/lib/driverAuth";

export const dynamic = "force-dynamic";

const OK_STATUS = ["customer_approved", "dispatch_pending", "dispatched", "collecting"];

/** 기사가 고객과 통화로 정한 방문 시간을 저장 → 고객에게 방문 예정 문자, 관리자 일정에도 반영 */
export async function POST(req: Request) {
  let body: { token?: string; requestId?: string; date?: string; time?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  const { date, time } = body;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return NextResponse.json({ error: "날짜와 시간을 선택해 주세요." }, { status: 400 });
  }
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`drvappt:${clientIp(req)}`, 30, 600)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const job = await ownedJob(svc, req, body.requestId, body.token);
    if (!job) return NextResponse.json({ error: "배정된 건이 아니에요." }, { status: 403 });
    if (!job.approved) return NextResponse.json({ error: "관제 승인 후에 시간 약속을 잡을 수 있어요." }, { status: 409 });
    if (!OK_STATUS.includes(job.request.status)) return NextResponse.json({ error: "이미 완료된 건이에요." }, { status: 409 });

    const at = new Date(`${date}T${time}:00+09:00`);
    if (at.getTime() < Date.now() - 3600_000) return NextResponse.json({ error: "지난 시간은 선택할 수 없어요." }, { status: 400 });
    const now = new Date().toISOString();

    // 관리자 화면과 같은 규칙: 확정 시각은 한국시간 '벽시계 값' 그대로 저장한다(예: 14:00 → ...T14:00:00Z)
    await svc.from("pickup_orders").update({ scheduled_pickup_at: `${date}T${time}:00Z`, updated_at: now }).eq("id", job.pickupId);
    // 고객 조회 화면·관리자 일정 보드가 약속 시간을 그대로 보여주도록 신청 건에도 반영
    await svc.from("estimate_requests").update({ pickup_date: date, pickup_time_slot: `${time} 방문 약속`, updated_at: now }).eq("id", job.request.id);

    const whenText = at.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" });
    await notifyCustomerAppointment(job.request.id, job.driver.name, whenText);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[driver appointment]", e);
    return NextResponse.json({ error: "저장하지 못했어요." }, { status: 500 });
  }
}
