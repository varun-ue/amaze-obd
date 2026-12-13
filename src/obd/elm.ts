/**
 * ELM327 over Bluetooth LE.
 *
 * There is no standard BLE serial profile for OBD adapters, so the code asks
 * the browser for every known service and then finds the notify/write pair on
 * whichever service is present.
 */

type LogFn = (dir: 'info' | 'tx' | 'rx' | 'err', text: string) => void;

export interface AdapterInfo {
  name: string;
  protocol: string;
  supported: Set<number>;
}

const uuid16 = (n: number) => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;

const SERVICES: string[] = [
  0xfff0, 0xffe0, 0xffe5, 0xffb0, 0x18f0, 0xabf0, 0xae00, 0xff00, 0xbeef,
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  'e7810a71-73ae-499d-8c15-faa9eaf0c3f2',
].map((s) => (typeof s === 'number' ? uuid16(s) : s));

/** Names used by common OBD2 adapters, so the chooser hides phones and TVs. */
const NAME_PREFIXES = [
  'OBD', 'Elm', 'ELM', 'Vgate', 'V-LINK', 'V-Link', 'Vlink', 'VLINK',
  'KONNWEI', 'Konwei', 'OBDLink', 'Veepeak', 'iOBD', 'IOS-Vlink',
];

const ADAPTER_FILTERS = [
  ...NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
  ...SERVICES.map((service) => ({ services: [service] })),
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* Minimal Web Bluetooth shapes: TypeScript's DOM lib does not ship them. */
interface GattChar extends EventTarget {
  uuid: string;
  properties: { write: boolean; writeWithoutResponse: boolean; notify: boolean; indicate: boolean };
  value?: DataView;
  writeValue(v: BufferSource): Promise<void>;
  writeValueWithoutResponse(v: BufferSource): Promise<void>;
  startNotifications(): Promise<GattChar>;
}
interface GattService {
  getCharacteristics(): Promise<GattChar[]>;
}
interface GattServer {
  connected: boolean;
  connect(): Promise<GattServer>;
  disconnect(): void;
  getPrimaryService(uuid: string): Promise<GattService>;
}
export interface BluetoothLike extends EventTarget {
  gatt?: GattServer;
  name?: string;
  id?: string;
  addEventListener(type: string, fn: () => void): void;
}
interface BluetoothApi {
  requestDevice(options: {
    acceptAllDevices?: boolean;
    filters?: Array<{ namePrefix?: string; services?: string[] }>;
    optionalServices?: string[];
  }): Promise<BluetoothLike>;
  getDevices?(): Promise<BluetoothLike[]>;
}

const bluetoothApi = (): BluetoothApi | null => {
  const nav = navigator as unknown as { bluetooth?: BluetoothApi };
  return nav.bluetooth ?? null;
};

export const bluetoothAvailable = () => bluetoothApi() !== null;

export interface SavedDevice {
  id: string;
  name: string;
  device: BluetoothLike;
}

/** The browser cannot read the phone's paired list. It can only offer the
 * adapters that were already chosen inside this app, one per adapter. */
export const savedListAvailable = () => typeof bluetoothApi()?.getDevices === 'function';

const known = new Map<string, BluetoothLike>();

function remember(device: BluetoothLike): void {
  if (device.id) known.set(device.id, device);
}

/** Adapters used since this page opened. Kept in memory, so a reconnect
 * works even when the browser cannot keep a saved list of its own. */
export function sessionDevices(): SavedDevice[] {
  const out: SavedDevice[] = [];
  for (const [id, device] of known) out.push({ id, name: device.name || 'OBD adapter', device });
  return out;
}

export async function listSavedDevices(): Promise<SavedDevice[]> {
  const out: SavedDevice[] = [];
  const seen = new Set<string>();
  const bt = bluetoothApi();
  if (bt?.getDevices) {
    try {
      for (const device of await bt.getDevices()) {
        const id = device.id ?? '';
        if (!id || seen.has(id)) continue;
        remember(device);
        seen.add(id);
        out.push({ id, name: device.name || 'OBD adapter', device });
      }
    } catch {
      /* no stored permission, fall back to memory */
    }
  }
  for (const item of sessionDevices()) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export class Elm327 {
  device: BluetoothLike | null = null;
  private server: GattServer | null = null;
  private writeChar: GattChar | null = null;
  private notifyChar: GattChar | null = null;
  private buffer = '';
  private pending: { resolve: (s: string) => void } | null = null;
  private fallback: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private log: LogFn;

  constructor(log: LogFn = () => {}) {
    this.log = log;
  }

  get deviceName(): string {
    return this.device?.name || 'OBD adapter';
  }

  /** With `saved`, reconnect to an adapter the app already used. Without it,
   * open the browser chooser. `allDevices` drops the OBD name filter. */
  async connect(saved?: BluetoothLike | null, allDevices = false): Promise<void> {
    const bt = bluetoothApi();
    if (!bt) {
      throw new Error(
        'This browser has no Bluetooth access. Use Chrome or Edge on Android or on a computer. iPhone and Firefox cannot connect to an OBD adapter.',
      );
    }
    let device: BluetoothLike;
    if (saved) {
      device = saved;
      this.log('info', `Reconnecting to saved adapter ${device.name ?? ''}`.trim());
    } else {
      this.log('info', allDevices ? 'Searching all Bluetooth devices' : 'Searching for OBD adapters');
      device = await bt.requestDevice(
        allDevices
          ? { acceptAllDevices: true, optionalServices: SERVICES }
          : { filters: ADAPTER_FILTERS, optionalServices: SERVICES },
      );
    }
    remember(device);
    this.device = device;
    device.addEventListener('gattserverdisconnected', () => {
      this.log('err', 'Adapter disconnected');
      this.pending = null;
    });

    this.log('info', `Connecting to ${device.name ?? 'device'}`);
    const server = await (device.gatt as GattServer).connect();
    this.server = server;

    const notifies: GattChar[] = [];
    const writes: GattChar[] = [];
    for (const uuid of SERVICES) {
      let service: GattService;
      try {
        service = await server.getPrimaryService(uuid);
      } catch {
        continue;
      }
      const chars = await service.getCharacteristics();
      for (const c of chars) {
        const p = c.properties;
        if (p.notify || p.indicate) notifies.push(c);
        if (p.write || p.writeWithoutResponse) writes.push(c);
      }
      this.log('info', `Found service ${uuid.slice(4, 8)}`);
    }

    if (!notifies.length || !writes.length) {
      throw new Error(
        'Connected, but this adapter has no readable serial channel. It may be a Bluetooth Classic adapter, which a browser cannot use.',
      );
    }

    this.notifyChar = notifies[0];
    this.writeChar = writes[0];
    this.notifyChar.addEventListener('characteristicvaluechanged', this.onData);
    await this.notifyChar.startNotifications();
    this.log('info', 'Serial channel open');
  }

  disconnect(): void {
    try {
      this.server?.disconnect();
    } catch {
      /* already gone */
    }
    this.server = null;
    this.device = null;
    this.writeChar = null;
    this.notifyChar = null;
    this.pending = null;
  }

  private onData = (event: Event): void => {
    const target = event.target as GattChar;
    if (!target.value) return;
    const text = new TextDecoder().decode(target.value);
    this.buffer += text;
    const clean = text.replace(/[\r\n]+/g, ' ').trim();
    if (clean) this.log('rx', clean);

    if (this.fallback) clearTimeout(this.fallback);
    if (!this.pending) return;

    if (this.buffer.includes('>')) {
      const out = this.buffer;
      this.buffer = '';
      const waiter = this.pending;
      this.pending = null;
      waiter.resolve(out);
      return;
    }
    // Some clones drop the '>' prompt. Take what arrived after a short pause.
    this.fallback = setTimeout(() => {
      if (!this.pending) return;
      const out = this.buffer;
      this.buffer = '';
      const waiter = this.pending;
      this.pending = null;
      waiter.resolve(out);
    }, 600);
  };

  private async exec(cmd: string, timeoutMs: number): Promise<string> {
    if (!this.writeChar) throw new Error('Adapter is not connected');
    this.buffer = '';
    this.log('tx', cmd);

    const reply = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending = null;
        reject(new Error(`No reply to "${cmd}"`));
      }, timeoutMs);
      this.pending = {
        resolve: (s) => {
          clearTimeout(timer);
          resolve(s);
        },
      };
    });

    const bytes = new TextEncoder().encode(cmd + '\r');
    try {
      if (this.writeChar.properties.writeWithoutResponse) {
        await this.writeChar.writeValueWithoutResponse(bytes);
      } else {
        await this.writeChar.writeValue(bytes);
      }
    } catch (err) {
      this.pending = null;
      throw err;
    }
    return reply;
  }

  /** Commands run one at a time: the ELM327 has a single serial buffer. */
  command(cmd: string, timeoutMs = 2000): Promise<string> {
    const run = () => this.exec(cmd, timeoutMs);
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  async init(): Promise<AdapterInfo> {
    await this.command('ATZ', 5000).catch(() => '');
    await sleep(400);
    for (const cmd of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATSP0']) {
      await this.command(cmd, 2500).catch(() => '');
    }
    const version = (await this.command('ATI', 2000).catch(() => '')) || '';
    const protocol = (await this.command('ATDPN', 2500).catch(() => '')) || '';

    const supported = await this.readSupported();
    return {
      name: `${this.deviceName}${version ? ' · ' + version.replace(/[>\r\n]/g, ' ').trim() : ''}`,
      protocol: protocolName(protocol),
      supported,
    };
  }

  async readSupported(): Promise<Set<number>> {
    const supported = new Set<number>();
    for (const base of [0x00, 0x20, 0x40, 0x60, 0x80, 0xA0]) {
      const raw = await this.command(cmdForBase(base), 6000).catch(() => '');
      const bytes = bitmapBytes(raw);
      if (!bytes) break;
      for (let i = 0; i < 32; i++) {
        const on = (bytes[Math.floor(i / 8)] >> (7 - (i % 8))) & 1;
        if (on) supported.add(base + i + 1);
      }
      if (((bytes[3] ?? 0) & 1) === 0) break;
    }
    return supported;
  }

  async readDtcs(): Promise<string[]> {
    const raw = await this.command('03', 5000);
    return parseDtcs(raw);
  }

  async clearDtcs(): Promise<void> {
    await this.command('04', 6000);
  }
}

