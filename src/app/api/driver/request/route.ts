import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyAdmin } from "@/lib/notify";
import { POOL_STATUSES, computeFare, getFareConfig, regionOf, won } from "@/lib/dispatch";
import { approvedDriver } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/**
 * 배차 요청. 먼저 누른 기사 1명에게만 잡힌다(driver_id가 비어 있을 때만 갱신 → 동시에 눌러도 한 명만 성공).
 * 잡힌 건은 '관제 승인 대기' — 관제가 승인해야 고객 연락처가 열리고 확정된다. 운임은 이 순간 금액으로 고정.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { token?: string; requestId?: string };
  if (!body.requestId) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`drvreq:${clientIp(req)}`, 30, 600)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const driver = await approvedDriver(svc, req, body.token);
    if (!driver) return NextResponse.json({ error: "승인된 기사만 배차할 수 있어요." }, { status: 403 });

    const { data: r } = await svc
      .from("estimate_requests")
      .select("id, status, place_name, address, address_lat, address_lng, pickup_date, pickup_time_slot")
      .eq("id", body.requestId)
      .maybeSingle();
    if (!r || !POOL_STATUSES.includes(r.status)) return NextResponse.json({ error: "이미 마감된 콜이에요.", taken: true }, { status: 409 });

    await svc.from("pickup_orders").upsert({ estimate_request_id: r.id }, { onConflict: "estimate_request_id", ignoreDuplicates: true });
    const { data: po } = await svc.from("pickup_orders").select("fare_override").eq("estimate_request_id", r.id).maybeSingle();
    const fare = computeFare(await getFareConfig(svc), { address: r.address, lat: r.address_lat, lng: r.address_lng }, po?.fare_override);
    const now = new Date().toISOString();

    const { data: got, error } = await svc
      .from("pickup_orders")
      .update({
        driver_id: driver.id,
        dispatch_state: "requested",
        claimed_at: now,
        approved_at: null,
        driver_fare: fare.total,
        fare_detail: { km: fare.km, quick: fare.quick, bonus: fare.bonus, override: fare.override, kmEstimated: fare.kmEstimated },
        fare_state: "none",
        updated_at: now,
      })
      .eq("estimate_request_id", r.id)
      .is("driver_id", null)
      .select("id");
    if (error) throw error;
    if (!got?.length) return NextResponse.json({ error: "아쉽게도 다른 기사님이 먼저 잡았어요.", taken: true }, { status: 409 });

    await svc.from("estimate_requests").update({ status: "dispatch_pending", updated_at: now }).eq("id", r.id).in("status", POOL_STATUSES);
    await notifyAdmin(`[꽃페이 관제] 배차 승인 요청 · ${driver.name} 기사 · ${regionOf(r.address)} ${r.place_name} · ${won(fare.total)} → 관제에서 승인`, {
      subject: `[KKOT PAY] 배차 승인 요청 · ${driver.name} · ${r.place_name}`,
      rows: [
        { label: "기사", value: `${driver.name} ${driver.phone} (호루 ${driver.vehicle_number ?? "-"})` },
        { label: "수거장소", value: `${r.place_name} (${r.address})` },
        { label: "희망일", value: `${r.pickup_date} ${r.pickup_time_slot}` },
        { label: "운임", value: `${won(fare.total)} (퀵 ${won(fare.quick)} + 추가 ${won(fare.bonus)})` },
      ],
      link: "https://kkotpay.kr/admin/dispatch",
    });
    return NextResponse.json({ ok: true, fare: fare.total });
  } catch (e) {
    console.error("[driver request]", e);
    return NextResponse.json({ error: "처리 중 문제가 생겼어요." }, { status: 500 });
  }
}
