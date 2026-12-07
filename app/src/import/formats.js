// 목표값 파일 읽기: 등록된 양식만 읽고, 양식이 다르면 읽지 않습니다.
// 새 제조사 양식은 PDF_FORMATS 또는 EXCEL_FORMATS에 항목을 추가하면 됩니다.
import readXlsxFile from 'read-excel-file';
import writeXlsxFile from 'write-excel-file';
import { ANALYTES, ANALYTE_BY_CODE, MANUFACTURERS } from '../data/catalog.js';
import { detectMindray, parseMindrayPages } from './mindrayValueSheet.js';

export const TEMPLATE_HEADER = ['QC 물질 제조사', '제품명', '레벨', 'lot', '유효기간', '장비 제조사', '장비 모델', '항목코드', '평균', 'SD'];

const PDF_FORMATS = [
  { id: 'mindray-clinchem-valuesheet', name: 'Mindray ClinChem Multi Control Value Sheet', detect: detectMindray, parse: parseMindrayPages, equipmentManufacturerId: 'mindray' },
];

export const SUPPORTED_FORMATS = [
  '표준 엑셀 양식 (.xlsx, 양식 내려받기 참고)',
  ...PDF_FORMATS.map((f) => `${f.name} (.pdf)`),
];

// 레벨 구분: Level 1은 어느 제조사든 N(Normal)
export function defaultLevelClass(level) {
  const n = String(level).replace(/[^0-9]/g, '');
  if (n === '1') return 'N';
  if (n === '2') return 'H';
  return 'L';
}

export function lotSlug(l) {
  return `${l.manufacturer}-${l.product}-${l.level}-${l.lot}`.toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '');
}

function modelGroupOf(equipManufacturerId, modelOrGroup) {
  const m = MANUFACTURERS.find((x) => x.id === equipManufacturerId || x.name.toLowerCase() === String(equipManufacturerId).toLowerCase());
  if (!m) return null;
  const hit = m.models.find((x) => x.model === modelOrGroup || x.modelGroup === modelOrGroup);
  return hit ? { manufacturerId: m.id, modelGroup: hit.modelGroup } : null;
}

async function pdfPages(file) {
  const pdfjs = await import('pdfjs-dist/build/pdf.mjs');
  // 단일 HTML 빌드에서도 동작하도록 워커를 메인 스레드에서 실행
  if (!globalThis.pdfjsWorker) globalThis.pdfjsWorker = await import('pdfjs-dist/build/pdf.worker.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const p = await doc.getPage(i);
    const vp = p.getViewport({ scale: 1 });
    const tc = await p.getTextContent();
    pages.push(tc.items.map((it) => ({ str: it.str, x: it.transform[4], y: vp.height - it.transform[5], w: it.width })));
  }
  return pages;
}

