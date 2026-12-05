import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/adminAuth";
import { EVENT_TYPE_LABEL, QUANTITY_RANGE_LABEL, type EventType, type QuantityRange } from "@/lib/types";

export const dynamic = "force-dynamic";

/** 관리자 알림용: 아직 처리 전(접수) 건수 + 가장 최근 접수 한 건의 요약(새 접수 알림 문구에 사용) */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { count } = await supabase.from("estimate_requests").select("id", { count: "exact", head: true }).eq("status", "received");
  const { data: last } = await supabase
    .from("estimate_requests")
    .select("id, created_at, event_type, quantity_range, address, customer_note")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const latest = last
    ? {
        id: last.id as string,
        createdAt: last.created_at as string,
        label: [
          String(last.customer_note ?? "").startsWith("[사전 예약]") ? "사전 예약" : null,
          EVENT_TYPE_LABEL[last.event_type as EventType] ?? null,
          QUANTITY_RANGE_LABEL[last.quantity_range as QuantityRange] ?? null,
          String(last.address ?? "").trim().split(/\s+/).slice(0, 2).join(" ") || null,
        ]
          .filter(Boolean)
          .join(" · "),
      }
    : null;
  // 배차 관제 알림: 기사 접속(가입) 승인 요청 · 배차 승인 요청 · 수거 완료 확인 대기
  let dispatch: { count: number; drivers: number; latest: { at: string; title: string; label: string } | null } = { count: 0, drivers: 0, latest: null };
  try {
    if (await isAdminUser(user.id)) {
      const svc = await createServiceRoleClient();
      const [{ data: pend }, { data: reqs }, { count: done }] = await Promise.all([
        svc.from("drivers").select("name, vehicle_number, created_at").eq("status", "pending").order("created_at", { ascending: false }).limit(20),
        svc.from("pickup_orders").select("claimed_at, drivers(name), estimate_requests(place_name)").eq("dispatch_state", "requested").order("claimed_at", { ascending: false }).limit(20),
        svc.from("pickup_orders").select("id", { count: "exact", head: true }).eq("fare_state", "pending"),
      ]);
      const events: { at: string; title: string; label: string }[] = [];
      const p0 = pend?.[0];
      if (p0) events.push({ at: p0.created_at, title: "기사 접속 승인 요청", label: `${p0.name} 기사 · 호루 ${p0.vehicle_number ?? "-"}` });
      const r0 = reqs?.[0] as { claimed_at: string; drivers: { name: string } | { name: string }[] | null; estimate_requests: { place_name: string } | { place_name: string }[] | null } | undefined;
      if (r0?.claimed_at) {
        const dn = Array.isArray(r0.drivers) ? r0.drivers[0]?.name : r0.drivers?.name;
        const pn = Array.isArray(r0.estimate_requests) ? r0.estimate_requests[0]?.place_name : r0.estimate_requests?.place_name;
        events.push({ at: r0.claimed_at, title: "배차 승인 요청", label: `${dn ?? "기사"} · ${pn ?? ""}` });
      }
      events.sort((a, b) => b.at.localeCompare(a.at));
      dispatch = { count: (pend?.length ?? 0) + (reqs?.length ?? 0) + (done ?? 0), drivers: pend?.length ?? 0, latest: events[0] ?? null };
    }
  } catch (e) {
    console.error("[pending-count dispatch]", e);
  }
  return NextResponse.json({ received: count ?? 0, latest, dispatch });
}
