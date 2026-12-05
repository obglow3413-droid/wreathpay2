"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Item = {
  id: string;
  requestNo: string;
  status: string;
  event: string;
  place: string;
  region: string;
  address: string;
  date: string;
  slot: string;
  qty: string;
  actualQty: number | null;
  customer: string;
  driver: { id: string; name: string; phone: string; vehicle: string | null } | null;
  fare: number;
  fareDetail: any;
  dispatchState: string | null;
  fareState: string | null;
  claimedAt: string | null;
  appointmentAt: string | null;
  completedAt: string | null;
  hasProof: boolean;
};
type Open = { id: string; requestNo: string; event: string; place: string; region: string; date: string; slot: string; qty: string; fare: number; fareNote: string; override: number | null };
type Driver = {
  id: string;
  name: string;
  phone: string;
  status: string;
  active: boolean;
  vehicle: string | null;
  region: string | null;
  bank: string | null;
  hasAccount: boolean;
  photo: string | null;
  createdAt: string;
  working: number;
  unpaid: number;
  memo: string | null;
  link: string | null;
};
type Board = {
  requested: Item[];
  open: Open[];
  active: Item[];
  completion: Item[];
  payable: Item[];
  payByDriver: { driver: Item["driver"]; count: number; gross: number; net: number; ids: string[] }[];
  drivers: Driver[];
  summary: { requested: number; open: number; active: number; completion: number; payableAmount: number; paidMonthAmount: number; pendingDrivers: number; withholdingRate: number; smsConfigured: boolean };
};

