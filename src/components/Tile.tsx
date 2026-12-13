import type { PidDef } from '../obd/pids';

const fmt = (v: number, d: number) =>
  v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function Tile({ def, value }: { def: PidDef; value: number | null | undefined }) {
  const has = value != null && Number.isFinite(value);
  const ratio = has ? Math.min(1, Math.max(0, (value - def.min) / (def.max - def.min || 1))) : 0;

  return (
    <div className={`tile${has ? '' : ' tile-empty'}`}>
      <div className="tile-top">
        <span className="tile-name">{def.name}</span>
        <span className="tile-pid">01·{def.pid.toString(16).toUpperCase().padStart(2, '0')}</span>
      </div>
      <div className="tile-value">
        {has ? fmt(value, def.decimals) : '--'}
        {def.unit && <span className="tile-unit">{def.unit}</span>}
      </div>
      <div className="tile-bar">
        <span style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
