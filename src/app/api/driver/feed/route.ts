import { NextResponse } from "next/server";
import { clientIp, rateLimited } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { geocode } from "@/lib/geocode";
import { ACTIVE_STATUSES, POOL_STATUSES, computeFare, eventLabel, getFareConfig, netOf, qtyLabel, regionOf } from "@/lib/dispatch";
import { driverFromToken, isApproved, tokenFromRequest } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));

/** YYYY-MM-DD (한국시간), offsetDays만큼 이동 */
function kstDate(offsetDays = 0) {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86400_000).toISOString().slice(0, 10);
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * 기사 앱 실시간 현황: 잡을 수 있는 콜 + 내 배차 + 예상 정산.
 * 고객 이름·전화·상세주소는 관제가 배차를 승인한 '내 배차'에만 담는다.
 */
export async function GET(req: Request) {
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (rateLimited(`drvfeed:${clientIp(req)}`, 150, 600_000)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });

  try {
    const svc = await createServiceRoleClient();
    const driver = await driverFromToken(svc, tokenFromRequest(req, new URL(req.url).searchParams.get("token")));
    if (!driver) return NextResponse.json({ error: "로그인이 필요해요.", login: true }, { status: 401 });
    const me = {
      name: driver.name,
      phone: driver.phone,
      vehicleNumber: driver.vehicle_number,
      status: driver.status,
      bank: driver.bank_name,
      holder: driver.account_holder,
      hasAccount: Boolean(driver.account_enc),
    };
    if (!isApproved(driver)) return NextResponse.json({ me, calls: [], mine: [], settlement: null });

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
        fare: computeFare(cfg, { address: r.address, lat: r.address_lat, lng: r.address_lng }, po?.fare_override),
        createdAt: r.created_at,
      };
    });

    // ---------- 내 배차 (승인 대기 + 진행 중)
    const { data: mineRows } = await svc
      .from("pickup_orders")
      .select(
        "*, estimate_requests!inner(id, request_no, status, event_type, place_name, address, address_detail, address_lat, address_lng, pickup_date, pickup_time_slot, quantity_range, customer_note, ribbon_wanted, customers(name, phone))"
      )
      .eq("driver_id", driver.id)
      .in("estimate_requests.status", ACTIVE_STATUSES);

    const mine = (mineRows ?? [])
      .map((po: any) => {
        const r = one(po.estimate_requests) as any;
        if (!r) return null;
        const approved = po.dispatch_state !== "requested";
        const c = approved ? one(r.customers as { name: string; phone: string } | null) : null;
        const fare = computeFare(cfg, { address: r.address, lat: r.address_lat, lng: r.address_lng }, po.driver_fare || po.fare_override);
        return {
          id: r.id as string,
          requestNo: r.request_no as string,
          status: r.status as string,
          approved,
          region: regionOf(r.address),
          place: r.place_name as string,
          event: eventLabel(r.event_type),
          address: approved ? (r.address as string) : regionOf(r.address),
          detail: approved ? ((r.address_detail as string) ?? null) : null,
          lat: r.address_lat != null ? Number(r.address_lat) : null,
          lng: r.address_lng != null ? Number(r.address_lng) : null,
          date: r.pickup_date as string,
          slot: r.pickup_time_slot as string,
          qty: qtyLabel(r.quantity_range),
          note: approved ? ((r.customer_note as string) ?? null) : null,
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

    // ---------- 예상 정산
    const monthStart = new Date(`${kstDate().slice(0, 7)}-01T00:00:00+09:00`);
    const { data: fareRows } = await svc
      .from("pickup_orders")
      .select("driver_fare, fare_state, dispatch_state, completed_at, fare_paid_at, actual_quantity, estimate_requests!inner(place_name, address, status)")
      .eq("driver_id", driver.id)
      .neq("estimate_requests.status", "cancelled")
      .order("updated_at", { ascending: false })
      .limit(300);
    const rows = (fareRows ?? []) as any[];
    const sum = (f: (r: any) => boolean) => rows.filter(f).reduce((s, r) => s + (Number(r.driver_fare) || 0), 0);
    const cnt = (f: (r: any) => boolean) => rows.filter(f).length;
    const inProgress = (r: any) => r.dispatch_state === "approved" && (r.fare_state ?? "none") === "none";
    const pending = (r: any) => r.fare_state === "pending";
    const approvedF = (r: any) => r.fare_state === "approved";
    const paidMonth = (r: any) => r.fare_state === "paid" && r.fare_paid_at && new Date(r.fare_paid_at) >= monthStart;
    const expectedGross = sum(inProgress) + sum(pending) + sum(approvedF);
    const settlement = {
      withholdingRate: cfg.withholdingRate,
      expected: { gross: expectedGross, net: netOf(expectedGross, cfg) },
      inProgress: { count: cnt(inProgress), amount: sum(inProgress) },
      pending: { count: cnt(pending), amount: sum(pending) },
      approved: { count: cnt(approvedF), amount: sum(approvedF) },
      paidThisMonth: { count: cnt(paidMonth), amount: sum(paidMonth) },
      history: rows
        .filter((r) => r.fare_state && r.fare_state !== "none")
        .slice(0, 30)
        .map((r) => {
          const er = one(r.estimate_requests) as any;
          return {
            place: er?.place_name ?? "",
            region: er ? regionOf(er.address) : "",
            amount: Number(r.driver_fare) || 0,
            state: r.fare_state as string,
            date: (r.fare_paid_at ?? r.completed_at ?? null) as string | null,
            qty: r.actual_quantity as number | null,
          };
        }),
    };

    return NextResponse.json({ me, calls, mine, settlement, now: new Date().toISOString() });
  } catch (e) {
    console.error("[driver feed]", e);
    return NextResponse.json({ error: "불러오지 못했어요." }, { status: 500 });
  }
}
