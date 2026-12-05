"use client";

import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** 꽃페이 ERP를 PC 바탕화면·휴대폰 홈 화면에 앱으로 설치하는 버튼. 이미 앱으로 열려 있으면 숨긴다. */
export default function InstallAppButton({ className = "", appName = "꽃페이 ERP" }: { className?: string; appName?: string }) {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [installed, setInstalled] = useState(true); // 서버 렌더 때는 숨겨 두고, 브라우저에서 판단
  const [guide, setGuide] = useState(false);
  const [platform, setPlatform] = useState<"ios" | "android" | "mac-safari" | "desktop">("desktop");

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const macSafari = /Macintosh/.test(ua) && /Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPlatform(ios ? "ios" : android ? "android" : macSafari ? "mac-safari" : "desktop");
    setInstalled(standalone);

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BIPEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setEvt(null);
      setGuide(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  async function install() {
    if (evt) {
      await evt.prompt();
      const { outcome } = await evt.userChoice;
      if (outcome === "accepted") setInstalled(true);
      setEvt(null);
      return;
    }
    setGuide(true);
  }

  const isMobile = platform === "ios" || platform === "android";

  return (
    <>
      <button
        type="button"
        onClick={install}
        className={`rounded-lg border border-border px-3 py-2 text-left text-[12.5px] font-medium text-foreground hover:bg-surface ${className}`}
      >
        📲 {isMobile ? "홈 화면에 앱 설치" : "바탕화면에 앱 설치"}
        <span className="mt-0.5 block text-[11px] font-normal text-muted-light">아이콘 한 번으로 바로 열려요</span>
      </button>

      {guide && (
        <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setGuide(false)}>
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-[14px]" onClick={(e) => e.stopPropagation()}>
            <p className="text-[16px] font-bold">{appName} 설치 방법</p>
            <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed">
              {platform === "ios" && (
                <>
                  <li><b>Safari</b>로 이 페이지를 엽니다.</li>
                  <li>아래쪽 <b>공유 버튼(□↑)</b>을 누릅니다.</li>
                  <li><b>홈 화면에 추가</b> → <b>추가</b>를 누릅니다.</li>
                </>
              )}
              {platform === "android" && (
                <>
                  <li><b>Chrome</b>(또는 삼성 인터넷)으로 이 페이지를 엽니다.</li>
                  <li>오른쪽 위 <b>⋮ 메뉴</b>를 누릅니다.</li>
                  <li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누릅니다.</li>
                </>
              )}
              {platform === "mac-safari" && (
                <>
                  <li>위쪽 메뉴에서 <b>파일</b>을 누릅니다.</li>
                  <li><b>Dock에 추가</b>를 누르면 앱처럼 설치돼요.</li>
                </>
              )}
              {platform === "desktop" && (
                <>
                  <li><b>Chrome</b> 또는 <b>Edge</b>로 이 페이지를 엽니다.</li>
                  <li>주소창 오른쪽 <b>설치 아이콘(⊕)</b>을 누르거나, <b>⋮ 메뉴 → 전송, 저장 및 공유 → 페이지를 앱으로 설치</b>를 누릅니다.</li>
                  <li>바탕화면·작업표시줄에 <b>{appName}</b> 아이콘이 생겨요.</li>
                </>
              )}
            </ol>
            <button type="button" onClick={() => setGuide(false)} className="mt-5 h-11 w-full rounded-lg bg-brand text-[14px] font-semibold text-white">
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
}
