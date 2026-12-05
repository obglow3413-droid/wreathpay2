import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** 기사 앱 홈 화면 설치용 매니페스트. 기사마다 시작 주소(본인 링크)가 달라서 동적으로 만든다. */
export async function GET(req: Request) {
  const token = (new URL(req.url).searchParams.get("token") ?? "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 64);
  const start = `/driver/${token}`;
  return new NextResponse(
    JSON.stringify({
      id: start,
      name: "꽃페이 배차",
      short_name: "꽃페이 배차",
      description: "꽃페이 화환 수거 배차 앱",
      lang: "ko",
      start_url: start,
      scope: start,
      display: "standalone",
      orientation: "portrait",
      background_color: "#17201c",
      theme_color: "#17201c",
      icons: [
        { src: "/admin-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/admin-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/admin-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    }),
    { headers: { "content-type": "application/manifest+json", "cache-control": "private, max-age=3600" } }
  );
}
