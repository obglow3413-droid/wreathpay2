import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { auditLog, isAdminUser } from "@/lib/adminAuth";
import { isSmsConfigured, notifyStatusChange } from "@/lib/notify";
import { decryptAccount } from "@/lib/payoutAccount";
import { RIBBON_PHOTO_BUCKET } from "@/lib/ribbon";
import {
  POOL_STATUSES,
  computeFare,
  driverLinkUrl,
  eventLabel,
  getFareConfig,
  netOf,
  notifyDriversNewCall,
  qtyLabel,
  regionOf,
  sendDriverLink,
  smsDriver,
  won,
} from "@/lib/dispatch";
import { digits, findDriverByPhone } from "@/lib/driverSession";
import { BANKS, encryptAccount, isAccountStorageConfigured } from "@/lib/payoutAccount";

export const dynamic = "force-dynamic";

/* eslint-disable @typescript-eslint/no-explicit-any */
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const kstDate = (o = 0) => new Date(Date.now() + 9 * 3600_000 + o * 86400_000).toISOString().slice(0, 10);

async function requireAdmin() {
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user || !(await isAdminUser(user.id))) return null;
  return user;
}

const REQ_COLS =
  "id, request_no, status, event_type, place_name, address, address_detail, address_lat, address_lng, pickup_date, pickup_time_slot, quantity_range, customer_note, created_at, customers(name, phone)";

