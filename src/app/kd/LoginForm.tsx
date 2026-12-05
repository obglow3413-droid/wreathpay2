"use client";

import { useState } from "react";
import AppMark from "./AppMark";

const fmtPhone = (v: string) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length < 4 ? d : d.length < 8 ? `${d.slice(0, 3)}-${d.slice(3)}` : `${d.slice(0, 3)}-${d.slice(3, d.length - 4)}-${d.slice(-4)}`;
};

/**
 * 기사 앱 첫 화면. 휴대폰 번호 + 차량번호 뒤 4자리로 들어온다.
 * 처음 보는 번호면 이름·차량번호를 받아 '접속 승인 요청' → 관제가 승인하면 자동으로 대시보드가 열린다.
 */
export default function LoginForm({ linkError = false }: { linkError?: boolean }) {
  const [phone, setPhone] = useState("");
  const [plate, setPlate] = useState("");
  const [step, setStep] = useState<"enter" | "request">("enter");
  const [name, setName] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [horu, setHoru] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(linkError ? "링크를 사용할 수 없어요. 아래에 번호를 넣고 들어와 주세요." : null);

  async function post(path: string, body: Record<string, unknown>) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { res, json: await res.json().catch(() => ({})) };
  }

  async function enter(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { res, json } = await post("/api/kd/enter", { phone, plate });
    if (res.ok) return window.location.reload();
    setBusy(false);
    if (json.needsRequest) {
      setStep("request");
      setMsg(null);
      return;
    }
    setMsg(json.error ?? "들어가지 못했어요.");
  }

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const { res, json } = await post("/api/kd/request", { name, phone, vehicleNumber: vehicle, horu });
    if (res.ok) return window.location.reload();
    setBusy(false);
    setMsg(json.error ?? "요청하지 못했어요.");
  }

  const input = "h-14 w-full rounded-xl bg-white/10 px-4 text-[17px] text-white outline-none placeholder:text-white/40 focus:bg-white/15";
  return (
    <div className="flex min-h-dvh flex-col bg-foreground px-6 pt-16 pb-10 text-white">
      <AppMark light />
      <h1 className="mt-6 text-[28px] font-extrabold leading-tight">
        화환 수거 콜,
        <br />
        운임 보고 바로 잡으세요
      </h1>
      <p className="mt-3 text-[14px] leading-relaxed text-white/60">꽃페이 화환 전용 호루 기사님 전용 앱이에요.</p>

      {step === "enter" ? (
        <form onSubmit={enter} className="mt-10 space-y-3">
          <input inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} placeholder="휴대폰 번호" className={input} />
          <input
            inputMode="numeric"
            maxLength={4}
            value={plate}
            onChange={(e) => setPlate(e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder="차량번호 뒤 4자리 (예: 3456)"
            className={`${input} tracking-widest placeholder:tracking-normal`}
          />
          {msg && <p className="rounded-lg bg-white/10 px-4 py-2.5 text-[13.5px] leading-relaxed text-white/85">{msg}</p>}
          <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold disabled:opacity-60">
            {busy ? "확인 중…" : "들어가기"}
          </button>
          <p className="text-center text-[12px] text-white/45">처음이면 다음 화면에서 접속 승인을 요청해요. 한 번 들어오면 계속 로그인돼 있어요.</p>
        </form>
      ) : (
        <form onSubmit={request} className="mt-8 space-y-3">
          <p className="rounded-lg bg-white/10 px-4 py-3 text-[13.5px] leading-relaxed text-white/85">
            처음 접속하시는 번호예요. 아래 정보를 보내면 <b className="text-white">꽃페이 관제에서 승인</b>하고, 승인되는 즉시 이 화면이 자동으로 열려요.
          </p>
          <input value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} inputMode="tel" placeholder="휴대폰 번호" className={input} />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="이름" autoComplete="name" className={input} />
          <input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="호루 차량번호 (예: 12가 3456)" className={input} />
          <label className="flex items-start gap-2.5 py-1 text-[13.5px] text-white/85">
            <input type="checkbox" checked={horu} onChange={(e) => setHoru(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[var(--brass)]" />
            <span>
              <b className="text-white">화환 전용 호루 차량</b>이에요. (다마스·라보·일반 화물차·승용차는 배차하지 않아요)
            </span>
          </label>
          {msg && <p className="rounded-lg bg-red-500/15 px-4 py-2.5 text-[13.5px] text-red-100">{msg}</p>}
          <button disabled={busy} className="h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold disabled:opacity-60">
            {busy ? "요청 중…" : "접속 승인 요청"}
          </button>
          <button type="button" onClick={() => setStep("enter")} className="w-full text-center text-[13px] text-white/50 underline">
            이전으로
          </button>
        </form>
      )}

      <p className="mt-auto pt-10 text-center text-[12.5px] leading-relaxed text-white/45">화환 전용 호루 차량만 배차해요.</p>
    </div>
  );
}
