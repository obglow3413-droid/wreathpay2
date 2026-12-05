import type { Metadata, Viewport } from "next";

// 관리자(ERP)는 PC 바탕화면·휴대폰 홈 화면에 앱처럼 설치할 수 있게 별도 매니페스트를 쓴다.
export const metadata: Metadata = {
  title: "KKOT PAY 관리자",
  manifest: "/admin.webmanifest",
  applicationName: "꽃페이 ERP",
  appleWebApp: { capable: true, title: "꽃페이 ERP", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/admin-icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/admin-icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#17201c",
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return children;
}
