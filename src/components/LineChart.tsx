import type { RefObject } from 'react';
import type { PidDef } from '../obd/pids';
import type { Sample } from '../useObd';

const COLORS = ['#22e0c8', '#ffb020', '#8b7bff', '#ff4d5e'];
const W = 780;
const H = 300;
const PAD = { l: 16, r: 16, t: 18, b: 26 };
const WINDOW_MS = 60_000;

const fmt = (v: number, d: number) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

type Props = {
  pids: PidDef[];
  history: RefObject<Record<string, Sample[]>>;
  tick: number;
};

export function LineChart({ pids, history, tick }: Props) {
  const now = Date.now();
  const from = now - WINDOW_MS;
  void tick;

  const series = pids.map((def, i) => {
    const samples = (history.current?.[def.key] ?? []).filter((s) => s.t >= from);
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of samples) {
      lo = Math.min(lo, s.v);
      hi = Math.max(hi, s.v);
    }
    if (!samples.length) {
      lo = def.min;
      hi = def.max;
    }
    const span = hi - lo || 1;
    const pad = span * 0.15;
    const yOf = (v: number) => PAD.t + (1 - (v - lo + pad) / (span + 2 * pad)) * (H - PAD.t - PAD.b);
    const xOf = (t: number) => PAD.l + ((t - from) / WINDOW_MS) * (W - PAD.l - PAD.r);
    const path = samples.map((s, k) => `${k === 0 ? 'M' : 'L'}${xOf(s.t).toFixed(1)},${yOf(s.v).toFixed(1)}`).join(' ');
    const last = samples[samples.length - 1];
    return { def, color: COLORS[i % COLORS.length], path, samples, lo, hi, last, yOf, xOf };
  });

  const hasData = series.some((s) => s.samples.length > 1);
  const single = series.length === 1 ? series[0] : null;

  return (
    <div className="chart">
      <div className="chart-head">
        <div>
          <h3>Live trace</h3>
          <p className="muted">Last 60 seconds · each line is scaled to its own range</p>
        </div>
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.def.key} className="legend-item">
              <i style={{ background: s.color }} />
              {s.def.short}
              <b>{s.last ? fmt(s.last.v, s.def.decimals) : '--'}</b>
              <em>{s.def.unit}</em>
            </span>
          ))}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="chart-svg" preserveAspectRatio="none">
        <defs>
          <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COLORS[0]} stopOpacity="0.28" />
            <stop offset="100%" stopColor={COLORS[0]} stopOpacity="0" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={i}
            x1={PAD.l}
            x2={W - PAD.r}
            y1={PAD.t + ((H - PAD.t - PAD.b) * i) / 4}
            y2={PAD.t + ((H - PAD.t - PAD.b) * i) / 4}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth="1"
          />
        ))}
        {[0, 1, 2, 3, 4].map((i) => (
          <line
            key={`v${i}`}
            y1={PAD.t}
            y2={H - PAD.b}
            x1={PAD.l + ((W - PAD.l - PAD.r) * i) / 4}
            x2={PAD.l + ((W - PAD.l - PAD.r) * i) / 4}
            stroke="rgba(255,255,255,0.04)"
            strokeWidth="1"
          />
        ))}

        {single && single.path && (
          <path
            d={`${single.path} L ${single.xOf(single.samples[single.samples.length - 1].t)} ${H - PAD.b} L ${single.xOf(single.samples[0].t)} ${H - PAD.b} Z`}
            fill="url(#area)"
          />
        )}

        {series.map((s) => (
          <path
            key={s.def.key}
            d={s.path}
            fill="none"
            stroke={s.color}
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 5px ${s.color}66)` }}
          />
        ))}

        {series.map((s) =>
          s.last ? <circle key={`dot-${s.def.key}`} cx={s.xOf(s.last.t)} cy={s.yOf(s.last.v)} r="3.4" fill={s.color} /> : null,
        )}

        {!hasData && (
          <text x={W / 2} y={H / 2} textAnchor="middle" fill="#7d8b9e" fontSize="15">
            Waiting for sensor data…
          </text>
        )}

        {['-60s', '-45s', '-30s', '-15s', 'now'].map((label, i) => (
          <text
            key={label}
            x={PAD.l + ((W - PAD.l - PAD.r) * i) / 4}
            y={H - 6}
            fill="#5d6b7e"
            fontSize="11"
            textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
          >
            {label}
          </text>
        ))}
      </svg>
    </div>
  );
}
