import { cookies } from "next/headers";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { DRIVER_COOKIE, driverFromToken } from "@/lib/driverSession";
import DriverApp from "./DriverApp";
import LoginForm from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function DriverAppHome({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const token = (await cookies()).get(DRIVER_COOKIE)?.value ?? null;
  let driver: Awaited<ReturnType<typeof driverFromToken>> = null;
  if (token && isServiceRoleConfigured()) {
    try {
      driver = await driverFromToken(await createServiceRoleClient(), token);
    } catch (e) {
      console.error("[kd home]", e);
    }
  }
  if (!driver || driver.status === "rejected") return <LoginForm linkError={e === "link"} />;
  return <DriverApp driverName={driver.name} />;
}
