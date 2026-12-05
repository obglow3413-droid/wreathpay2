import { redirect } from "next/navigation";

/** 기사 등록은 꽃페이 관제(내부)에서만 한다 → 기사 앱 첫 화면으로 */
export default function DriverSignupMoved() {
  redirect("/kd");
}
