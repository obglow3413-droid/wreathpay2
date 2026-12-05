import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { BANKS, encryptAccount, isAccountStorageConfigured } from "@/lib/payoutAccount";
import { digits, driverFromToken, tokenFromRequest } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/** 기사: 운임 지급 계좌 등록·변경, 새 콜 문자 수신 켜기/끄기 */
export async function POST(req: Request) {
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { bank?: string; holder?: string; account?: string; smsOptIn?: boolean };
  const svc = await createServiceRoleClient();
  const d = await driverFromToken(svc, tokenFromRequest(req));
  if (!d) return NextResponse.json({ error: "다시 로그인해 주세요." }, { status: 401 });

  const patch: Record<string, unknown> = {};
  if (typeof body.smsOptIn === "boolean") patch.sms_opt_in = body.smsOptIn;
  if (body.bank !== undefined) {
    const account = digits(body.account ?? "");
    const holder = String(body.holder ?? "").trim().slice(0, 30);
    if (!(BANKS as readonly string[]).includes(String(body.bank)) || !holder || account.length < 8) {
      return NextResponse.json({ error: "은행·예금주·계좌번호를 확인해 주세요." }, { status: 400 });
    }
    if (!isAccountStorageConfigured()) return NextResponse.json({ error: "계좌 등록 준비 중이에요." }, { status: 503 });
    Object.assign(patch, { bank_name: body.bank, account_holder: holder, account_enc: encryptAccount(account) });
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "변경할 내용이 없어요." }, { status: 400 });
  const { error } = await svc.from("drivers").update(patch).eq("id", d.id);
  if (error) return NextResponse.json({ error: "저장하지 못했어요." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
