import { useMemo, useState } from 'react';
import writeXlsxFile from 'write-excel-file';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTES, levelNo, manufacturerName } from '../data/catalog.js';
import { today } from '../data/dates.js';
import { decimalsFor, fmt, mean, sd } from '../lib/stats.js';

// 월간 QC 요약표: 항목별 월 평균·SD·CV·건수를 한 장으로 (인증 심사 서류용). 우리 병원 값만, 판단 문구 없음.

function monthOptions(entries) {
  const set = new Set(entries.map((e) => e.date.slice(0, 7)));
  set.add(today().slice(0, 7));
  return [...set].sort().reverse();
}
const lastDay = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };

export function buildMonthlyRows({ own, ins, lotById, targetFor, month }) {
  const out = [];
  for (const i of ins) {
    const lots = [...new Set(own.filter((e) => e.instrumentId === i.instrumentId && e.date.startsWith(month)).map((e) => e.qcLotId))]
      .map((id) => lotById[id] || { id, level: own.find((e) => e.qcLotId === id)?.qcLevel, lot: own.find((e) => e.qcLotId === id)?.qcLot, product: '' })
      .sort((a, b) => levelNo(a.level).localeCompare(levelNo(b.level)) || String(a.lot).localeCompare(String(b.lot)));
    for (const lot of lots) {
      for (const a of ANALYTES) {
        const list = own.filter((e) => e.instrumentId === i.instrumentId && e.qcLotId === lot.id && e.analyteCode === a.code && e.date.startsWith(month));
        if (!list.length) continue;
        const vs = list.map((e) => e.value);
        const t = targetFor(lot.id, i.modelGroup, a.code);
        const m = mean(vs); const s = sd(vs);
        out.push({
          ins: i, lot, a, t, dec: decimalsFor(t), n: vs.length, mean: m, sd: s, cv: s != null && m ? (s / m) * 100 : null,
          min: Math.min(...vs), max: Math.max(...vs), diffPct: t && m != null ? ((m - t.mean) / t.mean) * 100 : null,
          reagents: [...new Set(list.map((e) => e.reagentLot).filter(Boolean))].join(', '),
          cals: [...new Set(list.map((e) => e.calLot).filter(Boolean))].join(', '),
        });
      }
    }
  }
  return out;
}