function cmdForBase(base: number): string {
  return '01' + base.toString(16).padStart(2, '0').toUpperCase();
}

function bitmapBytes(raw: string): number[] | null {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  const at = clean.indexOf('41');
  if (at < 0) return null;
  const rest = clean.slice(at + 4);
  const out: number[] = [];
  for (let i = 0; i + 1 < rest.length && out.length < 4; i += 2) {
    const pair = rest.slice(i, i + 2);
    if (!/^[0-9A-F]{2}$/.test(pair)) break;
    out.push(parseInt(pair, 16));
  }
  return out.length === 4 ? out : null;
}

export function parseDtcs(raw: string): string[] {
  const clean = raw.replace(/\s+/g, '').toUpperCase();
  const at = clean.indexOf('43');
  if (at < 0) return [];
  const bytes: number[] = [];
  for (let i = at + 2; i + 1 < clean.length; i += 2) {
    const pair = clean.slice(i, i + 2);
    if (!/^[0-9A-F]{2}$/.test(pair)) break;
    bytes.push(parseInt(pair, 16));
  }
  if (bytes.length < 1) return [];
  const codes: string[] = [];
  const letters = ['P', 'C', 'B', 'U'];
  for (let i = 1; i + 1 < bytes.length && codes.length < bytes[0]; i += 2) {
    const a = bytes[i];
    const b = bytes[i + 1];
    if (a === 0 && b === 0) continue;
    codes.push(
      letters[(a >> 6) & 3] + ((a >> 4) & 3).toString(16).toUpperCase() + (a & 0x0f).toString(16).toUpperCase() + b.toString(16).padStart(2, '0').toUpperCase(),
    );
  }
  return codes;
}

function protocolName(raw: string): string {
  const key = raw.replace(/[^0-9A]/g, '').slice(0, 2);
  const map: Record<string, string> = {
    '0': 'Auto',
    '1': 'SAE J1850 PWM',
    '2': 'SAE J1850 VPW',
    '3': 'ISO 9141-2',
    '4': 'ISO 14230-4 (KWP 5 baud)',
    '5': 'ISO 14230-4 (KWP fast)',
    '6': 'ISO 15765-4 CAN (11 bit, 500k)',
    '7': 'ISO 15765-4 CAN (29 bit, 500k)',
    '8': 'ISO 15765-4 CAN (11 bit, 250k)',
    '9': 'ISO 15765-4 CAN (29 bit, 250k)',
    A: 'SAE J1939 CAN',
  };
  return map[key] ?? (raw.replace(/[>\r\n]/g, ' ').trim() || 'Unknown');
}
