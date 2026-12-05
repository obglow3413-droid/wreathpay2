import type { SupabaseClient } from "@supabase/supabase-js";
import type { QuantityRange } from "@/lib/types";

/** 기사 운임 = 퀵서비스 기준요금(차종 × 거리) + 꽃페이 추가금(기본 3만원) */

export type VehicleKey = "damas" | "labo" | "ton1";

export interface FareConfig {
  bonus: number;
  roadFactor: number;
  minKm: number;
  depot: { label: string; address: string; lat: number | null; lng: number | null };
  fallbackKm: { seoul: number; metro: number };
  vehicles: Record<VehicleKey, { label: string; base: number; perKm: number }>;
  vehicleByQty: Record<QuantityRange, VehicleKey>;
}

/** 2026 퀵서비스 공개요금(5/10/20km: 다마스 2.2/2.9/4.2만, 라보 2.7/3.4/4.8만, 1톤 3.5/4.3/5.8만)에 맞춘 기본값 */
export const DEFAULT_FARE: FareConfig = {
  bonus: 30000,
  roadFactor: 1.3,
  minKm: 5,
  depot: { label: "", address: "", lat: null, lng: null },
  fallbackKm: { seoul: 15, metro: 25 },
  vehicles: {
    damas: { label: "다마스", base: 15000, perKm: 1350 },
    labo: { label: "라보", base: 20000, perKm: 1400 },
    ton1: { label: "1톤", base: 27000, perKm: 1550 },
  },
  vehicleByQty: { "1-4": "damas", "5-9": "damas", "10-29": "labo", "30-49": "ton1", "50+": "ton1" },
};

export async function getFareConfig(svc: SupabaseClient): Promise<FareConfig> {
  try {
    const { data } = await svc.from("system_settings").select("value").eq("key", "driver_fare").maybeSingle();
    const v = (data?.value ?? {}) as Partial<FareConfig>;
    return {
      ...DEFAULT_FARE,
      ...v,
      depot: { ...DEFAULT_FARE.depot, ...(v.depot ?? {}) },
      fallbackKm: { ...DEFAULT_FARE.fallbackKm, ...(v.fallbackKm ?? {}) },
      vehicles: {
        damas: { ...DEFAULT_FARE.vehicles.damas, ...(v.vehicles?.damas ?? {}) },
        labo: { ...DEFAULT_FARE.vehicles.labo, ...(v.vehicles?.labo ?? {}) },
        ton1: { ...DEFAULT_FARE.vehicles.ton1, ...(v.vehicles?.ton1 ?? {}) },
      },
      vehicleByQty: { ...DEFAULT_FARE.vehicleByQty, ...(v.vehicleByQty ?? {}) },
    };
  } catch {
    return DEFAULT_FARE;
  }
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export interface Fare {
  total: number;
  quick: number;
  bonus: number;
  vehicle: VehicleKey;
  vehicleLabel: string;
  km: number;
  kmEstimated: boolean; // 좌표가 없어 권역 기본거리로 계산했는지
  override: boolean;
}

const r1000 = (n: number) => Math.round(n / 1000) * 1000;

/** 수거지 → 집하장(설정) 거리 기준 퀵 요금 + 추가금. 관리자 지정 운임이 있으면 그 값을 쓴다. */
export function computeFare(
  cfg: FareConfig,
  order: { quantity: string; address: string; lat?: number | null; lng?: number | null },
  override?: number | null
): Fare {
  const vehicle = cfg.vehicleByQty[order.quantity as QuantityRange] ?? "labo";
  const v = cfg.vehicles[vehicle];
  let km: number;
  let kmEstimated = false;
  const d = cfg.depot;
  if (order.lat != null && order.lng != null && d.lat != null && d.lng != null) {
    km = haversineKm({ lat: Number(order.lat), lng: Number(order.lng) }, { lat: d.lat, lng: d.lng }) * cfg.roadFactor;
  } else {
    km = /^서울/.test(order.address.trim()) ? cfg.fallbackKm.seoul : cfg.fallbackKm.metro;
    kmEstimated = true;
  }
  km = Math.max(cfg.minKm, Math.round(km));
  const quick = r1000(v.base + v.perKm * km);
  if (override && override > 0) {
    return { total: override, quick, bonus: override - quick, vehicle, vehicleLabel: v.label, km, kmEstimated, override: true };
  }
  return { total: quick + cfg.bonus, quick, bonus: cfg.bonus, vehicle, vehicleLabel: v.label, km, kmEstimated, override: false };
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

