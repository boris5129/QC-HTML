import { useMemo, useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData, checklistKey } from '../data/DataContext.jsx';
import { ANALYTES, ANALYTE_BY_CODE, manufacturerName } from '../data/catalog.js';
import { addDays, isoDate, today } from '../data/dates.js';
import { MIN_HOSPITALS, decimalsFor, diffVsTarget, fmt, mean } from '../lib/stats.js';
import { CHECKLIST_SD, checklistSummary } from '../components/Checklist.jsx';
import { LJChart } from './MyStats.jsx';

// 업체 전달용 보고서: 우리 병원 값 + 목표 + 그날 피어그룹 평균(3곳 이상)만. 다른 병원 개별 값은 넣지 않음.

export default function Report() {
  const { hospital } = useAuth();
  const { instruments, entries, lotById, targetFor, checklists, logEvent } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const [instrumentId, setInstrumentId] = useState(mine[0]?.instrumentId || '');
  const ins = mine.find((i) => i.instrumentId === instrumentId);
  const [from, setFrom] = useState(isoDate(addDays(new Date(), -30)));
  const [to, setTo] = useState(today());
  const [scope, setScope] = useState('diff'); // diff = 차이 발생 항목만, all = 전체
  const [withName, setWithName] = useState(false);
  const [picked, setPicked] = useState(() => new Set()); // 직접 선택한 항목 코드
  const [lotOff, setLotOff] = useState(() => new Set()); // 뺀 QC lot
  const [inc, setInc] = useState({ chart: true, peer: true, reagent: true, check: true }); // 포함할 내용
  const toggleSet = (setter, key) => setter((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const insLots = (ins?.qcLotIds || []).map((id) => lotById[id]).filter(Boolean);

  // 기간 안에 우리 값이 있는 항목 (직접 선택 목록)
  const available = useMemo(() => {
    if (!ins) return [];
    const codes = new Set(entries.filter((e) => e.hospitalId === hospital.hospitalId && e.instrumentId === ins.instrumentId && e.date >= from && e.date <= to).map((e) => e.analyteCode));
    return ANALYTES.filter((a) => codes.has(a.code));
  }, [ins, entries, hospital.hospitalId, from, to]);

  // 같은 장비 묶음 전체 입력 (피어그룹 평균용)
  const sections = useMemo(() => {
    if (!ins) return [];
    const peer = entries.filter((e) => e.manufacturerId === ins.manufacturerId && e.modelGroup === ins.modelGroup && e.date >= from && e.date <= to);
    const own = peer.filter((e) => e.hospitalId === hospital.hospitalId && e.instrumentId === ins.instrumentId);
    const out = [];
    for (const lotId of ins.qcLotIds) {
      const lot = lotById[lotId];
      if (!lot || lotOff.has(lotId)) continue;
      for (const a of ANALYTES) {
        if (scope === 'pick' && !picked.has(a.code)) continue;
        const rows = own.filter((e) => e.qcLotId === lotId && e.analyteCode === a.code).sort((x, y) => x.date.localeCompare(y.date));
        if (!rows.length) continue;
        const t = targetFor(lotId, ins.modelGroup, a.code);
        const dec = decimalsFor(t);
        const data = rows.map((e) => {
          const same = peer.filter((p) => p.qcLotId === lotId && p.analyteCode === a.code && p.date === e.date);
          const n = new Set(same.map((p) => p.hospitalId)).size;
          const d = diffVsTarget(e.value, t);
          return { e, d, peerN: n, peerAvg: n >= MIN_HOSPITALS ? mean(same.map((p) => p.value)) : null, check: checklistSummary(checklists[checklistKey(e)]) };
        });
        const flagged = data.filter((r) => r.d?.z != null && Math.abs(r.d.z) >= CHECKLIST_SD).length;
        if (scope === 'diff' && !flagged) continue;
        out.push({ lot, a, t, dec, data, flagged });
      }
    }
    return out;
  }, [ins, entries, from, to, hospital.hospitalId, lotById, targetFor, checklists, scope, picked, lotOff]);

  const header = [
    ['보고서', 'QC 결과 보고서 (업체 전달용)'],
    ['기간', `${from} ~ ${to}`],
    ['장비', ins ? `${manufacturerName(ins.manufacturerId)} ${ins.model} (비교 묶음 ${ins.modelGroup})` : ''],
    ['기관', withName ? `${hospital.name} (${hospital.sido} ${hospital.orgType})` : `${hospital.sido} ${hospital.orgType}`],
    ['작성일', today()],
    ['안내', `피어그룹 평균은 같은 장비 묶음·QC lot·항목에서 ${MIN_HOSPITALS}곳 이상일 때만 표시. 다른 기관의 개별 값은 포함하지 않음. 판단 문구 없이 수치만 제공.`],
  ];

  const exportExcel = async () => {
    // 포함할 내용에 따라 열을 고름
    const cols = [
      ['QC 물질', (s) => s.lot.product], ['레벨', (s) => s.lot.level], ['lot', (s) => s.lot.lot], ['항목', (s) => s.a.label], ['단위', (s) => s.a.unit],
      ['날짜', (s, r) => r.e.date], ['우리 값', (s, r) => r.e.value], ['목표 평균', (s) => s.t?.mean ?? null], ['목표 SD', (s) => s.t?.sd ?? null],
      ['차이', (s, r) => (r.d ? +r.d.diff.toFixed(s.dec) : null)], ['%차이', (s, r) => (r.d ? +r.d.pct.toFixed(1) : null)], ['SD 배수', (s, r) => (r.d?.z != null ? +r.d.z.toFixed(2) : null)],
      ...(inc.reagent ? [['시약 lot', (s, r) => r.e.reagentLot || ''], ['Calibrator lot', (s, r) => r.e.calLot || ''], ['개봉 후 경과일', (s, r) => r.e.openedDays ?? null]] : []),
      ...(inc.peer ? [['피어그룹 평균', (s, r) => (r.peerAvg != null ? +r.peerAvg.toFixed(s.dec) : null)], ['피어그룹 기관 수', (s, r) => r.peerN]] : []),
      ['목표 상태', (s) => (s.t ? (s.t.status === 'verified' ? '정식' : '미검증') : '없음')],
      ...(inc.check ? [['체크리스트', (s, r) => r.check || '']] : []),
    ];
    const H = cols.map(([h]) => h);
    const rows = sections.flatMap((s) => s.data.map((r) => cols.map(([, f]) => f(s, r))));
    const cell = (v) => (v == null ? null : { value: v, type: typeof v === 'number' ? Number : String });
    const sheet1 = [...header.map(([k, v]) => [{ value: k, fontWeight: 'bold' }, { value: v }]), [],
      H.map((h) => ({ value: h, fontWeight: 'bold' })), ...rows.map((r) => r.map(cell))];
    await writeXlsxFile(sheet1, { fileName: `QC보고서_${ins?.model}_${from}_${to}.xlsx`, sheet: '보고서' });
    logEvent('report_exported', { format: 'xlsx', sections: sections.length });
  };

  const exportPdf = () => { logEvent('report_exported', { format: 'pdf', sections: sections.length }); window.print(); };

  if (!mine.length) return <div className="page"><h1>보고서 내보내기</h1><div className="card"><p>등록된 장비가 없습니다.</p></div></div>;

  return (
    <div className="page">
      <div className="no-print">
        <div className="section-head"><h1>보고서 내보내기</h1><a className="btn btn-ghost btn-small" href="#/monthly">월간 QC 요약표 →</a></div>
        <p className="muted">차이가 계속될 때 업체에 전달할 수 있는 형식으로 내보냅니다. 우리 병원 값, 목표값, 그날 피어그룹 평균(3곳 이상)만 들어가고 다른 병원의 개별 값은 들어가지 않습니다.</p>
        <div className="card picker">
          <label>장비
            <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
              {mine.map((i) => <option key={i.instrumentId} value={i.instrumentId}>{i.label} · {i.model}</option>)}
            </select>
          </label>
          <label>시작일<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>종료일<input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label>
          <div className="seg-wrap">
            <span className="seg-label">항목</span>
            <div className="seg">
              <button type="button" className={scope === 'diff' ? 'on' : ''} onClick={() => setScope('diff')}>±{CHECKLIST_SD}SD 넘은 항목만</button>
              <button type="button" className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>전체 항목</button>
              <button type="button" className={scope === 'pick' ? 'on' : ''} onClick={() => setScope('pick')}>직접 선택</button>
            </div>
          </div>
          <label className="check-inline"><input type="checkbox" checked={withName} onChange={(e) => setWithName(e.target.checked)} /> 우리 병원 이름 포함</label>
        </div>
        {scope === 'pick' && (
          <div className="card report-pick">
            <div className="pick-head">
              <strong>출력할 항목</strong> <span className="muted small">{picked.size}개 선택 · 기간 안에 입력한 항목만 보입니다</span>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setPicked(new Set(available.map((a) => a.code)))}>모두 선택</button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setPicked(new Set())}>모두 해제</button>
            </div>
            <div className="pick-chips">
              {available.map((a) => (
                <label key={a.code} className={`pick-chip ${picked.has(a.code) ? "on" : ""}`}>
                  <input type="checkbox" checked={picked.has(a.code)} onChange={() => toggleSet(setPicked, a.code)} /> {a.label}
                </label>
              ))}
              {!available.length && <span className="muted small">이 기간에 입력한 항목이 없습니다.</span>}
            </div>
          </div>
        )}
        <div className="card report-pick">
          {insLots.length > 1 && (
            <div className="pick-row"><strong>QC 레벨</strong>
              {insLots.map((l) => (
                <label key={l.id} className="check-inline"><input type="checkbox" checked={!lotOff.has(l.id)} onChange={() => toggleSet(setLotOff, l.id)} /> {l.level} (lot {l.lot})</label>
              ))}
            </div>
          )}
          <div className="pick-row"><strong>포함할 내용</strong>
            {[['chart', '그래프(LJ 차트)'], ['peer', '피어그룹 평균'], ['reagent', '시약·Calibrator lot, 개봉일'], ['check', '체크리스트']].map(([k, label]) => (
              <label key={k} className="check-inline"><input type="checkbox" checked={inc[k]} onChange={() => setInc((v) => ({ ...v, [k]: !v[k] }))} /> {label}</label>
            ))}
          </div>
        </div>
        <div className="actions left">
          <button type="button" className="btn btn-primary" onClick={exportExcel} disabled={!sections.length}>엑셀 내려받기</button>
          <button type="button" className="btn btn-ghost" onClick={exportPdf} disabled={!sections.length}>PDF로 저장 (인쇄)</button>
          <span className="muted small">PDF는 인쇄 창에서 대상 "PDF로 저장"을 고르세요.</span>
        </div>
      </div>

      <article className="report">
        <h1 className="print-only">QC 결과 보고서</h1>
        <table className="report-meta"><tbody>{header.slice(1).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
        {sections.length === 0 && <p className="muted">이 조건에 해당하는 항목이 없습니다.</p>}
        {sections.map((s) => (
          <section key={s.lot.id + s.a.code} className="report-section">
            <h2>{s.a.label} <span className="muted small">{ANALYTE_BY_CODE[s.a.code].nameKo} · {s.a.unit}</span> · {s.lot.product} {s.lot.level} lot {s.lot.lot}</h2>
            <p className="small muted">목표값: {s.t ? `${s.t.mean} ± ${fmt(2 * s.t.sd, Math.max(s.dec - 1, 0))} (±2SD) · ${s.t.status === 'verified' ? '정식' : '미검증'}` : '없음'} · ±{CHECKLIST_SD}SD 넘은 날 {s.flagged}일</p>
            {inc.chart && <LJChart points={s.data.map((r) => r.e)} target={s.t} dec={s.dec} />}
            <table className="table report-table">
              <thead><tr><th>날짜</th><th className="num">우리 값</th><th className="num">차이</th><th className="num">%차이</th><th className="num">SD 배수</th>{inc.reagent && <><th>시약 lot</th><th>Calibrator lot</th><th className="num">개봉 후</th></>}{inc.peer && <th className="num">피어그룹 평균</th>}{inc.check && <th>체크리스트</th>}</tr></thead>
              <tbody>
                {s.data.map((r) => (
                  <tr key={r.e.date}>
                    <td>{r.e.date}</td>
                    <td className="num">{r.e.value}</td>
                    <td className="num">{r.d ? fmt(r.d.diff, s.dec, true) : '–'}</td>
                    <td className="num">{r.d ? `${fmt(r.d.pct, 1, true)}%` : '–'}</td>
                    <td className="num">{r.d ? fmt(r.d.z, 2, true) : '–'}</td>
                    {inc.reagent && <><td className="small">{r.e.reagentLot || '–'}</td><td className="small">{r.e.calLot || '–'}</td><td className="num">{r.e.openedDays ?? '–'}</td></>}
                    {inc.peer && <td className="num">{r.peerAvg != null ? `${fmt(r.peerAvg, s.dec)} (${r.peerN}곳)` : `– (${r.peerN}곳)`}</td>}
                    {inc.check && <td className="small">{r.check || ''}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
        <p className="small muted print-only">이 보고서는 내부정도관리 보조 도구에서 만든 수치 자료이며, 장비 사용 여부에 대한 판단을 포함하지 않습니다. (프로토타입: 샘플 데이터)</p>
      </article>
    </div>
  );
}
