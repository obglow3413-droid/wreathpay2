import { NextResponse } from "next/server";

/** 꽃페이 기사 앱 설치용 매니페스트(사이트·관리자와 별개의 앱 아이콘/이름) */
export async function GET() {
  return new NextResponse(
    JSON.stringify({
      id: "/kd",
      name: "꽃페이 기사",
      short_name: "꽃페이 기사",
      description: "꽃페이 화환 수거 기사 전용 앱 — 콜 확인·배차·정산",
      lang: "ko",
      start_url: "/kd",
      scope: "/kd",
      display: "standalone",
      orientation: "portrait",
      background_color: "#1a1715",
      theme_color: "#1a1715",
      icons: [
        { src: "/admin-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/admin-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/admin-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } }
  );
}
