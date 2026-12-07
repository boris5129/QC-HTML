// 카탈로그(관리자 관리 데이터): 저장소의 data/catalog/*.json을 빌드에 포함
import analytesFile from '../../../data/catalog/analytes-chemistry.json';
import instrumentsFile from '../../../data/catalog/instruments-chemistry.json';

const lotFiles = import.meta.glob('../../../data/catalog/qc-lots/*.json', { eager: true, import: 'default' });

export const ANALYTES = analytesFile.analytes;
export const ANALYTE_BY_CODE = Object.fromEntries(ANALYTES.map((a) => [a.code, a]));
export const MANUFACTURERS = instrumentsFile.manufacturers;

// QC lot: id = 파일명 (예: mindray-clinchem-multi-L1-159326013)
export const BUILTIN_QC_LOTS = Object.entries(lotFiles).map(([path, lot]) => ({
  id: path.split('/').pop().replace('.json', ''),
  manufacturerId: lot.manufacturer.toLowerCase(),
  ...lot,
  builtin: true,
  groupStatus: Object.fromEntries(Object.keys(lot.targets).map((g) => [g, 'verified'])),
}));

// lot 전체 상태: 하나라도 미검증 묶음이 있거나 목표값이 없으면 미검증
export function lotStatus(lot) {
  const st = Object.values(lot?.groupStatus || {});
  return st.length && st.every((s) => s === 'verified') ? 'verified' : 'unverified';
}

export function findModel(manufacturerId, model) {
  const m = MANUFACTURERS.find((x) => x.id === manufacturerId);
  return m?.models.find((x) => x.model === model) || null;
}

export function manufacturerName(id) {
  return MANUFACTURERS.find((x) => x.id === id)?.name || id;
}

export function levelNo(level) {
  return String(level).replace(/[^0-9]/g, '');
}

// QC 레벨 구분 (L = Low, N = Normal, H = High)
export const LEVEL_CLASSES = [
  { id: 'L', label: 'L (Low)' },
  { id: 'N', label: 'N (Normal)' },
  { id: 'H', label: 'H (High)' },
];
export function levelClassOf(lot) {
  return lot?.levelClass || 'N';
}
