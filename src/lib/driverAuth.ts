import type { SupabaseClient } from "@supabase/supabase-js";
import { approvedDriver } from "@/lib/driverSession";

/** 로그인한 승인 기사 + 본인에게 배정된 건인지 확인. 아니면 null. */
export async function ownedJob(svc: SupabaseClient, req: Request, requestId: string | undefined, bodyToken?: unknown) {
  if (!requestId) return null;
  const driver = await approvedDriver(svc, req, bodyToken);
  if (!driver) return null;
  const { data: po } = await svc
    .from("pickup_orders")
    .select("id, driver_id, dispatch_state, estimate_requests(id, status, place_name, address)")
    .eq("estimate_request_id", requestId)
    .maybeSingle();
  const er = po && (Array.isArray(po.estimate_requests) ? po.estimate_requests[0] : po.estimate_requests);
  if (!po || po.driver_id !== driver.id || !er) return null;
  return {
    driver,
    pickupId: po.id as string,
    approved: po.dispatch_state !== "requested",
    request: er as { id: string; status: string; place_name: string; address: string },
  };
}
