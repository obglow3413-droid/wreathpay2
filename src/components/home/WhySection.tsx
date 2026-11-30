import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { COMPARE_CHECKED_ON, COMPARE_ROWS, getProofStats, man } from "@/lib/proof";

/**
 * 숫자와 근거로 보여주는 "왜 꽃페이인가".
 * 실적 숫자는 정산 완료 기록에서 계산하고 항상 기준 건수를 함께 적는다. 기록이 5건 미만이면 실적 영역은 숨긴다.
 * compact: 홈에서는 요약만, /why 에서는 전체.
 */
export default async function WhySection({ compact = false }: { compact?: boolean }) {
  const s = await getProofStats();
  const hasRecords = s.settledCount >= 5;
  const smallest = s.tiers[0];
  const Heading = compact ? "h2" : "h1";

  const numbers: { value: string; label: string; basis: string }[] = [];
  if (hasRecords) {
    numbers.push({ value: man(s.avgPayback), label: "1건당 평균 페이백", basis: `정산 완료 ${s.settledCount}건 기준` });
    numbers.push({ value: man(s.maxPayback), label: "1건 최고 지급액", basis: "정산 완료 기록 중" });
  }
  numbers.push({ value: "0원", label: "수거비", basis: "수량과 관계없이" });
  if (s.venueCount > 0) numbers.push({ value: `${s.venueCount.toLocaleString("ko-KR")}곳`, label: "안내 중인 장례식장·웨딩홀", basis: "서울·경기" });

  return (
    <section className="border-t border-line bg-ivory">
      <div className="mx-auto max-w-[1120px] px-5 py-12 md:px-8 md:py-16">
        <p className="text-[12.5px] font-semibold tracking-wide text-brass">PROOF</p>
        <Heading className="mt-2 break-keep text-[22px] font-extrabold leading-snug md:text-[28px]">
          말이 아니라 숫자로 확인하세요
        </Heading>
        <p className="mt-2 break-keep text-[13.5px] text-muted">
          아래 숫자는 모두 정산이 끝난 실제 기록과 공개된 조건에서 가져왔어요. 근거를 숫자 옆에 함께 적었습니다.
        </p>

        <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
          {numbers.map((n) => (
            <li key={n.label} className="rounded-2xl border border-line bg-paper px-4 py-5">
              <p className="text-[24px] font-extrabold leading-none tabular-nums md:text-[30px]">{n.value}</p>
              <p className="mt-2.5 text-[13.5px] font-bold">{n.label}</p>
              <p className="mt-0.5 text-[11.5px] text-muted-light">{n.basis}</p>
            </li>
          ))}
        </ul>

        {hasRecords && (
          <div className="mt-10">
            <h3 className="text-[16px] font-bold">수량별 실제 지급 내역</h3>
            <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-paper">
              <table className="w-full text-left text-[13.5px]">
                <thead className="text-muted">
                  <tr className="border-b border-line">
                    <th className="px-4 py-3 font-medium">수량</th>
                    <th className="px-3 py-3 text-right font-medium">실제 지급 범위</th>
                    <th className="px-3 py-3 text-right font-medium">평균</th>
                    <th className="px-4 py-3 text-right font-medium">건수</th>
                  </tr>
                </thead>
                <tbody>
                  {s.tiers.map((t) => (
                    <tr key={t.key} className="border-t border-line first:border-t-0">
                      <td className="whitespace-nowrap px-4 py-3.5 font-semibold">{t.label}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right tabular-nums">{t.min === t.max ? man(t.min) : `${man(t.min).replace("만원", "만")}~${man(t.max)}`}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-right font-extrabold tabular-nums">{man(t.avg)}</td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right tabular-nums text-muted">{t.count}건</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-muted-light">
              {s.asOf} 기준 정산 완료 {s.settledCount}건 전체를 집계했어요(페이백이 발생한 건). 지난 내역이며 앞으로 받을 금액을 보장하지 않아요. 금액은 화환 종류·상태·수거 지역에 따라 달라져요.
            </p>
          </div>
        )}

        <div className="mt-10">
          <h3 className="text-[16px] font-bold">다른 수거 서비스와 조건 비교</h3>
          <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-paper">
            <table className="w-full text-left text-[13.5px]">
              <thead className="text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-3 font-medium">항목</th>
                  <th className="px-3 py-3 text-right font-bold text-foreground">꽃페이</th>
                  <th className="px-4 py-3 text-right font-medium">다른 서비스</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ROWS.map((r) => (
                  <tr key={r.item} className="border-t border-line first:border-t-0">
                    <td className="break-keep px-4 py-3.5">{r.item}</td>
                    <td className="whitespace-nowrap px-3 py-3.5 text-right font-extrabold tabular-nums">{r.ours}</td>
                    <td className="break-keep px-4 py-3.5 text-right tabular-nums text-muted">{r.others}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 break-keep text-[11.5px] leading-relaxed text-muted-light">
            다른 서비스 항목은 {COMPARE_CHECKED_ON}에 확인한 타 화환 수거·페이백 서비스의 공개 안내문 기준이며, 이후 바뀔 수 있어요. 예상 페이백은 양쪽 모두 공개된 예상 금액표 기준이고 실제 금액은 화환 상태에 따라 달라져요.
            {smallest && smallest.key === "1-4" ? ` 꽃페이의 1~4개 페이백은 실제 지급 ${smallest.count}건이 있어요.` : ""}
          </p>
        </div>

        {compact ? (
          <Link href="/why" className="hover-arrow mt-6 inline-flex items-center gap-1 text-[13.5px] font-semibold text-muted hover:text-foreground">
            근거 자세히 보기
            <ChevronRight size={15} />
          </Link>
        ) : (
          <Link href="/estimate" className="hover-lift mt-8 flex h-[56px] w-full items-center justify-center rounded-[14px] bg-forest px-7 text-[16px] font-bold text-ivory md:inline-flex md:w-auto">
            내 화환 페이백 확인하기
          </Link>
        )}
      </div>
    </section>
  );
}
