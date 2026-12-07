import { useEffect, useMemo, useState } from 'react';
import { useData, checklistKey } from '../data/DataContext.jsx';
import { ANALYTE_BY_CODE } from '../data/catalog.js';
import { MIN_HOSPITALS, diffVsTarget, fmt, mean } from '../lib/stats.js';

export const CHECKLIST_SD = 2; // 우리 병원 값이 ±2SD를 넘으면 체크리스트 표시

// 점검 항목. 모든 항목은 선택: 비워 둬도 저장 가능
export const CHECK_ITEMS = [
  { id: 'reagentLot', label: '시약 lot 확인', input: 'text', placeholder: '확인한 시약 lot, 최근 변경 여부' },
  { id: 'calibration', label: '장비 보정(캘리브레이션) 날짜', input: 'date' },
  { id: 'calLot', label: 'Calibrator lot 확인', input: 'text', placeholder: '선택 · 확인한 보정물질 lot, 최근 변경 여부', optional: true },
  { id: 'qcOpened', label: 'QC 물질 개봉 후 경과일', input: 'number', placeholder: '일' },
  { id: 'maintenance', label: '최근 점검 기록', input: 'text', placeholder: '예: 12/01 램프 교체, 세척' },
  { id: 'qcStorage', label: 'QC 물질 보관·용해 상태', input: 'text', placeholder: '선택 · 예: 냉장 보관, 용해 후 4시간', optional: true },
  { id: 'reagentLoaded', label: '시약 개봉·장착일', input: 'date', optional: true },
];

export function checklistSummary(c) {
  if (!c) return '';
  return CHECK_ITEMS.filter((it) => c.items?.[it.id]?.checked || c.items?.[it.id]?.value)
    .map((it) => `${it.label}${c.items[it.id].value ? `: ${c.items[it.id].value}` : ' 확인'}`)
    .concat(c.memo ? [`메모: ${c.memo}`] : [])
    .join(' / ');
}

// entry: 우리 병원 해당 입력, dayEntries: 같은 날 같은 장비 묶음·lot의 전체 입력
export default function Checklist({ entry, dayEntries }) {
  const { entries, checklists, saveChecklist, targetFor, logEvent } = useData();
  const key = checklistKey(entry);
  const saved = checklists[key];
  const [items, setItems] = useState(saved?.items || {});
  const [memo, setMemo] = useState(saved?.memo || '');
  const [ok, setOk] = useState('');
  const t = targetFor(entry.qcLotId, entry.modelGroup, entry.analyteCode);
  const z = diffVsTarget(entry.value, t)?.z;

  useEffect(() => {
    setItems(saved?.items || { qcOpened: entry.openedDays ? { value: String(entry.openedDays) } : undefined, reagentLot: entry.reagentLot ? { value: entry.reagentLot } : undefined, calLot: entry.calLot ? { value: entry.calLot } : undefined });
    setMemo(saved?.memo || ''); setOk('');
    logEvent('checklist_opened', { key, z });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // 자동 표시 1: 같은 날 우리 병원의 다른 항목·다른 레벨 중 같은 방향으로 2SD를 넘은 것
  const sameDirection = useMemo(() => {
    if (z == null) return [];
    return entries.filter((e) => e.hospitalId === entry.hospitalId && e.date === entry.date && e.instrumentId === entry.instrumentId
      && !(e.analyteCode === entry.analyteCode && e.qcLotId === entry.qcLotId))
      .map((e) => ({ e, z: diffVsTarget(e.value, targetFor(e.qcLotId, e.modelGroup, e.analyteCode))?.z }))
      .filter((x) => x.z != null && Math.abs(x.z) >= CHECKLIST_SD && Math.sign(x.z) === Math.sign(z));
  }, [entries, entry, z, targetFor]);

  // 자동 표시 2: 같은 시약 lot을 쓰는 기관 평균 (3곳 이상일 때만)
  const sameReagent = useMemo(() => {
    if (!entry.reagentLot) return null;
    const list = dayEntries.filter((e) => e.analyteCode === entry.analyteCode && e.reagentLot === entry.reagentLot);
    const n = new Set(list.map((e) => e.hospitalId)).size;
    return n >= MIN_HOSPITALS ? { n, avg: mean(list.map((e) => e.value)) } : { n, avg: null };
  }, [dayEntries, entry]);

  const set = (id, patch) => setItems({ ...items, [id]: { ...(items[id] || {}), ...patch } });
  const dec = String(t?.mean ?? '').split('.')[1]?.length + 1 || 2;

  return (
    <section className="card checklist">
      <h2>원인 점검 체크리스트</h2>
      <p className="muted small">우리 병원 값이 목표에서 {fmt(z, 2, true)} SD 떨어져 있습니다. 아래 항목을 확인해 기록할 수 있습니다. 모든 항목은 선택이며 비워 둬도 저장됩니다. 기록은 우리 병원에만 보입니다.</p>
      <div className="check-grid">
        {CHECK_ITEMS.map((it) => (
          <div key={it.id} className="check-item">
            <label className="check">
              <input type="checkbox" checked={!!items[it.id]?.checked} onChange={(e) => set(it.id, { checked: e.target.checked })} />
              <span>{it.label}{it.optional && <small className="muted"> (선택)</small>}</span>
            </label>
            <input className="cell-input" type={it.input} value={items[it.id]?.value || ''} placeholder={it.placeholder} onChange={(e) => set(it.id, { value: e.target.value })} />
          </div>
        ))}
      </div>
      <div className="auto-checks">
        <div>
          <strong>같은 날 같은 방향으로 ±{CHECKLIST_SD}SD를 넘은 다른 항목·레벨</strong> <span className="muted small">(자동)</span>
          {sameDirection.length === 0 ? <p className="muted small">없음</p> : (
            <ul className="small">{sameDirection.map(({ e, z: zz }) => <li key={e.qcLotId + e.analyteCode}>{ANALYTE_BY_CODE[e.analyteCode]?.label} · {e.qcLevel} lot {e.qcLot}: SD 배수 {fmt(zz, 2, true)}</li>)}</ul>
          )}
        </div>
        <div>
          <strong>같은 시약 lot 기관 평균</strong> <span className="muted small">(자동)</span>
          <p className="small">
            {!entry.reagentLot ? <span className="muted">시약 lot이 입력되지 않았습니다.</span>
              : sameReagent.avg == null ? <span className="muted">시약 lot {entry.reagentLot} 사용 기관이 {sameReagent.n}곳이라 평균을 표시하지 않습니다.</span>
                : <>시약 lot {entry.reagentLot} ({sameReagent.n}곳) 평균 <strong className="num">{fmt(sameReagent.avg, dec)}</strong>, 우리 병원 <strong className="num">{entry.value}</strong>{t && <>, 목표 {t.mean}</>}</>}
          </p>
        </div>
      </div>
      <label className="memo">메모<textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={500} /></label>
      <div className="actions">
        {saved && <span className="muted small">마지막 저장 {saved.savedAt.slice(0, 16).replace('T', ' ')}</span>}
        <button type="button" className="btn btn-primary" onClick={() => { saveChecklist(key, { items, memo }); setOk('저장했습니다. 보고서에 포함됩니다.'); }}>체크리스트 저장</button>
      </div>
      {ok && <p className="form-ok">{ok}</p>}
      <p className="muted small">차이가 계속되면 <a href="#/report">보고서 내보내기</a>에서 기간 데이터를 업체 전달용으로 내려받을 수 있습니다.</p>
    </section>
  );
}
