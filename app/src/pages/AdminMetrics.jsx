import { useMemo } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useData, checklistKey } from '../data/DataContext.jsx';
import { addDays, isoDate, today } from '../data/dates.js';
import { MIN_HOSPITALS, diffVsTarget, fmt } from '../lib/stats.js';
import { CHECKLIST_SD } from '../components/Checklist.jsx';

// 관리자 운영 지표 (기획서 10항): 유료 전환 판단용. 기관 이름 없이 숫자만 보여 줍니다.
const ACTIVE_DAYS = 30;

const pct = (a, b) => (b ? `${fmt((a / b) * 100, 1)}%` : '–');
const monthOf = (d) => d.slice(0, 7);
function monthsBack(n) {
  const out = []; const d = new Date(); d.setDate(1);
  for (let i = n - 1; i >= 0; i -= 1) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`); }
  return out;
}

export function computeMetrics({ hospitals, entries, events, checklists, targetFor, now = new Date() }) {
  const approved = hospitals.filter((h) => h.status === 'approved');
  const approvedIds = new Set(approved.map((h) => h.hospitalId));
  const list = entries.filter((e) => approvedIds.has(e.hospitalId));
  const since = isoDate(addDays(now, -ACTIVE_DAYS));
  const activeIds = new Set(list.filter((e) => e.date >= since).map((e) => e.hospitalId));

  // 유지율: 첫 입력 후 N개월 넘은 기관 중 최근 30일에 입력한 기관
  const first = {};
  for (const e of list) if (!first[e.hospitalId] || e.date < first[e.hospitalId]) first[e.hospitalId] = e.date;
  const retention = (months) => {
    const cut = new Date(now); cut.setMonth(cut.getMonth() - months);
    const base = Object.entries(first).filter(([, d]) => d <= isoDate(cut)).map(([h]) => h);
    return { base: base.length, kept: base.filter((h) => activeIds.has(h)).length };
  };

  // 3기관 조건: 최근 30일 (장비 묶음·lot·항목·날짜) 단위로 3곳 이상인 비율
  const groups = new Map();
  for (const e of list) {
    if (e.date < since) continue;
    const k = [e.manufacturerId, e.modelGroup, e.qcLotId, e.analyteCode, e.date].join('|');
    if (!groups.has(k)) groups.set(k, new Set());
    groups.get(k).add(e.hospitalId);
  }
  const groupTotal = groups.size;
  const groupMet = [...groups.values()].filter((s) => s.size >= MIN_HOSPITALS).length;

  // 차이(±2SD) 발생 입력 중 체크리스트를 연 비율
  const opened = new Set(events.filter((ev) => ev.type === 'checklist_opened').map((ev) => ev.key));
  for (const k of Object.keys(checklists || {})) opened.add(k);
  let flagged = 0; let flaggedOpened = 0;
  for (const e of list) {
    if (e.date < since) continue;
    const z = diffVsTarget(e.value, targetFor(e.qcLotId, e.modelGroup, e.analyteCode))?.z;
    if (z == null || Math.abs(z) < CHECKLIST_SD) continue;
    flagged += 1;
    if (opened.has(checklistKey(e))) flaggedOpened += 1;
  }

  // 월별 활성 기관 수 (최근 12개월)
  const months = monthsBack(12);
  const byMonth = Object.fromEntries(months.map((m) => [m, new Set()]));
  for (const e of list) { const m = monthOf(e.date); if (byMonth[m]) byMonth[m].add(e.hospitalId); }

  return {
    approved: approved.length, active: activeIds.size,
    r6: retention(6), r12: retention(12),
    groupTotal, groupMet, flagged, flaggedOpened,
    monthly: months.map((m) => ({ month: m, n: byMonth[m].size })),
    reports: events.filter((ev) => ev.type === 'report_exported' && ev.at?.slice(0, 10) >= since).length,
  };
}

function MonthlyBars({ data }) {
  const W = 720; const H = 200; const P = { l: 36, r: 10, t: 16, b: 30 };
  const max = Math.max(1, ...data.map((d) => d.n));
  const bw = (W - P.l - P.r) / data.length;
  return (
    <svg className="bars" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="월별 활성 기관 수">
      <line x1={P.l} x2={W - P.r} y1={H - P.b} y2={H - P.b} className="axis" />
      {data.map((d, i) => {
        const h = ((H - P.t - P.b) * d.n) / max;
        const x = P.l + i * bw + bw * 0.2;
        return (
          <g key={d.month}>
            <rect x={x} y={H - P.b - h} width={bw * 0.6} height={h} className="bar" rx="3"><title>{`${d.month}: ${d.n}곳`}</title></rect>
            {d.n > 0 && <text x={x + bw * 0.3} y={H - P.b - h - 4} textAnchor="middle" className="lj-label">{d.n}</text>}
            <text x={x + bw * 0.3} y={H - 10} textAnchor="middle" className="lj-label">{d.month.slice(2).replace('-', '.')}</text>
          </g>
        );
      })}
    </svg>
  );
}

export default function AdminMetrics() {
  const { hospitals } = useAuth();
  const { entries, events, checklists, targetFor } = useData();
  const m = useMemo(() => computeMetrics({ hospitals, entries, events, checklists, targetFor }), [hospitals, entries, events, checklists, targetFor]);
  const tiles = [
    ['활성 기관', `${m.active}곳`, `승인 ${m.approved}곳 중 최근 ${ACTIVE_DAYS}일 안에 1번 이상 입력`],
    ['6개월 유지율', m.r6.base ? pct(m.r6.kept, m.r6.base) : '–', m.r6.base ? `첫 입력 후 6개월 넘은 ${m.r6.base}곳 중 ${m.r6.kept}곳이 최근 ${ACTIVE_DAYS}일 입력` : '첫 입력 후 6개월 넘은 기관이 아직 없음'],
    ['12개월 유지율', m.r12.base ? pct(m.r12.kept, m.r12.base) : '–', m.r12.base ? `첫 입력 후 12개월 넘은 ${m.r12.base}곳 중 ${m.r12.kept}곳` : '첫 입력 후 12개월 넘은 기관이 아직 없음'],
    ['3기관 조건 충족', pct(m.groupMet, m.groupTotal), `최근 ${ACTIVE_DAYS}일 비교 단위 ${m.groupTotal.toLocaleString()}개 중 ${m.groupMet.toLocaleString()}개 (장비 묶음·lot·항목·날짜)`],
    ['체크리스트 열람', pct(m.flaggedOpened, m.flagged), `±${CHECKLIST_SD}SD 넘은 입력 ${m.flagged.toLocaleString()}건 중 ${m.flaggedOpened.toLocaleString()}건에서 체크리스트를 엶`],
    ['보고서 내보내기', `${m.reports}회`, `최근 ${ACTIVE_DAYS}일 (이 브라우저 기록)`],
  ];
  return (
    <div className="page">
      <h1>운영 지표</h1>
      <p className="muted">유료 전환 판단용 지표입니다. 기관 이름 없이 숫자만 보여 줍니다. 기준일 {today()}. 프로토타입에서는 샘플 데이터와 이 브라우저의 기록으로 계산합니다.</p>
      <div className="metric-grid">
        {tiles.map(([k, v, note]) => (
          <div key={k} className="card metric"><div className="metric-k">{k}</div><div className="metric-v">{v}</div><div className="muted small">{note}</div></div>
        ))}
      </div>
      <section className="card section">
        <h2>월별 활성 기관 수 <span className="muted small">최근 12개월 · 그 달에 1번 이상 입력한 승인 기관</span></h2>
        <MonthlyBars data={m.monthly} />
      </section>
    </div>
  );
}