/** 중앙관제 보드: 배차 승인 대기 / 콜 대기 / 진행 중 / 완료 확인 / 지급 대기 / 기사 */
export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
  const svc = await createServiceRoleClient();
  const cfg = await getFareConfig(svc);

  const { data: drivers } = await svc
    .from("drivers")
    .select("id, name, phone, status, is_active, vehicle_number, vehicle_type, vehicle_photo_path, region, bank_name, account_holder, account_enc, sms_opt_in, created_at, approved_at, access_token, admin_memo")
    .order("created_at", { ascending: false });
  const byId = new Map((drivers ?? []).map((d) => [d.id, d]));
  const driverBrief = (id: string | null) => {
    const d = id ? byId.get(id) : null;
    return d ? { id: d.id, name: d.name, phone: d.phone, vehicle: d.vehicle_number } : null;
  };

  // 기사가 잡은 모든 진행 건
  const { data: pos } = await svc
    .from("pickup_orders")
    .select(`*, estimate_requests!inner(${REQ_COLS})`)
    .not("driver_id", "is", null)
    .neq("estimate_requests.status", "cancelled")
    .order("updated_at", { ascending: false })
    .limit(400);

  const shape = (po: any) => {
    const r = one(po.estimate_requests) as any;
    const c = one(r.customers) as any;
    return {
      id: r.id,
      requestNo: r.request_no,
      status: r.status,
      event: eventLabel(r.event_type),
      place: r.place_name,
      region: regionOf(r.address),
      address: [r.address, r.address_detail].filter(Boolean).join(" "),
      date: r.pickup_date,
      slot: r.pickup_time_slot,
      qty: qtyLabel(r.quantity_range),
      actualQty: po.actual_quantity,
      customer: c ? `${c.name} ${c.phone}` : "",
      driver: driverBrief(po.driver_id),
      fare: Number(po.driver_fare) || 0,
      fareDetail: po.fare_detail,
      dispatchState: po.dispatch_state,
      fareState: po.fare_state,
      claimedAt: po.claimed_at,
      appointmentAt: po.scheduled_pickup_at,
      completedAt: po.completed_at,
      paidAt: po.fare_paid_at,
      hasProof: Boolean(po.completion_photo_path),
    };
  };
  const all = (pos ?? []).map(shape);

  const requested = all.filter((x) => x.dispatchState === "requested");
  const active = all.filter((x) => x.dispatchState === "approved" && ["customer_approved", "dispatch_pending", "dispatched", "collecting", "received", "estimating", "estimated"].includes(x.status));
  const completion = all.filter((x) => x.fareState === "pending");
  const payable = all.filter((x) => x.fareState === "approved");
  const monthStart = new Date(`${kstDate().slice(0, 7)}-01T00:00:00+09:00`);
  const paidMonth = all.filter((x) => x.fareState === "paid" && x.paidAt && new Date(x.paidAt) >= monthStart);

  // 콜 대기(아무도 안 잡음)
  const { data: pool } = await svc
    .from("estimate_requests")
    .select(`${REQ_COLS}, pickup_orders(driver_id, fare_override)`)
    .in("status", POOL_STATUSES)
    .gte("pickup_date", kstDate(-1))
    .order("created_at", { ascending: false })
    .limit(60);
  const open = (pool ?? [])
    .filter((r: any) => !one(r.pickup_orders)?.driver_id)
    .map((r: any) => {
      const po = one(r.pickup_orders) as any;
      const fare = computeFare(cfg, { address: r.address, lat: r.address_lat, lng: r.address_lng }, po?.fare_override);
      return {
        id: r.id,
        requestNo: r.request_no,
        event: eventLabel(r.event_type),
        place: r.place_name,
        region: regionOf(r.address),
        date: r.pickup_date,
        slot: r.pickup_time_slot,
        qty: qtyLabel(r.quantity_range),
        fare: fare.total,
        fareNote: fare.override ? "직접 지정" : `퀵 ${won(fare.quick)} + ${won(fare.bonus)} · 약 ${fare.km}km${fare.kmEstimated ? "(추정)" : ""}`,
        override: po?.fare_override ?? null,
        createdAt: r.created_at,
      };
    });

  // 기사 목록 (가입 대기는 차량 사진 포함)
  const driverList = await Promise.all(
    (drivers ?? []).map(async (d) => {
      let photo: string | null = null;
      if (d.status === "pending" && d.vehicle_photo_path) {
        const { data } = await svc.storage.from(RIBBON_PHOTO_BUCKET).createSignedUrl(d.vehicle_photo_path, 3600);
        photo = data?.signedUrl ?? null;
      }
      const mine = all.filter((x) => x.driver?.id === d.id);
      return {
        id: d.id,
        name: d.name,
        phone: d.phone,
        status: d.status,
        active: d.is_active,
        vehicle: d.vehicle_number,
        region: d.region,
        bank: d.bank_name ? `${d.bank_name} · ${d.account_holder ?? ""}` : null,
        hasAccount: Boolean(d.account_enc),
        smsOptIn: d.sms_opt_in !== false,
        photo,
        memo: d.admin_memo,
        link: d.status === "approved" && d.access_token ? driverLinkUrl(d.access_token) : null,
        createdAt: d.created_at,
        working: mine.filter((x) => x.dispatchState && !["pending", "approved", "paid"].includes(x.fareState ?? "none")).length,
        unpaid: mine.filter((x) => x.fareState === "pending" || x.fareState === "approved").reduce((s, x) => s + x.fare, 0),
      };
    })
  );

  const payByDriver = Object.values(
    payable.reduce<Record<string, { driver: any; count: number; gross: number; net: number; ids: string[] }>>((acc, x) => {
      const k = x.driver?.id ?? "-";
      acc[k] ??= { driver: x.driver, count: 0, gross: 0, net: 0, ids: [] };
      acc[k].count++;
      acc[k].gross += x.fare;
      acc[k].ids.push(x.id);
      return acc;
    }, {})
  ).map((g) => ({ ...g, net: netOf(g.gross, cfg) }));

  return NextResponse.json({
    requested,
    open,
    active,
    completion,
    payable,
    payByDriver,
    drivers: driverList,
    summary: {
      requested: requested.length,
      open: open.length,
      active: active.length,
      completion: completion.length,
      payableAmount: payable.reduce((s, x) => s + x.fare, 0),
      paidMonthAmount: paidMonth.reduce((s, x) => s + x.fare, 0),
      pendingDrivers: driverList.filter((d) => d.status === "pending").length,
      withholdingRate: cfg.withholdingRate,
      smsConfigured: isSmsConfigured(),
    },
  });
}

