"use client";

import { useState } from "react";
import type { FareConfig } from "@/lib/fare";

/** 기사 운임 설정: 퀵서비스 기준요금(화환 전용 호루 × 거리) + 꽃페이 추가금. 기사 앱 콜 카드에 이 금액이 크게 보인다. */
export default function DriverFareForm({ initial }: { initial: FareConfig }) {
  const [cfg, setCfg] = useState<FareConfig>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const num = (v: string) => Number(v.replace(/[^\d.]/g, "")) || 0;

  async function save() {
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ driverFare: cfg }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setMsg(json.error ?? "저장하지 못했어요.");
    setMsg(
      json.depotFound === false
        ? "저장했어요. 다만 집하장 주소의 위치를 찾지 못해 권역 기본거리로 계산돼요. 도로명 주소로 다시 넣어 주세요."
        : "저장했어요. 새 콜부터 바로 적용돼요(이미 잡힌 배차는 그때 금액 유지)."
    );
  }

  const quick = (km: number) => Math.round((cfg.horu.base + cfg.horu.perKm * km) / 1000) * 1000;
  const input = "h-10 w-full rounded-lg border border-border bg-white px-3 text-[13.5px] tabular-nums outline-none";
  return (
    <section className="mt-8 rounded-xl border border-border bg-white p-5">
      <h2 className="text-[16px] font-bold">기사 운임 (배차 콜 금액)</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">
        운임 = <b>퀵서비스 기준요금</b>(화환 전용 <b>호루</b>, 수거지→집하장 거리) + <b>꽃페이 추가금</b>. 기사님은 앱에서 이 금액을 보고 배차를 요청해요. 요청 순간 금액이 고정되고, 건별로 신청 상세·배차 관제에서 직접 바꿀 수 있어요.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-4">
        <label className="block text-[13px] font-medium">
          꽃페이 추가금(원)
          <input className={`${input} mt-1.5`} inputMode="numeric" value={cfg.bonus} onChange={(e) => setCfg({ ...cfg, bonus: num(e.target.value) })} />
        </label>
        <label className="block text-[13px] font-medium">
          호루 기본요금(원)
          <input className={`${input} mt-1.5`} inputMode="numeric" value={cfg.horu.base} onChange={(e) => setCfg({ ...cfg, horu: { ...cfg.horu, base: num(e.target.value) } })} />
        </label>
        <label className="block text-[13px] font-medium">
          호루 km당(원)
          <input className={`${input} mt-1.5`} inputMode="numeric" value={cfg.horu.perKm} onChange={(e) => setCfg({ ...cfg, horu: { ...cfg.horu, perKm: num(e.target.value) } })} />
        </label>
        <label className="block text-[13px] font-medium">
          정산 원천징수(%)
          <input className={`${input} mt-1.5`} inputMode="decimal" value={cfg.withholdingRate} onChange={(e) => setCfg({ ...cfg, withholdingRate: Math.min(20, num(e.target.value)) })} />
          <span className="mt-1 block text-[11px] text-muted">0이면 세전 그대로 · 사업소득이면 보통 3.3</span>
        </label>
      </div>

      <label className="mt-3 block text-[13px] font-medium">
        집하장 주소 (거리 계산 기준점)
        <input
          className={`${input} mt-1.5`}
          value={cfg.depot.address}
          placeholder="예: 경기도 김포시 ○○로 123"
          onChange={(e) => setCfg({ ...cfg, depot: { ...cfg.depot, address: e.target.value } })}
        />
        <span className="mt-1 block text-[11.5px] text-muted">
          {cfg.depot.lat != null ? "✓ 위치 확인됨" : `미설정 시 서울 ${cfg.fallbackKm.seoul}km · 경기/인천 ${cfg.fallbackKm.metro}km로 계산`}
        </span>
      </label>

      <div className="mt-5 rounded-lg bg-surface p-3">
        <p className="text-[12.5px] font-semibold">미리보기 — 기사님께 보이는 운임</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[12.5px] tabular-nums md:grid-cols-5">
          {[5, 10, 15, 20, 30].map((km) => (
            <div key={km} className="rounded-md bg-white px-3 py-2">
              <p className="text-muted">{km}km</p>
              <p className="font-bold">{(quick(km) + cfg.bonus).toLocaleString()}원</p>
              <p className="text-[11px] text-muted">
                퀵 {(quick(km) / 10000).toFixed(1)}만 + {(cfg.bonus / 10000).toFixed(1).replace(".0", "")}만
              </p>
            </div>
          ))}
        </div>
      </div>

      <button type="button" disabled={busy} onClick={save} className="mt-4 rounded-lg bg-brand px-4 py-2.5 text-[13.5px] font-semibold text-white disabled:opacity-40">
        {busy ? "저장 중…" : "운임 설정 저장"}
      </button>
      {msg && <p className="mt-2 text-[12.5px] text-muted">{msg}</p>}
    </section>
  );
}
