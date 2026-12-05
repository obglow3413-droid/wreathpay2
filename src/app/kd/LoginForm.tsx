"use client";

import { useState } from "react";
import AppMark from "./AppMark";

const fmtPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

/**
 * 기사 앱 첫 화면. 관제에 등록된 기사님은 휴대폰 번호 + 차량번호 뒤 4자리로 바로 들어온다(문자·비밀번호 없음).
 * 관제가 보내준 전용 링크(/kd/go/…)로 들어와도 된다.
 */
export default function LoginForm({ linkError = false }: { linkError?: boolean }) {
  const [phone, setPhone] = useState("");
  const [plate, setPlate] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(linkError ? "링크를 사용할 수 없어요. 아래에 번호를 넣고 들어와 주세요." : null);

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/kd/enter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, plate }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBusy(false);
      return setMsg(json.error ?? "들어가지 못했어요.");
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
      <p className="mt-3 text-[14px] leading-relaxed text-white/60">꽃페이 화환 전용 호루 기사님 전용 앱이에요.</p>

      <form onSubmit={enter} className="mt-10 space-y-3">
        <input
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(fmtPhone(e.target.value))}
          placeholder="등록한 휴대폰 번호"
          className="h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] text-white outline-none placeholder:text-white/40 focus:bg-white/15"
        />
        <input
          inputMode="numeric"
          maxLength={4}
          value={plate}
          onChange={(e) => setPlate(e.target.value.replace(/\D/g, "").slice(0, 4))}
          placeholder="차량번호 뒤 4자리 (예: 3456)"
          className="h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] tracking-widest text-white outline-none placeholder:tracking-normal placeholder:text-white/40 focus:bg-white/15"
        />
        {msg && <p className="rounded-lg bg-white/10 px-4 py-2.5 text-[13.5px] leading-relaxed text-white/85">{msg}</p>}
        <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold disabled:opacity-60">
          {busy ? "들어가는 중…" : "들어가기"}
        </button>
        <p className="text-center text-[12px] text-white/45">한 번 들어오면 이 휴대폰에서는 계속 로그인돼 있어요.</p>
      </form>

      <p className="mt-auto pt-10 text-center text-[12.5px] leading-relaxed text-white/45">
        아직 등록 전이면 꽃페이 관제에 연락해 주세요.
        <br />
        (화환 전용 호루 차량만 등록 가능)
      </p>
    </div>
  );
}
