/** 주소 → 좌표 (OpenStreetMap Nominatim, 무료·키 불필요, 초당 1회 이내로만 사용). 실패하면 null. */
export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const q = address.trim();
  if (q.length < 4) return null;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=kr&accept-language=ko&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": "kkotpay.kr/1.0 (contact: kkotpay.kr)" }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { lat?: string; lon?: string }[];
    const lat = Number(json[0]?.lat);
    const lng = Number(json[0]?.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}
