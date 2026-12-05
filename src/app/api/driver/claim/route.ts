import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyAdmin, notifyStatusChange } from "@/lib/notify";
import { POOL_STATUSES, computeFare, driverByToken, getFareConfig, regionOf, withColumnFallback, won } from "@/lib/dispatch";

export const dynamic = "force-dynamic";

/**
 * 배차 잡기. 먼저 누른 기사 1명에게만 배정된다(driver_id가 비어 있을 때만 갱신 → 동시에 눌러도 한 명만 성공).
 * 운임은 이 순간의 계산값으로 고정한다.
 */
export async function POST(req: Request) {
  let body: { token?: string; requestId?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  if (!body.token || !body.requestId) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`drvclaim:${clientIp(req)}`, 30, 600)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const driver = await driverByToken(svc, body.token);
    if (!driver) return NextResponse.json({ error: "권한이 없어요." }, { status: 403 });

    const { data: r } = await svc
      .from("estimate_requests")
      .select("id, status, place_name, address, address_lat, address_lng, quantity_range, pickup_date, pickup_time_slot")
      .eq("id", body.requestId)
      .maybeSingle();
    if (!r || !POOL_STATUSES.includes(r.status)) {
      return NextResponse.json({ error: "이미 마감된 콜이에요.", taken: true }, { status: 409 });
    }

    // 배차 행이 없으면 먼저 만들어 둔다(이미 있으면 그대로)
    await svc.from("pickup_orders").upsert({ estimate_request_id: r.id }, { onConflict: "estimate_request_id", ignoreDuplicates: true });

    const { data: po } = await svc.from("pickup_orders").select("*").eq("estimate_request_id", r.id).maybeSingle();
    const fare = computeFare(
      await getFareConfig(svc),
      { quantity: r.quantity_range, address: r.address, lat: r.address_lat, lng: r.address_lng },
      (po as { fare_override?: number | null } | null)?.fare_override
    );
    const now = new Date().toISOString();

    // 핵심: driver_id가 비어 있을 때만 → 먼저 누른 1명만 성공
    const { data: won1, error } = await withColumnFallback(
      (payload) => svc.from("pickup_orders").update(payload).eq("estimate_request_id", r.id).is("driver_id", null).select("id"),
      {
        driver_id: driver.id,
        claimed_at: now,
        driver_fare: fare.total,
        fare_detail: { vehicle: fare.vehicle, km: fare.km, quick: fare.quick, bonus: fare.bonus, override: fare.override },
        updated_at: now,
      },
      { driver_id: driver.id, updated_at: now }
    );
    if (error) throw error;
    if (!won1 || won1.length === 0) {
      return NextResponse.json({ error: "아쉽게도 다른 기사님이 먼저 잡았어요.", taken: true }, { status: 409 });
    }

    await svc.from("estimate_requests").update({ status: "dispatched", updated_at: now }).eq("id", r.id).in("status", POOL_STATUSES);
    await notifyStatusChange(r.id, "dispatched");
    await notifyAdmin(`[꽃페이 배차] ${driver.name} 기사 배차 완료 · ${regionOf(r.address)} ${r.place_name} · 운임 ${won(fare.total)}`, {
      subject: `[KKOT PAY] 배차 완료 · ${driver.name} 기사 · ${r.place_name}`,
      rows: [
        { label: "기사", value: `${driver.name} ${driver.phone}` },
        { label: "수거장소", value: `${r.place_name} (${r.address})` },
        { label: "희망일", value: `${r.pickup_date} ${r.pickup_time_slot}` },
        { label: "운임", value: `${won(fare.total)} (퀵 ${won(fare.quick)} + 추가 ${won(fare.bonus)})` },
      ],
      link: `https://kkotpay.kr/admin/requests/${r.id}`,
    });

    return NextResponse.json({ ok: true, fare: fare.total });
  } catch (e) {
    console.error("[driver claim]", e);
    return NextResponse.json({ error: "처리 중 문제가 생겼어요." }, { status: 500 });
  }
}
