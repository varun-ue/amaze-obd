/**
 * OBD-II mode 01 PID table and response decoding.
 * Formulas follow SAE J1979.
 */

export type PidGroup = 'fast' | 'normal' | 'slow';

export interface PidDef {
  pid: number;
  key: string;
  name: string;
  /** Short name for dials and tiles. */
  short: string;
  unit: string;
  /** Data bytes in the reply. */
  bytes: number;
  min: number;
  max: number;
  decimals: number;
  group: PidGroup;
  decode: (b: number[]) => number;
}

const pct = (v: number) => (v * 100) / 255;
const u16 = (b: number[]) => (b[0] << 8) | b[1];

export const PIDS: PidDef[] = [
  { pid: 0x04, key: 'load', name: 'Calculated engine load', short: 'Load', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'fast', decode: (b) => pct(b[0]) },
  { pid: 0x05, key: 'coolant', name: 'Engine coolant temperature', short: 'Coolant', unit: '°C', bytes: 1, min: -20, max: 120, decimals: 0, group: 'normal', decode: (b) => b[0] - 40 },
  { pid: 0x06, key: 'stft1', name: 'Short term fuel trim, bank 1', short: 'Short trim', unit: '%', bytes: 1, min: -25, max: 25, decimals: 1, group: 'normal', decode: (b) => ((b[0] - 128) * 100) / 128 },
  { pid: 0x07, key: 'ltft1', name: 'Long term fuel trim, bank 1', short: 'Long trim', unit: '%', bytes: 1, min: -25, max: 25, decimals: 1, group: 'normal', decode: (b) => ((b[0] - 128) * 100) / 128 },
  { pid: 0x0A, key: 'fuelPressure', name: 'Fuel pressure', short: 'Fuel press', unit: 'kPa', bytes: 1, min: 0, max: 765, decimals: 0, group: 'slow', decode: (b) => b[0] * 3 },
  { pid: 0x0B, key: 'map', name: 'Intake manifold pressure', short: 'MAP', unit: 'kPa', bytes: 1, min: 0, max: 255, decimals: 0, group: 'fast', decode: (b) => b[0] },
  { pid: 0x0C, key: 'rpm', name: 'Engine speed', short: 'RPM', unit: 'rpm', bytes: 2, min: 0, max: 7200, decimals: 0, group: 'fast', decode: (b) => u16(b) / 4 },
  { pid: 0x0D, key: 'speed', name: 'Vehicle speed', short: 'Speed', unit: 'km/h', bytes: 1, min: 0, max: 200, decimals: 0, group: 'fast', decode: (b) => b[0] },
  { pid: 0x0E, key: 'timing', name: 'Timing advance', short: 'Timing', unit: '°', bytes: 1, min: -20, max: 60, decimals: 1, group: 'normal', decode: (b) => b[0] / 2 - 64 },
  { pid: 0x0F, key: 'iat', name: 'Intake air temperature', short: 'Intake air', unit: '°C', bytes: 1, min: -20, max: 100, decimals: 0, group: 'normal', decode: (b) => b[0] - 40 },
  { pid: 0x10, key: 'maf', name: 'Mass air flow', short: 'MAF', unit: 'g/s', bytes: 2, min: 0, max: 120, decimals: 1, group: 'fast', decode: (b) => u16(b) / 100 },
  { pid: 0x11, key: 'throttle', name: 'Throttle position', short: 'Throttle', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'fast', decode: (b) => pct(b[0]) },
  { pid: 0x14, key: 'o2s1', name: 'O2 sensor 1, bank 1', short: 'O2 bank 1', unit: 'V', bytes: 2, min: 0, max: 1.3, decimals: 2, group: 'normal', decode: (b) => b[0] / 200 },
  { pid: 0x1F, key: 'runTime', name: 'Run time since engine start', short: 'Run time', unit: 's', bytes: 2, min: 0, max: 65535, decimals: 0, group: 'slow', decode: (b) => u16(b) },
  { pid: 0x21, key: 'milDistance', name: 'Distance with MIL on', short: 'MIL dist', unit: 'km', bytes: 2, min: 0, max: 65535, decimals: 0, group: 'slow', decode: (b) => u16(b) },
  { pid: 0x22, key: 'railPressure', name: 'Fuel rail pressure', short: 'Rail press', unit: 'kPa', bytes: 2, min: 0, max: 5200, decimals: 0, group: 'slow', decode: (b) => u16(b) * 0.079 },
  { pid: 0x23, key: 'railGauge', name: 'Fuel rail gauge pressure', short: 'Rail gauge', unit: 'kPa', bytes: 2, min: 0, max: 655350, decimals: 0, group: 'slow', decode: (b) => u16(b) * 10 },
  { pid: 0x2F, key: 'fuelLevel', name: 'Fuel tank level', short: 'Fuel level', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'slow', decode: (b) => pct(b[0]) },
  { pid: 0x30, key: 'warmups', name: 'Warm-ups since codes cleared', short: 'Warm-ups', unit: '', bytes: 1, min: 0, max: 255, decimals: 0, group: 'slow', decode: (b) => b[0] },
  { pid: 0x31, key: 'clearDistance', name: 'Distance since codes cleared', short: 'Trip dist', unit: 'km', bytes: 2, min: 0, max: 65535, decimals: 0, group: 'slow', decode: (b) => u16(b) },
  { pid: 0x33, key: 'baro', name: 'Barometric pressure', short: 'Baro', unit: 'kPa', bytes: 1, min: 0, max: 255, decimals: 0, group: 'slow', decode: (b) => b[0] },
  { pid: 0x3C, key: 'catTemp1', name: 'Catalyst temperature, bank 1', short: 'Cat temp', unit: '°C', bytes: 2, min: -40, max: 1000, decimals: 0, group: 'normal', decode: (b) => u16(b) / 10 - 40 },
  { pid: 0x42, key: 'volts', name: 'Control module voltage', short: 'Battery', unit: 'V', bytes: 2, min: 8, max: 16, decimals: 1, group: 'normal', decode: (b) => u16(b) / 1000 },
  { pid: 0x43, key: 'absLoad', name: 'Absolute engine load', short: 'Abs load', unit: '%', bytes: 2, min: 0, max: 100, decimals: 0, group: 'normal', decode: (b) => pct(u16(b)) },
  { pid: 0x44, key: 'lambda', name: 'Commanded equivalence ratio', short: 'Lambda', unit: 'λ', bytes: 2, min: 0.5, max: 1.5, decimals: 2, group: 'normal', decode: (b) => u16(b) / 32768 },
  { pid: 0x45, key: 'relThrottle', name: 'Relative throttle position', short: 'Rel throttle', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'normal', decode: (b) => pct(b[0]) },
  { pid: 0x46, key: 'ambient', name: 'Ambient air temperature', short: 'Ambient', unit: '°C', bytes: 1, min: -20, max: 60, decimals: 0, group: 'slow', decode: (b) => b[0] - 40 },
  { pid: 0x47, key: 'throttleB', name: 'Throttle position B', short: 'Throttle B', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'normal', decode: (b) => pct(b[0]) },
  { pid: 0x49, key: 'pedalD', name: 'Accelerator pedal D', short: 'Pedal D', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'normal', decode: (b) => pct(b[0]) },
  { pid: 0x4A, key: 'pedalE', name: 'Accelerator pedal E', short: 'Pedal E', unit: '%', bytes: 1, min: 0, max: 100, decimals: 0, group: 'normal', decode: (b) => pct(b[0]) },
  { pid: 0x51, key: 'fuelType', name: 'Fuel type', short: 'Fuel type', unit: '', bytes: 1, min: 0, max: 23, decimals: 0, group: 'slow', decode: (b) => b[0] },
  { pid: 0x5C, key: 'oilTemp', name: 'Engine oil temperature', short: 'Oil temp', unit: '°C', bytes: 1, min: -40, max: 160, decimals: 0, group: 'normal', decode: (b) => b[0] - 40 },
  { pid: 0x5E, key: 'fuelRate', name: 'Engine fuel rate', short: 'Fuel rate', unit: 'L/h', bytes: 2, min: 0, max: 60, decimals: 1, group: 'normal', decode: (b) => u16(b) / 20 },
];

