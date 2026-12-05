import { createServiceRoleClient } from "@/lib/supabase/server";
import { isSmsConfigured, sendSms } from "@/lib/notify";
import { EVENT_TYPE_LABEL, QUANTITY_RANGE_LABEL, type EventType, type QuantityRange } from "@/lib/types";
import { DRIVER_APP_URL } from "@/lib/driverSession";

/**
 * 기사 배차(콜) 시스템 — 대리운전 방식 + 중앙관제 승인.
 * 새 접수 → 승인된 기사 전원에게 문자 → 기사 앱 '콜' 목록 → 먼저 '배차 요청'한 기사 1명 → 관제 승인 → 확정.
 * 기사 운임 = 퀵서비스 기준요금(화환 전용 호루 × 거리) + 꽃페이 추가금(기본 3만원). 배차 요청 순간 고정.
 */

export const SITE = "https://kkotpay.kr";

/** 아직 기사가 안 잡은 접수가 '콜'로 뜨는 상태 */
export const POOL_STATUSES = ["received", "estimating", "estimated", "customer_approved", "dispatch_pending"];
/** 기사가 잡은 뒤 진행 중인 상태 */
export const ACTIVE_STATUSES = ["received", "estimating", "estimated", "customer_approved", "dispatch_pending", "dispatched", "collecting"];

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
      { address: r.address, lat: r.address_lat, lng: r.address_lng },
      (po as { fare_override?: number | null } | null)?.fare_override
    );

    const { data: list } = await svc
      .from("drivers")
      .select("id, phone, sms_opt_in")
      .eq("is_active", true)
      .eq("status", "approved");
    const drivers = (list ?? []).filter((d) => d.sms_opt_in !== false && d.id !== opts.excludeDriverId && d.phone);

    const md = r.pickup_date ? r.pickup_date.slice(5).replace("-", "/") : "";
    let sent = 0;
    await Promise.all(
      drivers.map(async (d) => {
        const text =
          `[꽃페이 배차] ${opts.again ? "콜 다시 열림" : "새 콜"} · 운임 ${won(fare.total)}\n` +
          `${regionOf(r.address)} · ${r.place_name}\n` +
          `${eventLabel(r.event_type)} ${qtyLabel(r.quantity_range)} · ${md} ${r.pickup_time_slot}\n` +
          `꽃페이 기사앱 ▶ ${DRIVER_APP_URL}`;
        if (await sendSms(d.phone, text).catch(() => false)) sent++;
      })
    );
    return sent;
  } catch (e) {
    console.error("[notifyDriversNewCall]", e);
    return 0;
  }
}

/** 기사에게 개별 문자(배차 승인·취소·지급 등). 실패해도 예외 없음. */
export async function smsDriver(phone: string | null | undefined, text: string): Promise<void> {
  try {
    if (phone && isSmsConfigured()) await sendSms(phone, `[꽃페이 기사] ${text}\n${DRIVER_APP_URL}`);
  } catch (e) {
    console.error("[smsDriver]", e);
  }
}

/** 기사 전용 접속 링크 문자(누르면 바로 대시보드). 관제 등록·재발송·'링크 다시 받기'에서 쓴다. */
export async function sendDriverLink(d: { name: string; phone: string; access_token: string }): Promise<boolean> {
  try {
    if (!isSmsConfigured() || !d.phone || !d.access_token) return false;
    return await sendSms(
      d.phone,
      `[꽃페이 기사] ${d.name} 기사님, 꽃페이 배차 앱이에요.\n아래 링크를 누르면 바로 접속돼요. 열린 화면에서 '홈 화면에 추가'해 두시면 다음부터 아이콘으로 바로 들어와요.\n(본인 전용 링크라 다른 분께 공유하지 마세요)\n${driverLinkUrl(d.access_token)}`
    );
  } catch (e) {
    console.error("[sendDriverLink]", e);
    return false;
  }
}

export function driverLinkUrl(token: string) {
  return `${DRIVER_APP_URL}/go/${token}`;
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
