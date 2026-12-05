import type { Metadata, Viewport } from "next";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { driverByToken } from "@/lib/dispatch";
import DriverApp from "./DriverApp";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "꽃페이 배차",
    robots: { index: false, follow: false },
    manifest: `/api/driver/manifest?token=${encodeURIComponent(token)}`,
    appleWebApp: { capable: true, title: "꽃페이 배차", statusBarStyle: "black-translucent" },
    icons: { apple: "/admin-icons/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = { themeColor: "#17201c" };

/** 기사 앱: 콜(대기 주문) 실시간 확인 → 배차 잡기 → 고객과 시간 약속 → 출발 → 수거 완료 */
export default async function DriverPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let driverName: string | null = null;
  if (isServiceRoleConfigured()) {
    try {
      const svc = await createServiceRoleClient();
      driverName = (await driverByToken(svc, token))?.name ?? null;
    } catch (e) {
      console.error("[driver page]", e);
    }
  }

  if (!driverName) {
    return (
      <div className="mx-auto max-w-lg px-6 py-20 text-center">
        <p className="text-[16px] font-bold">유효하지 않은 링크예요</p>
        <p className="mt-2 text-[13.5px] text-muted">담당자에게 기사 전용 링크를 다시 요청해 주세요.</p>
      </div>
    );
  }
  return <DriverApp token={token} driverName={driverName} />;
}
