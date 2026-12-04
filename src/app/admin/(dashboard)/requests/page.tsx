import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  EVENT_TYPE_LABEL,
  QUANTITY_RANGE_LABEL,
  type EstimateRequestRow,
  type EventType,
  type QuantityRange,
  type RequestStatus,
} from "@/lib/types";
import { formatKRW } from "@/lib/pricing";
import RequestFilters from "@/components/admin/RequestFilters";
import RequestQuickActions from "@/components/admin/RequestQuickActions";
import AutoEstimateButton from "@/components/admin/AutoEstimateButton";
import { suggestPayback } from "@/lib/pricing";
import DeleteRequestButton from "@/components/admin/DeleteRequestButton";
import CancelRequestButton from "@/components/admin/CancelRequestButton";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { CANCEL_ACTION } from "@/lib/requestCancel";

interface SearchParams {
  date?: string;
  region?: string;
  eventType?: string;
  status?: string;
}

async function getWreathRequests(filters: SearchParams): Promise<EstimateRequestRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("estimate_requests")
    .select(
      "id, request_no, customer_id, event_type, quantity_range, place_name, address, address_detail, pickup_date, pickup_time_slot, customer_note, status, grade_premium_count, grade_a_count, grade_b_count, grade_c_count, estimated_sale_amount, customer_payback_amount, estimated_logistics_cost, estimated_other_cost, estimated_contribution_margin, created_at, updated_at, customers(name, phone)"
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (filters.date) {
    const start = new Date(filters.date);
    const end = new Date(filters.date);
    end.setDate(end.getDate() + 1);
    query = query.gte("created_at", start.toISOString()).lt("created_at", end.toISOString());
  }
  if (filters.region) query = query.ilike("address", `%${filters.region}%`);
  if (filters.eventType) query = query.eq("event_type", filters.eventType);
  if (filters.status === "active") query = query.neq("status", "cancelled");
  else if (filters.status) query = query.eq("status", filters.status);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as unknown as EstimateRequestRow[];
}

async function getRequests(filters: SearchParams): Promise<EstimateRequestRow[]> {
  if (!isSupabaseConfigured()) return [];

  try {
    return await getWreathRequests(filters);
  } catch (e) {
    console.error("[admin requests list]", e);
    return [];
  }
}

/** 취소된 건의 마지막 취소 사유(admin_audit_log). 실패해도 목록은 그대로 보여준다. */
async function getCancelReasons(ids: string[]): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  try {
    const svc = await createServiceRoleClient();
    const { data } = await svc
      .from("admin_audit_log")
      .select("target_id, detail, created_at")
      .eq("action", CANCEL_ACTION)
      .in("target_id", ids)
      .order("created_at", { ascending: true });
    const map: Record<string, string> = {};
    for (const row of data ?? []) {
      const d = row.detail as { reason?: string; memo?: string } | null;
      if (row.target_id && d?.reason) map[row.target_id] = d.memo ? `${d.reason} · ${d.memo}` : d.reason;
    }
    return map;
  } catch (e) {
    console.error("[admin requests cancel reasons]", e);
    return {};
  }
}

export default async function AdminRequestsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const filters = await searchParams;
  const rows = await getRequests(filters);
  const configured = isSupabaseConfigured();
  const cancelReasons = await getCancelReasons(rows.filter((r) => r.status === "cancelled").map((r) => r.id));
  const cancelledCount = rows.filter((r) => r.status === "cancelled").length;

  return (
    <div>
      <div className="flex items-center justify-between">
        <h1 className="text-[20px] font-bold">신청목록</h1>
        <span className="flex items-center gap-3 text-[13px] text-muted">
          <AutoEstimateButton />총 {rows.length}건{cancelledCount > 0 ? ` (취소 ${cancelledCount}건)` : ""}
        </span>
      </div>

      <div className="mt-4">
        <RequestFilters />
      </div>

      {!configured && (
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-[13.5px] text-amber-700">
          Supabase가 연결되면 실제 신청 데이터가 이 표에 표시됩니다.
        </div>
      )}

      <div className="mt-5 overflow-x-auto rounded-xl border border-border bg-white">
        <table className="w-full min-w-[1200px] text-left text-[13px]">
          <thead className="border-b border-border bg-surface text-muted">
            <tr>
              <Th>신청번호</Th>
              <Th>신청일</Th>
              <Th>고객명</Th>
              <Th>연락처</Th>
              <Th>종류</Th>
              <Th>지역</Th>
              <Th>수량</Th>
              <Th>예상 페이백</Th>
              <Th>희망일시</Th>
              <Th>현재상태</Th>
              <Th>관리</Th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-10 text-center text-muted">
                  표시할 신청 건이 없어요.
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr
                key={r.id}
                className={`border-b border-border last:border-0 hover:bg-surface ${r.status === "cancelled" ? "bg-red-50/40 text-muted" : ""}`}
              >
                <td className="px-4 py-3">
                  <Link href={`/admin/requests/${r.id}`} className="font-medium text-brand-dark">
                    {r.request_no}
                  </Link>
                </td>
                <td className="px-4 py-3 text-muted">{new Date(r.created_at).toLocaleDateString("ko-KR")}</td>
                <td className="px-4 py-3">{r.customers?.name ?? "-"}</td>
                <td className="px-4 py-3 text-muted">{r.customers?.phone ?? "-"}</td>
                <td className="px-4 py-3">{EVENT_TYPE_LABEL[r.event_type as EventType]}</td>
                <td className="px-4 py-3 text-muted">{r.address?.split(" ").slice(0, 2).join(" ") ?? "-"}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex rounded-md px-2 py-0.5 text-[13px] font-bold ${
                      r.quantity_range === "1-4" || r.quantity_range === "5-9"
                        ? "bg-amber-50 text-amber-800"
                        : "bg-surface text-foreground"
                    }`}
                  >
                    {QUANTITY_RANGE_LABEL[r.quantity_range as QuantityRange]}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums">{formatKRW(r.customer_payback_amount ?? 0)}</td>
                <td className="px-4 py-3 text-muted">
                  {r.pickup_date} · {r.pickup_time_slot}
                </td>
                <td className="px-4 py-3">
                  <RequestQuickActions
                    key={`${r.id}-${r.status}-${r.customer_payback_amount}`}
                    requestId={r.id}
                    status={r.status as RequestStatus}
                    customerPaybackAmount={Number(r.customer_payback_amount) || 0}
                    suggestion={suggestPayback(r.event_type, r.quantity_range)}
                  />
                  {r.status === "cancelled" && cancelReasons[r.id] && (
                    <p className="mt-1 text-[11.5px] text-red-600">사유: {cancelReasons[r.id]}</p>
                  )}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  <CancelRequestButton
                    requestId={r.id}
                    requestNo={r.request_no}
                    quantityLabel={QUANTITY_RANGE_LABEL[r.quantity_range as QuantityRange]}
                    cancelled={r.status === "cancelled"}
                  />
                  <DeleteRequestButton requestId={r.id} requestNo={r.request_no} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return <th className="px-4 py-3 font-medium">{children}</th>;
}
