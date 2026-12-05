import crypto from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { sendAdminMail } from "@/lib/mailer";

/**
 * 문자 발송. 알리고 또는 솔라피 중 설정된 쪽으로 보낸다(둘 다 없으면 보내지 않음 = 저장만, 발송은 키 설정 후).
 *   알리고(우선): ALIGO_API_KEY / ALIGO_USER_ID / ALIGO_SENDER(사이트에 사전 등록된 발신번호)
 *   솔라피:       SOLAPI_API_KEY / SOLAPI_API_SECRET / SOLAPI_SENDER
 */
function isAligoConfigured(): boolean {
  return Boolean(process.env.ALIGO_API_KEY && process.env.ALIGO_USER_ID && process.env.ALIGO_SENDER);
}
function isSolapiConfigured(): boolean {
  return Boolean(process.env.SOLAPI_API_KEY && process.env.SOLAPI_API_SECRET && process.env.SOLAPI_SENDER);
}
export function isSmsConfigured(): boolean {
  return isAligoConfigured() || isSolapiConfigured();
}
export function smsProvider(): "aligo" | "solapi" | null {
  return isAligoConfigured() ? "aligo" : isSolapiConfigured() ? "solapi" : null;
}

/** 통신사 문자(EUC-KR)에서 깨지는 이모지·특수기호를 지운다 */
function smsSafe(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/[ \t]+\n/g, "\n")
    .trim();
}
/** EUC-KR 기준 바이트(한글 2, 그 외 1) */
function smsBytes(text: string): number {
  let n = 0;
  for (const ch of text) n += ch.charCodeAt(0) > 127 ? 2 : 1;
  return n;
}

async function sendAligo(to: string, text: string): Promise<boolean> {
  const msg = smsSafe(text);
  const long = smsBytes(msg) > 90;
  const body = new URLSearchParams({
    key: process.env.ALIGO_API_KEY!,
    user_id: process.env.ALIGO_USER_ID!,
    sender: process.env.ALIGO_SENDER!.replace(/\D/g, ""),
    receiver: to.replace(/\D/g, ""),
    msg,
    msg_type: long ? "LMS" : "SMS",
    ...(long ? { title: "[KKOT PAY]" } : {}),
  });
  const res = await fetch("https://apis.aligo.in/send/", { method: "POST", body, signal: AbortSignal.timeout(8000) });
  const json = (await res.json().catch(() => ({}))) as { result_code?: number | string; message?: string };
  const ok = res.ok && Number(json.result_code) > 0;
  if (!ok) console.error("[notify] aligo", res.status, json.result_code, json.message);
  return ok;
}

const SITE = "https://kkotpay.kr";

function message(status: string, requestNo: string, pickupDate: string | null): string | null {
  void requestNo;
  const link = `${SITE}/status/lookup`;
  switch (status) {
    case "estimated":
      return `[KKOT PAY] 예상 페이백이 산정됐어요.\n진행상황: ${link}`;
    case "dispatched":
      return `[KKOT PAY] 꽃페이 전담기사님이 배정됐어요${pickupDate ? ` (수거일 ${pickupDate})` : ""}.\n${link}`;
    case "collecting":
      return `[KKOT PAY] 꽃페이 전담기사님이 지정하신 날짜에 이동 중입니다.\n실시간 진행상황: ${link}`;
    case "collected":
      return `[KKOT PAY] 화환 수거가 완료됐어요. 곧 정산해 드릴게요.\n${link}`;
    case "settled":
      return `[KKOT PAY] 페이백 정산이 완료됐어요. 이용해 주셔서 감사합니다.`;
    default:
      return null;
  }
}

export async function sendSms(to: string, text: string): Promise<boolean> {
  if (isAligoConfigured()) return sendAligo(to, text);
  const date = new Date().toISOString();
  const salt = crypto.randomBytes(16).toString("hex");
  const signature = crypto.createHmac("sha256", process.env.SOLAPI_API_SECRET!).update(date + salt).digest("hex");
  const res = await fetch("https://api.solapi.com/messages/v4/send", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      Authorization: `HMAC-SHA256 apiKey=${process.env.SOLAPI_API_KEY}, date=${date}, salt=${salt}, signature=${signature}`,
    },
    body: JSON.stringify({ message: { to: to.replace(/\D/g, ""), from: process.env.SOLAPI_SENDER!.replace(/\D/g, ""), text: smsSafe(text) } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) console.error("[notify] solapi", res.status, (await res.text()).slice(0, 200));
  return res.ok;
}

/** 관리자가 상태를 바꿨을 때 호출. 알림을 신청했고 아직 같은 상태로 보낸 적이 없을 때만 1회 발송. 실패해도 예외를 던지지 않는다. */
export async function notifyStatusChange(requestId: string, status: string): Promise<void> {
  try {
    if (!isSmsConfigured()) return;
    const supabase = await createServiceRoleClient();
    const { data } = await supabase
      .from("estimate_requests")
      .select("request_no, pickup_date, notify_opt_in, notified_status, customers(phone)")
      .eq("id", requestId)
      .maybeSingle();
    if (!data || !data.notify_opt_in || data.notified_status === status) return;
    const text = message(status, data.request_no, data.pickup_date);
    const customer = Array.isArray(data.customers) ? data.customers[0] : data.customers;
    if (!text || !customer?.phone) return;
    if (await sendSms(customer.phone, text)) {
      await supabase.from("estimate_requests").update({ notified_status: status }).eq("id", requestId);
    }
  } catch (e) {
    console.error("[notify]", e);
  }
}

/**
 * 관리자 알림: 문자(Solapi 설정 + ADMIN_NOTIFY_PHONE, 쉼표로 여러 번호) + 메일(NOTIFY_SMTP_* 설정 시).
 * 설정이 없는 채널은 조용히 건너뛰고, 실패해도 예외를 던지지 않는다(접수 처리는 계속).
 */
export async function notifyAdmin(
  text: string,
  mail?: { subject: string; rows: { label: string; value: string }[]; link?: string }
): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  const phones = (process.env.ADMIN_NOTIFY_PHONE || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (phones.length && isSmsConfigured()) {
    for (const to of phones) jobs.push(sendSms(to, text).catch((e) => console.error("[notifyAdmin sms]", e)));
  }
  jobs.push(
    sendAdminMail(mail?.subject ?? text.replace(/^\[KKOT PAY\]\s*/, "[KKOT PAY] "), mail?.rows ?? [{ label: "내용", value: text }], mail?.link).catch(
      (e) => console.error("[notifyAdmin mail]", e)
    )
  );
  await Promise.all(jobs);
}
