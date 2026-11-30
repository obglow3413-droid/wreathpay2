import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { getAllPlaces } from "@/lib/places";
import { QUANTITY_RANGE_LABEL, type QuantityRange } from "@/lib/types";

/**
 * "숫자로 보는 꽃페이"에 쓰는 근거 수치.
 * 전부 정산 완료(settled) 기록에서 그때그때 계산한다. 손으로 넣는 숫자는 없다.
 * 기록이 적을 때 부풀려 보이지 않도록, 화면에는 항상 "몇 건 기준"인지 함께 표시한다.
 */
export interface ProofTier {
  key: QuantityRange;
  label: string;
  count: number;
  min: number;
  max: number;
  avg: number;
}

export interface ProofStats {
  settledCount: number;
  avgPayback: number;
  maxPayback: number;
  tiers: ProofTier[];
  venueCount: number;
  asOf: string;
}

const ORDER: QuantityRange[] = ["1-4", "5-9", "10-29", "30-49", "50+"];

export async function getProofStats(): Promise<ProofStats> {
  const asOf = new Date().toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" });
  const out: ProofStats = { settledCount: 0, avgPayback: 0, maxPayback: 0, tiers: [], venueCount: 0, asOf };
  try {
    out.venueCount = (await getAllPlaces()).length;
  } catch {}
  if (!isServiceRoleConfigured()) return out;
  try {
    const svc = await createServiceRoleClient();
    const { data } = await svc
      .from("estimate_requests")
      .select("quantity_range, customer_payback_amount")
      .eq("status", "settled")
      .gt("customer_payback_amount", 0)
      .limit(5000);
    const rows = (data ?? []).map((r) => ({ q: r.quantity_range as QuantityRange, amt: Number(r.customer_payback_amount) || 0 })).filter((r) => r.amt > 0);
    if (rows.length === 0) return out;
    const sum = rows.reduce((s, r) => s + r.amt, 0);
    out.settledCount = rows.length;
    out.avgPayback = Math.round(sum / rows.length);
    out.maxPayback = Math.max(...rows.map((r) => r.amt));
    out.tiers = ORDER.flatMap((key) => {
      const a = rows.filter((r) => r.q === key).map((r) => r.amt);
      if (a.length === 0) return [];
      return [{ key, label: QUANTITY_RANGE_LABEL[key], count: a.length, min: Math.min(...a), max: Math.max(...a), avg: Math.round(a.reduce((s, v) => s + v, 0) / a.length) }];
    });
  } catch (e) {
    console.error("[proof]", e);
  }
  return out;
}

/** 151375 → "15.1만원", 30000 → "3만원" */
export function man(amount: number): string {
  const v = Math.round(amount / 1000) / 10;
  return `${Number.isInteger(v) ? v : v.toFixed(1)}만원`;
}

/** 타 서비스와의 조건 비교. 타 서비스 쪽 값은 COMPARE_CHECKED_ON 에 공개 안내문에서 직접 확인한 내용만 적는다. */
export const COMPARE_CHECKED_ON = "2026년 12월 1일";
export const COMPARE_ROWS: { item: string; ours: string; others: string }[] = [
  { item: "페이백 시작 수량", ours: "1개부터", others: "10개 이상부터 검토" },
  { item: "소량·상가 화환 수거비", ours: "0원", others: "1개 2만원부터" },
  { item: "근조 20~29개 예상 페이백", ours: "9만~15만원", others: "최대 14만원" },
  { item: "근조 30~49개 예상 페이백", ours: "15만~25만원", others: "최대 19만원" },
];

export const WHY_FAQ: { q: string; a: string }[] = [
  {
    q: "화환 무료 수거, 정말 비용이 없나요?",
    a: "네. 꽃페이는 수량과 관계없이 수거비를 받지 않아요. 화환 상태가 좋지 않아 재사용 가치가 수거 비용보다 낮으면 페이백 없이 무료 회수만 진행합니다.",
  },
  {
    q: "수거비를 받지 않고 페이백까지 줄 수 있는 이유가 뭔가요?",
    a: "행사가 끝난 화환에도 화환대처럼 다시 쓸 수 있는 부분이 남아 있어요. 그 가치를 확인해 수거 비용을 충당하고, 남는 금액을 고객께 돌려드리는 구조입니다.",
  },
  {
    q: "화환이 1~4개뿐인데 페이백을 받을 수 있나요?",
    a: "받을 수 있어요. 소량은 권역 기사님이 순회하면서 함께 실어가기 때문에 지역과 일정에 따라 공동수거로 진행되거나 일정 협의가 필요할 수 있습니다.",
  },
  {
    q: "행사 후 화환 정리는 언제 신청하면 되나요?",
    a: "행사가 끝나는 시점에 맞춰 미리 신청하시면 일정 조율이 쉬워요. 행사 직후에 신청하셔도 됩니다. 장례식장 근조화환 처리, 결혼식·개업 축하화환 정리 모두 같은 방법으로 신청해요.",
  },
  {
    q: "페이백 금액은 어떻게 정해지나요?",
    a: "화환의 종류, 생화·조화 여부, 상태, 수량을 확인해 등급을 매기고 그에 따라 금액이 정해져요. 이 페이지의 실제 지급 내역은 정산이 끝난 기록에서 계산한 값이며, 내 화환의 금액은 현장 확인 후 확정됩니다.",
  },
];
