import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * 꽃페이 기사 앱 접속: 관제가 기사를 등록하면 전용 링크(/kd/go/토큰)가 문자로 간다.
 * 링크를 누르면 기사 고유 토큰(drivers.access_token)을 httpOnly 쿠키로 두고 바로 대시보드로 들어간다(비밀번호 없음).
 */
export const DRIVER_COOKIE = "kd_s";
export const DRIVER_COOKIE_MAX_AGE = 60 * 60 * 24 * 180; // 180일

/** 기사 앱 주소. 전용 도메인(driver.kkotpay.kr)이 연결되면 환경변수 DRIVER_APP_URL 로 바꾼다. */
export const DRIVER_APP_URL = (process.env.DRIVER_APP_URL || "https://kkotpay.kr/kd").replace(/\/$/, "");

export const digits = (s: string) => s.replace(/\D/g, "");

export function cookieHeader(token: string | null): string {
  const base = `${DRIVER_COOKIE}=${token ?? ""}; Path=/; HttpOnly; Secure; SameSite=Lax`;
  return token ? `${base}; Max-Age=${DRIVER_COOKIE_MAX_AGE}` : `${base}; Max-Age=0`;
}

/** 요청의 기사 토큰: 쿠키 우선, 없으면 본문 token(예전 링크 호환) */
export function tokenFromRequest(req: Request, bodyToken?: unknown): string | null {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${DRIVER_COOKIE}=([^;]+)`));
  const t = m?.[1] ?? (typeof bodyToken === "string" ? bodyToken : null);
  return t && /^[a-zA-Z0-9]{16,64}$/.test(t) ? t : null;
}

export interface DriverRow {
  id: string;
  name: string;
  phone: string;
  status: string;
  is_active: boolean;
  vehicle_number: string | null;
  region: string | null;
  bank_name: string | null;
  account_holder: string | null;
  account_enc: string | null;
}

const COLS = "id, name, phone, status, is_active, vehicle_number, region, bank_name, account_holder, account_enc";

/** 토큰으로 기사 조회(상태 무관). 승인 여부는 호출하는 쪽에서 본다. */
export async function driverFromToken(svc: SupabaseClient, token: string | null): Promise<DriverRow | null> {
  if (!token) return null;
  const { data } = await svc.from("drivers").select(COLS).eq("access_token", token).maybeSingle();
  return (data as DriverRow | null) ?? null;
}

export const isApproved = (d: DriverRow | null) => Boolean(d && d.is_active && d.status === "approved");

/** 승인된 기사만(배차·수거 처리용) */
export async function approvedDriver(svc: SupabaseClient, req: Request, bodyToken?: unknown): Promise<DriverRow | null> {
  const d = await driverFromToken(svc, tokenFromRequest(req, bodyToken));
  return isApproved(d) ? d : null;
}

export async function findDriverByPhone(svc: SupabaseClient, phone: string) {
  const p = digits(phone);
  const { data } = await svc
    .from("drivers")
    .select("id, name, phone, status, is_active, access_token, created_at")
    .order("created_at", { ascending: false })
    .limit(500);
  return (data ?? []).filter((d) => digits(d.phone) === p);
}
