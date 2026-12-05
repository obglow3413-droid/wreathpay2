"use client";

import { useState } from "react";

export default function SendDriverLinkButton({ id }: { id: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      disabled={state === "busy"}
      onClick={async () => {
        setState("busy");
        const res = await fetch(`/api/admin/drivers/${id}/send-link`, { method: "POST" });
        setState(res.ok ? "ok" : "fail");
      }}
      className="rounded-md border border-border px-2.5 py-1 text-[12px] font-medium hover:bg-surface disabled:opacity-50"
    >
      {state === "busy" ? "보내는 중…" : state === "ok" ? "✓ 문자 보냄" : state === "fail" ? "실패 · 다시" : "문자로 보내기"}
    </button>
  );
}
