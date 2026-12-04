import { NextResponse } from "next/server";
import { isAdminUser, auditLog } from "@/lib/adminAuth";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { CANCEL_ACTION, CANCEL_REASONS, RESTORE_ACTION } from "@/lib/requestCancel";
import type { RequestStatus } from "@/lib/types";

const RESTORABLE: RequestStatus[] = [
  "received",
  "estimating",
  "estimated",
  "customer_approved",
  "dispatch_pending",
  "dispatched",
  "collecting",
  "collected",
  "settled",
];

/**
 * 관리자 접수 취소 / 취소 되돌리기.
 * - 데이터는 삭제하지 않고 status 만 바꾼다.
 * - 고객 문자·알림(notifyStatusChange)은 부르지 않는다.
 * body: { action: "cancel", reason, memo? } | { action: "restore" }
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user || !(await isAdminUser(user.id))) {
      return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as {
      action?: string;
      reason?: string;
      memo?: string;
    };

    const { data: row, error: readError } = await supabase
      .from("estimate_requests")
      .select("id, status")
      .eq("id", id)
      .single();
    if (readError || !row) return NextResponse.json({ error: "접수 건을 찾을 수 없어요." }, { status: 404 });

    if (body.action === "cancel") {
      if (row.status === "cancelled") return NextResponse.json({ error: "이미 취소된 건이에요." }, { status: 400 });
      const reason = String(body.reason ?? "");
      if (!(CANCEL_REASONS as readonly string[]).includes(reason)) {
        return NextResponse.json({ error: "취소 사유를 선택해주세요." }, { status: 400 });
      }
      const memo = String(body.memo ?? "").trim().slice(0, 300) || null;

      const { data: updated, error } = await supabase
        .from("estimate_requests")
        .update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!updated || updated.length === 0) throw new Error("취소가 반영되지 않았어요. 관리자 권한을 확인해주세요.");

      await auditLog(user.id, CANCEL_ACTION, id, { prevStatus: row.status, reason, memo });
      return NextResponse.json({ ok: true, status: "cancelled" });
    }

    if (body.action === "restore") {
      if (row.status !== "cancelled") return NextResponse.json({ error: "취소된 건이 아니에요." }, { status: 400 });

      // 마지막 취소 기록에서 취소 전 상태를 찾는다. 없으면 '접수'로 되돌린다.
      const svc = await createServiceRoleClient();
      const { data: logs } = await svc
        .from("admin_audit_log")
        .select("detail")
        .eq("action", CANCEL_ACTION)
        .eq("target_id", id)
        .order("created_at", { ascending: false })
        .limit(1);
      const prev = (logs?.[0]?.detail as { prevStatus?: string } | null)?.prevStatus;
      const nextStatus: RequestStatus = RESTORABLE.includes(prev as RequestStatus) ? (prev as RequestStatus) : "received";

      const { data: updated, error } = await supabase
        .from("estimate_requests")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("id");
      if (error) throw error;
      if (!updated || updated.length === 0) throw new Error("되돌리기가 반영되지 않았어요. 관리자 권한을 확인해주세요.");

      await auditLog(user.id, RESTORE_ACTION, id, { restoredTo: nextStatus });
      return NextResponse.json({ ok: true, status: nextStatus });
    }

    return NextResponse.json({ error: "알 수 없는 요청이에요." }, { status: 400 });
  } catch (err) {
    console.error("[POST /api/admin/requests/:id/cancel]", err);
    const message = err instanceof Error ? err.message : "처리 중 문제가 발생했어요.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
