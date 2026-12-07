// ⚠️ 가상의 샘플 데이터 생성기입니다. 실제 병원 측정값이 아닙니다.
// 오늘 날짜 기준 어제까지 최근 28일치를 고정 시드로 만들어, 열 때마다 같은 결과가 나옵니다.
// 최근 10일은 테스트용으로 모든 샘플 기관·장비에 목표값이 있는 전 항목을 빠짐없이 넣습니다.
import { BUILTIN_QC_LOTS, ANALYTES, ANALYTE_BY_CODE, findModel } from './catalog.js';
import { isoDate, addDays } from './dates.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(r) {
  const u = Math.max(r(), 1e-9); const v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export function decimalsOf(n) {
  const s = String(n);
  return s.includes('.') ? s.split('.')[1].length : 0;
}

const L1 = 'mindray-clinchem-multi-L1-159326013';
const L2 = 'mindray-clinchem-multi-L2-159426010';
const LX = 'sample-mindray-clinchem-multi-level-1-159326099';

// 목표값 파일이 없는 가상 lot (임시 기준·미검증 표시 시연용)
export const SAMPLE_QC_LOTS = [{
  id: LX, manufacturer: 'Mindray', manufacturerId: 'mindray', product: 'ClinChem Multi Control', level: 'Level 1', levelClass: 'N',
  lot: '159326099', expiry: '2028-12-31', source: '샘플: 목표값 자료 없이 lot만 등록', targets: {}, groupStatus: {}, sample: true,
}];
const LX_USERS = ['I001', 'I002', 'I006', 'I007'];

export const SAMPLE_INSTRUMENTS = [
  { instrumentId: 'I001', hospitalId: 'H001', manufacturerId: 'mindray', model: 'BS-240', label: '1호기', qcLotIds: [L1, L2, LX] },
  { instrumentId: 'I002', hospitalId: 'H002', manufacturerId: 'mindray', model: 'BS-240', label: '생화학', qcLotIds: [L1, L2, LX] },
  { instrumentId: 'I003', hospitalId: 'H003', manufacturerId: 'mindray', model: 'BS-240', label: '응급실', qcLotIds: [L1, L2] },
  { instrumentId: 'I004', hospitalId: 'H003', manufacturerId: 'mindray', model: 'BS-480', label: '본관', qcLotIds: [L1, L2] },
  { instrumentId: 'I005', hospitalId: 'H004', manufacturerId: 'mindray', model: 'BS-480', label: '1호기', qcLotIds: [L1, L2] },
  { instrumentId: 'I006', hospitalId: 'H005', manufacturerId: 'mindray', model: 'BS-240', label: '1호기', qcLotIds: [L1, L2, LX] },
  { instrumentId: 'I007', hospitalId: 'H007', manufacturerId: 'mindray', model: 'BS-240', label: '1호기', qcLotIds: [L1, L2, LX] },
  { instrumentId: 'I008', hospitalId: 'H008', manufacturerId: 'mindray', model: 'BS-490', label: '1호기', qcLotIds: [L1, L2] },
  { instrumentId: 'I009', hospitalId: 'H009', manufacturerId: 'mindray', model: 'BS-480', label: '1호기', qcLotIds: [L1, L2] },
  { instrumentId: 'I010', hospitalId: 'H010', manufacturerId: 'mindray', model: 'BS-200', label: '1호기', qcLotIds: [L1, L2] },
  { instrumentId: 'I011', hospitalId: 'H006', manufacturerId: 'mindray', model: 'BS-240', label: '1호기', qcLotIds: [L1, L2] },
];

export const SAMPLE_OPERATORS = [
  ['H001', 'KJH'], ['H001', 'LSY'], ['H002', 'PMJ'], ['H003', 'CHW'], ['H003', 'JYR'],
  ['H004', 'HDS'], ['H005', 'YEJ'], ['H007', 'SGH'], ['H008', 'OKS'], ['H009', 'BJW'], ['H010', 'NHR'], ['H006', 'KMS'],
].map(([hospitalId, name], i) => ({ operatorId: `O${String(i + 1).padStart(3, '0')}`, hospitalId, name }));

