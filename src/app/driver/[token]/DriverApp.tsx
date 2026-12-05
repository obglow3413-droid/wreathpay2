"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { compressImage } from "@/lib/compressImage";
import InstallAppButton from "@/components/admin/InstallAppButton";

interface Fare {
  total: number;
  quick: number;
  bonus: number;
  vehicleLabel: string;
  km: number;
  kmEstimated: boolean;
  override: boolean;
}
interface Call {
  id: string;
  region: string;
  place: string;
  event: string;
  eventType: string;
  qty: string;
  date: string;
  slot: string;
  fast: boolean;
  lat: number | null;
  lng: number | null;
  fare: Fare;
  createdAt: string;
}
interface Job {
  id: string;
  requestNo: string;
  status: string;
  region: string;
  place: string;
  event: string;
  address: string;
  detail: string | null;
  lat: number | null;
  lng: number | null;
  date: string;
  slot: string;
  qty: string;
  note: string | null;
  ribbonWanted: boolean;
  name: string;
  phone: string;
  appointmentAt: string | null;
  etaAt: string | null;
  fare: Fare;
}
interface Feed {
  driver: { name: string };
  calls: Call[];
  mine: Job[];
  stats: { monthCount: number; monthFare: number; todayCount: number };
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const POLL_MS = 15_000;

function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00+09:00`);
  const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Seoul" }));
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400_000);
  const md = `${d.getMonth() + 1}/${d.getDate()}(${"일월화수목금토"[d.getDay()]})`;
  return diff === 0 ? `오늘 ${md}` : diff === 1 ? `내일 ${md}` : md;
}
/** 확정 시각은 한국시간 벽시계 값 그대로 저장돼 있다(관리자 화면과 같은 규칙) → UTC로 읽으면 그대로 나온다 */
function apptLabel(iso: string) {
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "UTC", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" });
}
function kstISODate(offset: number) {
  return new Date(Date.now() + 9 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);
}
function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const t = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(t(b.lat - a.lat) / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(t(b.lng - a.lng) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * 1.3;
}

const TIMES = Array.from({ length: 31 }, (_, i) => {
  const m = 7 * 60 + i * 30; // 07:00 ~ 22:00
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export default function DriverApp({ token, driverName }: { token: string; driverName: string }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [tab, setTab] = useState<"calls" | "mine">("calls");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Call | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);
  const audio = useRef<AudioContext | null>(null);

  const showToast = useCallback((t: string) => {
    setToast(t);
    window.setTimeout(() => setToast((c) => (c === t ? null : c)), 3500);
  }, []);

  const ding = useCallback(() => {
    try {
      navigator.vibrate?.([200, 100, 200]);
      const ctx = audio.current;
      if (!ctx) return;
      [880, 1175].forEach((f, i) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = f;
        g.gain.setValueAtTime(0.25, ctx.currentTime + i * 0.18);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.18 + 0.16);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + i * 0.18);
        o.stop(ctx.currentTime + i * 0.18 + 0.17);
      });
    } catch {}
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/driver/feed?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error ?? "불러오지 못했어요.");
        return;
      }
      setLoadError(null);
      const data = json as Feed;
      const ids = new Set(data.calls.map((c) => c.id));
      if (seen.current) {
        const added = data.calls.filter((c) => !seen.current!.has(c.id)).map((c) => c.id);
        if (added.length) {
          setFresh((p) => new Set([...p, ...added]));
          ding();
          showToast(`🔔 새 콜 ${added.length}건이 들어왔어요`);
        }
      }
      seen.current = ids;
      setFeed(data);
    } catch {
      setLoadError("인터넷 연결을 확인해 주세요.");
    }
  }, [token, ding, showToast]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = window.setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    // 알림음은 첫 터치 이후에만 재생 가능(브라우저 정책)
    const unlock = () => {
      if (!audio.current) {
        try {
          audio.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        } catch {}
      }
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    navigator.geolocation?.getCurrentPosition(
      (p) => setMe({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => {},
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 }
    );
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [load]);

  const calls = useMemo(() => {
    const list = (feed?.calls ?? []).map((c) => ({ ...c, away: me && c.lat != null && c.lng != null ? distKm(me, { lat: c.lat, lng: c.lng }) : null }));
    // 가까운 순(거리 모르면 최신순)
    return list.sort((a, b) => (a.away != null && b.away != null ? a.away - b.away : b.createdAt.localeCompare(a.createdAt)));
  }, [feed, me]);

  async function post(path: string, body: Record<string, unknown>) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, ...body }) });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, json };
  }

  async function claim(c: Call) {
    setBusy("claim");
    const { ok, json } = await post("/api/driver/claim", { requestId: c.id });
    setBusy(null);
    setConfirm(null);
    if (!ok) {
      showToast(json.error ?? "배차하지 못했어요.");
    } else {
      showToast("✅ 배차 완료! 고객에게 전화해서 시간을 정해주세요");
      setTab("mine");
    }
    load();
  }

  const name = feed?.driver.name ?? driverName;
  const mine = feed?.mine ?? [];

  return (
    <div className="min-h-dvh bg-surface pb-16">
      {/* 상단 */}
      <header className="sticky top-0 z-30 bg-foreground text-white">
        <div className="mx-auto max-w-lg px-4 pt-4 pb-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold tracking-[0.18em] text-brass">KKOT PAY 배차</p>
              <p className="mt-0.5 text-[18px] font-bold">{name} 기사님</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-white/60">이번 달 운임</p>
              <p className="text-[17px] font-bold">{won(feed?.stats.monthFare ?? 0)}</p>
              <p className="text-[11px] text-white/60">오늘 {feed?.stats.todayCount ?? 0}건 · 이번 달 {feed?.stats.monthCount ?? 0}건</p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl bg-white/10 p-1">
            {(
              [
                ["calls", `콜 ${calls.length}`],
                ["mine", `내 배차 ${mine.length}`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`h-10 rounded-lg text-[15px] font-bold transition ${tab === k ? "bg-white text-foreground" : "text-white/70"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-4 pt-4">
        {loadError && <p className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-[13.5px] text-red-600">{loadError}</p>}
        {!feed && !loadError && <p className="py-20 text-center text-[14px] text-muted">불러오는 중…</p>}

        {feed && tab === "calls" && (
          <div className="space-y-3">
            {calls.length === 0 && (
              <div className="rounded-2xl bg-white px-5 py-14 text-center">
                <p className="text-[15px] font-bold">지금 대기 중인 콜이 없어요</p>
                <p className="mt-1 text-[13px] text-muted">새 콜이 들어오면 문자와 알림음으로 알려드려요.</p>
              </div>
            )}
            {calls.map((c) => (
              <article key={c.id} className={`rounded-2xl bg-white p-4 shadow-sm ring-1 ${fresh.has(c.id) ? "ring-2 ring-brass" : "ring-border"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {fresh.has(c.id) && <span className="rounded bg-brass px-1.5 py-0.5 text-[11px] font-bold text-white">NEW</span>}
                      {c.fast && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-bold text-red-600">빠른 배정</span>}
                      <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${c.eventType === "funeral" ? "bg-foreground text-white" : "bg-brand-tint text-brand-dark"}`}>
                        {c.event}
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] font-semibold text-muted">{c.region}{c.away != null ? ` · 내 위치에서 약 ${c.away.toFixed(1)}km` : ""}</p>
                    <p className="mt-0.5 truncate text-[17px] font-bold">{c.place}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-[22px] font-extrabold leading-none text-brass">{won(c.fare.total)}</p>
                    <p className="mt-1 text-[11px] text-muted">{c.fare.override ? "특별 운임" : `퀵 ${won(c.fare.quick)} + 3만`}</p>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <Info label="수량" value={c.qty} />
                  <Info label="차량" value={c.fare.vehicleLabel} />
                  <Info label="희망일" value={`${dayLabel(c.date).replace(/\(.\)/, "")} ${c.slot}`} />
                </div>
                <button
                  type="button"
                  onClick={() => setConfirm(c)}
                  className="mt-3 h-14 w-full rounded-xl bg-brass text-[17px] font-extrabold text-white active:scale-[0.99]"
                >
                  배차 잡기
                </button>
              </article>
            ))}
          </div>
        )}

        {feed && tab === "mine" && (
          <div className="space-y-4">
            {mine.length === 0 && (
              <div className="rounded-2xl bg-white px-5 py-14 text-center">
                <p className="text-[15px] font-bold">잡은 배차가 없어요</p>
                <button type="button" onClick={() => setTab("calls")} className="mt-3 rounded-lg bg-brand px-4 py-2 text-[14px] font-semibold text-white">
                  콜 보러 가기
                </button>
              </div>
            )}
            {mine.map((j) => (
              <JobCard key={j.id} job={j} token={token} busy={busy} setBusy={setBusy} onDone={load} toast={showToast} />
            ))}
          </div>
        )}

        <div className="mt-8 flex justify-center">
          <InstallAppButton appName="꽃페이 배차" />
        </div>
      </main>

      {/* 배차 잡기 확인 */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50" onClick={() => busy === null && setConfirm(null)}>
          <div className="w-full max-w-lg rounded-t-3xl bg-white p-6 pb-8" onClick={(e) => e.stopPropagation()}>
            <p className="text-[13px] font-semibold text-muted">{confirm.region}</p>
            <p className="text-[19px] font-bold">{confirm.place}</p>
            <p className="mt-1 text-[14px]">
              {confirm.event} · {confirm.qty} · {confirm.fare.vehicleLabel} · {dayLabel(confirm.date)} {confirm.slot}
            </p>
            <div className="mt-4 rounded-xl bg-surface px-4 py-3">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-semibold">기사 운임</span>
                <span className="text-[22px] font-extrabold text-brass">{won(confirm.fare.total)}</span>
              </div>
              {!confirm.fare.override && (
                <p className="mt-1 text-[12px] text-muted">
                  퀵 기준 {won(confirm.fare.quick)}({confirm.fare.vehicleLabel} · 약 {confirm.fare.km}km{confirm.fare.kmEstimated ? " 추정" : ""}) + 꽃페이 추가 {won(confirm.fare.bonus)}
                </p>
              )}
            </div>
            <p className="mt-3 text-[12.5px] text-muted">잡으면 고객 연락처가 열려요. 바로 전화해서 방문 시간을 정해주세요.</p>
            <div className="mt-4 grid grid-cols-[1fr_2fr] gap-2">
              <button type="button" onClick={() => setConfirm(null)} disabled={busy !== null} className="h-14 rounded-xl border border-border text-[15px] font-semibold">
                닫기
              </button>
              <button type="button" onClick={() => claim(confirm)} disabled={busy !== null} className="h-14 rounded-xl bg-brass text-[17px] font-extrabold text-white disabled:opacity-60">
                {busy === "claim" ? "잡는 중…" : `${won(confirm.fare.total)}에 잡기`}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
          <p className="rounded-full bg-foreground px-5 py-3 text-[14px] font-semibold text-white shadow-lg">{toast}</p>
        </div>
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-surface px-2 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-0.5 truncate text-[13.5px] font-bold">{value}</p>
    </div>
  );
}

function JobCard({
  job: j,
  token,
  busy,
  setBusy,
  onDone,
  toast,
}: {
  job: Job;
  token: string;
  busy: string | null;
  setBusy: (v: string | null) => void;
  onDone: () => void;
  toast: (t: string) => void;
}) {
  const [editAppt, setEditAppt] = useState(!j.appointmentAt);
  const appt = j.appointmentAt ? new Date(j.appointmentAt).toISOString() : null; // 벽시계 값
  const [date, setDate] = useState(appt ? appt.slice(0, 10) : j.date >= kstISODate(0) ? j.date : kstISODate(0));
  const [time, setTime] = useState(appt ? appt.slice(11, 16) : "");
  const [eta, setEta] = useState("30");
  const [qty, setQty] = useState("");
  const [ribbonCount, setRibbonCount] = useState("");
  const [ribbonFiles, setRibbonFiles] = useState<File[]>([]);
  const [proof, setProof] = useState<File | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const moving = j.status === "collecting";
  const tel = j.phone.replace(/\D/g, "");
  const dest = encodeURIComponent(j.address);
  const step = !j.appointmentAt ? 1 : moving ? 3 : 2;

  async function post(path: string, body: Record<string, unknown>) {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, requestId: j.id, ...body }) });
    return { ok: res.ok, json: await res.json().catch(() => ({})) };
  }

  async function saveAppt() {
    if (!time) return setErr("방문 시간을 골라주세요.");
    setBusy(j.id + "appt");
    setErr(null);
    const { ok, json } = await post("/api/driver/appointment", { date, time });
    setBusy(null);
    if (!ok) return setErr(json.error ?? "저장하지 못했어요.");
    setEditAppt(false);
    toast("📅 약속 저장 · 고객에게 방문 예정 문자를 보냈어요");
    onDone();
  }

  async function start() {
    setBusy(j.id + "start");
    setErr(null);
    const { ok, json } = await post("/api/driver/action", { action: "start", etaMinutes: Number(eta) });
    setBusy(null);
    if (!ok) return setErr(json.error ?? "처리하지 못했어요.");
    toast("🚚 출발! 고객에게 이동 중 알림이 갔어요");
    onDone();
  }

  async function release() {
    if (!window.confirm("이 배차를 반납할까요? 다른 기사님들께 다시 콜이 갑니다.")) return;
    setBusy(j.id + "release");
    const { ok, json } = await post("/api/driver/release", {});
    setBusy(null);
    if (!ok) return setErr(json.error ?? "반납하지 못했어요.");
    toast("배차를 반납했어요");
    onDone();
  }

  async function complete() {
    if (!qty) return setErr("실제 수거한 화환 개수를 입력해 주세요.");
    if (!window.confirm(`${qty}개 수거 완료로 처리할까요?`)) return;
    setBusy(j.id + "complete");
    setErr(null);
    try {
      if (j.ribbonWanted && (ribbonFiles.length || ribbonCount)) {
        const chunks: File[][] = ribbonFiles.length ? [] : [[]];
        for (let i = 0; i < ribbonFiles.length; i += 3) chunks.push(ribbonFiles.slice(i, i + 3));
        for (let ci = 0; ci < chunks.length; ci++) {
          const fd = new FormData();
          fd.append("token", token);
          fd.append("requestId", j.id);
          if (ci === 0 && ribbonCount) fd.append("count", ribbonCount);
          chunks[ci].forEach((f) => fd.append("files", f));
          const rr = await fetch("/api/driver/ribbon", { method: "POST", body: fd });
          if (!rr.ok) throw new Error((await rr.json().catch(() => ({}))).error ?? "리본 정보를 저장하지 못했어요.");
        }
      }
      if (proof) {
        const fd = new FormData();
        fd.append("token", token);
        fd.append("requestId", j.id);
        fd.append("file", proof);
        const pr = await fetch("/api/driver/proof", { method: "POST", body: fd });
        if (!pr.ok) throw new Error((await pr.json().catch(() => ({}))).error ?? "완료 사진을 저장하지 못했어요.");
      }
      const { ok, json } = await post("/api/driver/action", { action: "complete", actualQuantity: Number(qty) });
      if (!ok) throw new Error(json.error ?? "처리하지 못했어요.");
      toast(`🎉 수거 완료 · 운임 ${won(j.fare.total)}`);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "네트워크 오류가 발생했어요.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-border">
      <div className="flex items-center justify-between bg-brand-tint px-4 py-2.5">
        <span className="text-[12.5px] font-bold text-brand-dark">
          {moving ? "🚚 이동 중" : j.appointmentAt ? `📅 ${apptLabel(j.appointmentAt)} 방문` : "⏳ 시간 약속 필요"}
        </span>
        <span className="text-[16px] font-extrabold text-brass">{won(j.fare.total)}</span>
      </div>

      <div className="p-4">
        <p className="text-[12.5px] font-semibold text-muted">
          {j.region} · {j.event} · {j.qty} · {j.fare.vehicleLabel}
        </p>
        <p className="mt-0.5 text-[18px] font-bold">{j.place}</p>
        <p className="mt-1 text-[14px] leading-relaxed">
          {j.address}
          {j.detail ? ` · ${j.detail}` : ""}
        </p>
        <p className="mt-1 text-[12.5px] text-muted">고객 희망: {dayLabel(j.date)} {j.slot}</p>
        {j.note && <p className="mt-1 text-[12.5px] text-muted">요청: {j.note}</p>}

        {/* 고객 연락·길찾기 */}
        <a href={`tel:${tel}`} className="mt-3 flex h-14 items-center justify-center gap-2 rounded-xl bg-foreground text-[16px] font-bold text-white">
          📞 {j.name || "고객"}님께 전화 <span className="font-normal text-white/70">{j.phone}</span>
        </a>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <a href={`https://map.kakao.com/link/search/${dest}`} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center rounded-lg border border-border text-[13px] font-semibold">
            카카오맵
          </a>
          <a href={j.lat != null && j.lng != null ? `tmap://route?goalname=${encodeURIComponent(j.place)}&goalx=${j.lng}&goaly=${j.lat}` : `https://map.kakao.com/link/search/${dest}`} className="flex h-11 items-center justify-center rounded-lg border border-border text-[13px] font-semibold">
            티맵
          </a>
          <a href={`https://map.naver.com/p/search/${dest}`} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center rounded-lg border border-border text-[13px] font-semibold">
            네이버지도
          </a>
        </div>

        {/* 진행 단계 */}
        <ol className="mt-4 flex items-center gap-1 text-[11.5px] font-semibold">
          {["시간 약속", "출발", "수거 완료"].map((s, i) => (
            <li key={s} className={`flex-1 rounded-md py-1.5 text-center ${step > i + 1 ? "bg-brand-tint text-brand-dark" : step === i + 1 ? "bg-brand text-white" : "bg-surface text-muted"}`}>
              {i + 1}. {s}
            </li>
          ))}
        </ol>

        {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-600">{err}</p>}

        {/* 1. 시간 약속 */}
        {!moving && (editAppt ? (
          <div className="mt-3 rounded-xl border-2 border-brass/50 p-3">
            <p className="text-[13.5px] font-bold">고객과 정한 방문 시간</p>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {[0, 1, 2].map((o) => {
                const d = kstISODate(o);
                return (
                  <button key={o} type="button" onClick={() => setDate(d)} className={`h-10 rounded-lg text-[13px] font-semibold ${date === d ? "bg-brand text-white" : "bg-surface"}`}>
                    {dayLabel(d)}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              <input type="date" value={date} min={kstISODate(0)} onChange={(e) => setDate(e.target.value)} className="h-11 flex-1 rounded-lg border border-border px-2 text-[14px]" />
              <select value={time} onChange={(e) => setTime(e.target.value)} className="h-11 flex-1 rounded-lg border border-border bg-white px-2 text-[14px]">
                <option value="">시간 선택</option>
                {TIMES.map((t) => (
                  <option key={t} value={t}>
                    {Number(t.slice(0, 2)) < 12 ? "오전" : "오후"} {Number(t.slice(0, 2)) % 12 || 12}:{t.slice(3)}
                  </option>
                ))}
              </select>
            </div>
            <button type="button" onClick={saveAppt} disabled={busy !== null} className="mt-2 h-12 w-full rounded-xl bg-brand text-[15px] font-bold text-white disabled:opacity-60">
              {busy === j.id + "appt" ? "저장 중…" : "약속 저장 · 고객에게 문자 발송"}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setEditAppt(true)} className="mt-3 text-[12.5px] font-semibold text-muted underline">
            방문 시간 변경
          </button>
        ))}

        {/* 2. 출발 */}
        {j.appointmentAt && !moving && (
          <div className="mt-3 flex gap-2">
            <select value={eta} onChange={(e) => setEta(e.target.value)} className="h-14 shrink-0 rounded-xl border border-border bg-white px-2 text-[14px]" aria-label="도착 예정">
              <option value="15">15분 뒤 도착</option>
              <option value="30">30분 뒤 도착</option>
              <option value="60">1시간 뒤</option>
              <option value="90">1시간 30분 뒤</option>
              <option value="120">2시간 뒤</option>
            </select>
            <button type="button" onClick={start} disabled={busy !== null} className="h-14 flex-1 rounded-xl bg-brand text-[16px] font-extrabold text-white disabled:opacity-60">
              {busy === j.id + "start" ? "처리 중…" : "🚚 출발"}
            </button>
          </div>
        )}

        {/* 3. 수거 완료 */}
        {(moving || j.appointmentAt) && (
          <div className="mt-4 space-y-2 border-t border-border pt-4">
            {j.ribbonWanted && (
              <div className="rounded-xl bg-surface p-3">
                <p className="text-[13px] font-bold">🎗 리본 정리 (고객 신청)</p>
                <p className="mt-0.5 text-[11.5px] text-muted">글씨가 선명하게 가까이 찍어주세요(최대 8장). 업체명·문구를 자동 정리해요.</p>
                <div className="mt-2 flex gap-2">
                  <input type="number" inputMode="numeric" min={0} max={500} value={ribbonCount} onChange={(e) => setRibbonCount(e.target.value)} placeholder="리본 개수" className="h-11 w-28 rounded-lg border border-border bg-white px-3 text-[14px]" />
                  <label className="flex h-11 flex-1 cursor-pointer items-center justify-center rounded-lg border border-border bg-white text-[13px] font-medium">
                    📷 리본 사진 {ribbonFiles.length ? `(${ribbonFiles.length}장)` : "찍기"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="hidden"
                      onChange={async (e) => {
                        const list = e.target.files;
                        e.target.value = "";
                        if (!list) return;
                        const c = await Promise.all(Array.from(list).map(compressImage));
                        setRibbonFiles((p) => [...p, ...c].slice(0, 8));
                      }}
                    />
                  </label>
                </div>
              </div>
            )}
            <label className="flex h-11 cursor-pointer items-center justify-center rounded-lg border border-border text-[13px] font-medium">
              📸 수거 완료 사진 {proof ? "(1장 선택됨)" : "찍기 (선택)"}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) setProof(await compressImage(f));
                }}
              />
            </label>
            <div className="flex gap-2">
              <input type="number" inputMode="numeric" min={0} max={500} value={qty} onChange={(e) => setQty(e.target.value)} placeholder="실제 수거 개수" className="h-14 min-w-0 flex-1 rounded-xl border border-border px-4 text-[16px]" />
              <button type="button" onClick={complete} disabled={busy !== null} className="h-14 shrink-0 rounded-xl bg-foreground px-5 text-[15px] font-bold text-white disabled:opacity-60">
                {busy === j.id + "complete" ? "처리 중…" : "수거 완료"}
              </button>
            </div>
          </div>
        )}

        {!moving && (
          <button type="button" onClick={release} disabled={busy !== null} className="mt-4 w-full text-center text-[12px] text-muted-light underline">
            사정이 생겨 못 가요 (배차 반납)
          </button>
        )}
      </div>
    </article>
  );
}
