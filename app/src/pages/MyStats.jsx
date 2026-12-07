import { useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTES, ANALYTE_BY_CODE } from '../data/catalog.js';
import { addDays, isoDate, today } from '../data/dates.js';
import { decimalsFor, diffVsTarget, fmt, mean, sd, zClass } from '../lib/stats.js';
import { TargetCell } from './Compare.jsx';

// 우리 병원 기간 평균: 자기 병원 값만 사용. 다른 병원의 기간 평균은 어디에도 표시하지 않음.

export function LJChart({ points, target, dec }) {
  const W = 920; const H = 280; const P = { l: 64, r: 16, t: 14, b: 34 };
  if (!points.length) return <p className="muted">이 기간에 입력이 없습니다.</p>;
  const center = target ? target.mean : mean(points.map((p) => p.value));
  const unit = target ? target.sd : (sd(points.map((p) => p.value)) || Math.abs(center) * 0.05 || 1);
  const zs = points.map((p) => (p.value - center) / unit);
  const zMax = Math.max(3.5, ...zs.map((z) => Math.abs(z) + 0.3));
  const x = (i) => P.l + (points.length === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (points.length - 1));
  const y = (z) => P.t + ((zMax - z) * (H - P.t - P.b)) / (2 * zMax);
  const lines = [-3, -2, -1, 0, 1, 2, 3];
  const step = Math.ceil(points.length / 10);
  return (
    <svg className="lj" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Levey-Jennings 차트">
      {lines.map((z) => (
        <g key={z}>
          <line x1={P.l} x2={W - P.r} y1={y(z)} y2={y(z)} className={z === 0 ? 'lj-mean' : Math.abs(z) === 2 ? 'lj-2' : Math.abs(z) === 3 ? 'lj-3' : 'lj-1'} />
          <text x={P.l - 8} y={y(z) + 4} textAnchor="end" className="lj-label">{z === 0 ? fmt(center, dec) : `${z > 0 ? '+' : ''}${z}SD`}</text>
        </g>
      ))}
      <polyline fill="none" className="lj-path" points={points.map((p, i) => `${x(i)},${y(zs[i])}`).join(' ')} />
      {points.map((p, i) => (
        <g key={p.date}>
          <circle cx={x(i)} cy={y(zs[i])} r={4.5} className={`lj-dot ${zClass(zs[i])}`}><title>{`${p.date}: ${p.value}`}</title></circle>
          {i % step === 0 && <text x={x(i)} y={H - 10} textAnchor="middle" className="lj-label">{p.date.slice(5)}</text>}
        </g>
      ))}
      {!target && <text x={W - P.r} y={P.t + 10} textAnchor="end" className="lj-label">목표값 없음: 기간 평균·SD 기준</text>}
    </svg>
  );
}

export default function MyStats() {
  const { hospital } = useAuth();
  const { instruments, entries, qcLots, targetFor } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const lotById = Object.fromEntries(qcLots.map((l) => [l.id, l]));

  const [instrumentId, setInstrumentId] = useState(mine[0]?.instrumentId || '');
  const ins = mine.find((i) => i.instrumentId === instrumentId);
  const insLots = (ins?.qcLotIds || []).map((id) => lotById[id]).filter(Boolean);
  const [lotId, setLotId] = useState(insLots[0]?.id || '');
  const lot = lotById[lotId] && insLots.some((l) => l.id === lotId) ? lotById[lotId] : insLots[0];
  const [period, setPeriod] = useState('30');
  const [from, setFrom] = useState(isoDate(addDays(new Date(), -30)));
  const [to, setTo] = useState(today());
  const [code, setCode] = useState('GLU-G');

  const range = period === 'custom' ? { from, to } : { from: isoDate(addDays(new Date(), -Number(period))), to: today() };

  // 자기 병원·선택 장비 입력만
  const own = useMemo(() => entries.filter((e) => e.hospitalId === hospital.hospitalId && e.instrumentId === instrumentId
    && e.qcLotId === lot?.id && e.date >= range.from && e.date <= range.to), [entries, hospital.hospitalId, instrumentId, lot?.id, range.from, range.to]);

  const target = (c) => (lot && ins ? targetFor(lot.id, ins.modelGroup, c) : null);
  const rows = ANALYTES.filter((a) => own.some((e) => e.analyteCode === a.code));
  const points = own.filter((e) => e.analyteCode === code).sort((a, b) => a.date.localeCompare(b.date));
  const a = ANALYTE_BY_CODE[code];

  if (!mine.length) return <div className="page"><h1>우리 병원 기간 평균</h1><div className="card"><p>등록된 장비가 없습니다.</p></div></div>;

  return (
    <div className="page">
      <h1>우리 병원 기간 평균</h1>
      <p className="muted">우리 병원 입력값만 집계합니다. 다른 병원의 기간 평균은 볼 수 없습니다.</p>
      <div className="card picker">
        <label>장비
          <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
            {mine.map((i) => <option key={i.instrumentId} value={i.instrumentId}>{i.label} · {i.model}</option>)}
          </select>
        </label>
        <label>QC lot
          <select value={lot?.id || ''} onChange={(e) => setLotId(e.target.value)}>
            {insLots.map((l) => <option key={l.id} value={l.id}>{l.product} · {l.level} · {l.lot}</option>)}
          </select>
        </label>
        <div className="seg-wrap">
          <span className="seg-label">기간</span>
          <div className="seg">
            {[['7', '최근 7일'], ['30', '최근 30일'], ['custom', '직접 지정']].map(([k, l]) => (
              <button key={k} type="button" className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>
            ))}
          </div>
        </div>
        {period === 'custom' && (
          <>
            <label>시작일<input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
            <label>종료일<input type="date" value={to} min={from} max={today()} onChange={(e) => setTo(e.target.value)} /></label>
          </>
        )}
      </div>

      <div className="card table-card">
        <table className="table compare-table clickable">
          <thead><tr>
            <th>항목</th><th className="num">건수</th><th className="num">평균</th><th className="num">SD</th><th className="num">CV</th>
            <th className="num">목표 (±2SD)</th><th className="num">차이</th><th className="num">%차이</th><th className="num">SD 배수</th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={9} className="muted">이 기간에 입력이 없습니다.</td></tr>}
            {rows.map((r) => {
              const vs = own.filter((e) => e.analyteCode === r.code).map((e) => e.value);
              const m = mean(vs); const s = sd(vs); const t = target(r.code); const dec = decimalsFor(t);
              const d = diffVsTarget(m, t);
              return (
                <tr key={r.code} className={r.code === code ? 'selected' : ''} onClick={() => setCode(r.code)}>
                  <td><strong>{r.label}</strong> <span className="muted small">{r.unit}</span></td>
                  <td className="num">{vs.length}</td>
                  <td className="num">{fmt(m, dec)}</td>
                  <td className="num">{fmt(s, dec)}</td>
                  <td className="num">{s != null && m ? `${fmt((s / m) * 100, 1)}%` : '–'}</td>
                  <TargetCell target={t} dec={dec} />
                  <td className="num">{d ? fmt(d.diff, dec, true) : '–'}</td>
                  <td className="num">{d ? `${fmt(d.pct, 1, true)}%` : '–'}</td>
                  <td className={`num zcell ${zClass(d?.z)}`}>{d ? fmt(d.z, 2, true) : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {a && (
        <section className="section card">
          <h2>{a.label} Levey-Jennings <span className="muted small">{range.from} ~ {range.to} · {lot?.level} lot {lot?.lot}</span></h2>
          <LJChart points={points} target={target(code)} dec={decimalsFor(target(code))} />
        </section>
      )}
    </div>
  );
}