const MEASURED = ['ALB', 'ALT', 'AST', 'TBIL', 'Ca', 'CHOL', 'HDL-C', 'TG', 'CREA-S', 'GLU-G', 'GGT', 'TP', 'UA', 'BUN', 'Na', 'K', 'Cl'];

// 시약 lot (가상): 같은 lot을 3곳 이상 쓰는 경우와 아닌 경우를 섞음
const REAGENT_LOT = { I001: 'R2509A', I002: 'R2509A', I003: 'R2511C', I006: 'R2509A', I007: 'R2509A', I004: 'R2510B', I005: 'R2510B', I008: 'R2510B', I009: '', I010: 'R2508D', I011: 'R2511C' };
const CAL_LOT = { I001: 'C2510', I002: 'C2510', I003: 'C2511', I004: 'C2510', I005: 'C2510', I006: 'C2510', I007: 'C2511', I008: 'C2509', I009: '', I010: 'C2509', I011: 'C2511' };
const FULL_DAYS = 10; // 최근 10일: 전 항목, 거르는 날 없음

export function buildSampleEntries(today = new Date()) {
  const r = rng(20261207);
  const lots = Object.fromEntries([...BUILTIN_QC_LOTS, ...SAMPLE_QC_LOTS].map((l) => [l.id, l]));
  const refL1 = lots[L1];
  const bias = {}; // 장비별 고정 치우침 (SD 배수)
  const entries = [];
  let n = 0;
  for (let d = 28; d >= 1; d -= 1) {
    const date = isoDate(addDays(today, -d));
    for (const ins of SAMPLE_INSTRUMENTS) {
      const full = d <= FULL_DAYS;
      if (!full && r() < 0.12) continue; // 10일 이전은 가끔 입력을 거름
      const group = findModel(ins.manufacturerId, ins.model)?.modelGroup || ins.model;
      const ops = SAMPLE_OPERATORS.filter((o) => o.hospitalId === ins.hospitalId);
      const op = ops[Math.floor(r() * ops.length)];
      for (const lotId of ins.qcLotIds) {
        const lot = lots[lotId];
        if (lotId === LX && (d > 10 || !LX_USERS.includes(ins.instrumentId))) continue;
        const opened = ((28 - d) % 7) + 1;
        for (const code of (full ? ANALYTES.map((a) => a.code) : MEASURED)) {
          const ref = lotId === LX ? refL1.targets[group]?.[code] : null;
          const t = lotId === LX ? (ref && { mean: ref.mean * 1.02, sd: ref.sd }) : lot.targets[group]?.[code];
          if (!t) continue;
          const bk = `${ins.instrumentId}|${code}`;
          if (bias[bk] === undefined) bias[bk] = normal(r) * 0.5;
          let z = bias[bk] + normal(r) * 0.6;
          // 데모: 샘플가정의학과의원(I002) 포도당이 최근 6일 위로 치우침
          if (ins.instrumentId === 'I002' && code === 'GLU-G' && d <= 6) z += 2.6;
          const dec = Math.max(decimalsOf(t.mean), decimalsOf(t.sd) - 1, 0);
          const value = Number((t.mean + z * t.sd).toFixed(Math.min(dec, 2)));
          n += 1;
          entries.push({
            entryId: `S${n}`,
            date,
            hospitalId: ins.hospitalId,
            instrumentId: ins.instrumentId,
            manufacturerId: ins.manufacturerId,
            modelGroup: group,
            qcProduct: lot.product,
            qcLevel: lot.level,
            qcLot: lot.lot,
            qcLotId: lot.id,
            openedDays: opened,
            reagentLot: REAGENT_LOT[ins.instrumentId] || '',
            calLot: CAL_LOT[ins.instrumentId] || '',
            analyteCode: code,
            value,
            unit: ANALYTE_BY_CODE[code].unit,
            operatorId: op.operatorId,
            createdAt: `${date}T09:00:00`,
            sample: true,
          });
        }
      }
    }
  }
  return entries;
}