const won = (n: number) => `${(n ?? 0).toLocaleString("ko-KR")}원`;
const ago = (iso: string | null) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.floor(m / 60)}시간 전` : `${Math.floor(m / 1440)}일 전`;
};
const appt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "UTC", month: "numeric", day: "numeric", weekday: "short", hour: "numeric", minute: "2-digit" }) : null);
const STATUS: Record<string, string> = { dispatched: "배차확정", collecting: "이동 중", dispatch_pending: "배차대기", customer_approved: "고객승인", received: "접수" };
const DRIVER_STATUS: Record<string, string> = { pending: "승인 대기", approved: "활동 중", suspended: "정지", rejected: "거절" };

type Tab = "requested" | "open" | "active" | "completion" | "payable" | "drivers";

export default function DispatchBoard() {
  const [b, setB] = useState<Board | null>(null);
  const [tab, setTab] = useState<Tab>("requested");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/dispatch", { cache: "no-store" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return setErr(json.error ?? "불러오지 못했어요. (DB 업데이트가 필요할 수 있어요)");
    setErr(null);
    setB(json);
  }, []);

  useEffect(() => {
    // ?tab=drivers 로 들어오면 기사 관리 탭부터(알림에서 바로 이동)
    const t0 = new URLSearchParams(window.location.search).get("tab");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t0 && ["requested", "open", "active", "completion", "payable", "drivers"].includes(t0)) setTab(t0 as Tab);
    load();
    const t = window.setInterval(() => document.visibilityState === "visible" && load(), 15_000);
    return () => window.clearInterval(t);
  }, [load]);

  async function act(action: string, payload: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    const key = action + JSON.stringify(payload);
    setBusy(key);
    setMsg(null);
    const res = await fetch("/api/admin/dispatch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...payload }) });
    const json = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok) {
      setMsg(`⚠️ ${json.error ?? "처리하지 못했어요."}`);
      return null;
    }
    setMsg(json.message ?? "처리했어요.");
    load();
    return json;
  }

  const activeDrivers = (b?.drivers ?? []).filter((d) => d.status === "approved" && d.active);
  const s = b?.summary;
  const tabs: [Tab, string, number | string, boolean][] = [
    ["requested", "배차 승인", s?.requested ?? 0, (s?.requested ?? 0) > 0],
    ["open", "콜 대기", s?.open ?? 0, false],
    ["active", "진행 중", s?.active ?? 0, false],
    ["completion", "완료 확인", s?.completion ?? 0, (s?.completion ?? 0) > 0],
    ["payable", "운임 지급", won(s?.payableAmount ?? 0), (s?.payableAmount ?? 0) > 0],
    ["drivers", "기사 관리", (b?.drivers ?? []).filter((d) => d.status === "approved").length, (s?.pendingDrivers ?? 0) > 0],
  ];

  const card = "rounded-xl border border-border bg-white p-4";
  const btn = "h-9 rounded-lg px-3 text-[13px] font-semibold disabled:opacity-50";

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-bold">배차 관제(관리자)</h1>
          <p className="mt-1 text-[13px] text-muted">기사 등록은 여기서(내부) 하고, 기사 앱에서 들어온 배차 요청·완료를 승인해요. 오류는 취소·재배정으로 바로잡아요. 15초마다 자동 갱신.</p>
        </div>
        <p className="text-[12.5px] text-muted">이번 달 지급 완료 {won(s?.paidMonthAmount ?? 0)}</p>
      </div>

      {err && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-[13px] text-red-600">{err}</p>}
      {b && !b.summary.smsConfigured && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-800">
          <b>문자 발송이 아직 설정되지 않았어요.</b> 새 콜 알림·고객 알림 문자가 나가지 않아요. 기사님은 <b>kkotpay.kr/kd</b> 에서 휴대폰 번호 + 차량번호 뒤 4자리로 바로 들어올 수 있어요(링크 복사 → 카톡 전달도 가능). (알리고 API 키·발신번호를 설정하면 자동 발송돼요)
        </div>
      )}
      {(b?.drivers ?? []).filter((d) => d.status === "pending").length > 0 && (
        <div className="mt-4 rounded-xl border-2 border-brass bg-white p-4">
          <p className="text-[14px] font-bold text-brass">🔔 기사 접속 승인 요청</p>
          <ul className="mt-2 divide-y divide-border">
            {(b?.drivers ?? [])
              .filter((d) => d.status === "pending")
              .map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="text-[14px]">
                    <b>{d.name}</b> <span className="text-muted">{d.phone} · 호루 {d.vehicle ?? "-"} · {ago(d.createdAt)}</span>
                  </span>
                  <span className="flex gap-2">
                    <button type="button" disabled={busy !== null} onClick={() => act("driver_approve", { driverId: d.id })} className="h-9 rounded-lg bg-brand px-4 text-[13px] font-semibold text-white disabled:opacity-50">
                      접속 승인
                    </button>
                    <button type="button" disabled={busy !== null} onClick={() => act("driver_reject", { driverId: d.id }, `${d.name} 기사 접속 요청을 거절할까요?`)} className="h-9 rounded-lg border border-border px-3 text-[13px] disabled:opacity-50">
                      거절
                    </button>
                  </span>
                </li>
              ))}
          </ul>
          <p className="mt-1 text-[12px] text-muted">승인하면 기사님 휴대폰의 대기 화면이 자동으로 대시보드로 바뀌어요.</p>
        </div>
      )}
      {newLink && (
        <div className="mt-4 rounded-lg border border-brass/40 bg-white px-4 py-3 text-[13px]">
          <p className="font-semibold">기사 접속 링크 — 카톡·문자로 기사님께 보내주세요</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded bg-surface px-2 py-1 text-[12.5px]">{newLink}</code>
            <button type="button" onClick={() => navigator.clipboard?.writeText(newLink)} className="h-8 rounded-lg bg-brand px-3 text-[12.5px] font-semibold text-white">
              복사
            </button>
            <button type="button" onClick={() => setNewLink(null)} className="text-[12px] text-muted underline">
              닫기
            </button>
          </div>
        </div>
      )}
      {msg && <p className="mt-4 rounded-lg bg-surface px-4 py-2.5 text-[13px]">{msg}</p>}

      <div className="mt-4 grid grid-cols-3 gap-2 md:grid-cols-6">
        {tabs.map(([k, label, v, hot]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-xl border px-3 py-2.5 text-left ${tab === k ? "border-foreground bg-foreground text-white" : "border-border bg-white"}`}
          >
            <p className={`text-[12px] ${tab === k ? "text-white/70" : "text-muted"}`}>{label}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-[17px] font-bold">
              {v}
              {hot && <span className="h-2 w-2 rounded-full bg-brass" />}
            </p>
          </button>
        ))}
      </div>

      <div className="mt-4 space-y-3">
        {/* 배차 승인 */}
        {tab === "requested" &&
          (b?.requested.length ? (
            b.requested.map((x) => (
              <div key={x.id} className={card}>
                <JobHead x={x} />
                <p className="mt-2 text-[13px]">
                  🚚 <b>{x.driver?.name}</b> {x.driver?.phone} · 호루 {x.driver?.vehicle ?? "-"} · 요청 {ago(x.claimedAt)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => act("approve_dispatch", { requestId: x.id })} className={`${btn} bg-brand text-white`}>
                    배차 승인
                  </button>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      const reason = window.prompt("미승인 사유 (기사에게 문자로 전달, 비워도 됨)") ?? null;
                      if (reason !== null) act("reject_dispatch", { requestId: x.id, reason });
                    }}
                    className={`${btn} border border-border`}
                  >
                    미승인(콜 다시 열기)
                  </button>
                  <AssignSelect drivers={activeDrivers} onPick={(driverId) => act("assign", { requestId: x.id, driverId }, "선택한 기사에게 바로 배정할까요?")} />
                </div>
              </div>
            ))
          ) : (
            <Empty text="승인 대기 중인 배차가 없어요." />
          ))}

        {/* 콜 대기 */}
        {tab === "open" &&
          (b?.open.length ? (
            b.open.map((x) => (
              <div key={x.id} className={card}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-[12px] text-muted">
                      {x.requestNo} · {x.event} · {x.qty}
                    </p>
                    <Link href={`/admin/requests/${x.id}`} className="text-[15px] font-bold hover:underline">
                      {x.region} · {x.place}
                    </Link>
                    <p className="text-[12.5px] text-muted">
                      희망 {x.date} {x.slot}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[18px] font-extrabold text-brass">{won(x.fare)}</p>
                    <p className="text-[11.5px] text-muted">{x.fareNote}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => act("renotify", { requestId: x.id })} className={`${btn} bg-brand text-white`}>
                    기사 전원 재알림
                  </button>
                  <FareEdit value={x.override} onSave={(amount) => act("set_fare", { requestId: x.id, amount })} />
                  <AssignSelect drivers={activeDrivers} onPick={(driverId) => act("assign", { requestId: x.id, driverId }, "선택한 기사에게 바로 배정할까요?")} />
                </div>
              </div>
            ))
          ) : (
            <Empty text="대기 중인 콜이 없어요." />
          ))}

        {/* 진행 중 */}
        {tab === "active" &&
          (b?.active.length ? (
            b.active.map((x) => (
              <div key={x.id} className={card}>
                <JobHead x={x} />
                <p className="mt-2 text-[13px]">
                  🚚 <b>{x.driver?.name}</b> {x.driver?.phone} · <span className="font-semibold">{STATUS[x.status] ?? x.status}</span>
                  {appt(x.appointmentAt) ? ` · 방문 약속 ${appt(x.appointmentAt)}` : " · 시간 약속 전"}
                </p>
                <p className="text-[12.5px] text-muted">고객 {x.customer}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy !== null || x.status === "collecting"}
                    onClick={() => {
                      const reason = window.prompt("배차 취소 사유 (기사에게 문자로 전달)");
                      if (reason !== null) act("cancel_dispatch", { requestId: x.id, reason });
                    }}
                    className={`${btn} border border-red-200 text-red-600`}
                    title={x.status === "collecting" ? "이동 중에는 기사 변경만 가능해요" : ""}
                  >
                    배차 취소(콜 다시 열기)
                  </button>
                  {x.status !== "collecting" && <AssignSelect label="기사 변경" drivers={activeDrivers.filter((d) => d.id !== x.driver?.id)} onPick={(driverId) => act("assign", { requestId: x.id, driverId }, "이 기사로 변경할까요? 기존 기사에게도 문자가 가요.")} />}
                </div>
              </div>
            ))
          ) : (
            <Empty text="진행 중인 배차가 없어요." />
          ))}

        {/* 완료 확인 */}
        {tab === "completion" &&
          (b?.completion.length ? (
            b.completion.map((x) => (
              <div key={x.id} className={card}>
                <JobHead x={x} />
                <p className="mt-2 text-[13px]">
                  🚚 <b>{x.driver?.name}</b> · 수거 <b>{x.actualQty ?? "?"}개</b> (접수 {x.qty}) · 완료 {ago(x.completedAt)} {x.hasProof ? "· 📸 완료 사진 있음" : ""}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy !== null} onClick={() => act("approve_fare", { requestId: x.id })} className={`${btn} bg-brand text-white`}>
                    완료 확인 · {won(x.fare)} 지급 승인
                  </button>
                  <FareEdit label="금액 바꿔 승인" value={null} onSave={(amount) => amount && act("approve_fare", { requestId: x.id, amount })} />
                  <Link href={`/admin/requests/${x.id}`} className="text-[12.5px] font-semibold underline">
                    상세·사진 보기
                  </Link>
                </div>
              </div>
            ))
          ) : (
            <Empty text="완료 확인을 기다리는 건이 없어요." />
          ))}

        {/* 운임 지급 */}
        {tab === "payable" &&
          (b?.payByDriver.length ? (
            b.payByDriver.map((g) => (
              <div key={g.driver?.id ?? "-"} className={card}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-bold">
                      {g.driver?.name} <span className="text-[12.5px] font-normal text-muted">{g.driver?.phone}</span>
                    </p>
                    <p className="text-[12.5px] text-muted">
                      {g.count}건 · 세전 {won(g.gross)}
                      {s?.withholdingRate ? ` · 원천징수 ${s.withholdingRate}% 후 ${won(g.net)}` : ""}
                    </p>
                  </div>
                  <p className="text-[20px] font-extrabold text-brass">{won(g.net)}</p>
                </div>
                <ul className="mt-2 space-y-0.5 text-[12.5px] text-muted">
                  {b.payable
                    .filter((x) => x.driver?.id === g.driver?.id)
                    .map((x) => (
                      <li key={x.id}>
                        · {x.place} ({x.actualQty ?? "?"}개) {won(x.fare)}
                      </li>
                    ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <RevealAccount driverId={g.driver?.id ?? ""} />
                  <button type="button" disabled={busy !== null} onClick={() => act("mark_paid", { requestIds: g.ids }, `${g.driver?.name} 기사 ${won(g.net)} 입금 완료로 처리할까요? 기사에게 입금 문자가 가요.`)} className={`${btn} bg-brand text-white`}>
                    입금 완료 처리
                  </button>
                </div>
              </div>
            ))
          ) : (
            <Empty text="지급할 운임이 없어요." />
          ))}

        {/* 기사 */}
        {tab === "drivers" && (
          <p className="text-right text-[12.5px]">
            <Link href="/admin/drivers" className="text-muted underline">
              홈페이지 기사 지원서 보기
            </Link>
          </p>
        )}
        {tab === "drivers" && (
          <DriverRegister
            busy={busy !== null}
            onCreate={async (driver) => {
              const r = (await act("driver_create", { driver })) as { link?: string } | null;
              if (r?.link) setNewLink(r.link);
              return r;
            }}
          />
        )}
        {tab === "drivers" &&
          (b?.drivers.length ? (
            [...b.drivers]
              .sort((a, c) => (a.status === "pending" ? -1 : 0) - (c.status === "pending" ? -1 : 0))
              .map((d) => (
                <div key={d.id} className={`${card} ${d.status === "pending" ? "border-brass/50" : ""}`}>
                  <div className="flex flex-wrap items-start gap-4">
                    {d.photo && (
                      <a href={d.photo} target="_blank" rel="noopener noreferrer" className="shrink-0">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={d.photo} alt="호루 차량" className="h-24 w-32 rounded-lg object-cover" />
                      </a>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-bold">
                        {d.name} <span className="text-[12.5px] font-normal text-muted">{d.phone}</span>
                        <span className={`ml-2 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${d.status === "pending" ? "bg-amber-50 text-amber-700" : d.status === "approved" ? "bg-brand-tint text-brand-dark" : "bg-surface text-muted"}`}>
                          {DRIVER_STATUS[d.status] ?? d.status}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12.5px] text-muted">
                        호루 {d.vehicle ?? "-"} · {d.region ?? "지역 미선택"} · {d.bank ?? "계좌 미등록"} · 등록 {new Date(d.createdAt).toLocaleDateString("ko-KR")}
                      </p>
                      {d.memo && <p className="text-[12.5px] text-muted">📝 {d.memo}</p>}
                      {d.status === "approved" && (
                        <p className="text-[12.5px] text-muted">
                          진행 {d.working}건 · 미지급 {won(d.unpaid)}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        {d.status === "pending" && (
                          <>
                            <button type="button" disabled={busy !== null} onClick={() => act("driver_approve", { driverId: d.id }, `${d.name} 기사 가입을 승인할까요? (호루 차량 사진 확인)`)} className={`${btn} bg-brand text-white`}>
                              가입 승인
                            </button>
                            <button type="button" disabled={busy !== null} onClick={() => act("driver_reject", { driverId: d.id }, "가입을 거절할까요?")} className={`${btn} border border-border`}>
                              거절
                            </button>
                          </>
                        )}
                        {d.status === "approved" && (
                          <button type="button" disabled={busy !== null} onClick={() => act("driver_suspend", { driverId: d.id }, `${d.name} 기사 배차를 정지할까요?`)} className={`${btn} border border-border`}>
                            배차 정지
                          </button>
                        )}
                        {d.status === "suspended" && (
                          <button type="button" disabled={busy !== null} onClick={() => act("driver_resume", { driverId: d.id })} className={`${btn} border border-border`}>
                            정지 해제
                          </button>
                        )}
                        {d.status === "approved" && d.link && (
                          <>
                            <button type="button" disabled={busy !== null} onClick={() => act("send_link", { driverId: d.id })} className={`${btn} border border-border`}>
                              접속 링크 문자
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(d.link!);
                                setMsg(`${d.name} 기사 접속 링크를 복사했어요. 카톡으로 보내주세요.`);
                              }}
                              className={`${btn} border border-border`}
                            >
                              링크 복사
                            </button>
                            <button type="button" disabled={busy !== null} onClick={() => act("rotate_link", { driverId: d.id }, "새 링크를 발급할까요? 이전 링크와 기존 접속은 모두 끊기고, 새 링크가 문자로 가요.")} className={`${btn} border border-border`}>
                              링크 재발급
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={() => {
                            const memo = window.prompt("관제 메모 (예: 주 활동 시간, 특이사항)", d.memo ?? "");
                            if (memo !== null) act("driver_update", { driverId: d.id, driver: { memo } });
                          }}
                          className={`${btn} border border-border`}
                        >
                          메모
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
          ) : (
            <Empty text="등록된 기사가 없어요. 위에서 기사를 등록하면 접속 링크가 문자로 가요." />
          ))}
      </div>
    </div>
  );
}

const BANKS = ["국민은행", "신한은행", "우리은행", "하나은행", "농협은행", "기업은행", "SC제일은행", "카카오뱅크", "토스뱅크", "케이뱅크", "새마을금고", "우체국", "수협은행", "부산은행", "대구은행", "광주은행", "전북은행", "경남은행", "제주은행", "신협"];

/** 기사 등록(내부): 등록 즉시 활동 상태 + 전용 접속 링크 문자 → 기사는 링크 한 번으로 바로 대시보드 */
function DriverRegister({ onCreate, busy }: { onCreate: (d: Record<string, unknown>) => Promise<unknown>; busy: boolean }) {
  const empty = { name: "", phone: "", vehicleNumber: "", region: "", bank: "", holder: "", account: "", memo: "" };
  const [f, setF] = useState(empty);
  const [open, setOpen] = useState(false);
  const [sendLink, setSendLink] = useState(true);
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const input = "h-10 w-full rounded-lg border border-border bg-white px-3 text-[13.5px]";
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-xl border-2 border-dashed border-brass/50 bg-white py-4 text-[14.5px] font-bold">
        ＋ 기사 등록 (화환 전용 호루)
      </button>
    );
  }
  return (
    <div className="rounded-xl border-2 border-brass/50 bg-white p-4">
      <p className="text-[15px] font-bold">기사 등록</p>
      <p className="mt-0.5 text-[12.5px] text-muted">등록하면 바로 활동 상태가 되고, 기사님께 전용 접속 링크가 문자로 가요. 링크를 누르면 로그인 없이 바로 대시보드로 들어가요.</p>
      <div className="mt-3 grid gap-2 md:grid-cols-4">
        <input className={input} placeholder="이름 *" value={f.name} onChange={set("name")} />
        <input className={input} placeholder="휴대폰 *" inputMode="tel" value={f.phone} onChange={set("phone")} />
        <input className={input} placeholder="호루 차량번호 *" value={f.vehicleNumber} onChange={set("vehicleNumber")} />
        <input className={input} placeholder="주 활동 지역" value={f.region} onChange={set("region")} />
        <select className={input} value={f.bank} onChange={set("bank")}>
          <option value="">은행 (선택)</option>
          {BANKS.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <input className={input} placeholder="예금주" value={f.holder} onChange={set("holder")} />
        <input className={input} placeholder="계좌번호" inputMode="numeric" value={f.account} onChange={set("account")} />
        <input className={input} placeholder="메모" value={f.memo} onChange={set("memo")} />
      </div>
      <label className="mt-3 flex items-center gap-2 text-[13px]">
        <input type="checkbox" checked={sendLink} onChange={(e) => setSendLink(e.target.checked)} /> 등록 즉시 접속 링크 문자 보내기
      </label>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const r = await onCreate({ ...f, sendLink });
            if (r) {
              setF(empty);
              setOpen(false);
            }
          }}
          className="h-10 rounded-lg bg-brand px-4 text-[13.5px] font-semibold text-white disabled:opacity-50"
        >
          등록
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-10 rounded-lg border border-border px-4 text-[13.5px]">
          취소
        </button>
      </div>
    </div>
  );
}

function JobHead({ x }: { x: Item }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-[12px] text-muted">
          {x.requestNo} · {x.event} · {x.qty}
        </p>
        <Link href={`/admin/requests/${x.id}`} className="text-[15px] font-bold hover:underline">
          {x.region} · {x.place}
        </Link>
        <p className="text-[12.5px] text-muted">
          희망 {x.date} {x.slot}
        </p>
      </div>
      <p className="text-[18px] font-extrabold text-brass">{won(x.fare)}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-xl border border-border bg-white px-5 py-10 text-center text-[13.5px] text-muted">{text}</p>;
}

function AssignSelect({ drivers, onPick, label = "직접 배정" }: { drivers: Driver[]; onPick: (id: string) => void; label?: string }) {
  return (
    <select
      value=""
      onChange={(e) => e.target.value && onPick(e.target.value)}
      className="h-9 rounded-lg border border-border bg-white px-2 text-[13px]"
      disabled={drivers.length === 0}
    >
      <option value="">{drivers.length ? `${label}…` : "배정 가능한 기사 없음"}</option>
      {drivers.map((d) => (
        <option key={d.id} value={d.id}>
          {d.name} · 호루 {d.vehicle ?? "-"} {d.working ? `(진행 ${d.working})` : ""}
        </option>
      ))}
    </select>
  );
}

function FareEdit({ value, onSave, label = "운임 지정" }: { value: number | null; onSave: (amount: number | null) => void; label?: string }) {
  const [v, setV] = useState(value ? String(value) : "");
  return (
    <span className="flex items-center gap-1">
      <input value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="금액(원)" className="h-9 w-28 rounded-lg border border-border px-2 text-[13px] tabular-nums" />
      <button type="button" onClick={() => onSave(v ? Number(v) : null)} className="h-9 rounded-lg border border-border px-2.5 text-[12.5px] font-semibold">
        {label}
      </button>
    </span>
  );
}

function RevealAccount({ driverId }: { driverId: string }) {
  const [acc, setAcc] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return acc ? (
    <span className="flex items-center gap-2 rounded-lg bg-surface px-3 text-[13px] font-semibold">
      {acc}
      <button type="button" onClick={() => navigator.clipboard?.writeText(acc.replace(/\s*\(.*\)$/, ""))} className="text-[12px] underline">
        복사
      </button>
    </span>
  ) : (
    <button
      type="button"
      onClick={async () => {
        const res = await fetch("/api/admin/dispatch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reveal_account", driverId }) });
        const json = await res.json().catch(() => ({}));
        if (res.ok) setAcc(json.account);
        else setErr(json.error ?? "계좌를 불러오지 못했어요.");
      }}
      className="h-9 rounded-lg border border-border px-3 text-[13px] font-semibold"
    >
      {err ?? "계좌 보기"}
    </button>
  );
}
