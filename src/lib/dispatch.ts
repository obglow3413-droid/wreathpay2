import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isSmsConfigured, sendSms } from "@/lib/notify";
import { EVENT_TYPE_LABEL, QUANTITY_RANGE_LABEL, type EventType, type QuantityRange } from "@/lib/types";

/**
 * 기사 배차(콜) 시스템 — 대리운전 방식.
 * 새 접수 → 모든 기사에게 문자 → 기사 앱 '콜' 목록에 표시 → 먼저 '배차 잡기'한 기사에게 배정.
 * 기사 운임 = 퀵서비스 기준요금(차종 × 거리) + 꽃페이 추가금(기본 3만원). 잡는 순간 고정.
 */

export const SITE = "https://kkotpay.kr";

/** 아직 기사가 안 잡은 접수가 '콜'로 뜨는 상태 */
export const POOL_STATUSES = ["received", "estimating", "estimated", "customer_approved", "dispatch_pending"];
/** 기사가 잡은 뒤 진행 중인 상태 */
export const ACTIVE_STATUSES = ["customer_approved", "dispatch_pending", "dispatched", "collecting"];

// 운임 계산은 브라우저(관리자 설정 미리보기)에서도 쓰므로 lib/fare.ts 로 분리
export * from "@/lib/fare";
import { computeFare, getFareConfig, won } from "@/lib/fare";

// ---------------------------------------------------------------- 표시용

/** "인천광역시 부평구 굴포로 1" → "인천 부평구" */
export function regionOf(address: string): string {
  const parts = address.trim().split(/\s+/);
  const city = (parts[0] ?? "")
    .replace(/(특별자치시|특별자치도|특별시|광역시)$/, "")
    .replace(/^경기도$/, "경기")
    .replace(/도$/, "");
  const second = parts[1] ?? "";
  const third = parts[2] ?? "";
  // "경기 성남시 분당구" 처럼 시+구가 있으면 둘 다
  if (/시$/.test(second) && /구$/.test(third)) return `${city} ${second} ${third}`;
  return [city, second].filter(Boolean).join(" ");
}

export function eventLabel(e: string) {
  return EVENT_TYPE_LABEL[e as EventType] ?? e;
}
export function qtyLabel(q: string) {
  return QUANTITY_RANGE_LABEL[q as QuantityRange] ?? q;
}

// ---------------------------------------------------------------- 기사 인증

export async function driverByToken(svc: SupabaseClient, token: string | null | undefined) {
  if (!token || token.length < 16) return null;
  const { data } = await svc.from("drivers").select("id, name, phone, is_active").eq("access_token", token).maybeSingle();
  return data?.is_active ? (data as { id: string; name: string; phone: string; is_active: boolean }) : null;
}

/** 새 컬럼(마이그레이션 전)이 없으면 그 필드만 빼고 다시 저장한다. */
export async function withColumnFallback<T>(
  run: (payload: Record<string, unknown>) => PromiseLike<{ data: T; error: { message?: string } | null }>,
  full: Record<string, unknown>,
  basic: Record<string, unknown>
): Promise<{ data: T; error: { message?: string } | null }> {
  const res = await run(full);
  if (res.error && /column|schema cache/i.test(res.error.message ?? "")) return run(basic);
  return res;
}

// ---------------------------------------------------------------- 기사 문자

/**
 * 새 콜 문자: 활성 기사 전원(문자 수신 동의)에게 각자 본인 앱 링크로 보낸다.
 * 고객 이름·전화번호는 넣지 않는다(잡은 기사에게만 앱에서 공개). 실패해도 예외를 던지지 않는다.
 */
export async function notifyDriversNewCall(requestId: string, opts: { excludeDriverId?: string; again?: boolean } = {}): Promise<number> {
  try {
    if (!isSmsConfigured()) return 0;
    const svc = await createServiceRoleClient();
    const { data: r } = await svc
      .from("estimate_requests")
      .select("event_type, place_name, address, address_lat, address_lng, pickup_date, pickup_time_slot, quantity_range, pickup_orders(fare_override)")
      .eq("id", requestId)
      .maybeSingle();
    if (!r) return 0;
    const po = Array.isArray(r.pickup_orders) ? r.pickup_orders[0] : r.pickup_orders;
    const fare = computeFare(
      await getFareConfig(svc),
      { quantity: r.quantity_range, address: r.address, lat: r.address_lat, lng: r.address_lng },
      (po as { fare_override?: number | null } | null)?.fare_override
    );

    let drivers: { id: string; phone: string; access_token: string }[] = [];
    const withOpt = await svc.from("drivers").select("id, phone, access_token, sms_opt_in").eq("is_active", true);
    if (withOpt.error) {
      const plain = await svc.from("drivers").select("id, phone, access_token").eq("is_active", true);
      drivers = (plain.data ?? []) as typeof drivers;
    } else {
      drivers = ((withOpt.data ?? []) as (typeof drivers[number] & { sms_opt_in: boolean | null })[]).filter((d) => d.sms_opt_in !== false);
    }
    drivers = drivers.filter((d) => d.id !== opts.excludeDriverId && d.phone && d.access_token);

    const md = r.pickup_date ? r.pickup_date.slice(5).replace("-", "/") : "";
    let sent = 0;
    await Promise.all(
      drivers.map(async (d) => {
        const text =
          `[꽃페이 배차] ${opts.again ? "콜 다시 열림" : "새 콜"} · 운임 ${won(fare.total)}\n` +
          `${regionOf(r.address)} · ${r.place_name}\n` +
          `${eventLabel(r.event_type)} ${qtyLabel(r.quantity_range)} · ${md} ${r.pickup_time_slot}\n` +
          `배차 잡기 ▶ ${SITE}/driver/${d.access_token}`;
        if (await sendSms(d.phone, text).catch(() => false)) sent++;
      })
    );
    return sent;
  } catch (e) {
    console.error("[notifyDriversNewCall]", e);
    return 0;
  }
}

/** 기사가 고객과 시간 약속을 잡으면 고객에게 방문 예정 문자 */
export async function notifyCustomerAppointment(requestId: string, driverName: string, whenText: string): Promise<void> {
  try {
    if (!isSmsConfigured()) return;
    const svc = await createServiceRoleClient();
    const { data } = await svc.from("estimate_requests").select("customers(phone)").eq("id", requestId).maybeSingle();
    const c = data && (Array.isArray(data.customers) ? data.customers[0] : data.customers);
    if (!c?.phone) return;
    await sendSms(
      c.phone,
      `[KKOT PAY] ${driverName} 기사님이 ${whenText}에 화환 수거하러 방문합니다.\n진행상황: ${SITE}/status/lookup`
    );
  } catch (e) {
    console.error("[notifyCustomerAppointment]", e);
  }
}