type Body = {
  action: string;
  driver?: { name?: string; phone?: string; vehicleNumber?: string; region?: string; bank?: string; holder?: string; account?: string; memo?: string; sendLink?: boolean };
  requestId?: string;
  requestIds?: string[];
  driverId?: string;
  amount?: number | null;
  reason?: string;
  renotify?: boolean;
};

/** 관제 처리: 승인·취소·재배정·운임 확인·지급·기사 관리 */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (!user) return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const svc = await createServiceRoleClient();
  const now = new Date().toISOString();

  const loadPo = async (id: string) => {
    const { data } = await svc.from("pickup_orders").select(`*, estimate_requests(${REQ_COLS})`).eq("estimate_request_id", id).maybeSingle();
    const r = data ? (one(data.estimate_requests) as any) : null;
    const d = data?.driver_id ? (await svc.from("drivers").select("id, name, phone").eq("id", data.driver_id).maybeSingle()).data : null;
    return { po: data as any, r, d };
  };

  try {
    switch (b.action) {
      // ---------------- 배차
      case "approve_dispatch": {
        const { po, r, d } = await loadPo(b.requestId!);
        if (!po || po.dispatch_state !== "requested" || !d) return NextResponse.json({ error: "승인 대기 건이 아니에요." }, { status: 409 });
        await svc.from("pickup_orders").update({ dispatch_state: "approved", approved_at: now, updated_at: now }).eq("id", po.id);
        await svc.from("estimate_requests").update({ status: "dispatched", updated_at: now }).eq("id", r.id).in("status", POOL_STATUSES);
        await notifyStatusChange(r.id, "dispatched");
        await smsDriver(d.phone, `배차 승인 ✅ ${regionOf(r.address)} ${r.place_name} · 운임 ${won(po.driver_fare ?? 0)}\n앱에서 고객에게 전화해 방문 시간을 정해주세요.`);
        await auditLog(user.id, "dispatch.approve", r.id, { driver: d.id });
        return NextResponse.json({ ok: true, message: `${d.name} 기사 배차 승인` });
      }
      case "reject_dispatch":
      case "cancel_dispatch": {
        const { po, r, d } = await loadPo(b.requestId!);
        if (!po?.driver_id) return NextResponse.json({ error: "배정된 기사가 없어요." }, { status: 409 });
        if (["collected", "settled"].includes(r.status) || po.fare_state !== "none") {
          return NextResponse.json({ error: "수거 완료된 건은 배차 취소할 수 없어요." }, { status: 409 });
        }
        await svc
          .from("pickup_orders")
          .update({ driver_id: null, dispatch_state: null, scheduled_pickup_at: null, eta_at: null, claimed_at: null, approved_at: null, driver_fare: null, fare_detail: null, updated_at: now })
          .eq("id", po.id);
        await svc.from("estimate_requests").update({ status: "dispatch_pending", notified_status: null, updated_at: now }).eq("id", r.id);
        const why = (b.reason ?? "").trim().slice(0, 80);
        await smsDriver(
          d?.phone,
          `${b.action === "reject_dispatch" ? "배차 요청이 승인되지 않았어요" : "배차가 관제에서 취소됐어요"} · ${r.place_name}${why ? `\n사유: ${why}` : ""}`
        );
        if (b.renotify !== false) await notifyDriversNewCall(r.id, { excludeDriverId: d?.id, again: true });
        await auditLog(user.id, `dispatch.${b.action === "reject_dispatch" ? "reject" : "cancel"}`, r.id, { driver: d?.id ?? null, reason: why });
        return NextResponse.json({ ok: true, message: "배차를 취소하고 콜을 다시 열었어요." });
      }
      case "assign": {
        // 관제 직접 배정(오류 수정·긴급 건). 바로 승인 상태.
        const { po, r } = await loadPo(b.requestId!);
        const { data: d } = await svc.from("drivers").select("id, name, phone, status, is_active").eq("id", b.driverId!).maybeSingle();
        if (!r || !d || d.status !== "approved" || !d.is_active) return NextResponse.json({ error: "승인된 기사를 선택해 주세요." }, { status: 400 });
        if (r.status === "collecting" || ["collected", "settled", "cancelled"].includes(r.status)) return NextResponse.json({ error: "지금은 기사를 바꿀 수 없어요." }, { status: 409 });
        const prev = po?.driver_id && po.driver_id !== d.id ? (await svc.from("drivers").select("phone").eq("id", po.driver_id).maybeSingle()).data : null;
        const cfg = await getFareConfig(svc);
        const fare = computeFare(cfg, { address: r.address, lat: r.address_lat, lng: r.address_lng }, po?.fare_override);
        await svc.from("pickup_orders").upsert(
          {
            estimate_request_id: r.id,
            driver_id: d.id,
            dispatch_state: "approved",
            claimed_at: now,
            approved_at: now,
            driver_fare: fare.total,
            fare_detail: { km: fare.km, quick: fare.quick, bonus: fare.bonus, override: fare.override, byAdmin: true },
            fare_state: "none",
            updated_at: now,
          },
          { onConflict: "estimate_request_id" }
        );
        await svc.from("estimate_requests").update({ status: "dispatched", updated_at: now }).eq("id", r.id);
        await notifyStatusChange(r.id, "dispatched");
        if (prev) await smsDriver(prev.phone, `배차가 다른 기사님께 변경됐어요 · ${r.place_name}`);
        await smsDriver(d.phone, `관제 배정 ✅ ${regionOf(r.address)} ${r.place_name} · 운임 ${won(fare.total)}\n앱에서 고객에게 전화해 방문 시간을 정해주세요.`);
        await auditLog(user.id, "dispatch.assign", r.id, { driver: d.id });
        return NextResponse.json({ ok: true, message: `${d.name} 기사에게 배정했어요.` });
      }
      case "renotify": {
        const n = await notifyDriversNewCall(b.requestId!, { again: true });
        return NextResponse.json({ ok: true, message: n ? `기사 ${n}명에게 문자를 보냈어요.` : "보낸 문자가 없어요(승인 기사·문자 설정 확인)." });
      }
      case "set_fare": {
        const v = b.amount == null || b.amount === 0 ? null : Math.round(Number(b.amount));
        if (v !== null && (!Number.isFinite(v) || v < 0 || v > 2_000_000)) return NextResponse.json({ error: "금액을 확인해 주세요." }, { status: 400 });
        await svc.from("pickup_orders").upsert({ estimate_request_id: b.requestId! }, { onConflict: "estimate_request_id", ignoreDuplicates: true });
        await svc.from("pickup_orders").update({ fare_override: v, updated_at: now }).eq("estimate_request_id", b.requestId!).is("driver_id", null);
        return NextResponse.json({ ok: true, message: v ? "운임을 지정했어요." : "자동 운임으로 되돌렸어요." });
      }

      // ---------------- 운임
      case "approve_fare": {
        const { po, r, d } = await loadPo(b.requestId!);
        if (!po || po.fare_state !== "pending") return NextResponse.json({ error: "완료 확인 대기 건이 아니에요." }, { status: 409 });
        const amount = b.amount && b.amount > 0 ? Math.round(b.amount) : po.driver_fare;
        await svc.from("pickup_orders").update({ fare_state: "approved", fare_approved_at: now, driver_fare: amount, updated_at: now }).eq("id", po.id);
        await smsDriver(d?.phone, `수거 완료 확인 · ${r.place_name} · 운임 ${won(amount ?? 0)} 지급 예정`);
        await auditLog(user.id, "fare.approve", r.id, { amount });
        return NextResponse.json({ ok: true, message: "완료 확인 · 지급 예정으로 옮겼어요." });
      }
      case "mark_paid": {
        const ids = (b.requestIds ?? (b.requestId ? [b.requestId] : [])).slice(0, 200);
        const { data: rows } = await svc
          .from("pickup_orders")
          .update({ fare_state: "paid", fare_paid_at: now, updated_at: now })
          .in("estimate_request_id", ids)
          .eq("fare_state", "approved")
          .select("driver_id, driver_fare");
        const per = new Map<string, number>();
        (rows ?? []).forEach((x) => per.set(x.driver_id, (per.get(x.driver_id) ?? 0) + (Number(x.driver_fare) || 0)));
        const cfg = await getFareConfig(svc);
        for (const [driverId, gross] of per) {
          const { data: d } = await svc.from("drivers").select("phone").eq("id", driverId).maybeSingle();
          await smsDriver(d?.phone, `운임 입금 완료 💰 ${won(netOf(gross, cfg))}${cfg.withholdingRate ? ` (세전 ${won(gross)})` : ""}`);
        }
        await auditLog(user.id, "fare.paid", null, { ids, count: rows?.length ?? 0 });
        return NextResponse.json({ ok: true, message: `${rows?.length ?? 0}건 지급 완료 처리했어요.` });
      }
      case "reveal_account": {
        const { data: d } = await svc.from("drivers").select("name, bank_name, account_holder, account_enc").eq("id", b.driverId!).maybeSingle();
        if (!d?.account_enc) return NextResponse.json({ error: "등록된 계좌가 없어요." }, { status: 404 });
        await auditLog(user.id, "driver.account.reveal", b.driverId!, {});
        return NextResponse.json({ ok: true, account: `${d.bank_name} ${decryptAccount(d.account_enc)} (${d.account_holder})` });
      }

      // ---------------- 기사
      case "driver_approve":
      case "driver_resume": {
        const { data: d } = await svc.from("drivers").update({ status: "approved", is_active: true, approved_at: now }).eq("id", b.driverId!).select("name, phone").single();
        if (b.action === "driver_approve") await smsDriver(d?.phone, `${d?.name} 기사님, 가입이 승인됐어요 🎉 이제 새 콜을 받을 수 있어요.`);
        await auditLog(user.id, b.action === "driver_approve" ? "driver.approve" : "driver.resume", b.driverId!, {});
        return NextResponse.json({ ok: true, message: "승인했어요. 기사님 앱이 자동으로 열려요." });
      }
      case "driver_reject":
      case "driver_suspend": {
        await svc
          .from("drivers")
          .update({ status: b.action === "driver_reject" ? "rejected" : "suspended", is_active: false })
          .eq("id", b.driverId!);
        await auditLog(user.id, b.action === "driver_reject" ? "driver.reject" : "driver.suspend", b.driverId!, { reason: b.reason ?? null });
        return NextResponse.json({ ok: true, message: b.action === "driver_reject" ? "가입을 거절했어요." : "배차를 정지했어요." });
      }
      case "driver_create": {
        // 기사 정보는 관제(내부)에서 등록한다. 등록 즉시 승인 상태 + 전용 접속 링크 문자 발송.
        const f = b.driver ?? {};
        const name = String(f.name ?? "").trim().slice(0, 30);
        const phone = digits(String(f.phone ?? ""));
        const vehicleNumber = String(f.vehicleNumber ?? "").trim().slice(0, 20);
        if (name.length < 2) return NextResponse.json({ error: "이름을 입력해 주세요." }, { status: 400 });
        if (!/^01\d{8,9}$/.test(phone)) return NextResponse.json({ error: "휴대폰 번호를 확인해 주세요." }, { status: 400 });
        if (vehicleNumber.length < 4) return NextResponse.json({ error: "호루 차량번호를 입력해 주세요." }, { status: 400 });
        if ((await findDriverByPhone(svc, phone)).some((x) => x.status !== "rejected")) {
          return NextResponse.json({ error: "이미 등록된 번호예요." }, { status: 409 });
        }
        const account = digits(String(f.account ?? ""));
        const bank = String(f.bank ?? "");
        const holder = String(f.holder ?? "").trim().slice(0, 30);
        const withAccount = Boolean(bank && (BANKS as readonly string[]).includes(bank) && holder && account.length >= 8 && isAccountStorageConfigured());
        const { data: created, error } = await svc
          .from("drivers")
          .insert({
            name,
            phone,
            vehicle_number: vehicleNumber,
            vehicle_type: "호루",
            region: String(f.region ?? "").trim().slice(0, 50) || null,
            admin_memo: String(f.memo ?? "").trim().slice(0, 200) || null,
            status: "approved",
            is_active: true,
            approved_at: now,
            ...(withAccount ? { bank_name: bank, account_holder: holder, account_enc: encryptAccount(account) } : {}),
          })
          .select("id, name, phone, access_token")
          .single();
        if (error || !created) throw error;
        const sent = f.sendLink === false ? false : await sendDriverLink(created);
        await auditLog(user.id, "driver.create", created.id, { name, vehicleNumber });
        return NextResponse.json({
          ok: true,
          link: driverLinkUrl(created.access_token),
          message: `${name} 기사 등록 완료${sent ? " · 접속 링크 문자 발송" : " · 링크를 복사해 전달해 주세요"}`,
        });
      }
      case "driver_update": {
        const f = b.driver ?? {};
        const patch: Record<string, unknown> = {};
        if (f.name) patch.name = String(f.name).trim().slice(0, 30);
        if (f.vehicleNumber) patch.vehicle_number = String(f.vehicleNumber).trim().slice(0, 20);
        if (f.region !== undefined) patch.region = String(f.region).trim().slice(0, 50) || null;
        if (f.memo !== undefined) patch.admin_memo = String(f.memo).trim().slice(0, 200) || null;
        if (f.bank && f.account) {
          const account = digits(String(f.account));
          if (!(BANKS as readonly string[]).includes(f.bank) || account.length < 8 || !f.holder) return NextResponse.json({ error: "계좌 정보를 확인해 주세요." }, { status: 400 });
          if (!isAccountStorageConfigured()) return NextResponse.json({ error: "계좌 저장 설정(PAYOUT_ENC_KEY)이 필요해요." }, { status: 503 });
          Object.assign(patch, { bank_name: f.bank, account_holder: String(f.holder).trim().slice(0, 30), account_enc: encryptAccount(account) });
        }
        if (!Object.keys(patch).length) return NextResponse.json({ error: "변경할 내용이 없어요." }, { status: 400 });
        await svc.from("drivers").update(patch).eq("id", b.driverId!);
        await auditLog(user.id, "driver.update", b.driverId!, { fields: Object.keys(patch) });
        return NextResponse.json({ ok: true, message: "기사 정보를 저장했어요." });
      }
      case "send_link": {
        const { data: d } = await svc.from("drivers").select("name, phone, access_token, status").eq("id", b.driverId!).maybeSingle();
        if (!d || d.status !== "approved") return NextResponse.json({ error: "활동 중인 기사만 보낼 수 있어요." }, { status: 409 });
        const ok = await sendDriverLink(d);
        return ok ? NextResponse.json({ ok: true, message: "접속 링크를 문자로 보냈어요." }) : NextResponse.json({ error: "문자를 보내지 못했어요(문자 설정 확인)." }, { status: 502 });
      }
      case "rotate_link": {
        // 링크가 새거나 휴대폰을 바꿨을 때: 새 링크 발급 → 이전 링크·접속 모두 끊김
        const token = crypto.randomBytes(16).toString("hex");
        const { data: d } = await svc.from("drivers").update({ access_token: token }).eq("id", b.driverId!).select("name, phone, access_token, status").single();
        if (d?.status === "approved") await sendDriverLink(d);
        await auditLog(user.id, "driver.rotate_link", b.driverId!, {});
        return NextResponse.json({ ok: true, message: "새 링크를 발급하고 문자로 보냈어요. 이전 링크는 더 이상 열리지 않아요." });
      }
      default:
        return NextResponse.json({ error: "알 수 없는 요청이에요." }, { status: 400 });
    }
  } catch (e) {
    console.error("[admin dispatch]", b.action, e);
    return NextResponse.json({ error: "처리하지 못했어요." }, { status: 500 });
  }
}
