import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTES, ANALYTE_BY_CODE, LEVEL_CLASSES, MANUFACTURERS, levelClassOf, lotStatus } from '../data/catalog.js';
import Checklist, { CHECKLIST_SD } from '../components/Checklist.jsx';
import { MIN_HOSPITALS, anonymize, decimalsFor, diffVsTarget, fmt, mean, zClass } from '../lib/stats.js';

function DiffCells({ value, target, dec }) {
  const d = diffVsTarget(value, target);
  if (!d) return <><td className="num muted">–</td><td className="num muted">–</td><td className="num muted">–</td></>;
  return (
    <>
      <td className="num">{fmt(d.diff, dec, true)}</td>
      <td className="num">{fmt(d.pct, 1, true)}%</td>
      <td className={`num zcell ${zClass(d.z)}`}>{fmt(d.z, 2, true)}</td>
    </>
  );
}

export function TargetCell({ target, dec }) {
  if (!target) return <td className="muted small">목표값 없음</td>;
  const d = Math.max(dec - 1, 0);
  return (
    <td className="num">
      {target.status === 'unverified' && <span className="badge badge-pending" title={target.source === 'aggregate' ? '입력값 집계로 만든 임시 기준' : '운영자 승인 전 목표값'}>미검증</span>}{' '}
      {fmt(target.mean, d)} <span className="muted small">± {fmt(2 * target.sd, d)}</span>
    </td>
  );
}

