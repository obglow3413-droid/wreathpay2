/**
 * 관리자 접수 취소 — 데이터는 지우지 않고 상태만 'cancelled'로 바꾼다.
 * 취소 사유·메모·취소 전 상태는 admin_audit_log(action "request.cancel")의 detail 에 남겨
 * 스키마 변경 없이 '취소 되돌리기'와 사유 표시에 쓴다. 고객 문자·알림은 보내지 않는다.
 */
export const CANCEL_REASONS = [
  "수량 적음(정리)",
  "고객 요청 취소",
  "중복 접수",
  "연락 두절",
  "서비스 지역 밖",
  "테스트·잘못된 접수",
  "기타",
] as const;

export type CancelReason = (typeof CANCEL_REASONS)[number];

export interface CancelInfo {
  reason: string | null;
  memo: string | null;
  prevStatus: string | null;
  at: string | null;
}

export const CANCEL_ACTION = "request.cancel";
export const RESTORE_ACTION = "request.cancel_restore";
