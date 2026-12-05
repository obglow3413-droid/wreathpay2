import nodemailer from "nodemailer";

/**
 * 관리자 메일 알림(네이버 메일 SMTP). 환경변수가 없으면 아무것도 보내지 않는다.
 *   NOTIFY_SMTP_USER  보내는 네이버 메일 주소 (예: obglow@naver.com)
 *   NOTIFY_SMTP_PASS  네이버 '애플리케이션 비밀번호'(로그인 비밀번호 아님)
 *   NOTIFY_EMAIL_TO   받는 주소, 쉼표로 여러 개 (없으면 obglow@naver.com, info@loouk.kr)
 *   NOTIFY_SMTP_HOST / NOTIFY_SMTP_PORT  기본 smtp.naver.com / 465
 */
const DEFAULT_TO = "obglow@naver.com,info@loouk.kr";

export function isMailConfigured(): boolean {
  return Boolean(process.env.NOTIFY_SMTP_USER && process.env.NOTIFY_SMTP_PASS);
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export async function sendAdminMail(subject: string, rows: { label: string; value: string }[], link?: string): Promise<boolean> {
  if (!isMailConfigured()) return false;
  const user = process.env.NOTIFY_SMTP_USER!;
  const port = Number(process.env.NOTIFY_SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.NOTIFY_SMTP_HOST || "smtp.naver.com",
    port,
    secure: port === 465,
    auth: { user, pass: process.env.NOTIFY_SMTP_PASS! },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  const text = [...rows.map((r) => `${r.label}: ${r.value}`), link ? `\n바로 보기: ${link}` : ""].join("\n");
  const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;max-width:520px">
<h2 style="font-size:18px;margin:0 0 12px">${esc(subject)}</h2>
<table style="border-collapse:collapse;width:100%;font-size:14px">${rows
    .map(
      (r) =>
        `<tr><td style="padding:8px 10px;border-bottom:1px solid #eee;color:#777;white-space:nowrap;vertical-align:top">${esc(r.label)}</td><td style="padding:8px 10px;border-bottom:1px solid #eee">${esc(r.value)}</td></tr>`
    )
    .join("")}</table>${
    link
      ? `<p style="margin:18px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#FF6A1A;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:600">관리자에서 바로 보기</a></p>`
      : ""
  }</div>`;
  await transport.sendMail({
    from: `"KKOT PAY 알림" <${user}>`,
    to: (process.env.NOTIFY_EMAIL_TO || DEFAULT_TO).split(",").map((s) => s.trim()).filter(Boolean),
    subject,
    text,
    html,
  });
  return true;
}
