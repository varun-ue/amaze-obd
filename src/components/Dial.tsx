import { useId } from 'react';

export type DialProps = {
  value: number | null;
  min: number;
  max: number;
  label: string;
  unit: string;
  accent?: string;
  size?: number;
  decimals?: number;
  note?: string;
  major?: boolean;
};

const START = -135;
const SWEEP = 270;

function point(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function arcPath(cx: number, cy: number, r: number, from: number, to: number) {
  const a = point(cx, cy, r, from);
  const b = point(cx, cy, r, to);
  const large = to - from > 180 ? 1 : 0;
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

const fmt = (value: number, decimals: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export function Dial({
  value,
  min,
  max,
  label,
  unit,
  accent = 'var(--cyan)',
  size = 250,
  decimals = 0,
  note,
  major = false,
}: DialProps) {
  const raw = useId().replace(/:/g, '');
  const has = value != null && Number.isFinite(value);
  const ratio = has ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const angle = START + SWEEP * ratio;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.385;
  const stroke = size * 0.052;
  const tip = point(cx, cy, r, angle);

  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = START + (SWEEP * i) / 10;
    const outer = point(cx, cy, r + stroke * 0.95, a);
    const inner = point(cx, cy, r + stroke * (major ? 0.5 : 0.68), a);
    return { a, outer, inner, major: i % 5 === 0 };
  });

  return (
    <div className={`dial${major ? ' dial-major' : ''}`} style={{ width: size, ['--accent' as string]: accent }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`${label}: ${has ? fmt(value, decimals) : 'no data'} ${unit}`}>
        <defs>
          <linearGradient id={`g-${raw}`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.45" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="1" />
          </linearGradient>
          <filter id={`glow-${raw}`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={size * 0.014} result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <path d={arcPath(cx, cy, r, START, START + SWEEP)} fill="none" stroke="rgba(255,255,255,0.055)" strokeWidth={stroke} strokeLinecap="round" />

        {ratio > 0.005 && (
          <path
            d={arcPath(cx, cy, r, START, angle)}
            fill="none"
            stroke={`url(#g-${raw})`}
            strokeWidth={stroke}
            strokeLinecap="round"
            filter={`url(#glow-${raw})`}
          />
        )}

        {ticks.map((t, i) => (
          <line
            key={i}
            x1={t.outer.x}
            y1={t.outer.y}
            x2={t.inner.x}
            y2={t.inner.y}
            stroke={t.major ? 'rgba(232,238,247,0.45)' : 'rgba(232,238,247,0.18)'}
            strokeWidth={t.major ? 2 : 1.2}
            strokeLinecap="round"
          />
        ))}

        <circle cx={tip.x} cy={tip.y} r={size * 0.017} fill="var(--accent)" opacity={has ? 1 : 0.18} filter={has ? `url(#glow-${raw})` : undefined} />
      </svg>

      <div className="dial-center" style={{ paddingBottom: major ? '4%' : '2%' }}>
        <div className="dial-value">
          {has ? fmt(value, decimals) : '--'}
          {unit && <span className="dial-unit">{unit}</span>}
        </div>
        <div className="dial-label">{label}</div>
        {note && <div className="dial-note">{note}</div>}
      </div>
    </div>
  );
}
