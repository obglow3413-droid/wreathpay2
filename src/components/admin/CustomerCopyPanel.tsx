"use client";

import { useState } from "react";

/** 접수 상세의 고객 정보 복사(항목별 + 전체). 관리자 화면(/admin, 로그인 필요) 안에서만 쓴다. */
export default function CustomerCopyPanel({ items }: { items: { label: string; value: string }[] }) {
  const [copied, setCopied] = useState<string | null>(null);

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
  }

  const all = items.map((i) => `${i.label}: ${i.value}`).join("\n");

  return (
    <section className="mt-4 rounded-xl border border-border bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-bold">고객 정보 복사</h2>
        <button
          type="button"
          onClick={() => copy("__all", all)}
          className="h-9 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white"
        >
          {copied === "__all" ? "복사됨 ✓" : "전체 복사"}
        </button>
      </div>
      <ul className="mt-3 divide-y divide-border text-[13.5px]">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-3 py-2">
            <span className="w-20 shrink-0 text-muted">{i.label}</span>
            <span className="min-w-0 flex-1 break-all">{i.value}</span>
            <button
              type="button"
              onClick={() => copy(i.label, i.value)}
              disabled={!i.value || i.value === "-"}
              className="h-8 shrink-0 rounded-lg border border-border px-2.5 text-[12.5px] font-medium disabled:opacity-40"
            >
              {copied === i.label ? "복사됨 ✓" : "복사"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