export const PID_BY_KEY = new Map(PIDS.map((p) => [p.key, p]));
export const PID_BY_ID = new Map(PIDS.map((p) => [p.pid, p]));

export function cmdFor(pid: number): string {
  return '01' + pid.toString(16).padStart(2, '0').toUpperCase();
}

/** Pull the data bytes of `41 <pid> ...` out of an ELM327 reply. */
export function parsePayload(raw: string, pid: number): number[] | null {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  const needle = '41' + pid.toString(16).padStart(2, '0').toUpperCase();
  const at = clean.indexOf(needle);
  if (at < 0) return null;
  const rest = clean.slice(at + needle.length);
  const bytes: number[] = [];
  for (let i = 0; i + 1 < rest.length; i += 2) {
    const pair = rest.slice(i, i + 2);
    if (!/^[0-9A-F]{2}$/.test(pair)) break;
    bytes.push(parseInt(pair, 16));
  }
  return bytes;
}

export function decodePid(raw: string, def: PidDef): number | null {
  const bytes = parsePayload(raw, def.pid);
  if (!bytes || bytes.length < def.bytes) return null;
  const value = def.decode(bytes.slice(0, def.bytes));
  if (!Number.isFinite(value)) return null;
  return Math.min(def.max, Math.max(def.min, value));
}

/** Understands replies such as "NO DATA", "?" and "SEARCHING...". */
export function isEmptyReply(raw: string): boolean {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  return clean.length === 0 || /NODATA|NOCONNECTION|STOPPED|UNABLETOCONNECT|^\?+$|ERROR/.test(clean);
}