// 결과: { ok, format, lots: [lot], errors: [], warnings: [] }
export async function readTargetFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    let pages;
    try { pages = await pdfPages(file); } catch (e) { return { ok: false, errors: [`PDF를 열 수 없습니다: ${e.message}`] }; }
    const text = pages.flat().map((x) => x.str).join(' ');
    const fmt = PDF_FORMATS.find((f) => f.detect(text));
    if (!fmt) return { ok: false, errors: ['등록되지 않은 양식의 PDF입니다. 표준 엑셀 양식으로 올리거나, 운영자에게 양식 추가를 요청해 주세요.'] };
    const r = fmt.parse(pages);
    const warnings = [...r.warnings];
    const targets = {};
    for (const [group, vals] of Object.entries(r.targets)) {
      if (!modelGroupOf(fmt.equipmentManufacturerId, group)) { warnings.push(`장비 목록에 없는 열 "${group}"은 건너뜁니다.`); continue; }
      for (const code of Object.keys(vals)) if (!ANALYTE_BY_CODE[code]) warnings.push(`항목 목록에 없는 "${code}"는 건너뜁니다.`);
      targets[group] = Object.fromEntries(Object.entries(vals).filter(([c]) => ANALYTE_BY_CODE[c]));
    }
    if (!r.lot || !Object.keys(targets).length) return { ok: false, errors: ['양식은 맞지만 lot 번호나 목표값을 읽지 못했습니다.'] };
    return {
      ok: true, format: fmt.name, warnings: [...new Set(warnings)],
      lots: [{ manufacturer: r.manufacturer, manufacturerId: fmt.equipmentManufacturerId, product: r.product, level: r.level, levelClass: defaultLevelClass(r.level), lot: r.lot, expiry: r.expiry || '', targets }],
    };
  }
  if (name.endsWith('.xlsx')) {
    let rows;
    try { rows = await readXlsxFile(file); } catch (e) { return { ok: false, errors: [`엑셀 파일을 열 수 없습니다: ${e.message}`] }; }
    const header = (rows[0] || []).map((c) => String(c ?? '').trim());
    if (TEMPLATE_HEADER.some((h, i) => header[i] !== h)) return { ok: false, errors: ['표준 엑셀 양식이 아닙니다. 첫 줄 제목이 양식과 같아야 합니다. "양식 내려받기"로 받은 파일을 사용해 주세요.'] };
    const errors = []; const lots = {};
    rows.slice(1).forEach((r, i) => {
      const line = i + 2;
      const [qcMfr, product, level, lot, expiry, eqMfr, model, code, mean, sd] = r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : c));
      if (r.every((c) => c == null || c === '')) return;
      const g = modelGroupOf(eqMfr, String(model ?? '').trim());
      if (!qcMfr || !product || !level || !lot) { errors.push(`${line}행: QC 물질 정보(제조사·제품명·레벨·lot)가 비어 있습니다.`); return; }
      if (!g) { errors.push(`${line}행: 장비 "${eqMfr} ${model}"가 장비 목록에 없습니다.`); return; }
      if (!ANALYTE_BY_CODE[code]) { errors.push(`${line}행: 항목코드 "${code}"가 목록에 없습니다.`); return; }
      if (!(Number(mean) > 0) || !(Number(sd) > 0)) { errors.push(`${line}행: 평균과 SD는 0보다 큰 숫자여야 합니다.`); return; }
      const lv = /^\d+$/.test(String(level)) ? `Level ${level}` : String(level);
      const key = [qcMfr, product, lv, lot].join('|');
      const L = (lots[key] ||= { manufacturer: String(qcMfr), manufacturerId: g.manufacturerId, product: String(product), level: lv, levelClass: defaultLevelClass(lv), lot: String(lot), expiry: String(expiry ?? ''), targets: {} });
      (L.targets[g.modelGroup] ||= {})[code] = { mean: Number(mean), sd: Number(sd), printedRange: null };
    });
    if (errors.length) return { ok: false, errors };
    if (!Object.keys(lots).length) return { ok: false, errors: ['양식에 목표값 행이 없습니다.'] };
    return { ok: true, format: '표준 엑셀 양식', lots: Object.values(lots), warnings: [] };
  }
  return { ok: false, errors: ['PDF(.pdf) 또는 엑셀(.xlsx) 파일만 올릴 수 있습니다.'] };
}

export async function downloadTemplate() {
  const H = TEMPLATE_HEADER.map((value) => ({ value, fontWeight: 'bold' }));
  const ex = [
    ['Mindray', 'ClinChem Multi Control', 1, '159326013', '2028-06-30', 'Mindray', 'BS-240', 'GLU-G', 103, 5],
    ['Mindray', 'ClinChem Multi Control', 1, '159326013', '2028-06-30', 'Mindray', 'BS-240', 'ALT', 58.9, 3],
  ].map((r) => r.map((value) => ({ value })));
  const codes = [[{ value: '항목코드', fontWeight: 'bold' }, { value: '항목명', fontWeight: 'bold' }, { value: '단위', fontWeight: 'bold' }],
    ...ANALYTES.map((a) => [{ value: a.code }, { value: a.nameKo }, { value: a.unit }])];
  const models = [[{ value: '장비 제조사', fontWeight: 'bold' }, { value: '장비 모델', fontWeight: 'bold' }],
    ...MANUFACTURERS.flatMap((m) => m.models.map((x) => [{ value: m.name }, { value: x.model }]))];
  await writeXlsxFile([[H, ...ex], codes, models], { sheets: ['목표값', '항목코드', '장비 모델'], fileName: 'QC목표값_표준양식.xlsx' });
}
