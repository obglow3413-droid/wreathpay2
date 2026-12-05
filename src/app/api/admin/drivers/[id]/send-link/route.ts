import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/adminAuth";
import { sendDriverAppLink } from "@/lib/driverLink";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  if (!user || !(await isAdminUser(user.id))) return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
  const svc = await createServiceRoleClient();
  const { data: d } = await svc.from("drivers").select("name, phone, access_token").eq("id", id).maybeSingle();
  if (!d) return NextResponse.json({ error: "기사를 찾을 수 없어요." }, { status: 404 });
  const ok = await sendDriverAppLink(d);
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "문자를 보내지 못했어요(문자 설정 확인)." }, { status: 502 });
}
