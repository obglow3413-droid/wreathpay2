import type { Metadata } from "next";
import { BANKS } from "@/lib/payoutAccount";
import SignupForm from "./SignupForm";

export const metadata: Metadata = { title: "기사 가입" };

export default function DriverSignupPage() {
  return <SignupForm banks={[...BANKS]} />;
}
