"use client";

import { useEffect, useMemo, useState } from "react";

export type PurchaseOrderRow = { label: string; value: string };

export type PurchaseOrderData = {
  orderNo: string;
  issuedAt: string;
  eventLabel: string;
  tone: "funeral" | "celebration";
  /** 수거일정 — 발주서 상단에 크게 표시 */
  schedule: { main: string; sub: string; confirmed: boolean };
  rows: PurchaseOrderRow[];
  note: string;
};

const W = 1080;
const PAD = 72;
const FONT = `"Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif`;

/** 접수 정보로 발주서 텍스트를 만든다(카톡·문자 붙여넣기용). */
export function purchaseOrderText(d: PurchaseOrderData) {
  const lines = [
    `[KKOT PAY 화환수거 발주서]`,
    `발주번호: ${d.orderNo}`,
    `발행일시: ${d.issuedAt}`,
    `구분: ${d.eventLabel}`,
    ``,
    `■ 수거일정: ${d.schedule.main}${d.schedule.confirmed ? " (확정)" : " (희망)"}`,
    `  ${d.schedule.sub}`,
    ``,
    ...d.rows.map((r) => `${r.label}: ${r.value}`),
  ];
  if (d.note) lines.push(``, `요청사항: ${d.note}`);
  return lines.join("\n");
}

