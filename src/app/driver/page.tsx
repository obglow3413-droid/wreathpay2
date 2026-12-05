import { redirect } from "next/navigation";
import { DRIVER_APP_URL } from "@/lib/driverSession";

/** 기사 모집: 꽃페이 기사 앱 가입(화환 전용 호루 차량만)으로 이동 */
export default function DriverApplyPage() {
  redirect(`${DRIVER_APP_URL}/signup`);
}
