import Link from "next/link";
import CirculationForm from "@/components/admin/CirculationForm";
import { notFound } from "next/navigation";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import RequestDetailForm from "@/components/admin/RequestDetailForm";
import CancelRequestButton from "@/components/admin/CancelRequestButton";
import CustomerCopyPanel from "@/components/admin/CustomerCopyPanel";
import { CANCEL_ACTION, type CancelInfo } from "@/lib/requestCancel";
import { QUANTITY_RANGE_LABEL, type QuantityRange } from "@/lib/types";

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