/** 글자 단위 줄바꿈(한글은 띄어쓰기가 적어 단어 단위로 자르면 넘친다). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        out.push(line);
        line = ch.trimStart();
      } else line += ch;
    }
    out.push(line);
  }
  return out;
}

/** 발주서 이미지를 캔버스로 직접 그린다(외부 라이브러리 없이). */
function drawPurchaseOrder(d: PurchaseOrderData): HTMLCanvasElement {
  const dark = d.tone === "funeral";
  const c = {
    bg: dark ? "#111111" : "#FFF8F0",
    card: dark ? "#1B1B1B" : "#FFFFFF",
    text: dark ? "#F5F5F5" : "#1A1A1A",
    muted: dark ? "#9A9A9A" : "#7A7068",
    line: dark ? "#2E2E2E" : "#EFE6DC",
    accent: "#FF6A1A",
  };

  const measure = document.createElement("canvas").getContext("2d")!;
  const labelW = 210;
  const valueW = W - PAD * 2 - 48 - labelW;
  measure.font = `500 34px ${FONT}`;
  const rowLines = d.rows.map((r) => wrap(measure, r.value || "-", valueW));
  const noteLines = d.note ? wrap(measure, d.note, W - PAD * 2 - 48) : [];

  const LH = 48;
  const ROW_PAD = 26;
  const SCHED_H = 220;
  const headerH = 300 + SCHED_H;
  const rowsH = rowLines.reduce((s, l) => s + l.length * LH + ROW_PAD * 2, 0);
  const noteH = noteLines.length ? 90 + noteLines.length * LH + 30 : 0;
  const footerH = 130;
  const H = headerH + rowsH + noteH + footerH + 40;

  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.textBaseline = "top";

  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  // 헤더
  ctx.fillStyle = c.accent;
  ctx.fillRect(PAD, 64, 10, 120);
  ctx.fillStyle = c.muted;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText("KKOT PAY · 화환수거", PAD + 34, 66);
  ctx.fillStyle = c.text;
  ctx.font = `800 76px ${FONT}`;
  ctx.fillText("발 주 서", PAD + 34, 108);

  // 구분 배지
  ctx.font = `700 32px ${FONT}`;
  const badge = d.eventLabel;
  const bw = ctx.measureText(badge).width + 56;
  ctx.fillStyle = c.accent;
  roundRect(ctx, W - PAD - bw, 92, bw, 64, 32);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(badge, W - PAD - bw + 28, 106);

  ctx.fillStyle = c.muted;
  ctx.font = `500 28px ${FONT}`;
  ctx.fillText(`발주번호 ${d.orderNo}`, PAD, 222);
  const issued = `발행 ${d.issuedAt}`;
  ctx.fillText(issued, W - PAD - ctx.measureText(issued).width, 222);

  // 수거일정 (가장 크게)
  const sy = 280;
  ctx.fillStyle = d.schedule.confirmed ? c.accent : c.card;
  roundRect(ctx, PAD, sy, W - PAD * 2, SCHED_H - 30, 28);
  ctx.fill();
  if (!d.schedule.confirmed) {
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  const onAccent = d.schedule.confirmed;
  ctx.fillStyle = onAccent ? "rgba(255,255,255,0.85)" : c.accent;
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText(d.schedule.confirmed ? "수거일정 · 확정" : "수거일정 · 고객 희망", PAD + 36, sy + 28);
  ctx.fillStyle = onAccent ? "#FFFFFF" : c.text;
  ctx.font = `800 64px ${FONT}`;
  let main = d.schedule.main;
  while (ctx.measureText(main).width > W - PAD * 2 - 72 && main.length > 4) main = main.slice(0, -1);
  ctx.fillText(main, PAD + 36, sy + 70);
  ctx.fillStyle = onAccent ? "rgba(255,255,255,0.85)" : c.muted;
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText(d.schedule.sub, PAD + 36, sy + 148);

  // 본문 카드
  const cardY = headerH - 20;
  const cardH = rowsH + noteH;
  ctx.fillStyle = c.card;
  roundRect(ctx, PAD, cardY, W - PAD * 2, cardH, 28);
  ctx.fill();

  let y = cardY;
  d.rows.forEach((r, i) => {
    const lines = rowLines[i];
    const h = lines.length * LH + ROW_PAD * 2;
    if (i > 0) {
      ctx.fillStyle = c.line;
      ctx.fillRect(PAD + 24, y, W - PAD * 2 - 48, 2);
    }
    ctx.fillStyle = c.muted;
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText(r.label, PAD + 24, y + ROW_PAD + 6);
    ctx.fillStyle = c.text;
    ctx.font = `600 34px ${FONT}`;
    lines.forEach((ln, j) => ctx.fillText(ln, PAD + 24 + labelW, y + ROW_PAD + j * LH));
    y += h;
  });

  if (noteLines.length) {
    ctx.fillStyle = c.line;
    ctx.fillRect(PAD + 24, y, W - PAD * 2 - 48, 2);
    ctx.fillStyle = c.accent;
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText("요청사항", PAD + 24, y + 34);
    ctx.fillStyle = c.text;
    ctx.font = `500 34px ${FONT}`;
    noteLines.forEach((ln, j) => ctx.fillText(ln, PAD + 24, y + 90 + j * LH));
  }

  // 푸터
  ctx.fillStyle = c.muted;
  ctx.font = `500 26px ${FONT}`;
  ctx.fillText("kkotpay.kr · 현장 도착 전 고객에게 연락 바랍니다", PAD, H - footerH + 10);

  return canvas;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

async function copyText(text: string) {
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
}

/** 접수 상세 상단의 자동 발주서. 텍스트 복사 · 이미지 저장 · 이미지 복사. 관리자 화면 전용. */
export default function PurchaseOrderCard({ data }: { data: PurchaseOrderData }) {
  const [img, setImg] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const text = useMemo(() => purchaseOrderText(data), [data]);
  const fileName = `발주서_${data.orderNo}.png`;

  useEffect(() => {
    let alive = true;
    const render = () => {
      if (alive) setImg(drawPurchaseOrder(data).toDataURL("image/png"));
    };
    // 웹폰트가 늦게 뜨면 기본 글꼴로 그려지므로 로딩을 기다린다.
    if (document.fonts?.ready) document.fonts.ready.then(render);
    else render();
    return () => {
      alive = false;
    };
  }, [data]);

  function flash(m: string) {
    setMsg(m);
    setTimeout(() => setMsg((cur) => (cur === m ? null : cur)), 1800);
  }

  function getBlob(): Promise<Blob> {
    return new Promise((resolve, reject) =>
      drawPurchaseOrder(data).toBlob((b) => (b ? resolve(b) : reject(new Error("blob"))), "image/png")
    );
  }

  async function saveImage() {
    try {
      const blob = await getBlob();
      const file = new File([blob], fileName, { type: "image/png" });
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      // 휴대폰: 공유 시트 → '이미지 저장'으로 사진첩에 바로 저장
      if (isMobile && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `발주서 ${data.orderNo}` });
        return;
      }
      // 컴퓨터: 파일 다운로드
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      flash("이미지 저장됨 ✓");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") flash("저장이 안 되면 아래 이미지를 길게 눌러 저장하세요");
    }
  }

  async function copyImage() {
    try {
      if (typeof ClipboardItem === "undefined") throw new Error("unsupported");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": getBlob() })]);
      flash("이미지 복사됨 ✓");
    } catch {
      flash("이 기기는 이미지 복사를 지원하지 않아요 — 이미지 저장을 써 주세요");
    }
  }

  return (
    <section className="mt-4 rounded-xl border border-border bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-bold">발주서</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">접수 정보로 자동 작성돼요. 기사·협력사에 바로 보내세요.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={async () => {
              await copyText(text);
              flash("텍스트 복사됨 ✓");
            }}
            className="h-9 rounded-lg border border-border px-3 text-[13px] font-semibold"
          >
            텍스트 복사
          </button>
          <button
            type="button"
            onClick={copyImage}
            className="hidden h-9 rounded-lg border border-border px-3 text-[13px] font-semibold sm:block"
          >
            이미지 복사
          </button>
          <button
            type="button"
            onClick={saveImage}
            className="h-9 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white"
          >
            사진 저장
          </button>
        </div>
      </div>
      {msg && <p className="mt-2 text-[12.5px] font-medium text-brand">{msg}</p>}
      <div className="mt-3 overflow-hidden rounded-lg border border-border bg-neutral-50">
        {img ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt={`발주서 ${data.orderNo}`} className="mx-auto block w-full max-w-[420px]" />
        ) : (
          <div className="py-16 text-center text-[13px] text-muted">발주서 만드는 중…</div>
        )}
      </div>
      <p className="mt-2 text-[12px] text-muted">휴대폰에서는 미리보기 이미지를 길게 눌러도 사진첩에 저장할 수 있어요.</p>
    </section>
  );
}
