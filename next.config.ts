import type { NextConfig } from "next";

// 전 경로 공통 보안 헤더. CSP는 화면이 깨지지 않는 범위(클릭재킹·플러그인·base 변조 차단)로만 건다.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; upgrade-insecure-requests" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // 개인 링크(기사 전용·조회·관리자)는 캐시와 검색 노출, 리퍼러 유출을 막는다.
      {
        source: "/(driver|admin|status|kd)/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/kd",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
  // 꽃페이 기사 앱(별도 앱): driver.kkotpay.kr 로 들어오면 고객용 사이트 대신 기사 앱(/kd)만 보여준다.
  async rewrites() {
    const host = [{ type: "host" as const, value: "driver.kkotpay.kr" }];
    return {
      beforeFiles: [
        { source: "/", has: host, destination: "/kd" },
        { source: "/go/:token", has: host, destination: "/kd/go/:token" },
        { source: "/:path((?!api/|_next/|kd|admin-icons/|favicon).+)", has: host, destination: "/kd" },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
