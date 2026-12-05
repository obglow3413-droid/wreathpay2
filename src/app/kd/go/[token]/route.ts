import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isServiceRoleConfigured } from "@/lib/supabase/config";
import { cookieHeader, driverFromToken, isApproved } from "@/lib/driverSession";

export const dynamic = "force-dynamic";

/**
 * 기사 전용 접속 링크: 관제가 등록하면 문자로 가는 링크. 누르면 로그인 없이 바로 대시보드로 들어간다.
 * (링크가 새면 관제에서 '링크 재발급'으로 바꾸면 이전 링크·접속은 모두 끊긴다)
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const dest = new URL("/kd", req.url);
  if (!isServiceRoleConfigured() || !/^[a-zA-Z0-9]{16,64}$/.test(token)) return NextResponse.redirect(dest);
  try {
    const d = await driverFromToken(await createServiceRoleClient(), token);
    if (!isApproved(d)) {
      dest.searchParams.set("e", "link");
      return NextResponse.redirect(dest);
    }
    const res = NextResponse.redirect(dest);
    res.headers.append("Set-Cookie", cookieHeader(token));
    res.headers.set("Referrer-Policy", "no-referrer");
    return res;
  } catch {
    return NextResponse.redirect(dest);
  }
}
