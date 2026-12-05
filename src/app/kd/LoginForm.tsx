"use client";

import { useState } from "react";
import AppMark from "./AppMark";

const fmtPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

/**
 * 기사 앱 첫 화면(접속 전). 기사 등록은 꽃페이 관제에서 하고, 기사님은 문자로 받은 전용 링크로 바로 들어온다.
 * 링크를 잃어버렸으면 번호를 넣어 다시 받는다(비밀번호 없음).
 */
export default function LoginForm({ linkError = false }: { linkError?: boolean }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(linkError ? "링크가 만료됐거나 사용할 수 없어요. 아래에서 새 링크를 받아주세요." : null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await fetch("/api/kd/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `📩 ${json.message ?? "문자를 보냈어요."} 문자의 링크를 누르면 바로 들어와요.` : (json.error ?? "보내지 못했어요."));
  }

  return (
    <div className="flex min-h-dvh flex-col bg-foreground px-6 pt-16 pb-10 text-white">
      <AppMark light />
      <h1 className="mt-6 text-[28px] font-extrabold leading-tight">
        화환 수거 콜,
        <br />
        운임 보고 바로 잡으세요
      </h1>
      <p className="mt-3 text-[14px] leading-relaxed text-white/60">
        꽃페이 화환 전용 호루 기사님 전용 앱이에요.
        <br />
        관제에서 등록해 드린 뒤 <b className="text-white">문자로 받은 링크</b>를 누르면 바로 들어와요.
      </p>

      <form onSubmit={send} className="mt-10 space-y-3">
        <p className="text-[13px] font-semibold text-white/70">링크를 잃어버리셨나요?</p>
        <input
          inputMode="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(fmtPhone(e.target.value))}
          placeholder="등록한 휴대폰 번호"
          className="h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] text-white outline-none placeholder:text-white/40 focus:bg-white/15"
        />
        {msg && <p className="rounded-lg bg-white/10 px-4 py-2.5 text-[13.5px] leading-relaxed text-white/85">{msg}</p>}
        <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold disabled:opacity-60">
          {busy ? "보내는 중…" : "접속 링크 문자로 받기"}
        </button>
      </form>

      <p className="mt-auto pt-10 text-center text-[12.5px] leading-relaxed text-white/45">
        아직 등록 전이면 꽃페이 관제에 연락해 주세요.
        <br />
        (화환 전용 호루 차량만 등록 가능)
      </p>
    </div>
  );
}
