"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/** 신청 상세: 기사 운임(콜 금액) 확인·직접 지정, 기사들에게 콜 다시 알리기 */
export default function DispatchFareCard({
  requestId,
  computed,
  detail,
  override,
  locked,
  driverName,
  claimedAt,
}: {
  requestId: string;
  computed: number;
  detail: string;
  override: number | null;
  locked: number | null;
  driverName: string | null;
  claimedAt: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(override ? String(override) : "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  async function send(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setMsg("");
    const res = await fetch("/api/admin/dispatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requestId, ...body }),
    });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    setMsg(res.ok ? json.message ?? "저장했어요." : json.error ?? "처리하지 못했어요.");
    if (res.ok) router.refresh();
  }

  const shown = locked ?? (override || computed);
  return (
    <section className="mt-4 rounded-xl border border-border bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-bold">기사 배차 · 운임</h2>
        <p className="text-[20px] font-extrabold text-brand">{shown.toLocaleString()}원</p>
      </div>
      <p className="mt-1 text-[12.5px] text-muted">
        {driverName
          ? `${driverName} 기사님 배차${claimedAt ? ` (${new Date(claimedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })})` : ""} · 잡은 시점 금액으로 고정`
          : `콜 대기 중 · ${override ? "직접 지정한 운임" : `자동 계산: ${detail}`}`}
      </p>
      {!driverName && (
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
            placeholder={`비우면 자동 (${computed.toLocaleString()}원)`}
            className="h-10 w-56 rounded-lg border border-border px-3 text-[13.5px] tabular-nums"
          />
          <button type="button" disabled={busy !== null} onClick={() => send({ action: "set_fare", amount: value ? Number(value) : null }, "save")} className="h-10 rounded-lg border border-border px-3 text-[13px] font-semibold disabled:opacity-50">
            {busy === "save" ? "저장 중…" : "운임 저장"}
          </button>
          <button type="button" disabled={busy !== null} onClick={() => send({ action: "renotify" }, "notify")} className="h-10 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white disabled:opacity-50">
            {busy === "notify" ? "보내는 중…" : "기사 전원에게 콜 다시 알림"}
          </button>
        </div>
      )}
      {msg && <p className="mt-2 text-[12.5px] text-muted">{msg}</p>}
      <a href="/admin/dispatch" className="mt-2 inline-block text-[12.5px] font-semibold underline">배차 관제에서 승인·취소·재배정 →</a>
    </section>
  );
}
