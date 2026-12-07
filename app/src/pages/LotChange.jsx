import { useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData } from '../data/DataContext.jsx';
import { ANALYTES, ANALYTE_BY_CODE, levelNo } from '../data/catalog.js';
import { decimalsFor, diffVsTarget, fmt, mean, sd, zClass } from '../lib/stats.js';
import MiniLine from '../components/MiniLine.jsx';

// QC lot 교체 비교: 같은 장비·같은 레벨에서 두 lot을 같은 날 함께 측정한 기간의 값을 나란히 보여 줍니다.
// 우리 병원 값만 사용합니다. 판단 문구 없이 수치와 색만 표시합니다.

export default function LotChange() {
  const { hospital } = useAuth();
  const { instruments, entries, lotById, targetFor } = useData();
  const mine = instruments.filter((i) => i.hospitalId === hospital.hospitalId);
  const [instrumentId, setInstrumentId] = useState(mine[0]?.instrumentId || '');
  const ins = mine.find((i) => i.instrumentId === instrumentId);
  const own = useMemo(() => entries.filter((e) => e.hospitalId === hospital.hospitalId && e.instrumentId === instrumentId), [entries, hospital.hospitalId, instrumentId]);

  // 레벨별로 이 장비에서 입력된 lot (마지막 입력일 순)
  const lotsByLevel = useMemo(() => {
    const out = {};
    for (const e of own) {
      const lv = levelNo(e.qcLevel);
      out[lv] = out[lv] || {};
      const cur = out[lv][e.qcLotId] || { id: e.qcLotId, lot: e.qcLot, first: e.date, last: e.date };
      if (e.date < cur.first) cur.first = e.date;
      if (e.date > cur.last) cur.last = e.date;
      out[lv][e.qcLotId] = cur;
    }
    return Object.fromEntries(Object.entries(out).map(([lv, m]) => [lv, Object.values(m).sort((a, b) => a.first.localeCompare(b.first))]));
  }, [own]);
  const levels = Object.keys(lotsByLevel).filter((lv) => lotsByLevel[lv].length >= 2).sort();
  const [levelSel, setLevelSel] = useState('');
  const level = levels.includes(levelSel) ? levelSel : levels[0];
  const lots = level ? lotsByLevel[level] : [];
  const [oldSel, setOldSel] = useState('');
  const [newSel, setNewSel] = useState('');
  const oldId = lots.some((l) => l.id === oldSel) ? oldSel : lots[0]?.id;
  const newId = lots.some((l) => l.id === newSel) && newSel !== oldId ? newSel : lots.filter((l) => l.id !== oldId).at(-1)?.id;
  const [code, setCode] = useState('');

  // 두 lot을 같은 날 측정한 (날짜, 항목) 쌍
  const pairs = useMemo(() => {
    const a = {}; const b = {};
    for (const e of own) {
      if (e.qcLotId === oldId) a[`${e.date}|${e.analyteCode}`] = e;
      else if (e.qcLotId === newId) b[`${e.date}|${e.analyteCode}`] = e;
    }
    return Object.keys(a).filter((k) => b[k]).map((k) => ({ date: k.split('|')[0], code: k.slice(k.indexOf('|') + 1), o: a[k], n: b[k] })).sort((x, y) => x.date.localeCompare(y.date));
  }, [own, oldId, newId]);
  const dates = [...new Set(pairs.map((p) => p.date))];
  const rows = ANALYTES.filter((a) => pairs.some((p) => p.code === a.code));
  const selCode = rows.some((r) => r.code === code) ? code : rows[0]?.code;
  const oldLot = lotById[oldId]; const newLot = lotById[newId];

  if (!mine.length) return <div className="page"><h1>QC lot 교체 비교</h1><div className="card"><p>등록된 장비가 없습니다.</p></div></div>;

  const sel = pairs.filter((p) => p.code === selCode);
  const a = ANALYTE_BY_CODE[selCode];

  return (
    <div className="page">
      <h1>QC lot 교체 비교</h1>
      <p className="muted">같은 레벨의 이전 lot과 새 lot을 같은 날 함께 측정한 값만 나란히 비교합니다. 우리 병원 값만 사용합니다.</p>
      <div className="card picker">
        <label>장비
          <select value={instrumentId} onChange={(e) => setInstrumentId(e.target.value)}>
            {mine.map((i) => <option key={i.instrumentId} value={i.instrumentId}>{i.label} · {i.model}</option>)}
          </select>
        </label>
        {levels.length > 0 && (
          <>
            <label>레벨
              <select value={level} onChange={(e) => setLevelSel(e.target.value)}>{levels.map((lv) => <option key={lv} value={lv}>Level {lv}</option>)}</select>
            </label>
            <label>이전 lot
              <select value={oldId} onChange={(e) => setOldSel(e.target.value)}>{lots.map((l) => <option key={l.id} value={l.id}>{l.lot} ({l.first} ~ {l.last})</option>)}</select>
            </label>
            <label>새 lot
              <select value={newId} onChange={(e) => setNewSel(e.target.value)}>{lots.filter((l) => l.id !== oldId).map((l) => <option key={l.id} value={l.id}>{l.lot} ({l.first} ~ {l.last})</option>)}</select>
            </label>
          </>
        )}
      </div>

      {levels.length === 0 ? (
        <div className="card"><p>이 장비에는 같은 레벨에서 두 개 이상의 lot을 입력한 기록이 없습니다. 새 lot을 등록하고 이전 lot과 며칠 함께 측정하면 여기서 비교할 수 있습니다.</p></div>
      ) : !pairs.length ? (
        <div className="card"><p>두 lot을 같은 날 측정한 기록이 없습니다.</p></div>
      ) : (
        <>
          <p className="info-line">함께 측정한 날 {dates.length}일 ({dates[0]} ~ {dates.at(-1)}) · 항목 {rows.length}개 · 이전 lot {oldLot?.lot} → 새 lot {newLot?.lot}</p>
          <div className="card table-card table-scroll">
            <table className="table compare-table clickable">
              <thead><tr>
                <th>항목</th><th className="num">함께 측정</th>
                <th className="num">이전 lot 평균</th><th className="num">새 lot 평균</th><th className="num">차이 (새−이전)</th><th className="num">%차이</th>
                <th className="num">이전 lot SD 배수</th><th className="num">새 lot SD 배수</th><th className="num">새 lot CV</th>
              </tr></thead>
              <tbody>
                {rows.map((r) => {
                  const ps = pairs.filter((p) => p.code === r.code);
                  const mo = mean(ps.map((p) => p.o.value)); const mn = mean(ps.map((p) => p.n.value)); const sn = sd(ps.map((p) => p.n.value));
                  const to = targetFor(oldId, ins.modelGroup, r.code); const tn = targetFor(newId, ins.modelGroup, r.code);
                  const dec = decimalsFor(to || tn);
                  const zo = diffVsTarget(mo, to)?.z; const zn = diffVsTarget(mn, tn)?.z;
                  return (
                    <tr key={r.code} className={r.code === selCode ? 'selected' : ''} onClick={() => setCode(r.code)}>
                      <td><strong>{r.label}</strong> <span className="muted small">{r.unit}</span></td>
                      <td className="num">{ps.length}일</td>
                      <td className="num">{fmt(mo, dec)}</td>
                      <td className="num">{fmt(mn, dec)}</td>
                      <td className="num">{fmt(mn - mo, dec, true)}</td>
                      <td className="num">{mo ? `${fmt(((mn - mo) / mo) * 100, 1, true)}%` : '–'}</td>
                      <td className={`num zcell ${zClass(zo)}`}>{zo != null ? fmt(zo, 2, true) : '목표 없음'}</td>
                      <td className={`num zcell ${zClass(zn)}`}>{zn != null ? fmt(zn, 2, true) : '목표 없음'}</td>
                      <td className="num">{sn != null && mn ? `${fmt((sn / mn) * 100, 1)}%` : '–'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {a && (
            <section className="card section">
              <h2>{a.label} 날짜별 값 <span className="muted small">{a.unit}</span></h2>
              <MiniLine labels={sel.map((p) => p.date.slice(5))} dec={decimalsFor(targetFor(oldId, ins.modelGroup, selCode))}
                series={[{ name: `이전 lot ${oldLot?.lot}`, values: sel.map((p) => p.o.value), cls: 's-old' }, { name: `새 lot ${newLot?.lot}`, values: sel.map((p) => p.n.value), cls: 's-new' }]}
                ariaLabel={`${a.label} lot 비교 그래프`} />
            </section>
          )}
        </>
      )}
    </div>
  );
}
