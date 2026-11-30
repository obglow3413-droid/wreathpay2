import Logo from "./Logo";
import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="border-t border-border bg-white">
      <div className="mx-auto max-w-5xl px-5 py-10 text-[12.5px] leading-relaxed text-muted-light">
        <Logo size="sm" href={null} className="opacity-80" />
        <p className="mt-2">
          상호명 (주)루우크컴퍼니 · 대표 이두형 · 사업자등록번호 <span className="whitespace-nowrap">230-88-03514</span>
          <br />
          사업장주소 경기도 고양시 덕양구 향동동 515-1
          <br />
          통신판매업신고 2026-고양덕양구-0537호
        </p>
        <p className="mt-2">
          고객센터{" "}
          <a href="tel:01053333413" className="underline hover:text-muted">
            010-5333-3413
          </a>{" "}
          · 평일 09:00 - 18:00 (주말·공휴일 휴무) ·{" "}
          <a href="https://d5dpz.channel.io" target="_blank" rel="noopener noreferrer" className="underline hover:text-muted">
            채널톡 상담
          </a>
        </p>
        <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
          <Link href="/landing/funeral" className="underline hover:text-muted">
            근조화환 수거
          </Link>
          <Link href="/landing/wedding" className="underline hover:text-muted">
            결혼식 화환 수거
          </Link>
          <Link href="/landing/opening" className="underline hover:text-muted">
            개업화환 수거
          </Link>
          <Link href="/landing/business" className="underline hover:text-muted">
            기업행사 화환 수거
          </Link>
          <Link href="/info" className="underline hover:text-muted">
            화환 수거 안내
          </Link>
        </p>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5">
          <Link href="/about" className="underline hover:text-muted">
            서비스소개
          </Link>
          <Link href="/why" className="underline hover:text-muted">
            숫자로 비교하기
          </Link>
          <Link href="/pricing" className="underline hover:text-muted">
            시세조회
          </Link>
          <Link href="/guide" className="underline hover:text-muted">
            이용안내
          </Link>
          <Link href="/wedding-checklist" className="underline hover:text-muted">
            웨딩 체크리스트
          </Link>
          <Link href="/reserve" className="underline hover:text-muted">
            사전 예약
          </Link>
          <Link href="/wedding-partners" className="underline hover:text-muted">
            웨딩 파트너스
          </Link>
          <Link href="/reviews" className="underline hover:text-muted">
            후기·사례
          </Link>
          <Link href="/places" className="underline hover:text-muted">
            수거 가능 장소
          </Link>
          <Link href="/driver" className="underline hover:text-muted">
            수거기사 모집
          </Link>
          <Link href="/partner" className="underline hover:text-muted">
            업체·파트너 등록
          </Link>
          <Link href="/signup" className="underline hover:text-muted">
            회원 로그인
          </Link>
        </p>
        <p className="mt-4">© KKOT PAY. All rights reserved.</p>
      </div>
    </footer>
  );
}
