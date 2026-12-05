import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/adminAuth";
import { sendDriverAppLink } from "@/lib/driverLink";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  try {
    const sessionClient = await createClient();
    const {
      data: { user },
    } = await sessionClient.auth.getUser();
    if (!user || !(await isAdminUser(user.id))) {
      return NextResponse.json({ error: "인증이 필요해요." }, { status: 401 });
    }

    const body = await request.json();
    const action = body.action as "approve" | "reject";

    const supabase = await createServiceRoleClient();

    const { data: application, error: fetchError } = await supabase
      .from("driver_applications")
      .select("*")
      .eq("id", id)
      .single();

    if (fetchError || !application) {
      return NextResponse.json({ error: "지원서를 찾을 수 없어요." }, { status: 404 });
    }

    if (action === "approve") {
      // 실제 배차 가능한 기사(drivers)로 등록
      const { data: created, error: insertError } = await supabase
        .from("drivers")
        .insert({
          name: application.name,
          phone: application.phone,
          vehicle_number: application.vehicle_number,
          is_active: true,
        })
        .select("name, phone, access_token")
        .single();
      if (insertError) throw insertError;
      // 승인 즉시 기사님께 전용 배차 앱 링크 문자 발송
      if (created) await sendDriverAppLink(created);
    }

    const { error: updateError } = await supabase
      .from("driver_applications")
      .update({ status: action === "approve" ? "approved" : "rejected" })
      .eq("id", id);

    if (updateError) throw updateError;

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[PATCH /api/admin/driver-applications/:id]", err);
    return NextResponse.json({ error: "처리 중 문제가 발생했어요." }, { status: 500 });
  }
}
