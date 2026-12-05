import Link from "next/link";
import CirculationForm from "@/components/admin/CirculationForm";
import { notFound } from "next/navigation";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import RequestDetailForm from "@/components/admin/RequestDetailForm";
import CancelRequestButton from "@/components/admin/CancelRequestButton";
import CustomerCopyPanel from "@/components/admin/CustomerCopyPanel";
import PurchaseOrderCard, { type PurchaseOrderData } from "@/components/admin/PurchaseOrderCard";
import DispatchFareCard from "@/components/admin/DispatchFareCard";
import { computeFare, getFareConfig } from "@/lib/fare";
import { CANCEL_ACTION, type CancelInfo } from "@/lib/requestCancel";
import { EVENT_TYPE_LABEL, QUANTITY_RANGE_LABEL, type EventType, type QuantityRange } from "@/lib/types";

export default async function AdminRequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (!isSupabaseConfigured()) {
    return (
      <div>
        <BackLink />
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-[13.5px] text-amber-700">
          Supabase가 연결되면 신청 상세 정보를 확인할 수 있어요.
        </div>
      </div>
    );
  }

  const supabase = await createClient();

  const { data: requestRow } = await supabase
    .from("estimate_requests")
    .select(
      "*, customers(name, phone), estimate_images(id, storage_path, sort_order), pickup_orders(*), payouts(*)"
    )
    .eq("id", id)
    .single();

  if (!requestRow) notFound();

  const { data: gradePrices } = await supabase
    .from("grade_prices")
    .select("unit_price, wreath_grades(code, label)")
    .eq("is_current", true);

  const { data: drivers } = await supabase
    .from("drivers")
    .select("id, name, phone, vehicle_number")
    .eq("is_active", true);

  const images = (requestRow.estimate_images ?? []) as { id: string; storage_path: string }[];
  const storageClient = await createServiceRoleClient();
  const imageUrls = await Promise.all(
    images.map(async (img) => {
      const { data } = await storageClient.storage
        .from("estimate-photos")
        .createSignedUrl(img.storage_path, 60 * 60);
      return data?.signedUrl ?? null;
    })
  );

  const customer = (Array.isArray(requestRow.customers) ? requestRow.customers[0] : requestRow.customers) as
    | { name: string; phone: string }
    | null;
  const po = Array.isArray(requestRow.pickup_orders) ? requestRow.pickup_orders[0] : requestRow.pickup_orders;
  const quantityLabel = QUANTITY_RANGE_LABEL[requestRow.quantity_range as QuantityRange] ?? String(requestRow.quantity_range ?? "-");
  const quantityText = po?.actual_quantity ? `${quantityLabel} (실수량 ${po.actual_quantity}개)` : quantityLabel;
  const fullAddress = [requestRow.address, requestRow.address_detail].filter(Boolean).join(" ");
  const copyItems = [
    { label: "이름", value: customer?.name || "-" },
    { label: "연락처", value: customer?.phone || "-" },
    { label: "주소", value: fullAddress || "-" },
    { label: "장소", value: requestRow.place_name || "-" },
    { label: "수량", value: quantityText },
    { label: "요청일", value: [requestRow.pickup_date, requestRow.pickup_time_slot].filter(Boolean).join(" ") || "-" },
  ];

  const kst = (v: string | Date) =>
    new Date(v).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  const assignedDriver = po?.driver_id ? (drivers ?? []).find((d) => d.id === po.driver_id) : null;
  const eventType = requestRow.event_type as EventType;
  // 수거일정: 고객 희망일·시간대 + 관리자가 배차에서 정한 확정 시각(입력값 그대로의 벽시계 시각으로 저장됨)
  const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
  const fmtDate = (ymd: string) => {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!y || !m || !d) return ymd;
    return `${m}월 ${d}일(${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
  };
  const sched = typeof po?.scheduled_pickup_at === "string" ? po.scheduled_pickup_at.slice(0, 16) : "";
  const schedDate = sched ? sched.slice(0, 10) : "";
  const schedTime = sched ? sched.slice(11, 16) : "";
  const wishText = [requestRow.pickup_date ? fmtDate(requestRow.pickup_date) : "", requestRow.pickup_time_slot]
    .filter(Boolean)
    .join(" ");
  const schedule = sched
    ? { main: `${fmtDate(schedDate)} ${schedTime}`, sub: `수거 확정 · 고객 희망 ${wishText || "-"}`, confirmed: true }
    : { main: wishText || "일정 미정", sub: "고객 희망 시간대 · 정확한 시각은 배차에서 입력", confirmed: false };

  const purchaseOrder: PurchaseOrderData = {
    orderNo: requestRow.request_no,
    issuedAt: kst(new Date()),
    eventLabel: `${EVENT_TYPE_LABEL[eventType] ?? "기타"} 화환`,
    tone: eventType === "funeral" ? "funeral" : "celebration",
    schedule,
    rows: [
      { label: "접수일시", value: requestRow.created_at ? kst(requestRow.created_at) : "-" },
      { label: "고객명", value: customer?.name || "-" },
      { label: "연락처", value: customer?.phone || "-" },
      { label: "수거장소", value: requestRow.place_name || "-" },
      { label: "주소", value: fullAddress || "-" },
      { label: "수거일정", value: schedule.confirmed ? `${schedule.main} (확정)` : `${schedule.main} (희망)` },
      { label: "수량", value: quantityText },
      { label: "리본회수", value: requestRow.ribbon_wanted ? "고객 리본 회수 희망" : "해당 없음" },
      {
        label: "배정기사",
        value: assignedDriver
          ? [assignedDriver.name, assignedDriver.phone, assignedDriver.vehicle_number].filter(Boolean).join(" · ")
          : "미배정",
      },
    ],
    note: (requestRow.customer_note ?? "").trim(),
  };

  const fareCfg = await getFareConfig(storageClient);
  const autoFare = computeFare(fareCfg, {
    quantity: requestRow.quantity_range,
    address: requestRow.address ?? "",
    lat: requestRow.address_lat,
    lng: requestRow.address_lng,
  });
  const poAny = (po ?? {}) as { fare_override?: number | null; driver_fare?: number | null; claimed_at?: string | null };

  const isCancelled = requestRow.status === "cancelled";
  let cancelInfo: CancelInfo | null = null;
  if (isCancelled) {
    const { data: logs } = await storageClient
      .from("admin_audit_log")
      .select("detail, created_at")
      .eq("action", CANCEL_ACTION)
      .eq("target_id", id)
      .order("created_at", { ascending: false })
      .limit(1);
    const d = (logs?.[0]?.detail ?? null) as { reason?: string; memo?: string; prevStatus?: string } | null;
    cancelInfo = { reason: d?.reason ?? null, memo: d?.memo ?? null, prevStatus: d?.prevStatus ?? null, at: logs?.[0]?.created_at ?? null };
  }

  return (
    <div>
      <BackLink />
      {isCancelled && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-[13.5px] text-red-700">
          <b>취소된 접수</b>
          {cancelInfo?.reason ? ` · 사유: ${cancelInfo.reason}` : ""}
          {cancelInfo?.memo ? ` · 메모: ${cancelInfo.memo}` : ""}
          {cancelInfo?.at ? ` · ${new Date(cancelInfo.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })}` : ""}
        </div>
      )}
      {!isCancelled && <PurchaseOrderCard data={purchaseOrder} />}
      {!isCancelled && (
        <DispatchFareCard
          requestId={id}
          computed={autoFare.total}
          detail={`${autoFare.vehicleLabel} · 약 ${autoFare.km}km${autoFare.kmEstimated ? "(추정)" : ""} · 퀵 ${autoFare.quick.toLocaleString()} + 추가 ${autoFare.bonus.toLocaleString()}`}
          override={poAny.fare_override ?? null}
          locked={assignedDriver ? (poAny.driver_fare ?? null) : null}
          driverName={assignedDriver?.name ?? null}
          claimedAt={poAny.claimed_at ?? null}
        />
      )}
      <CustomerCopyPanel items={copyItems} />
      <div className="mt-4 max-w-xs">
        <CancelRequestButton
          requestId={id}
          requestNo={requestRow.request_no}
          quantityLabel={quantityText}
          cancelled={isCancelled}
          variant="full"
        />
      </div>
      <RequestDetailForm
        request={requestRow}
        imageUrls={imageUrls.filter((u): u is string => Boolean(u))}
        gradePrices={
          (gradePrices ?? []) as unknown as {
            unit_price: number;
            wreath_grades: { code: string; label: string };
          }[]
        }
        drivers={drivers ?? []}
      />
      <CirculationForm
        requestId={id}
        initial={(() => {
          const po = Array.isArray(requestRow.pickup_orders) ? requestRow.pickup_orders[0] : requestRow.pickup_orders;
          return { reuse: po?.reuse_count ?? null, discard: po?.discard_count ?? null };
        })()}
      />
    </div>
  );
}

function BackLink() {
  return (
    <Link href="/admin/requests" className="text-[13.5px] text-muted">
      ← 신청목록으로
    </Link>
  );
}
