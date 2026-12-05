/** 꽃페이 기사 앱 상단 워드마크 */
export default function AppMark({ light = false }: { light?: boolean }) {
  return (
    <p className={`text-[12px] font-bold tracking-[0.2em] ${light ? "text-white" : "text-foreground"}`}>
      KKOT <span className="font-light text-brass">PAY</span> <span className="ml-1 rounded bg-brass px-1.5 py-0.5 text-[10.5px] tracking-normal text-white">기사</span>
    </p>
  );
}
