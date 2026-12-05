import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/adminAuth";
import { isSmsConfigured, sendSms } from "@/lib/notify";
import { isMailConfigured, sendAdminMail } from "@/lib/mailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** 설정 화면용: 알림 설정 상태(GET)와 테스트 발송(POST). 키 값은 절대 돌려주지 않는다. */
async function guard() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && (await isAdminUser(user.id));
}

function status() {
  return {
    sms: isSmsConfigured(),
    smsTo: Boolean(process.env.ADMIN_NOTIFY_PHONE),
    mail: isMailConfigured(),
  };
}

export async function GET() {
  if (!(await guard())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(status());
}

export async function POST() {
  if (!(await guard())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const s = status();
  const result: { sms: string; mail: string } = { sms: "미설정", mail: "미설정" };
  if (s.sms && s.smsTo) {
    const phones = process.env.ADMIN_NOTIFY_PHONE!.split(",").map((x) => x.trim()).filter(Boolean);
    try {
      const oks = await Promise.all(phones.map((p) => sendSms(p, "[KKOT PAY] 알림 테스트 문자입니다. 새 접수가 들어오면 이렇게 알려드려요.")));
      result.sms = oks.every(Boolean) ? "발송됨" : "실패(솔라피 잔액·발신번호·키 확인)";
    } catch {
      result.sms = "실패(연결 오류)";
    }
  }
  if (s.mail) {
    try {
      await sendAdminMail("[KKOT PAY] 알림 테스트 메일", [{ label: "내용", value: "새 접수가 들어오면 이렇게 메일로 알려드려요." }], "https://kkotpay.kr/admin");
      result.mail = "발송됨";
    } catch (e) {
      const m = String((e as Error)?.message ?? "");
      result.mail = /auth|535|Invalid login/i.test(m) ? "실패(네이버 앱 비밀번호·SMTP 사용 설정 확인)" : "실패(연결 오류)";
    }
  }
  return NextResponse.json({ ...s, result });
}
