import { redirect } from "next/navigation";
import { DRIVER_APP_URL } from "@/lib/driverSession";

/** 예전 기사 전용 링크 → 꽃페이 기사 앱(로그인)으로 이동 */
export default function LegacyDriverLink() {
  redirect(DRIVER_APP_URL);
}
