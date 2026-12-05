import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 기사 운임 = 퀵서비스 기준요금(화환 전용 호루, 수거지→집하장 거리) + 꽃페이 추가금(기본 3만원).
 * 꽃페이는 화환 전용 호루 차량만 배차하므로 차종은 하나다.
 * 기본값: 2026 공개 퀵 요금(라보 20km 약 4.8만 · 1톤 약 5.8만) 사이 → 호루 20km 5.5만 + 3만 = 8.5만
 */
export interface FareConfig {
  bonus: number;
  roadFactor: number;
  minKm: number;
  withholdingRate: number; // 기사 정산 원천징수율(%) — 0이면 세전 금액 그대로
  depot: { label: string; address: string; lat: number | null; lng: number | null };
  fallbackKm: { seoul: number; metro: number };
  horu: { base: number; perKm: number };
}

export const DEFAULT_FARE: FareConfig = {
  bonus: 30000,
  roadFactor: 1.3,
  minKm: 5,
  withholdingRate: 0,
  depot: { label: "", address: "", lat: null, lng: null },
  fallbackKm: { seoul: 15, metro: 25 },
  horu: { base: 25000, perKm: 1500 },
};

export const VEHICLE_LABEL = "호루";

export async function getFareConfig(svc: SupabaseClient): Promise<FareConfig> {
  try {
    const { data } = await svc.from("system_settings").select("value").eq("key", "driver_fare").maybeSingle();
    const v = (data?.value ?? {}) as Partial<FareConfig>;
    return {
      ...DEFAULT_FARE,
      ...v,
      depot: { ...DEFAULT_FARE.depot, ...(v.depot ?? {}) },
      fallbackKm: { ...DEFAULT_FARE.fallbackKm, ...(v.fallbackKm ?? {}) },
      horu: { ...DEFAULT_FARE.horu, ...(v.horu ?? {}) },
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
  vehicleLabel: string;
  km: number;
  kmEstimated: boolean; // 좌표가 없어 권역 기본거리로 계산했는지
  override: boolean;
}

const r1000 = (n: number) => Math.round(n / 1000) * 1000;

/** 수거지 → 집하장(설정) 거리 기준 호루 퀵 요금 + 추가금. 관제가 정한 운임이 있으면 그 값을 쓴다. */
export function computeFare(
  cfg: FareConfig,
  order: { address: string; lat?: number | null; lng?: number | null },
  override?: number | null
): Fare {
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
  const quick = r1000(cfg.horu.base + cfg.horu.perKm * km);
  if (override && override > 0) {
    return { total: override, quick, bonus: override - quick, vehicleLabel: VEHICLE_LABEL, km, kmEstimated, override: true };
  }
  return { total: quick + cfg.bonus, quick, bonus: cfg.bonus, vehicleLabel: VEHICLE_LABEL, km, kmEstimated, override: false };
}

/** 세전 운임 → 실수령(원천징수율 적용) */
export function netOf(gross: number, cfg: Pick<FareConfig, "withholdingRate">): number {
  const r = Math.max(0, Math.min(20, Number(cfg.withholdingRate) || 0));
  return gross - Math.floor((gross * r) / 100 / 10) * 10;
}

export const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
