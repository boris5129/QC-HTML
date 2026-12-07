// QC 결과 한 번에 입력: 붙여넣기, 장비 CSV·엑셀 파일, 나란히 입력 양식
// 양식이 정해지지 않은 파일은 열 제목으로 역할을 추정하고, 사용자가 처음 한 번 확인한 매칭을 장비별로 기억합니다.
import readXlsxFile from 'read-excel-file';
import writeXlsxFile from 'write-excel-file';
import { ANALYTES, ANALYTE_BY_CODE, levelNo } from '../data/catalog.js';

export const TEMPLATE_MARK = '나란히 QC 결과 입력 양식 v1';

// ---------- 항목명 별칭 ----------
const EXTRA_ALIASES = {
  ALB: ['albumin', '알부민'], ALP: ['alkalinephosphatase', 'alkp'], ALT: ['gpt', 'sgpt', 'alanineaminotransferase'],
  AMY: ['amylase', 'amyl', '아밀레이스'], AST: ['got', 'sgot', 'aspartateaminotransferase'],
  DBIL: ['dbil', 'bild', 'directbilirubin', 'dbili', 'd-bil', '직접빌리루빈'], TBIL: ['tbil', 'bilt', 'totalbilirubin', 'tbili', 't-bil', '총빌리루빈'],
  'TBIL-DSA': ['tbildsa', 'tbil(dsa)'], Ca: ['calcium', 'ca', 'ca2'], CHOL: ['cholesterol', 'tchol', 'tc', '총콜레스테롤', 'chol'],
  'HDL-C': ['hdl', 'hdlc', 'hdlcholesterol'], 'LDL-C': ['ldl', 'ldlc', 'ldlcholesterol'], CK: ['cpk', 'creatinekinase'],
  'CK-MB': ['ckmb'], 'CREA-S': ['crea', 'cre', 'creatinine', 'cr', 'creat', '크레아티닌'], 'GLU-G': ['glu', 'glucose', 'gluc', 'fbs', '혈당', '포도당'],
  GGT: ['ggt', 'gammagt', 'rgt', 'γgt', 'ggtp'], ApoB: ['apob', 'apolipoproteinb'], 'CRP II': ['crp', 'crpii', 'creactiveprotein'],
  LDH: ['ld', 'ldh', 'lactatedehydrogenase'], Mg: ['magnesium', 'mg'], P: ['phosphorus', 'phos', 'ip', 'inorganicphosphorus', '인'],
  TP: ['totalprotein', 'tp', 'prot', '총단백'], TG: ['triglyceride', 'triglycerides', 'trig', 'tg'], UA: ['uricacid', 'ua', 'uric'],
  BUN: ['bun', 'urea', 'ureanitrogen'], LIP: ['lipase', 'lip', 'lps'], Fe: ['iron', 'fe'], ASO: ['aso', 'aslo'],
  'HS-CRP': ['hscrp', 'hs-crp', 'crphs'], Na: ['sodium', 'na'], K: ['potassium', 'k'], Cl: ['chloride', 'cl'],
};
export const normName = (s) => String(s ?? '').toLowerCase().replace(/[\s_\-().·/,:+*]/g, '');
const ALIAS = (() => {
  const m = new Map();
  for (const a of ANALYTES) for (const n of [a.code, a.label, a.nameKo, ...(EXTRA_ALIASES[a.code] || [])]) { const k = normName(n); if (k && !m.has(k)) m.set(k, a.code); }
  return m;
})();
export function guessAnalyte(name, saved = {}) {
  const k = normName(name);
  if (!k) return '';
  if (saved[k] !== undefined) return saved[k];
  return ALIAS.get(k) || '';
}

// ---------- 레벨 ----------
export function guessLevel(v) {
  const s = normName(v);
  if (!s) return '';
  if (/(^|[^0-9])1$|^l1$|^lv1$|^level1$|^n$|^nor|^normal|^low/.test(s)) return '1';
  if (/(^|[^0-9])2$|^l2$|^lv2$|^level2$|^h$|^high|^abn|^path|^p$/.test(s)) return '2';
  if (/(^|[^0-9])3$/.test(s)) return '3';
  return '';
}

// ---------- 날짜 ----------
export function parseDate(v) {
  if (v instanceof Date && !Number.isNaN(v)) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 30000 && v < 80000) { // 엑셀 날짜 일련번호
    return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  let m = s.match(/(20\d{2})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(20\d{2})(\d{2})(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](20\d{2})/); // 월/일/년
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return '';
}

