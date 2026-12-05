import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyAdmin } from "@/lib/notify";
import { notifyDriversNewCall, regionOf, withColumnFallback } from "@/lib/dispatch";
import { ownedJob } from "@/lib/driverAuth";

export const dynamic = "force-dynamic";

/** 배차 취소(반납): 이동 시작 전에만. 콜 목록으로 되돌리고 다른 기사님들께 다시 알린다. */
export async function POST(req: Request) {
  let body: { token?: string; requestId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`drvrel:${clientIp(req)}`, 20, 600)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const job = await ownedJob(svc, body.token, body.requestId);
    if (!job) return NextResponse.json({ error: "배정된 건이 아니에요." }, { status: 403 });
    if (job.request.status === "collecting") return NextResponse.json({ error: "이동 중에는 반납할 수 없어요. 관리자에게 연락해 주세요." }, { status: 409 });
    if (!["customer_approved", "dispatch_pending", "dispatched"].includes(job.request.status)) {
      return NextResponse.json({ error: "반납할 수 없는 상태예요." }, { status: 409 });
    }
    const now = new Date().toISOString();
    const { error } = await withColumnFallback(
      (payload) => svc.from("pickup_orders").update(payload).eq("id", job.pickupId).select("id"),
      { driver_id: null, scheduled_pickup_at: null, eta_at: null, claimed_at: null, driver_fare: null, fare_detail: null, updated_at: now },
      { driver_id: null, scheduled_pickup_at: null, updated_at: now }
    );
    if (error) throw error;
    await svc.from("estimate_requests").update({ status: "dispatch_pending", notified_status: null, updated_at: now }).eq("id", job.request.id);

    await notifyAdmin(`[꽃페이 배차] ${job.driver.name} 기사 배차 반납 · ${regionOf(job.request.address)} ${job.request.place_name} → 콜 다시 열림`);
    await notifyDriversNewCall(job.request.id, { excludeDriverId: job.driver.id, again: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[driver release]", e);
    return NextResponse.json({ error: "처리하지 못했어요." }, { status: 500 });
  }
}
