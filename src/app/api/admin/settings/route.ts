import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { auditLog, isAdminUser } from "@/lib/adminAuth";
import { DEFAULT_FARE, type FareConfig } from "@/lib/dispatch";
import { geocode } from "@/lib/geocode";

export async function PATCH(request: Request) {
  try {
    const body = await request.json();
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
    }

    // 등급별 단가 갱신: 기존 is_current row를 false로, 새 row를 insert (이력 유지)
    if (body.gradePrices) {
      const { data: grades } = await supabase.from("wreath_grades").select("id, code");
      for (const grade of grades ?? []) {
        const newPrice = body.gradePrices[grade.code];
        if (newPrice === undefined) continue;

        await supabase
          .from("grade_prices")
          .update({ is_current: false })
          .eq("grade_id", grade.id)
          .eq("is_current", true);

        await supabase.from("grade_prices").insert({
          grade_id: grade.id,
          unit_price: Number(newPrice),
          is_current: true,
          created_by: user.id,
        });
      }
    }

    // 수량정책 갱신
    if (body.quantityPolicy) {
      await supabase
        .from("system_settings")
        .update({ value: body.quantityPolicy, updated_at: new Date().toISOString() })
        .eq("key", "quantity_policy");
    }

    // 홈 실적 수동 표시값
    if (body.homeStats) {
      const n = (x: unknown) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.round(Number(x)) : 0);
      const value = { weekCount: n(body.homeStats.weekCount), returnedAmount: n(body.homeStats.returnedAmount) };
      const { error } = await supabase
        .from("system_settings")
        .upsert({ key: "home_stats", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw error;
      await auditLog(user.id, "home_stats.update", null, value);
    }

    // 기사 운임(퀵 기준 + 추가금) 설정. 집하장 주소가 바뀌면 좌표를 다시 찾는다.
    if (body.driverFare) {
      if (!(await isAdminUser(user.id))) return NextResponse.json({ error: "권한이 없어요." }, { status: 403 });
      const f = body.driverFare as Partial<FareConfig>;
      const n = (x: unknown, def: number, max = 1_000_000) => {
        const v = Math.round(Number(x));
        return Number.isFinite(v) && v >= 0 && v <= max ? v : def;
      };
      const { data: prevRow } = await supabase.from("system_settings").select("value").eq("key", "driver_fare").maybeSingle();
      const prev = (prevRow?.value ?? DEFAULT_FARE) as FareConfig;
      const address = String(f.depot?.address ?? "").trim().slice(0, 200);
      let lat = prev.depot?.lat ?? null;
      let lng = prev.depot?.lng ?? null;
      if (address !== (prev.depot?.address ?? "")) {
        const g = address ? await geocode(address) : null;
        lat = g?.lat ?? null;
        lng = g?.lng ?? null;
      }
      const veh = (k: "damas" | "labo" | "ton1") => ({
        label: DEFAULT_FARE.vehicles[k].label,
        base: n(f.vehicles?.[k]?.base, DEFAULT_FARE.vehicles[k].base),
        perKm: n(f.vehicles?.[k]?.perKm, DEFAULT_FARE.vehicles[k].perKm, 20000),
      });
      const allowed = ["damas", "labo", "ton1"];
      const vbq = { ...DEFAULT_FARE.vehicleByQty };
      for (const q of Object.keys(vbq) as (keyof typeof vbq)[]) {
        const v = f.vehicleByQty?.[q];
        if (v && allowed.includes(v)) vbq[q] = v;
      }
      const value: FareConfig = {
        ...DEFAULT_FARE,
        bonus: n(f.bonus, DEFAULT_FARE.bonus),
        depot: { label: String(f.depot?.label ?? "").slice(0, 50), address, lat, lng },
        fallbackKm: { seoul: n(f.fallbackKm?.seoul, 15, 200), metro: n(f.fallbackKm?.metro, 25, 200) },
        vehicles: { damas: veh("damas"), labo: veh("labo"), ton1: veh("ton1") },
        vehicleByQty: vbq,
      };
      const { error } = await supabase
        .from("system_settings")
        .upsert({ key: "driver_fare", value, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) throw error;
      await auditLog(user.id, "driver_fare.update", null, value as unknown as Record<string, unknown>);
      return NextResponse.json({ ok: true, depotFound: address ? lat != null : null });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PATCH /api/admin/settings]", err);
    return NextResponse.json({ error: "저장 중 문제가 발생했어요." }, { status: 500 });
  }
}
