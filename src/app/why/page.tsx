import type { Metadata } from "next";
import BackHeader from "@/components/layout/BackHeader";
import WhySection from "@/components/home/WhySection";
import JsonLd from "@/components/JsonLd";
import { WHY_FAQ } from "@/lib/proof";
import { breadcrumbLd, faqLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "화환 무료 수거·페이백, 숫자로 비교하기",
  description:
    "화환 수거 서비스를 고르기 전에 숫자로 확인하세요. 수거비 0원, 1개부터 페이백, 수량별 실제 지급 내역과 다른 수거 서비스와의 조건 비교를 근거와 함께 공개합니다.",
  alternates: { canonical: "/why" },
};
export const revalidate = 600;

export default function WhyPage() {
  return (
    <div className="flex min-h-dvh flex-col pb-12">
      <BackHeader />
      <JsonLd data={faqLd(WHY_FAQ)} />
      <JsonLd data={breadcrumbLd([{ name: "홈", path: "/" }, { name: "숫자로 비교하기", path: "/why" }])} />
      <main className="flex-1">
        <WhySection />
        <section className="border-t border-line bg-ivory">
          <div className="mx-auto max-w-[1120px] px-5 py-12 md:px-8 md:py-16">
            <h2 className="text-[20px] font-extrabold md:text-[24px]">화환 무료 수거·정리, 자주 묻는 질문</h2>
            <dl className="mt-5 divide-y divide-line rounded-2xl border border-line bg-paper">
              {WHY_FAQ.map((f) => (
                <div key={f.q} className="px-5 py-4">
                  <dt className="break-keep text-[14.5px] font-bold">{f.q}</dt>
                  <dd className="mt-1.5 break-keep text-[13.5px] leading-relaxed text-muted">{f.a}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>
    </div>
  );
}
