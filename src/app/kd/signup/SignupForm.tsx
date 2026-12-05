"use client";

import { useState } from "react";
import Link from "next/link";
import { compressImage } from "@/lib/compressImage";
import AppMark from "../AppMark";

const fmtPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

const REGIONS = ["서울 전역", "서울 강북", "서울 강남", "경기 북부", "경기 남부", "인천", "서울·경기·인천 전체"];

/** 기사 가입 신청 — 꽃페이는 화환 전용 호루 차량만 배차한다. 관제 승인 후 콜 수신. */
export default function SignupForm({ banks }: { banks: string[] }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [region, setRegion] = useState("");
  const [horu, setHoru] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [bank, setBank] = useState("");
  const [holder, setHolder] = useState("");
  const [account, setAccount] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (name.trim().length < 2) return setErr("이름을 입력해 주세요.");
    if (phone.replace(/\D/g, "").length < 10) return setErr("휴대폰 번호를 확인해 주세요.");
    if (!/^\d{4,6}$/.test(pin)) return setErr("비밀번호는 숫자 4~6자리로 정해주세요.");
    if (pin !== pin2) return setErr("비밀번호 확인이 맞지 않아요.");
    if (vehicleNumber.trim().length < 4) return setErr("차량번호를 입력해 주세요.");
    if (!horu) return setErr("화환 전용 호루 차량인지 확인해 주세요.");
    if (!photo) return setErr("호루가 보이게 찍은 차량 사진을 올려주세요.");
    if (!agree) return setErr("개인정보 수집·이용에 동의해 주세요.");
    setBusy(true);
    const fd = new FormData();
    Object.entries({ name, phone, pin, vehicleNumber, region, bank, holder, account, horu: horu ? "1" : "" }).forEach(([k, v]) => fd.append(k, v));
    fd.append("photo", photo);
    const res = await fetch("/api/kd/signup", { method: "POST", body: fd });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setErr(json.error ?? "가입 신청을 하지 못했어요.");
    }
    window.location.assign(new URL("/kd", window.location.href).toString());
  }

  const input = "h-12 w-full rounded-xl border border-border bg-white px-4 text-[15.5px] outline-none focus:border-foreground";
  const label = "block text-[13px] font-semibold";
  return (
    <div className="mx-auto max-w-lg px-5 pt-8 pb-16">
      <div className="flex items-center justify-between">
        <AppMark />
        <Link href="/kd" className="text-[13px] font-semibold text-muted underline">
          로그인
        </Link>
      </div>
      <h1 className="mt-5 text-[24px] font-extrabold">호루 기사 가입</h1>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">
        꽃페이는 <b className="text-foreground">화환 전용 호루 차량</b>만 배차해요. 신청하시면 관제에서 차량을 확인하고 승인해 드려요. 승인되면 문자로 알려드리고, 그때부터 새 콜을 받을 수 있어요.
      </p>

      <form onSubmit={submit} className="mt-6 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <label className={label}>
            이름
            <input className={`${input} mt-1.5`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
          <label className={label}>
            휴대폰
            <input className={`${input} mt-1.5`} inputMode="tel" value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} autoComplete="tel" />
          </label>
          <label className={label}>
            비밀번호 (숫자 4~6)
            <input className={`${input} mt-1.5 tracking-widest`} type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoComplete="new-password" />
          </label>
          <label className={label}>
            비밀번호 확인
            <input className={`${input} mt-1.5 tracking-widest`} type="password" inputMode="numeric" maxLength={6} value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} autoComplete="new-password" />
          </label>
        </div>

        <div className="rounded-2xl border-2 border-brass/40 bg-white p-4">
          <p className="text-[14px] font-bold">🚚 차량 (화환 전용 호루)</p>
          <label className={`${label} mt-3`}>
            차량번호
            <input className={`${input} mt-1.5`} value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="예: 12가 3456" />
          </label>
          <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl border border-dashed border-border bg-surface text-[14px] font-semibold" style={{ minHeight: 120 }}>
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="차량 사진" className="max-h-56 w-full object-cover" />
            ) : (
              <span className="py-8 text-center">
                📷 호루가 보이게 차량 사진 찍기
                <span className="mt-1 block text-[12px] font-normal text-muted">차량번호판과 호루(덮개)가 함께 보이면 승인이 빨라요</span>
              </span>
            )}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const c = await compressImage(f);
                setPhoto(c);
                setPreview(URL.createObjectURL(c));
              }}
            />
          </label>
          <label className="mt-3 flex items-start gap-2.5 text-[13.5px]">
            <input type="checkbox" checked={horu} onChange={(e) => setHoru(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--brass)]" />
            <span>
              <b>화환 전용 호루 차량</b>이에요. (다마스·라보·일반 화물차·승용차는 배차하지 않아요)
            </span>
          </label>
        </div>

        <div>
          <p className={label}>주 활동 지역</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {REGIONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegion(r)}
                className={`rounded-full px-3.5 py-2 text-[13px] font-semibold ${region === r ? "bg-foreground text-white" : "bg-white ring-1 ring-border"}`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-white p-4 ring-1 ring-border">
          <p className="text-[14px] font-bold">💰 운임 받을 계좌 <span className="text-[12px] font-normal text-muted">(나중에 앱에서 등록해도 돼요)</span></p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <select className={input} value={bank} onChange={(e) => setBank(e.target.value)}>
              <option value="">은행 선택</option>
              {banks.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
            <input className={input} value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="예금주" />
            <input className={`${input} col-span-2`} inputMode="numeric" value={account} onChange={(e) => setAccount(e.target.value.replace(/[^\d-]/g, ""))} placeholder="계좌번호" />
          </div>
          <p className="mt-2 text-[11.5px] text-muted">계좌번호는 암호화해서 보관하고, 운임 지급에만 써요.</p>
        </div>

        <label className="flex items-start gap-2.5 text-[13px] text-muted">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--brass)]" />
          <span>배차·정산을 위한 개인정보(이름·연락처·차량정보·계좌) 수집·이용에 동의합니다.</span>
        </label>

        {err && <p className="rounded-lg bg-red-50 px-4 py-3 text-[13.5px] text-red-600">{err}</p>}
        <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold text-white disabled:opacity-60">
          {busy ? "신청 중…" : "가입 신청하기"}
        </button>
      </form>
    </div>
  );
}
