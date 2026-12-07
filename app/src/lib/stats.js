// 집계·비교 계산 (화면과 분리해 샘플 데이터로 검증 가능하게 둠)

export const MIN_HOSPITALS = 3; // 3건 규칙: 서로 다른 병원 수 기준

export function mean(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

// 목표 대비 차이: 절대 차이, %차이, SD 배수
export function diffVsTarget(value, target) {
  if (value == null || !target) return null;
  const d = value - target.mean;
  return { diff: d, pct: target.mean ? (d / target.mean) * 100 : null, z: target.sd ? d / target.sd : null };
}

// 색 구간: |SD 배수| < 1 / 1–2 / 2–3 / ≥ 3 (판단 문구 없음)
export function zClass(z) {
  if (z == null) return 'z-na';
  const a = Math.abs(z);
  if (a < 1) return 'z-0';
  if (a < 2) return 'z-1';
  if (a < 3) return 'z-2';
  return 'z-3';
}

export function decimalsFor(target, fallback = 2) {
  if (!target) return fallback;
  const d = (n) => (String(n).split('.')[1]?.length || 0);
  return Math.min(Math.max(d(target.mean), d(target.sd) - 1, 0) + 1, 3);
}

export function fmt(n, dec = 2, sign = false) {
  if (n == null || Number.isNaN(n)) return '–';
  const s = n.toFixed(dec);
  return sign && n > 0 ? `+${s}` : s;
}

// 탭(날짜)마다 새 기호를 붙이기 위한 결정적 섞기
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function letter(i) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return i < 26 ? A[i] : A[Math.floor(i / 26) - 1] + A[i % 26];
}

// 익명 표시명: "시·도 + 기관 종류 + 기호", 같은 "시·도 기관 종류" 안에서 기호 부여, 탭마다 순서를 섞음
export function anonymize(hospitalIds, hospitalOf, tabKey) {
  const order = [...hospitalIds].sort((a, b) => hash(tabKey + a) - hash(tabKey + b));
  const counter = {};
  const out = {};
  for (const id of order) {
    const h = hospitalOf(id);
    const base = h ? `${h.sido} ${h.orgType}` : '기관';
    counter[base] = (counter[base] || 0);
    out[id] = `${base} ${letter(counter[base])}`;
    counter[base] += 1;
  }
  return out;
}
