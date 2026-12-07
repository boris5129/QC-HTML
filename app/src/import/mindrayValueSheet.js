// Mindray ClinChem Multi Control Value Sheet(PDF) 읽기
// 입력: 페이지별 글자 조각 [{ str, x, y(위에서부터), w }]
// 출력: { product, level, lot, expiry, targets: { modelGroup: { code: {mean, sd, printedRange} | null } } }

const NUM = /^-?\d+(\.\d+)?$/;
const UNITS = new Set(['g/dL', 'U/L', 'mg/dL', 'ug/dL', 'µg/dL', 'IU/mL', 'mmol/L', 'umol/L', 'µmol/L', 'mEq/L']);

export function detectMindray(allText) {
  return /ClinChem\s+Multi\s+Control/i.test(allText) && /Value\s+Sheet/i.test(allText) && /\bBS-\d/.test(allText);
}

function splitWords(items) {
  const out = [];
  for (const it of items) {
    const s = it.str;
    if (!s.trim()) continue;
    if (/^Range/.test(s.trim()) || !/\s/.test(s.trim())) { out.push({ ...it, str: s.trim() }); continue; }
    // 공백으로 나뉜 조각은 글자 위치 비율로 x를 나눔
    let pos = 0;
    for (const part of s.split(/(\s+)/)) {
      if (part.trim()) out.push({ str: part, x: it.x + (it.w * pos) / s.length, y: it.y, w: (it.w * part.length) / s.length });
      pos += part.length;
    }
  }
  // 겹쳐 찍힌 같은 글자(굵게 효과) 제거
  const uniq = [];
  for (const w of out) if (!uniq.some((u) => u.str === w.str && Math.abs(u.x - w.x) < 1.5 && Math.abs(u.y - w.y) < 1.5)) uniq.push(w);
  return uniq;
}

const cx = (w) => w.x + w.w / 2;

function itemCode(name, method) {
  const n = name.replace(/\s+/g, ' ').trim();
  if (/^TBIL/.test(n) && /DSA/i.test(method)) return 'TBIL-DSA';
  const base = n.replace(/\(.*\)/, '').trim();
  if (/J&T/.test(n)) return `${base}-JT`;
  return base;
}

export function parseMindrayPages(pages) {
  const result = { manufacturer: 'Mindray', product: 'ClinChem Multi Control', targets: {}, warnings: [] };
  pages.forEach((rawItems, pi) => {
    const words = splitWords(rawItems);
    const text = words.map((w) => w.str).join(' ');
    if (pi === 0) {
      result.level = `Level ${(text.match(/Level\s*(\d)/) || [])[1] || '?'}`;
      const lotW = words.find((w) => w.str.startsWith('Lot'));
      result.lot = lotW ? words.filter((w) => /^\d{5,}$/.test(w.str) && Math.abs(w.y - lotW.y) < 4).sort((a, b) => a.x - b.x)[0]?.str : undefined;
      result.expiry = words.find((w) => /^\d{4}-\d{2}-\d{2}$/.test(w.str))?.str;
    }
    const meanW = words.filter((w) => w.str === 'Mean').sort((a, b) => a.x - b.x);
    if (!meanW.length) return;
    const hdrY = meanW[0].y;
    const sdW = words.filter((w) => w.str === 'SD' && Math.abs(w.y - hdrY) < 3).sort((a, b) => a.x - b.x);
    const models = words.filter((w) => /^BS-/.test(w.str) && !w.str.includes('~') && w.y < hdrY).sort((a, b) => a.x - b.x);
    if (models.length !== meanW.length || sdW.length !== meanW.length) {
      result.warnings.push(`${pi + 1}쪽: 장비 열과 Mean/SD 열 수가 맞지 않습니다.`);
      return;
    }
    const methW = words.find((w) => w.str === 'Method');
    const body = words.filter((w) => w.y > hdrY + 1 && !/페이지/.test(w.str) && w.str !== '중');
    const rTops = [...new Set(body.filter((w) => w.str.startsWith('Range')).map((w) => Math.round(w.y)))].sort((a, b) => a - b);
    const cols = models.flatMap((m, i) => [{ model: m.str, k: 'mean', x: cx(meanW[i]) }, { model: m.str, k: 'sd', x: cx(sdW[i]) }]);
    let prev = hdrY;
    for (const rt of rTops) {
      const span = body.filter((w) => w.y > prev && w.y <= rt + 3);
      const nums = span.filter((w) => NUM.test(w.str) && Math.abs(w.y - rt) > 3);
      const left = span.filter((w) => w.x + w.w < methW.x - 2 && !NUM.test(w.str)).sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x);
      const name = left.map((w) => w.str).join(' ');
      const meth = span.filter((w) => w.x >= methW.x - 5 && !NUM.test(w.str) && !UNITS.has(w.str) && !w.str.startsWith('Range') && !['(', '±', '2SD', ')', '-'].includes(w.str))
        .sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x).map((w) => w.str).join(' ');
      const vals = {};
      for (const w of nums) {
        const best = cols.reduce((a, c) => (Math.abs(c.x - cx(w)) < Math.abs(a.x - cx(w)) ? c : a));
        (vals[best.model] ||= {})[best.k] = Number(w.str);
      }
      const rrow = span.filter((w) => Math.abs(w.y - rt) <= 3 && NUM.test(w.str)).sort((a, b) => a.x - b.x);
      const rng = {};
      for (let i = 0; i + 1 < rrow.length; i += 2) {
        const c = (rrow[i].x + rrow[i + 1].x + rrow[i + 1].w) / 2;
        let bi = 0;
        models.forEach((m, k) => { if (Math.abs((cx(meanW[k]) + cx(sdW[k])) / 2 - c) < Math.abs((cx(meanW[bi]) + cx(sdW[bi])) / 2 - c)) bi = k; });
        rng[models[bi].str] = [Number(rrow[i].str), Number(rrow[i + 1].str)];
      }
      const code = itemCode(name, meth);
      for (const m of models) {
        let v = vals[m.str] || {};
        const r = rng[m.str];
        const empty = r && r[0] === 0 && r[1] === 0;
        if (r && !empty && (v.mean == null || v.sd == null)) v = { mean: +((r[0] + r[1]) / 2).toFixed(4), sd: +((r[1] - r[0]) / 4).toFixed(4), note: '평균·SD를 인쇄된 범위에서 역산' };
        (result.targets[m.str] ||= {})[code] = empty || v.mean == null ? null : { mean: v.mean, sd: v.sd, printedRange: r || null, ...(v.note ? { note: v.note } : {}) };
      }
      prev = rt + 3;
    }
  });
  return result;
}