export default function MonthlySummary() {
  const { hospital } = useAuth();
  const { instruments, entries, lotById, targetFor, logEvent } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const own = useMemo(() => entries.filter((e) => e.hospitalId === hospital.hospitalId), [entries, hospital.hospitalId]);
  const months = useMemo(() => monthOptions(own), [own]);
  const [month, setMonth] = useState(months[0]);
  const [instrumentId, setInstrumentId] = useState('all');
  const [withName, setWithName] = useState(false);
  const [withLots, setWithLots] = useState(true);
  const ins = instrumentId === 'all' ? mine : mine.filter((i) => i.instrumentId === instrumentId);
  const rows = useMemo(() => buildMonthlyRows({ own, ins, lotById, targetFor, month }), [own, ins, lotById, targetFor, month]);
  const days = new Set(own.filter((e) => e.date.startsWith(month) && ins.some((i) => i.instrumentId === e.instrumentId)).map((e) => e.date)).size;
  const orgLabel = withName ? `${hospital.name} (${hospital.sido} ${hospital.orgType})` : `${hospital.sido} ${hospital.orgType}`;
  const period = `${month}-01 ~ ${month}-${String(lastDay(month)).padStart(2, '0')}`;

  const exportExcel = async () => {
    const b = (v) => ({ value: v, fontWeight: 'bold' });
    const c = (v) => (v == null || v === '' ? null : { value: v, type: typeof v === 'number' ? Number : String });
    const H = ['장비', '장비 모델', 'QC 물질', '레벨', 'QC lot', '항목', '단위', '건수', '평균', 'SD', 'CV(%)', '최소', '최대', '목표 평균', '목표 SD', '목표 대비 %차이', ...(withLots ? ['시약 lot', 'Calibrator lot'] : [])];
    const sheet = [
      [b('월간 QC 요약표'), c(`${month} · 내부정도관리 기록`)],
      [b('기관'), c(orgLabel)], [b('기간'), c(period)], [b('입력한 날'), c(`${days}일`)], [b('작성일'), c(today())],
      [b('안내'), c('우리 병원 입력값만 집계한 수치입니다. 판단 문구를 포함하지 않습니다.')],
      [],
      H.map(b),
      ...rows.map((r) => [c(r.ins.label), c(`${manufacturerName(r.ins.manufacturerId)} ${r.ins.model}`), c(r.lot.product), c(r.lot.level), c(r.lot.lot), c(r.a.label), c(r.a.unit), c(r.n),
        c(r.mean != null ? +r.mean.toFixed(r.dec + 1) : null), c(r.sd != null ? +r.sd.toFixed(r.dec + 1) : null), c(r.cv != null ? +r.cv.toFixed(1) : null), c(r.min), c(r.max),
        c(r.t?.mean ?? null), c(r.t?.sd ?? null), c(r.diffPct != null ? +r.diffPct.toFixed(1) : null), ...(withLots ? [c(r.reagents), c(r.cals)] : [])]),
      [],
      [b('작성자'), null, b('확인자'), null],
    ];
    await writeXlsxFile(sheet, { fileName: `월간QC요약_${month}.xlsx`, sheet: month });
    logEvent('report_exported', { format: 'xlsx', kind: 'monthly', rows: rows.length });
  };
  const exportPdf = () => { logEvent('report_exported', { format: 'pdf', kind: 'monthly', rows: rows.length }); window.print(); };

  if (!mine.length) return <div className="page"><h1>월간 QC 요약표</h1><div className="card"><p>등록된 장비가 없습니다.</p></div></div>;

  const groups = [];
  for (const r of rows) {
    const k = `${r.ins.instrumentId}|${r.lot.id}`;
    if (!groups.length || groups.at(-1).k !== k) groups.push({ k, ins: r.ins, lot: r.lot, rows: [] });
    groups.at(-1).rows.push(r);
  }

  return (
    <div className="page">
      <div className="no-print">
        <h1>월간 QC 요약표</h1>
        <p className="muted">항목별 월 평균, SD, CV, 건수를 한 장으로 정리합니다. 인증 심사 서류에 쓸 수 있도록 엑셀과 PDF(인쇄)로 내보냅니다. 우리 병원 값만 들어갑니다.</p>
        <div className="card picker">
          <label>월<select value={month} onChange={(e) => setMonth(e.target.value)}>{months.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
          <label>장비
            <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
              <option value="all">전체 장비</option>
              {mine.map((i) => <option key={i.instrumentId} value={i.instrumentId}>{i.label} · {i.model}</option>)}
            </select>
          </label>
          <label className="check-inline"><input type="checkbox" checked={withLots} onChange={(e) => setWithLots(e.target.checked)} /> 시약·Calibrator lot 포함</label>
          <label className="check-inline"><input type="checkbox" checked={withName} onChange={(e) => setWithName(e.target.checked)} /> 우리 병원 이름 포함</label>
        </div>
        <div className="actions left">
          <button type="button" className="btn btn-primary" onClick={exportExcel} disabled={!rows.length}>엑셀 내려받기</button>
          <button type="button" className="btn btn-ghost" onClick={exportPdf} disabled={!rows.length}>PDF로 저장 (인쇄)</button>
          <span className="muted small">인쇄 창에서 "가로" 방향을 고르면 한 장에 더 잘 들어갑니다.</span>
        </div>
      </div>

      <article className="report monthly-sheet">
        <h1 className="print-only">월간 QC 요약표 · {month}</h1>
        <table className="report-meta"><tbody>
          <tr><th>기관</th><td>{orgLabel}</td></tr>
          <tr><th>기간</th><td>{period} (입력한 날 {days}일)</td></tr>
          <tr><th>작성일</th><td>{today()}</td></tr>
        </tbody></table>
        {!rows.length && <p className="muted">이 달에 입력한 값이 없습니다.</p>}
        {groups.map((g) => (
          <section key={g.k} className="report-section">
            <h2>{g.ins.label} · {manufacturerName(g.ins.manufacturerId)} {g.ins.model} <span className="muted small">{g.lot.product} {g.lot.level} lot {g.lot.lot}</span></h2>
            <div className="table-scroll plain">
              <table className="table report-table monthly-table">
                <thead><tr>
                  <th>항목</th><th>단위</th><th className="num">건수</th><th className="num">평균</th><th className="num">SD</th><th className="num">CV</th>
                  <th className="num">최소 ~ 최대</th><th className="num">목표 (평균 ± SD)</th><th className="num">목표 대비</th>
                  {withLots && <><th>시약 lot</th><th>Calibrator lot</th></>}
                </tr></thead>
                <tbody>{g.rows.map((r) => (
                  <tr key={r.a.code}>
                    <td><strong>{r.a.label}</strong></td><td className="small">{r.a.unit}</td>
                    <td className="num">{r.n}</td><td className="num">{fmt(r.mean, r.dec + 1)}</td><td className="num">{fmt(r.sd, r.dec + 1)}</td>
                    <td className="num">{r.cv != null ? `${fmt(r.cv, 1)}%` : '–'}</td>
                    <td className="num">{r.min} ~ {r.max}</td>
                    <td className="num">{r.t ? `${r.t.mean} ± ${r.t.sd}` : '–'}</td>
                    <td className="num">{r.diffPct != null ? `${fmt(r.diffPct, 1, true)}%` : '–'}</td>
                    {withLots && <><td className="small">{r.reagents || '–'}</td><td className="small">{r.cals || '–'}</td></>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        ))}
        {rows.length > 0 && <div className="sign-row"><span>작성자 ____________________</span><span>확인자 ____________________</span></div>}
        <p className="small muted">우리 병원 입력값만 집계한 수치이며 판단 문구를 포함하지 않습니다. 1건뿐인 항목은 SD·CV를 계산하지 않습니다. (프로토타입: 샘플 데이터)</p>
      </article>
    </div>
  );
}
