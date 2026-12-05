"use client";

import { useMemo, useState } from "react";
import type { FareConfig, VehicleKey } from "@/lib/fare";
import { QUANTITY_RANGE_LABEL, type QuantityRange } from "@/lib/types";

const VEH: VehicleKey[] = ["damas", "labo", "ton1"];
const QTY = Object.keys(QUANTITY_RANGE_LABEL) as QuantityRange[];

/** 기사 운임 설정: 퀵서비스 기준요금(차종 × 거리) + 꽃페이 추가금. 기사 앱 콜 카드에 이 금액이 크게 보인다. */
export default function DriverFareForm({ initial }: { initial: FareConfig }) {
  const [cfg, setCfg] = useState<FareConfig>(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const num = (v: string) => Number(v.replace(/\D/g, "")) || 0;
  const setVeh = (k: VehicleKey, field: "base" | "perKm", v: string) =>
    setCfg((c) => ({ ...c, vehicles: { ...c.vehicles, [k]: { ...c.vehicles[k], [field]: num(v) } } }));

  const sample = useMemo(
    () =>
      [5, 10, 20, 30].map((km) => ({
        km,
        rows: VEH.map((k) => {
          const v = cfg.vehicles[k];
          const quick = Math.round((v.base + v.perKm * km) / 1000) * 1000;
          return { k, quick, total: quick + cfg.bonus };
        }),
      })),
    [cfg]
  );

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
        : "저장했어요. 새 콜부터 바로 적용돼요."
    );
  }

  const input = "h-10 w-full rounded-lg border border-border bg-white px-3 text-[13.5px] tabular-nums outline-none";
  return (
    <section className="mt-8 rounded-xl border border-border bg-white p-5">
      <h2 className="text-[16px] font-bold">기사 운임 (배차 콜 금액)</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-muted">
        운임 = <b>퀵서비스 기준요금</b>(수량별 차종 × 수거지→집하장 거리) + <b>꽃페이 추가금</b>. 기사님은 앱에서 이 금액을 보고 콜을 잡아요. 잡는 순간 금액이 고정되고, 건별로 신청 상세에서 직접 바꿀 수도 있어요.
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-3">
        <label className="block text-[13px] font-medium">
          꽃페이 추가금(원)
          <input className={`${input} mt-1.5`} inputMode="numeric" value={cfg.bonus} onChange={(e) => setCfg({ ...cfg, bonus: num(e.target.value) })} />
        </label>
        <label className="block text-[13px] font-medium md:col-span-2">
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
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[480px] text-[13px]">
          <thead className="text-left text-muted">
            <tr>
              <th className="py-2 font-medium">차종</th>
              <th className="py-2 font-medium">기본요금(원)</th>
              <th className="py-2 font-medium">km당(원)</th>
            </tr>
          </thead>
          <tbody>
            {VEH.map((k) => (
              <tr key={k}>
                <td className="py-1.5 pr-3 font-semibold">{cfg.vehicles[k].label}</td>
                <td className="py-1.5 pr-3">
                  <input className={input} inputMode="numeric" value={cfg.vehicles[k].base} onChange={(e) => setVeh(k, "base", e.target.value)} />
                </td>
                <td className="py-1.5">
                  <input className={input} inputMode="numeric" value={cfg.vehicles[k].perKm} onChange={(e) => setVeh(k, "perKm", e.target.value)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-4 text-[13px] font-medium">수량별 차종</p>
      <div className="mt-1.5 grid grid-cols-2 gap-2 md:grid-cols-5">
        {QTY.map((q) => (
          <label key={q} className="block text-[12px] text-muted">
            {QUANTITY_RANGE_LABEL[q]}
            <select
              className={`${input} mt-1`}
              value={cfg.vehicleByQty[q]}
              onChange={(e) => setCfg({ ...cfg, vehicleByQty: { ...cfg.vehicleByQty, [q]: e.target.value as VehicleKey } })}
            >
              {VEH.map((k) => (
                <option key={k} value={k}>
                  {cfg.vehicles[k].label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="mt-5 rounded-lg bg-surface p-3">
        <p className="text-[12.5px] font-semibold">미리보기 — 기사님께 보이는 운임 (퀵 기준 + 추가금)</p>
        <table className="mt-2 w-full text-[12.5px] tabular-nums">
          <thead className="text-muted">
            <tr>
              <th className="text-left font-medium">거리</th>
              {VEH.map((k) => (
                <th key={k} className="text-right font-medium">
                  {cfg.vehicles[k].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sample.map((s) => (
              <tr key={s.km}>
                <td className="py-0.5">{s.km}km</td>
                {s.rows.map((r) => (
                  <td key={r.k} className="py-0.5 text-right">
                    <b>{r.total.toLocaleString()}</b> <span className="text-muted">({(r.quick / 10000).toFixed(1)}만+{(cfg.bonus / 10000).toFixed(0)}만)</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button type="button" disabled={busy} onClick={save} className="mt-4 rounded-lg bg-brand px-4 py-2.5 text-[13.5px] font-semibold text-white disabled:opacity-40">
        {busy ? "저장 중…" : "운임 설정 저장"}
      </button>
      {msg && <p className="mt-2 text-[12.5px] text-muted">{msg}</p>}
    </section>
  );
}
