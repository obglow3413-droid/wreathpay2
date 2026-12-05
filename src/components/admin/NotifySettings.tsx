"use client";

import { useEffect, useState } from "react";

type S = { sms: boolean; smsTo: boolean; mail: boolean };

/** 설정 화면: 새 접수 문자·메일 알림 상태 확인 + 테스트 발송 */
export default function NotifySettings() {
  const [s, setS] = useState<S | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ sms: string; mail: string } | null>(null);

  useEffect(() => {
    fetch("/api/admin/notify-test")
      .then((r) => (r.ok ? r.json() : null))
      .then(setS)
      .catch(() => {});
  }, []);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch("/api/admin/notify-test", { method: "POST" });
      const j = await r.json();
      setS(j);
      setResult(j.result);
    } finally {
      setBusy(false);
    }
  }

  const badge = (ok: boolean) => (
    <span className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-neutral-100 text-muted"}`}>
      {ok ? "연결됨" : "미설정"}
    </span>
  );

  return (
    <section className="mt-6 rounded-xl border border-border bg-white p-5">
      <h2 className="text-[15px] font-bold">새 접수 알림 (문자·메일)</h2>
      <p className="mt-1 text-[12.5px] text-muted">새 접수·고객 취소·일정 변경·웨딩 파트너 신청이 생기면 문자와 메일로 알려드려요.</p>
      <ul className="mt-3 space-y-2 text-[13.5px]">
        <li className="flex items-center justify-between">
          <span>문자 (알리고·솔라피)</span>
          {s ? badge(s.sms && s.smsTo) : "…"}
        </li>
        <li className="flex items-center justify-between">
          <span>메일 (네이버)</span>
          {s ? badge(s.mail) : "…"}
        </li>
      </ul>
      <button
        type="button"
        onClick={test}
        disabled={busy}
        className="mt-4 h-10 rounded-lg bg-brand px-4 text-[13.5px] font-semibold text-white disabled:opacity-50"
      >
        {busy ? "보내는 중…" : "테스트 알림 보내기"}
      </button>
      {result && (
        <p className="mt-2 text-[12.5px] text-muted">
          문자: <b className="text-foreground">{result.sms}</b> · 메일: <b className="text-foreground">{result.mail}</b>
        </p>
      )}
    </section>
  );
}
