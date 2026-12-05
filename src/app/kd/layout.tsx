import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: { default: "꽃페이 기사", template: "%s · 꽃페이 기사" },
  description: "꽃페이 화환 수거 기사 전용 앱",
  robots: { index: false, follow: false },
  manifest: "/api/kd/manifest",
  appleWebApp: { capable: true, title: "꽃페이 기사", statusBarStyle: "black-translucent" },
  icons: { apple: "/admin-icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#1a1715", width: "device-width", initialScale: 1, maximumScale: 1 };

/** 꽃페이 기사 앱 — 고객용 사이트·관리자와 분리된 별도 앱 */
export default function DriverAppLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-surface">{children}</div>;
}