export function parseNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v ?? '').trim().replace(/,/g, '').replace(/^[<>]=?/, '');
  if (!s || !/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return null;
  return Number(s);
}

// ---------- 표 읽기 ----------
export function splitText(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (!lines.length) return [];
  const sep = lines.some((l) => l.includes('\t')) ? '\t' : (lines.filter((l) => l.includes(';')).length > lines.length / 2 && !lines.some((l) => l.includes(',')) ? ';' : ',');
  return lines.map((l) => splitLine(l, sep).map((c) => c.trim()));
}
function splitLine(line, sep) {
  if (sep === '\t') return line.split('\t');
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

export async function readTable(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx')) {
    const rows = await readXlsxFile(file);
    return rows.map((r) => r.map((c) => (c == null ? '' : c)));
  }
  if (name.endsWith('.xls')) throw new Error('.xls(옛 엑셀) 파일은 읽을 수 없습니다. 엑셀에서 .xlsx 또는 CSV로 다시 저장해 주세요.');
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) text = new TextDecoder('euc-kr').decode(buf); // 국내 장비·LIS의 CSV는 EUC-KR인 경우가 많음
  return splitText(text.replace(/^﻿/, ''));
}

// ---------- 열 역할 ----------
export const ROLES = [
  ['', '사용 안 함'], ['analyte', '항목명'], ['value', '결과값 (레벨 열 따로)'], ['v1', '결과값 Level 1'], ['v2', '결과값 Level 2'], ['v3', '결과값 Level 3'],
  ['level', '레벨'], ['lot', 'QC lot'], ['date', '측정일'], ['reagent', '시약 lot'], ['cal', 'Calibrator lot'],
];
const HEAD_RULES = [
  ['date', /^(date|날짜|일자|측정일|검사일|일시|datetime|time|측정일시|testdate|rundate|분석일)/],
  ['cal', /(calib|calibrator|보정물질|캘리브|^cal(lot)?$)/],
  ['reagent', /(시약|reagent)/],
  ['lot', /(lot|로트|qclot|controllot)/],
  ['level', /^(level|lv|레벨|controllevel|qclevel|ctrllevel|control|컨트롤|qc명|qcname|qc)$/],
  ['analyte', /^(test|item|analyte|항목|검사항목|검사명|항목명|testname|testcode|assay|parameter|param|name|코드|code|검사코드)/],
  ['value', /^(result|value|결과|결과값|측정값|conc|concentration|data|값|qcresult|measured)/],
];
export function guessRoles(header) {
  const roles = header.map((h) => {
    const s = normName(h);
    const lv = guessLevel(h);
    if (lv && /(level|lv|l\d|^n$|^h$|normal|high|low|레벨)/.test(s)) return `v${lv}`;
    for (const [r, re] of HEAD_RULES) if (re.test(s)) return r;
    return '';
  });
  // 같은 역할이 두 번이면 뒤쪽은 비움
  const seen = new Set();
  return roles.map((r) => (r && seen.has(r) ? '' : (seen.add(r), r)));
}
export function findHeaderRow(table) {
  let best = 0; let bestScore = -1;
  for (let i = 0; i < Math.min(table.length, 15); i++) {
    const score = guessRoles(table[i]).filter(Boolean).length;
    if (score > bestScore) { best = i; bestScore = score; }
  }
  return bestScore >= 2 ? best : -1;
}
export const signatureOf = (header) => header.map(normName).join('|');

// ---------- 매칭 기억 (이 브라우저, 장비별) ----------
const MAP_KEY = 'qc.import.map.v1';
export function loadMapping(instrumentId) {
  try { return JSON.parse(localStorage.getItem(MAP_KEY) || '{}')[instrumentId] || null; } catch { return null; }
}
export function saveMapping(instrumentId, mapping) {
  let all = {};
  try { all = JSON.parse(localStorage.getItem(MAP_KEY) || '{}'); } catch { /* 새로 만듦 */ }
  const prev = all[instrumentId] || {};
  all[instrumentId] = { ...prev, ...mapping, analytes: { ...(prev.analytes || {}), ...(mapping.analytes || {}) }, levels: { ...(prev.levels || {}), ...(mapping.levels || {}) }, savedAt: new Date().toISOString() };
  localStorage.setItem(MAP_KEY, JSON.stringify(all));
}

