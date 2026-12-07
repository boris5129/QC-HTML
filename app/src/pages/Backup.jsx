import { useMemo, useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTE_BY_CODE, manufacturerName } from '../data/catalog.js';
import { today } from '../data/dates.js';
import { checklistSummary } from '../components/Checklist.jsx';

// 우리 병원 데이터 백업: 우리 병원이 입력·등록한 것만 엑셀 한 파일로. 다른 병원 값은 넣지 않습니다.

const b = (v) => ({ value: v, fontWeight: 'bold' });
const c = (v) => (v == null || v === '' ? null : { value: v, type: typeof v === 'number' ? Number : String });

export function buildBackupSheets({ hospital, instruments, operators, entries, checklists, lotById }) {
  const hid = hospital.hospitalId;
  const ins = instruments.filter((i) => i.hospitalId === hid);
  const insById = Object.fromEntries(ins.map((i) => [i.instrumentId, i]));
  const ops = operators.filter((o) => o.hospitalId === hid);
  const opById = Object.fromEntries(ops.map((o) => [o.operatorId, o]));
  const own = entries.filter((e) => e.hospitalId === hid).sort((x, y) => x.date.localeCompare(y.date) || x.instrumentId.localeCompare(y.instrumentId) || x.qcLotId.localeCompare(y.qcLotId) || x.analyteCode.localeCompare(y.analyteCode));
  const checks = Object.entries(checklists).filter(([k]) => k.startsWith(`${hid}|`));
  const dates = own.map((e) => e.date);

  const info = [
    [b('나란히 데이터 백업'), c('우리 병원이 입력·등록한 데이터만 들어 있습니다. 다른 기관의 값은 들어 있지 않습니다.')],
    [b('기관'), c(`${hospital.name} (${hospital.sido} ${hospital.orgType})`)],
    [b('내려받은 날'), c(today())],
    [b('QC 입력값'), c(`${own.length}건${dates.length ? ` (${dates[0]} ~ ${dates.at(-1)})` : ''}`)],
    [b('장비'), c(`${ins.length}대`)],
    [b('입력자'), c(`${ops.length}명`)],
    [b('체크리스트'), c(`${checks.length}건`)],
  ];
  const entryHead = ['측정일', '장비', '장비 제조사', '장비 모델', '비교 묶음', 'QC 물질', '레벨', 'QC lot', '항목코드', '항목명', '단위', '측정값', '시약 lot', 'Calibrator lot', '개봉 후 경과일', '입력자', '입력 시각', '수정 시각'];
  const entrySheet = [entryHead.map(b), ...own.map((e) => {
    const a = ANALYTE_BY_CODE[e.analyteCode];
    return [c(e.date), c(insById[e.instrumentId]?.label || e.instrumentId), c(manufacturerName(e.manufacturerId)), c(insById[e.instrumentId]?.model || ''), c(e.modelGroup),
      c(e.qcProduct), c(e.qcLevel), c(e.qcLot), c(e.analyteCode), c(a?.nameKo || ''), c(e.unit), c(e.value), c(e.reagentLot), c(e.calLot), c(e.openedDays ?? null),
      c(opById[e.operatorId]?.name || ''), c(e.createdAt || ''), c(e.updatedAt || '')];
  })];
  const insSheet = [['장비 ID', '이름', '제조사', '모델', '비교 묶음', '사용 QC lot'].map(b), ...ins.map((i) => [c(i.instrumentId), c(i.label), c(manufacturerName(i.manufacturerId)), c(i.model), c(i.modelGroup),
    c(i.qcLotIds.map((id) => (lotById[id] ? `${lotById[id].level} ${lotById[id].lot}` : id)).join(', '))])];
  const opSheet = [['입력자 ID', '이름(이니셜)'].map(b), ...ops.map((o) => [c(o.operatorId), c(o.name)])];
  const checkSheet = [['측정일', '비교 묶음', 'QC lot', '항목코드', '확인 내용', '저장 시각'].map(b), ...checks.map(([k, v]) => {
    const [, date, group, lotId, code] = k.split('|');
    return [c(date), c(group), c(lotById[lotId] ? `${lotById[lotId].level} ${lotById[lotId].lot}` : lotId), c(code), c(checklistSummary(v)), c(v.savedAt || '')];
  })];
  return { sheets: [info, entrySheet, insSheet, opSheet, checkSheet], names: ['안내', 'QC 입력값', '장비', '입력자', '체크리스트'], counts: { entries: own.length, instruments: ins.length, operators: ops.length, checklists: checks.length, from: dates[0], to: dates.at(-1) } };
}

export default function Backup() {
  const { hospital } = useAuth();
  const { instruments, operators, entries, checklists, lotById, logEvent } = useData();
  const [done, setDone] = useState('');
  const data = useMemo(() => buildBackupSheets({ hospital, instruments, operators, entries, checklists, lotById }), [hospital, instruments, operators, entries, checklists, lotById]);
  const k = data.counts;

  const download = async () => {
    await writeXlsxFile(data.sheets, { sheets: data.names, fileName: `나란히_백업_${today()}.xlsx` });
    logEvent('backup_exported', { hospitalId: hospital.hospitalId, entries: k.entries });
    setDone(`${k.entries.toLocaleString()}건을 내려받았습니다.`);
  };

  return (
    <div className="page">
      <h1>데이터 백업</h1>
      <p className="muted">우리 병원이 입력·등록한 데이터를 엑셀 한 파일로 내려받습니다. 다른 기관의 값은 들어가지 않습니다. 정기적으로 내려받아 두시면 안전합니다.</p>
      <div className="stat-row">
        <div className="stat"><span>QC 입력값</span><strong>{k.entries.toLocaleString()}건</strong><small>{k.from ? `${k.from} ~ ${k.to}` : '없음'}</small></div>
        <div className="stat"><span>장비</span><strong>{k.instruments}대</strong></div>
        <div className="stat"><span>입력자</span><strong>{k.operators}명</strong></div>
        <div className="stat"><span>체크리스트</span><strong>{k.checklists}건</strong></div>
      </div>
      <div className="card">
        <p>엑셀 파일에는 <strong>안내, QC 입력값, 장비, 입력자, 체크리스트</strong> 다섯 장이 들어 있습니다. 개인정보는 입력자 이름(이니셜)만 들어 있으니 파일 보관에 주의해 주세요.</p>
        <div className="actions left">
          <button type="button" className="btn btn-primary" onClick={download} disabled={!k.entries && !k.instruments}>엑셀로 백업 내려받기</button>
          {done && <span className="form-ok" role="status">{done}</span>}
        </div>
      </div>
    </div>
  );
}
