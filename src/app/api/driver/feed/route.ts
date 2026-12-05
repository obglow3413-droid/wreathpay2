import { NextResponse } from "next/server";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { geocode } from "@/lib/geocode";
import {
  ACTIVE_STATUSES,
  POOL_STATUSES,
  computeFare,
  driverByToken,
  eventLabel,
  getFareConfig,
  qtyLabel,
  regionOf,
} from "@/lib/dispatch";

export const dynamic = "force-dynamic";

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** YYYY-MM-DD (한국시간), offsetDays만큼 이동 */
function kstDate(offsetDays = 0) {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
}

/**
 * 기사 앱 실시간 현황: 잡을 수 있는 콜 + 내 배차 + 이번 달 실적.
 * 고객 이름·전화·상세주소는 '내 배차'(본인이 잡은 건)에만 담는다.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (rateLimited(`drvfeed:${clientIp(req)}`, 120, 600_000)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const driver = await driverByToken(svc, token);
    if (!driver) return NextResponse.json({ error: "유효하지 않은 링크예요." }, { status: 403 });
    const cfg = await getFareConfig(svc);

    // ---------- 콜 목록 (아무도 안 잡은 접수)
    const { data: pool } = await svc
      .from("estimate_requests")
      .select(
        "id, status, event_type, place_name, address, address_lat, address_lng, pickup_date, pickup_time_slot, quantity_range, customer_note, created_at, pickup_orders(driver_id, fare_override)"
      )
      .in("status", POOL_STATUSES)
      .gte("pickup_date", kstDate(-1))
      .order("created_at", { ascending: false })
      .limit(60);

    const open = (pool ?? []).filter((r) => !one(r.pickup_orders as { driver_id: string | null }[] | null)?.driver_id);

    // 좌표가 없는 접수는 한 번에 1건씩 주소로 좌표를 찾아 저장(거리·운임 정확도 향상)
    const noCoord = open.find((r) => r.address_lat == null);
    if (noCoord) {
      const g = await geocode(noCoord.address);
      if (g) {
        await svc.from("estimate_requests").update({ address_lat: g.lat, address_lng: g.lng }).eq("id", noCoord.id);
        noCoord.address_lat = g.lat;
        noCoord.address_lng = g.lng;
      }
    }

    const calls = open.map((r) => {
      const po = one(r.pickup_orders as { fare_override: number | null }[] | null);
      const fare = computeFare(cfg, { quantity: r.quantity_range, address: r.address, lat: r.address_lat, lng: r.address_lng }, po?.fare_override);
      return {
        id: r.id,
        region: regionOf(r.address),
        place: r.place_name,
        event: eventLabel(r.event_type),
        eventType: r.event_type,
        qty: qtyLabel(r.quantity_range),
        date: r.pickup_date,
        slot: r.pickup_time_slot,
        fast: /빠른 배정/.test(r.customer_note ?? ""),
        lat: r.address_lat != null ? Number(r.address_lat) : null,
        lng: r.address_lng != null ? Number(r.address_lng) : null,
        fare,
        createdAt: r.created_at,
      };
    });

    // ---------- 내 배차
    const { data: mineRows } = await svc
      .from("pickup_orders")
      .select(
        "*, estimate_requests!inner(id, request_no, status, event_type, place_name, address, address_detail, address_lat, address_lng, pickup_date, pickup_time_slot, quantity_range, customer_note, ribbon_wanted, customers(name, phone))"
      )
      .eq("driver_id", driver.id)
      .in("estimate_requests.status", ACTIVE_STATUSES);

    const mine = (mineRows ?? [])
      .map((po) => {
        const r = one(po.estimate_requests as Record<string, unknown> | null) as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
        if (!r) return null;
        const c = one(r.customers as { name: string; phone: string } | null);
        const fare =
          typeof po.driver_fare === "number" && po.driver_fare > 0
            ? { ...computeFare(cfg, { quantity: r.quantity_range, address: r.address, lat: r.address_lat, lng: r.address_lng }), total: po.driver_fare }
            : computeFare(cfg, { quantity: r.quantity_range, address: r.address, lat: r.address_lat, lng: r.address_lng }, po.fare_override);
        return {
          id: r.id as string,
          requestNo: r.request_no as string,
          status: r.status as string,
          region: regionOf(r.address),
          place: r.place_name as string,
          event: eventLabel(r.event_type),
          address: r.address as string,
          detail: (r.address_detail as string) ?? null,
          lat: r.address_lat != null ? Number(r.address_lat) : null,
          lng: r.address_lng != null ? Number(r.address_lng) : null,
          date: r.pickup_date as string,
          slot: r.pickup_time_slot as string,
          qty: qtyLabel(r.quantity_range),
          note: (r.customer_note as string) ?? null,
          ribbonWanted: r.ribbon_wanted !== false,
          name: c?.name ?? "",
          phone: c?.phone ?? "",
          appointmentAt: (po.scheduled_pickup_at as string) ?? null,
          etaAt: (po.eta_at as string) ?? null,
          fare,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => (a.appointmentAt ?? a.date).localeCompare(b.appointmentAt ?? b.date));

    // ---------- 이번 달 실적 (수거 완료·정산 완료 기준)
    const monthStart = `${kstDate().slice(0, 7)}-01T00:00:00+09:00`;
    const todayStart = `${kstDate()}T00:00:00+09:00`;
    const { data: done } = await svc
      .from("pickup_orders")
      .select("*, estimate_requests!inner(status)")
      .eq("driver_id", driver.id)
      .in("estimate_requests.status", ["collected", "settled"])
      .gte("updated_at", monthStart);
    const doneRows = done ?? [];
    const stats = {
      monthCount: doneRows.length,
      monthFare: doneRows.reduce((s, r) => s + (typeof r.driver_fare === "number" ? r.driver_fare : 0), 0),
      todayCount: doneRows.filter((r) => new Date(r.updated_at as string) >= new Date(todayStart)).length,
    };

    return NextResponse.json({ driver: { name: driver.name }, calls, mine, stats, now: new Date().toISOString() });
  } catch (e) {
    console.error("[driver feed]", e);
    return NextResponse.json({ error: "불러오지 못했어요." }, { status: 500 });
  }
}