// 역할이 정해진 표 → 결과 행 [{date, level, lotText, name, value, reagent, rowNo}]
export function extractRows(table, headerRow, roles) {
  const out = [];
  const idx = (r) => roles.indexOf(r);
  const iA = idx('analyte'); const iV = idx('value'); const iL = idx('level'); const iLot = idx('lot'); const iD = idx('date'); const iR = idx('reagent'); const iC = idx('cal');
  const valueCols = [['1', idx('v1')], ['2', idx('v2')], ['3', idx('v3')]].filter(([, i]) => i >= 0);
  for (let r = headerRow + 1; r < table.length; r++) {
    const row = table[r];
    const name = iA >= 0 ? String(row[iA] ?? '').trim() : '';
    if (!name) continue;
    const base = { rowNo: r + 1, name, date: iD >= 0 ? parseDate(row[iD]) : '', lotText: iLot >= 0 ? String(row[iLot] ?? '').trim() : '', levelText: iL >= 0 ? String(row[iL] ?? '').trim() : '', reagent: iR >= 0 ? String(row[iR] ?? '').trim() : '', cal: iC >= 0 ? String(row[iC] ?? '').trim() : '' };
    if (iV >= 0) out.push({ ...base, raw: row[iV], level: '' });
    for (const [lv, i] of valueCols) if (String(row[i] ?? '').trim() !== '') out.push({ ...base, raw: row[i], level: lv });
  }
  return out;
}

// ---------- 나란히 입력 양식 ----------
export function isTemplate(table) {
  return String(table[0]?.[0] ?? '').startsWith('나란히 QC 결과 입력 양식');
}
// 양식: 1행 표지, 2행 장비, 3행 레벨별 lot(번호), '측정일'로 시작하는 제목 행 아래부터 값
export function readTemplate(table) {
  const instrumentId = String(table[1]?.[3] ?? '').trim();
  const lots = {};
  const r3 = table[2] || [];
  for (let i = 0; i + 1 < r3.length; i += 2) { const lv = levelNo(r3[i]); if (lv && r3[i + 1]) lots[lv] = String(r3[i + 1]).trim(); }
  const hr = table.findIndex((r) => String(r?.[0] ?? '').startsWith('측정일'));
  const header = table[hr] || [];
  const roles = header.map((h) => {
    const s = String(h);
    if (s.startsWith('측정일')) return 'date';
    if (s === '항목코드') return 'analyte';
    if (s.startsWith('시약')) return 'reagent';
    if (s.startsWith('Calibrator')) return 'cal';
    const m = s.match(/^Level (\d)/);
    return m ? `v${m[1]}` : '';
  });
  return { instrumentId, lots, rows: hr < 0 ? [] : extractRows(table, hr, roles) };
}

export async function downloadEntryTemplate({ ins, lotsByLevel, rows, date }) {
  const levels = Object.keys(lotsByLevel).sort();
  const b = (v) => ({ value: v, fontWeight: 'bold' });
  const s = (v) => (v == null || v === '' ? null : { value: String(v), type: String });
  const sheet = [
    [b(TEMPLATE_MARK), s('1~5행은 지우지 마세요. 6행부터 측정값만 채우면 됩니다. 날짜가 여러 날이면 행을 복사해 측정일만 바꾸세요.')],
    [b('장비'), s(`${ins.label} · ${ins.model}`), b('장비ID'), s(ins.instrumentId)],
    levels.flatMap((lv) => [b(`Level ${lv} lot`), s(lotsByLevel[lv].lot)]),
    [],
    [b('측정일 (YYYY-MM-DD)'), b('항목코드'), b('항목명'), b('단위'), b('시약 lot (선택)'), b('Calibrator lot (선택)'), ...levels.map((lv) => b(`Level ${lv} 측정값`))],
    ...rows.map((a) => [s(date), s(a.code), s(a.nameKo), s(a.unit), null, null, ...levels.map(() => null)]),
  ];
  await writeXlsxFile(sheet, { fileName: `나란히_QC입력양식_${ins.label}_${date}.xlsx`, sheet: 'QC결과', columns: [{ width: 20 }, { width: 14 }, { width: 22 }, { width: 10 }, { width: 16 }, { width: 18 }, ...levels.map(() => ({ width: 16 }))] });
}

export { ANALYTE_BY_CODE };
