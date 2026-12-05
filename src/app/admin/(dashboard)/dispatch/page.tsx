import DispatchBoard from "@/components/admin/DispatchBoard";

export const dynamic = "force-dynamic";

/** 배차 중앙관제: 기사 가입 승인 · 배차 건별 승인/취소/재배정 · 수거 완료 확인 · 운임 지급 */
export default function AdminDispatchPage() {
  return <DispatchBoard />;
}
