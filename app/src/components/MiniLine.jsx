import { fmt } from '../lib/stats.js';

// 작은 꺾은선 그래프: labels = x축 이름, series = [{ name, values: (number|null)[], cls }]
export default function MiniLine({ labels, series, dec = 1, unit = '', zeroLine = false, height = 220, ariaLabel }) {
  const W = 720; const H = height; const P = { l: 56, r: 14, t: 16, b: 30 };
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  if (!all.length) return <p className="muted">표시할 값이 없습니다.</p>;
  let lo = Math.min(...all, zeroLine ? 0 : Infinity); let hi = Math.max(...all, zeroLine ? 0 : -Infinity);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const x = (i) => P.l + (labels.length === 1 ? (W - P.l - P.r) / 2 : (i * (W - P.l - P.r)) / (labels.length - 1));
  const y = (v) => P.t + ((hi - v) * (H - P.t - P.b)) / (hi - lo);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const step = Math.ceil(labels.length / 12);
  return (
    <figure className="mini-line">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="lj-1" />
            <text x={P.l - 8} y={y(t) + 4} textAnchor="end" className="lj-label">{fmt(t, dec)}{unit}</text>
          </g>
        ))}
        {zeroLine && <line x1={P.l} x2={W - P.r} y1={y(0)} y2={y(0)} className="lj-mean" />}
        {labels.map((l, i) => (i % step === 0 ? <text key={l} x={x(i)} y={H - 10} textAnchor="middle" className="lj-label">{l}</text> : null))}
        {series.map((s) => {
          const pts = s.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
          return (
            <g key={s.name} className={s.cls}>
              {pts.length > 1 && <polyline fill="none" className="ml-path" points={pts.map((p) => p.join(',')).join(' ')} />}
              {s.values.map((v, i) => (v == null ? null : <circle key={i} cx={x(i)} cy={y(v)} r={4.5} className="ml-dot"><title>{`${labels[i]} ${s.name}: ${fmt(v, dec)}${unit}`}</title></circle>))}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && (
        <figcaption className="ml-legend">{series.map((s) => <span key={s.name} className={s.cls}><i className="ml-swatch" />{s.name}</span>)}</figcaption>
      )}
    </figure>
  );
}
