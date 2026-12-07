import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTES, levelNo, lotStatus } from '../data/catalog.js';
import { editableRange, today } from '../data/dates.js';
import BulkImport from '../components/BulkImport.jsx';

const TYPO_SD = 5; // 오타 확인 기준: 목표 평균에서 ±5SD 초과

function fmtRange(t) {
  if (!t) return '–';
  const lo = t.mean - 2 * t.sd; const hi = t.mean + 2 * t.sd;
  const dec = Math.max(String(t.mean).split('.')[1]?.length || 0, String(t.sd).split('.')[1]?.length || 0);
  return `${lo.toFixed(dec)} – ${hi.toFixed(dec)}`;
}

export default function Entry() {
  const { hospital } = useAuth();
  const { instruments, operators, entries, qcLots, saveEntries, targetFor } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const myOps = operators.filter((o) => o.hospitalId === hospital.hospitalId);
  const range = editableRange();
  const lotById = useMemo(() => Object.fromEntries(qcLots.map((l) => [l.id, l])), [qcLots]);

  const [instrumentId, setInstrumentId] = useState(mine[0]?.instrumentId || '');
  const [date, setDate] = useState(today());
  const [operatorId, setOperatorId] = useState(myOps[0]?.operatorId || '');
  const [lotSel, setLotSel] = useState({}); // level번호 -> lotId
  const [opened, setOpened] = useState({}); // level번호 -> 개봉 후 경과일
  const [values, setValues] = useState({}); // `${lv}|${code}` -> 문자열
  const [reagent, setReagent] = useState({}); // code -> 시약 lot
  const [cal, setCal] = useState({}); // code -> Calibrator(보정물질) lot
  const [warn, setWarn] = useState(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  const ins = mine.find((i) => i.instrumentId === instrumentId);
  const insLots = (ins?.qcLotIds || []).map((id) => lotById[id]).filter(Boolean);
  const levels = [...new Set(insLots.map((l) => levelNo(l.level)))].sort();

  // 장비가 바뀌면 레벨별 기본 lot 선택
  useEffect(() => {
    const sel = {};
    for (const lv of levels) sel[lv] = insLots.find((l) => levelNo(l.level) === lv)?.id;
    setLotSel(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [instrumentId, insLots.length]);

  // 날짜·장비·lot이 바뀌면 이미 입력된 값을 불러옴 (하루 1건 → 수정)
  const existing = useMemo(() => {
    if (!ins) return {};
    const out = {};
    for (const lv of levels) {
      const lotId = lotSel[lv];
      for (const e of entries) {
        if (e.hospitalId === hospital.hospitalId && e.date === date && e.modelGroup === ins.modelGroup
          && e.manufacturerId === ins.manufacturerId && e.qcLotId === lotId) out[`${lv}|${e.analyteCode}`] = e;
      }
    }
    return out;
  }, [entries, ins, date, lotSel, hospital.hospitalId, levels.join()]);

  // 시약 lot 기본값: 이 장비의 가장 최근 입력
  const lastReagent = useMemo(() => {
    const out = {};
    if (!ins) return out;
    const list = entries.filter((e) => e.instrumentId === ins.instrumentId && e.reagentLot).sort((a, b) => a.date.localeCompare(b.date));
    for (const e of list) out[e.analyteCode] = e.reagentLot;
    return out;
  }, [entries, ins]);
  const lastCal = useMemo(() => {
    const out = {};
    if (!ins) return out;
    const list = entries.filter((e) => e.instrumentId === ins.instrumentId && e.calLot).sort((a, b) => a.date.localeCompare(b.date));
    for (const e of list) out[e.analyteCode] = e.calLot;
    return out;
  }, [entries, ins]);

  useEffect(() => {
    const v = {}; const r = { ...lastReagent }; const c = { ...lastCal }; const o = {};
    for (const [k, e] of Object.entries(existing)) {
      v[k] = String(e.value);
      if (e.reagentLot) r[e.analyteCode] = e.reagentLot;
      if (e.calLot) c[e.analyteCode] = e.calLot;
      if (e.openedDays) o[k.split('|')[0]] = String(e.openedDays);
    }
    setValues(v); setReagent(r); setCal(c); setOpened(o);
  }, [existing, lastReagent, lastCal]);

  // 장비·날짜·lot을 바꿀 때만 안내 문구 초기화 (저장 직후 성공 문구는 유지)
  useEffect(() => { setWarn(null); setSaved(''); setError(''); }, [instrumentId, date, JSON.stringify(lotSel)]);

  const target = (lv, code) => (ins ? targetFor(lotSel[lv], ins.modelGroup, code) : null);
  // 목표값 파일이 있는 lot이면 그 항목만, 목표값 파일이 없는 lot이면 전체 항목
  const hasFile = levels.some((lv) => lotById[lotSel[lv]]?.targets?.[ins?.modelGroup]);
  const rows = hasFile ? ANALYTES.filter((a) => levels.some((lv) => target(lv, a.code))) : ANALYTES;
  const editCount = Object.keys(existing).length;

  // 엑셀·LIS에서 여러 칸을 복사해 입력칸에 붙여넣으면 그 칸부터 아래(·오른쪽)로 채움
  function onGridPaste(e, rowIdx, lvIdx) {
    const txt = e.clipboardData.getData('text');
    if (!/[\t\n]/.test(txt.trim())) return;
    e.preventDefault();
    const lines = txt.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    const v = { ...values };
    lines.forEach((cells, i) => {
      const a = rows[rowIdx + i];
      if (!a) return;
      cells.forEach((c, j) => { const lv = levels[lvIdx + j]; if (lv) v[`${lv}|${a.code}`] = c.trim().replace(/,/g, ''); });
    });
    setValues(v);
    setSaved(''); setError('');
  }

  function collect() {
    const list = []; const bad = []; const typos = [];
    for (const lv of levels) {
      const lot = lotById[lotSel[lv]];
      if (!lot) continue;
      for (const a of rows) {
        const raw = (values[`${lv}|${a.code}`] || '').trim();
        if (!raw) continue;
        const value = Number(raw);
        if (!Number.isFinite(value)) { bad.push(`${a.label} (${lot.level})`); continue; }
        const t = target(lv, a.code);
        if (t && Math.abs(value - t.mean) > TYPO_SD * t.sd) typos.push({ label: a.label, level: lot.level, value, t });
        list.push({
          date, hospitalId: hospital.hospitalId, instrumentId: ins.instrumentId, manufacturerId: ins.manufacturerId, modelGroup: ins.modelGroup,
          qcProduct: lot.product, qcLevel: lot.level, qcLot: lot.lot, qcLotId: lot.id,
          openedDays: opened[lv] ? Number(opened[lv]) : null, reagentLot: (reagent[a.code] || '').trim(), calLot: (cal[a.code] || '').trim(),
          analyteCode: a.code, value, unit: a.unit, operatorId,
        });
      }
    }
    return { list, bad, typos };
  }

  function submit(force) {
    setSaved(''); setError('');
    if (!operatorId) { setError('입력자를 선택해 주세요. (내 장비 · 입력자 화면에서 등록)'); return; }
    if (date < range.min || date > range.max) { setError(`입력·수정은 최근 7일(${range.min} ~ ${range.max})만 가능합니다.`); return; }
    const { list, bad, typos } = collect();
    if (bad.length) { setError(`숫자가 아닌 값이 있습니다: ${bad.join(', ')}`); return; }
    if (!list.length) { setError('입력된 측정값이 없습니다.'); return; }
    if (typos.length && !force) { setWarn(typos); return; }
    saveEntries(list);
    setWarn(null);
    setSaved(`${list.length}건을 저장했습니다.${list.some((e) => existing[`${levelNo(e.qcLevel)}|${e.analyteCode}`]) ? ' (기존 값 수정 포함)' : ''}`);
  }

  if (!mine.length) {
    return (
      <div className="page">
        <h1>QC 입력</h1>
        <div className="card"><p>등록된 장비가 없습니다. <a href="#/instruments">내 장비 · 입력자</a> 화면에서 먼저 장비를 등록해 주세요.</p></div>
      </div>
    );
  }

  return (
    <div className="page">
      <h1>QC 입력</h1>
      <p className="muted">같은 날 같은 항목은 1건만 저장됩니다. 다시 저장하면 기존 값이 수정됩니다. 입력·수정은 최근 7일까지 가능합니다.</p>

      <div className="card entry-controls">
        <label>장비
          <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
            {mine.map((i) => <option key={i.instrumentId} value={i.instrumentId}>{i.label} · {i.model}</option>)}
          </select>
        </label>
        <label>측정일
          <input type="date" value={date} min={range.min} max={range.max} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>입력자
          <select value={operatorId} onChange={(e) => setOperatorId(e.target.value)}>
            <option value="">선택</option>
            {myOps.map((o) => <option key={o.operatorId} value={o.operatorId}>{o.name}</option>)}
          </select>
        </label>
        {levels.map((lv) => (
          <div key={lv} className="lv-box">
            <label>Level {lv} QC lot
              <select value={lotSel[lv] || ''} onChange={(e) => setLotSel({ ...lotSel, [lv]: e.target.value })}>
                {insLots.filter((l) => levelNo(l.level) === lv).map((l) => <option key={l.id} value={l.id}>{l.lot}{lotStatus(l) === 'unverified' ? ' (미검증)' : ''}</option>)}
              </select>
            </label>
            <label>개봉 후 경과일 <small className="muted">(선택)</small>
              <input type="number" min="0" max="365" value={opened[lv] || ''} onChange={(e) => setOpened({ ...opened, [lv]: e.target.value })} />
            </label>
          </div>
        ))}
      </div>

      {levels.length === 0 ? (
        <div className="card"><p>이 장비에 선택된 QC lot이 없습니다. <a href="#/instruments">장비 정보</a>에서 lot을 선택해 주세요.</p></div>
      ) : (
        <>
          <BulkImport ins={ins} levels={levels} lotSel={lotSel} insLots={insLots} rows={rows} date={date} range={range} operatorId={operatorId}
            hospital={hospital} entries={entries} targetFor={targetFor} saveEntries={saveEntries} />
          {editCount > 0 && <p className="info-line">이 날짜에 이미 입력된 값 {editCount}건을 불러왔습니다. 저장하면 수정됩니다.</p>}
          <div className="card table-card">
            <table className="table entry-table">
              <thead>
                <tr>
                  <th>항목</th><th>단위</th><th>시약 lot <small>(선택)</small></th><th>Calibrator lot <small>(선택)</small></th>
                  {levels.map((lv) => <th key={lv} colSpan={2} className="lv-head">Level {lv}<br /><small>목표 범위(±2SD) · 측정값</small></th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((a, rowIdx) => (
                  <tr key={a.code}>
                    <td><strong>{a.label}</strong><div className="muted small">{a.nameKo}</div></td>
                    <td className="small">{a.unit}</td>
                    <td><input className="cell-input" value={reagent[a.code] || ''} onChange={(e) => setReagent({ ...reagent, [a.code]: e.target.value })} placeholder="예: R2509A" maxLength={30} /></td>
                    <td><input className="cell-input" value={cal[a.code] || ''} onChange={(e) => setCal({ ...cal, [a.code]: e.target.value })} placeholder="예: C2510" maxLength={30} aria-label={`${a.label} Calibrator lot`} /></td>
                    {levels.map((lv, lvIdx) => {
                      const t = target(lv, a.code);
                      const k = `${lv}|${a.code}`;
                      return [
                        <td key={`${k}t`} className="num small muted">{t ? <>{t.status === 'unverified' && <span className="badge badge-pending">미검증</span>} {fmtRange(t)}</> : '목표값 없음'}</td>,
                        <td key={`${k}v`}><input className={`cell-input num${existing[k] ? ' edited' : ''}`} inputMode="decimal" value={values[k] || ''} onChange={(e) => setValues({ ...values, [k]: e.target.value })} onPaste={(e) => onGridPaste(e, rowIdx, lvIdx)} /></td>,
                      ];
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {warn && (
            <div className="card warn-card" role="alertdialog">
              <h2>입력값을 다시 확인해 주세요</h2>
              <p className="muted">아래 값이 목표 평균에서 {TYPO_SD}SD 넘게 떨어져 있습니다. 자릿수나 단위를 확인해 주세요.</p>
              <ul>{warn.map((w) => <li key={w.label + w.level}>{w.label} ({w.level}): <span className="num">{w.value}</span> <span className="muted">목표 평균 {w.t.mean}</span></li>)}</ul>
              <div className="actions">
                <button type="button" className="btn btn-ghost" onClick={() => setWarn(null)}>다시 입력</button>
                <button type="button" className="btn btn-primary" onClick={() => submit(true)}>확인했습니다, 저장</button>
              </div>
            </div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          {saved && <p className="form-ok" role="status">{saved}</p>}
          {!warn && (
            <div className="actions sticky-actions">
              <button type="button" className="btn btn-primary" onClick={() => submit(false)}>저장</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

