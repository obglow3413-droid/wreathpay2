"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CANCEL_REASONS } from "@/lib/requestCancel";

/**
 * 접수 취소 / 취소 되돌리기 버튼. 데이터는 지우지 않고 상태만 바꾼다. 고객에게 알림은 가지 않는다.
 */
export default function CancelRequestButton({
  requestId,
  requestNo,
  quantityLabel,
  cancelled,
  variant = "row",
}: {
  requestId: string;
  requestNo: string;
  quantityLabel: string;
  cancelled: boolean;
  variant?: "row" | "full";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/requests/${requestId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "처리에 실패했어요.");
      setOpen(false);
      setReason("");
      setMemo("");
      router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "처리에 실패했어요.");
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    if (!window.confirm(`${requestNo} 취소를 되돌릴까요?\n취소 전 상태로 돌아가요.`)) return;
    void send({ action: "restore" });
  }

  const rowBtn = "rounded-lg px-2 py-1 text-[12.5px] font-medium transition disabled:opacity-50";
  const fullBtn =
    "flex h-12 w-full items-center justify-center rounded-xl border text-[14.5px] font-semibold transition disabled:opacity-50";

  if (cancelled) {
    return (
      <button
        type="button"
        onClick={restore}
        disabled={busy}
        className={variant === "full" ? `${fullBtn} border-border text-foreground hover:bg-surface` : `${rowBtn} text-brand-dark hover:bg-surface`}
      >
        {busy ? "처리 중" : "취소 되돌리기"}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={variant === "full" ? `${fullBtn} border-amber-200 text-amber-700 hover:bg-amber-50` : `${rowBtn} text-amber-700 hover:bg-amber-50`}
      >
        {variant === "full" ? "이 접수 취소하기" : "취소"}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !busy && setOpen(false)}
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-left" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-[16px] font-bold">접수 취소</h3>
            <p className="mt-1 text-[13px] text-muted">
              {requestNo} · 수량 <b className="text-foreground">{quantityLabel}</b>
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
              데이터는 지우지 않고 상태만 &lsquo;취소&rsquo;로 바꿔요. 고객에게 문자·알림은 가지 않고, 언제든 되돌릴 수 있어요.
            </p>
            <label className="mt-4 block text-[12.5px] font-semibold">취소 사유</label>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {CANCEL_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`h-9 rounded-lg border px-2 text-[12.5px] ${
                    reason === r ? "border-brand bg-brand-tint font-semibold text-brand-dark" : "border-border"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-[12.5px] font-semibold">메모 (선택)</label>
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="예: 2개뿐이라 순회 기사 동선에 안 맞음"
              className="mt-1.5 w-full rounded-lg border border-border px-3 py-2 text-[13px]"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                disabled={busy}
                className="h-11 flex-1 rounded-xl border border-border text-[14px] font-semibold"
              >
                닫기
              </button>
              <button
                type="button"
                onClick={() => send({ action: "cancel", reason, memo })}
                disabled={busy || !reason}
                className="h-11 flex-1 rounded-xl bg-amber-600 text-[14px] font-semibold text-white disabled:opacity-40"
              >
                {busy ? "처리 중" : "취소 처리"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