export default function Compare() {
  const { hospital, hospitals } = useAuth();
  const { instruments, entries, qcLots, logEvent, targetFor } = useData();
  const myIns = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const hospitalOf = (id) => hospitals.find((h) => h.hospitalId === id);

  const [mfr, setMfr] = useState(myIns[0]?.manufacturerId || 'mindray');
  const [group, setGroup] = useState(myIns[0]?.modelGroup || '');
  const [lvClass, setLvClass] = useState('N');
  const [lotId, setLotId] = useState('');
  const [date, setDate] = useState('');
  const [code, setCode] = useState(null); // null = 요약 보기

  const groups = useMemo(() => {
    const m = MANUFACTURERS.find((x) => x.id === mfr);
    return [...new Set((m?.models || []).map((x) => x.modelGroup))];
  }, [mfr]);
  useEffect(() => { if (!groups.includes(group)) setGroup(groups[0] || ''); }, [groups]); // eslint-disable-line react-hooks/exhaustive-deps

  const lotsForGroup = useMemo(() => qcLots.filter((l) => l.targets?.[group] || myIns.some((i) => i.modelGroup === group && i.qcLotIds.includes(l.id)) || entries.some((e) => e.qcLotId === l.id && e.modelGroup === group)), [qcLots, group, entries, myIns.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const levelOptions = LEVEL_CLASSES.filter((c) => lotsForGroup.some((l) => levelClassOf(l) === c.id));
  useEffect(() => { if (!levelOptions.some((c) => c.id === lvClass) && levelOptions[0]) setLvClass(levelOptions[0].id); }, [levelOptions.map((c) => c.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const lots = lotsForGroup.filter((l) => levelClassOf(l) === lvClass);
  useEffect(() => { if (!lots.some((l) => l.id === lotId)) setLotId(lots[0]?.id || ''); }, [lots.map((l) => l.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const lot = qcLots.find((l) => l.id === lotId);

  const scoped = useMemo(() => entries.filter((e) => e.manufacturerId === mfr && e.modelGroup === group && e.qcLotId === lotId), [entries, mfr, group, lotId]);
  const dates = useMemo(() => [...new Set(scoped.map((e) => e.date))].sort().reverse(), [scoped]);
  useEffect(() => { if (!dates.includes(date)) setDate(dates[0] || ''); }, [dates.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayEntries = scoped.filter((e) => e.date === date);
  const target = (c) => targetFor(lotId, group, c);
  const tabBase = `${mfr}|${group}|${lotId}|${date}`;

  // 이 날짜의 참여 기관 익명 표시명 (탭=날짜마다 새로 부여)
  const anon = useMemo(() => anonymize([...new Set(dayEntries.map((e) => e.hospitalId))], hospitalOf, tabBase), [tabBase, dayEntries.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const analyteRows = ANALYTES.filter((a) => target(a.code) || dayEntries.some((e) => e.analyteCode === a.code));

  // 지표: 피어그룹 탭 열람(3곳 충족 여부)
  useEffect(() => {
    if (!code || !date) return;
    const n = new Set(dayEntries.filter((e) => e.analyteCode === code).map((e) => e.hospitalId)).size;
    logEvent('tab_viewed', { tabKey: `${tabBase}|${code}`, hospitals: n, meetsMin: n >= MIN_HOSPITALS });
  }, [code, tabBase]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <h1>피어그룹 비교</h1>
      <p className="muted">같은 장비 묶음 · 같은 QC 물질 lot · 같은 레벨 · 같은 검사항목끼리 비교합니다. 다른 기관은 익명으로 표시되며, 참여 기관이 {MIN_HOSPITALS}곳 미만이면 평균을 표시하지 않습니다.</p>

      <div className="card picker">
        <label>제조사
          <select value={mfr} onChange={(e) => { setMfr(e.target.value); setCode(null); }}>
            {MANUFACTURERS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label>장비 모델
          <select value={group} onChange={(e) => { setGroup(e.target.value); setCode(null); }}>
            {groups.map((g) => <option key={g} value={g}>{g}{myIns.some((i) => i.modelGroup === g) ? ' ★' : ''}</option>)}
          </select>
        </label>
        <div className="seg-wrap">
          <span className="seg-label">QC 레벨</span>
          <div className="seg">
            {LEVEL_CLASSES.map((c) => (
              <button key={c.id} type="button" disabled={!levelOptions.some((o) => o.id === c.id)}
                className={lvClass === c.id ? 'on' : ''} onClick={() => setLvClass(c.id)}>{c.id}</button>
            ))}
          </div>
        </div>
        <label>QC 종류 · lot
          <select value={lotId} onChange={(e) => setLotId(e.target.value)} disabled={!lots.length}>
            {lots.length === 0 && <option>등록된 lot 없음</option>}
            {lots.map((l) => <option key={l.id} value={l.id}>{l.product} · {l.level} · {l.lot}{lotStatus(l) === 'unverified' ? ' (미검증)' : ''}</option>)}
          </select>
        </label>
        <label>날짜
          <select value={date} onChange={(e) => setDate(e.target.value)} disabled={!dates.length}>
            {dates.length === 0 && <option>입력 없음</option>}
            {dates.map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
      </div>

      {!lot || !date ? (
        <div className="card"><p className="muted">이 조건에 해당하는 입력이 없습니다.</p></div>
      ) : code ? (
        <Detail code={code} onBack={() => setCode(null)} dayEntries={dayEntries} target={target(code)} anon={anon} myId={hospital.hospitalId} lot={lot} date={date} group={group} />
      ) : (
        <Summary rows={analyteRows} dayEntries={dayEntries} target={target} myId={hospital.hospitalId} onPick={setCode} lot={lot} />
      )}
    </div>
  );
}

function Summary({ rows, dayEntries, target, myId, onPick, lot }) {
  return (
    <>
      <div className="legend">
        <span>목표 대비 SD 배수:</span>
        <span className="zcell z-0">&lt; 1</span><span className="zcell z-1">1 – 2</span><span className="zcell z-2">2 – 3</span><span className="zcell z-3">≥ 3</span>
        <span><span className="badge badge-pending">미검증</span> = 운영자 승인 전 목표값 또는 입력값 집계로 만든 임시 기준</span>
      </div>
      <div className="card table-card">
        <table className="table compare-table clickable">
          <thead><tr>
            <th>항목</th><th>단위</th><th className="num">참여 기관</th><th className="num">전체 평균</th><th className="num">목표 (±2SD)</th>
            <th className="num">우리 병원</th><th className="num">차이</th><th className="num">%차이</th><th className="num">SD 배수</th>
          </tr></thead>
          <tbody>
            {rows.map((a) => {
              const list = dayEntries.filter((e) => e.analyteCode === a.code);
              const n = new Set(list.map((e) => e.hospitalId)).size;
              const t = target(a.code); const dec = decimalsFor(t);
              const mine = list.find((e) => e.hospitalId === myId);
              return (
                <tr key={a.code} onClick={() => onPick(a.code)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onPick(a.code)}>
                  <td><strong>{a.label}</strong> <span className="muted small">{a.nameKo}</span></td>
                  <td className="small">{a.unit}</td>
                  <td className="num">{n}</td>
                  <td className="num">{n >= MIN_HOSPITALS ? fmt(mean(list.map((e) => e.value)), dec) : <span className="muted small">{MIN_HOSPITALS}곳 미만</span>}</td>
                  <TargetCell target={t} dec={dec} />
                  <td className="num"><strong>{mine ? mine.value : '–'}</strong></td>
                  <DiffCells value={mine?.value} target={t} dec={dec} />
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Detail({ code, onBack, dayEntries, target, anon, myId, lot, date, group }) {
  const a = ANALYTE_BY_CODE[code];
  const list = dayEntries.filter((e) => e.analyteCode === code);
  const n = new Set(list.map((e) => e.hospitalId)).size;
  const dec = decimalsFor(target);
  const byReagent = {};
  for (const e of list) (byReagent[e.reagentLot || ''] ||= []).push(e);
  const groups = Object.entries(byReagent).sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]));
  const mine = list.find((e) => e.hospitalId === myId);
  const mineZ = diffVsTarget(mine?.value, target)?.z;

  return (
    <>
      <div className="detail-head">
        <button type="button" className="btn btn-ghost btn-small" onClick={onBack}>← 전체 항목</button>
        <h2>{a.label} <span className="muted small">{a.nameKo} · {a.method} · {a.unit}</span></h2>
        <span className="muted small">{group} · {lot.product} {lot.level} lot {lot.lot} · {date}</span>
      </div>

      <div className="stat-row">
        <div className="stat"><span>참여 기관</span><strong>{n}</strong></div>
        <div className="stat"><span>전체 평균</span><strong className="num">{n >= MIN_HOSPITALS ? fmt(mean(list.map((e) => e.value)), dec) : '–'}</strong>{n < MIN_HOSPITALS && <small>{MIN_HOSPITALS}곳 미만이라 표시하지 않음</small>}</div>
        <div className="stat"><span>목표값 (±2SD)</span><strong className="num">{target ? `${fmt(target.mean, Math.max(dec - 1, 0))} ± ${fmt(2 * target.sd, Math.max(dec - 1, 0))}` : '없음'}</strong>{target?.status === 'unverified' && <small className="badge badge-pending">미검증{target.source === 'aggregate' ? ` · 임시 기준 (${target.hospitals}곳 ${target.days}일)` : ''}</small>}</div>
        <div className="stat"><span>우리 병원</span><strong className="num">{mine ? mine.value : '–'}</strong>{mine && <small className={`zcell ${zClass(mineZ)}`}>SD 배수 {fmt(mineZ, 2, true)}</small>}</div>
      </div>



      <div className="card table-card">
        <table className="table compare-table">
          <thead><tr>
            <th>기관 (익명)</th><th>시약 lot</th><th className="num">측정값</th><th className="num">목표 (±2SD)</th>
            <th className="num">차이</th><th className="num">%차이</th><th className="num">SD 배수</th>
          </tr></thead>
          {groups.map(([rl, rows]) => {
            const hosp = new Set(rows.map((e) => e.hospitalId)).size;
            const sorted = [...rows].sort((x, y) => anon[x.hospitalId].localeCompare(anon[y.hospitalId], 'ko'));
            const avg = mean(rows.map((e) => e.value));
            return (
              <tbody key={rl || 'none'} className="reagent-group">
                <tr className="group-head"><td colSpan={7}>시약 lot: <strong>{rl || '미입력'}</strong> <span className="muted small">({hosp}곳)</span></td></tr>
                {sorted.map((e) => (
                  <tr key={e.hospitalId} className={e.hospitalId === myId ? 'mine' : ''}>
                    <td>{anon[e.hospitalId]}{e.hospitalId === myId && <span className="mine-tag">우리 병원</span>}</td>
                    <td className="small">{e.reagentLot || '–'}</td>
                    <td className="num"><strong>{e.value}</strong></td>
                    <TargetCell target={target} dec={dec} />
                    <DiffCells value={e.value} target={target} dec={dec} />
                  </tr>
                ))}
                {rl && hosp >= MIN_HOSPITALS && (
                  <tr className="avg-row">
                    <td colSpan={2}>시약 lot {rl} 평균</td>
                    <td className="num"><strong>{fmt(avg, dec)}</strong></td>
                    <TargetCell target={target} dec={dec} />
                    <DiffCells value={avg} target={target} dec={dec} />
                  </tr>
                )}
              </tbody>
            );
          })}
          {n >= MIN_HOSPITALS && (
            <tbody>
              <tr className="avg-row total">
                <td colSpan={2}>전체 평균 ({n}곳)</td>
                <td className="num"><strong>{fmt(mean(list.map((e) => e.value)), dec)}</strong></td>
                <TargetCell target={target} dec={dec} />
                <DiffCells value={mean(list.map((e) => e.value))} target={target} dec={dec} />
              </tr>
            </tbody>
          )}
        </table>
      </div>
      {mine && mineZ != null && Math.abs(mineZ) >= CHECKLIST_SD && <Checklist entry={mine} dayEntries={dayEntries} />}
    </>
  );
}
