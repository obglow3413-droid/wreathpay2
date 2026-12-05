import type { SupabaseClient } from "@supabase/supabase-js";
import { driverByToken } from "@/lib/dispatch";

/** 기사 토큰 + 본인에게 배정된 건인지 확인. 아니면 null. */
export async function ownedJob(svc: SupabaseClient, token: string | undefined, requestId: string | undefined) {
  if (!token || !requestId) return null;
  const driver = await driverByToken(svc, token);
  if (!driver) return null;
  const { data: po } = await svc
    .from("pickup_orders")
    .select("id, driver_id, estimate_requests(id, status, place_name, address)")
    .eq("estimate_request_id", requestId)
    .maybeSingle();
  const er = po && (Array.isArray(po.estimate_requests) ? po.estimate_requests[0] : po.estimate_requests);
  if (!po || po.driver_id !== driver.id || !er) return null;
  return { driver, pickupId: po.id as string, request: er as { id: string; status: string; place_name: string; address: string } };
}
