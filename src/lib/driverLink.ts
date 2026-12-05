import { isSmsConfigured, sendSms } from "@/lib/notify";

/** 기사님께 본인 전용 배차 앱 링크를 문자로 보낸다. */
export async function sendDriverAppLink(d: { name: string; phone: string; access_token: string }): Promise<boolean> {
  if (!isSmsConfigured() || !d.phone || !d.access_token) return false;
  return sendSms(
    d.phone,
    `[꽃페이 배차] ${d.name} 기사님, 환영합니다!\n아래 링크가 기사님 전용 배차 앱이에요. 홈 화면에 추가해 두시면 새 콜을 바로 잡을 수 있어요.\n(링크는 다른 사람과 공유하지 마세요)\nhttps://kkotpay.kr/driver/${d.access_token}`
  ).catch(() => false);
}
