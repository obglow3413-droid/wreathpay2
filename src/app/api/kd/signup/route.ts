import { NextResponse } from "next/server";
import { clientIp, rateLimitedShared } from "@/lib/rateLimit";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { notifyAdmin } from "@/lib/notify";
import { RIBBON_PHOTO_BUCKET } from "@/lib/ribbon";
import { BANKS, encryptAccount, isAccountStorageConfigured } from "@/lib/payoutAccount";
import { PIN_RE, cookieHeader, digits, findDriverByPhone, hashPin } from "@/lib/driverSession";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * 기사 가입 신청(화환 전용 호루 차량만). 관제 승인 전까지는 콜을 받을 수 없다.
 * 필수: 이름·전화·비밀번호·차량번호·호루 차량 사진·호루 확인 체크
 */
export async function POST(req: Request) {
  if (!isServiceRoleConfigured()) return NextResponse.json({ error: "준비 중이에요." }, { status: 503 });
  if (await rateLimitedShared(`kdsignup:${clientIp(req)}`, 5, 3600)) return NextResponse.json({ error: "잠시 후 다시 시도해주세요." }, { status: 429 });
  const fd = await req.formData().catch(() => null);
  if (!fd) return NextResponse.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const name = String(fd.get("name") ?? "").trim().slice(0, 30);
  const phone = digits(String(fd.get("phone") ?? ""));
  const pin = String(fd.get("pin") ?? "");
  const vehicleNumber = String(fd.get("vehicleNumber") ?? "").trim().slice(0, 20);
  const region = String(fd.get("region") ?? "").trim().slice(0, 50);
  const horu = fd.get("horu") === "1";
  const photo = fd.get("photo");
  const bank = String(fd.get("bank") ?? "").trim();
  const holder = String(fd.get("holder") ?? "").trim().slice(0, 30);
  const account = digits(String(fd.get("account") ?? ""));

  if (name.length < 2) return NextResponse.json({ error: "이름을 입력해 주세요." }, { status: 400 });
  if (!/^01\d{8,9}$/.test(phone)) return NextResponse.json({ error: "휴대폰 번호를 확인해 주세요." }, { status: 400 });
  if (!PIN_RE.test(pin)) return NextResponse.json({ error: "비밀번호는 숫자 4~6자리예요." }, { status: 400 });
  if (vehicleNumber.length < 4) return NextResponse.json({ error: "차량번호를 입력해 주세요." }, { status: 400 });
  if (!horu) return NextResponse.json({ error: "꽃페이는 화환 전용 호루 차량만 배차해요." }, { status: 400 });
  if (!(photo instanceof File) || !photo.type.startsWith("image/") || photo.size > 6 * 1024 * 1024) {
    return NextResponse.json({ error: "호루가 보이게 찍은 차량 사진을 올려주세요." }, { status: 400 });
  }
  if (bank && !(BANKS as readonly string[]).includes(bank)) return NextResponse.json({ error: "은행을 다시 선택해 주세요." }, { status: 400 });
  const withAccount = Boolean(bank && holder && account.length >= 8 && isAccountStorageConfigured());

  try {
    const svc = await createServiceRoleClient();
    const existing = (await findDriverByPhone(svc, phone)).filter((d) => d.status !== "rejected");
    if (existing.length) return NextResponse.json({ error: "이미 가입된 번호예요. 로그인해 주세요." }, { status: 409 });

    const { data: created, error } = await svc
      .from("drivers")
      .insert({
        name,
        phone,
        vehicle_number: vehicleNumber,
        vehicle_type: "호루",
        region: region || null,
        pin_hash: hashPin(pin),
        status: "pending",
        is_active: false,
        ...(withAccount ? { bank_name: bank, account_holder: holder, account_enc: encryptAccount(account) } : {}),
      })
      .select("id, access_token")
      .single();
    if (error || !created) throw error;

    const path = `drivers/${created.id}/vehicle-${Date.now()}.jpg`;
    const up = await svc.storage.from(RIBBON_PHOTO_BUCKET).upload(path, Buffer.from(await photo.arrayBuffer()), { contentType: photo.type });
    if (!up.error) await svc.from("drivers").update({ vehicle_photo_path: path }).eq("id", created.id);

    await notifyAdmin(`[꽃페이 관제] 기사 가입 신청 · ${name} ${phone} · 호루 ${vehicleNumber}${region ? ` · ${region}` : ""} → 승인 필요`, {
      subject: `[KKOT PAY] 기사 가입 신청 · ${name}`,
      rows: [
        { label: "이름", value: name },
        { label: "전화", value: phone },
        { label: "차량", value: `호루 ${vehicleNumber}` },
        { label: "지역", value: region || "-" },
      ],
      link: "https://kkotpay.kr/admin/dispatch",
    });

    const res = NextResponse.json({ ok: true });
    res.headers.append("Set-Cookie", cookieHeader(created.access_token));
    return res;
  } catch (e) {
    console.error("[kd signup]", e);
    return NextResponse.json({ error: "가입 신청을 저장하지 못했어요." }, { status: 500 });
  }
}
