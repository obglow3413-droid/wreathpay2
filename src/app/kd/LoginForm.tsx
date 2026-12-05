"use client";

import { useState } from "react";
import Link from "next/link";
import AppMark from "./AppMark";

const fmtPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

export default function LoginForm() {
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/kd/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, pin }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setErr(json.error ?? "로그인하지 못했어요.");
    }
    window.location.reload();
  }

  return (
    <div className="flex min-h-dvh flex-col bg-foreground px-6 pt-16 pb-10 text-white">
      <AppMark light />
      <h1 className="mt-6 text-[28px] font-extrabold leading-tight">
        화환 수거 콜,
        <br />
        운임 보고 바로 잡으세요
      </h1>
      <p className="mt-3 text-[14px] text-white/60">꽃페이 화환 전용 호루 기사님 전용 앱이에요.</p>

      <form onSubmit={login} className="mt-10 space-y-3">
        <input
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(fmtPhone(e.target.value))}
          placeholder="휴대폰 번호"
          className="h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] text-white outline-none placeholder:text-white/40 focus:bg-white/15"
        />
        <input
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          placeholder="비밀번호 (숫자 4~6자리)"
          className="h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] tracking-widest text-white outline-none placeholder:tracking-normal placeholder:text-white/40 focus:bg-white/15"
        />
        {err && <p className="rounded-lg bg-red-500/15 px-4 py-2.5 text-[13.5px] text-red-200">{err}</p>}
        <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold disabled:opacity-60">
          {busy ? "로그인 중…" : "로그인"}
        </button>
      </form>

      <div className="mt-auto pt-10 text-center">
        <p className="text-[13px] text-white/50">처음이신가요?</p>
        <Link href="/kd/signup" className="mt-2 inline-flex h-12 items-center justify-center rounded-xl border border-white/25 px-6 text-[15px] font-bold">
          호루 기사 가입하기
        </Link>
        <p className="mt-4 text-[12px] text-white/40">비밀번호를 잊으셨으면 꽃페이 관제에 연락해 주세요.</p>
      </div>
    </div>
  );
}
