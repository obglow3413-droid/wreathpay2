"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * 채널톡 위젯. NEXT_PUBLIC_CHANNEL_PLUGIN_KEY(채널톡 관리자 > 설치 > 플러그인 키)가 설정된 경우에만 로드.
 * 키가 없으면 아무것도 하지 않으며, 상단 말풍선 아이콘은 기존처럼 채널톡 링크로 연결된다.
 */
export default function ChannelTalk() {
  const pathname = usePathname();
  // 기사 앱(/kd, driver.kkotpay.kr)에서는 상담 버튼이 배차 버튼을 가리지 않도록 띄우지 않는다
  const hidden = pathname?.startsWith("/driver") || pathname?.startsWith("/kd");
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_CHANNEL_PLUGIN_KEY;
    if (hidden || !key || document.getElementById("channel-talk-sdk")) return;

    const s = document.createElement("script");
    s.id = "channel-talk-sdk";
    s.async = true;
    s.src = "https://cdn.channel.io/plugin/ch-plugin-web.js";
    s.onload = () => {
      const w = window as unknown as { ChannelIO?: (...args: unknown[]) => void };
      w.ChannelIO?.("boot", { pluginKey: key, language: "ko" });
    };
    document.head.appendChild(s);
  }, [hidden]);

  return null;
}
