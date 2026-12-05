import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/adminAuth";
import { notifyDriversNewCall } from "@/lib/dispatch";

/** 관리자: 건별 기사 운임 직접 지정(override) / 기사 전원에게 콜 다시 알림 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { override?: number | null; renotify?: boolean };
  const svc = await createServiceRoleClient();
  try {
    if (body.renotify) {
      const n = await notifyDriversNewCall(id, { again: true });
      return NextResponse.json({ ok: true, message: n ? `기사님 ${n}명에게 문자를 보냈어요.` : "보낸 문자가 없어요(활성 기사·문자 설정 확인)." });
    }
    const v = body.override == null ? null : Math.round(Number(body.override));
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 2_000_000)) return NextResponse.json({ error: "금액을 확인해 주세요." }, { status: 400 });
    await svc.from("pickup_orders").upsert({ estimate_request_id: id }, { onConflict: "estimate_request_id", ignoreDuplicates: true });
    const { error } = await svc.from("pickup_orders").update({ fare_override: v, updated_at: new Date().toISOString() }).eq("estimate_request_id", id).is("driver_id", null);
    if (error) {
      if (/column|schema cache/i.test(error.message)) return NextResponse.json({ error: "DB 업데이트(운임 컬럼 추가)가 먼저 필요해요." }, { status: 409 });
      throw error;
    }
    return NextResponse.json({ ok: true, message: v ? "운임을 저장했어요. 기사 앱에 바로 반영돼요." : "자동 계산 운임으로 되돌렸어요." });
  } catch (e) {
    console.error("[admin fare]", e);
    return NextResponse.json({ error: "처리하지 못했어요." }, { status: 500 });
  }
}
