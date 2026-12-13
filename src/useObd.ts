import { useCallback, useEffect, useRef, useState } from 'react';
import { Elm327, type AdapterInfo, type BluetoothLike } from './obd/elm';
import { PIDS, cmdFor, decodePid, type PidDef, type PidGroup } from './obd/pids';
import { SIM_SUPPORTED, createSim } from './obd/sim';

export type Status = 'idle' | 'connecting' | 'live' | 'error';
export type Sample = { t: number; v: number };
export type LogEntry = { id: number; t: number; dir: string; text: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const RATE: Record<PidGroup, number> = { fast: 140, normal: 900, slow: 2600 };
const HISTORY_MS = 120_000;

export function useObd() {
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [info, setInfo] = useState<AdapterInfo | null>(null);
  const [values, setValues] = useState<Record<string, number>>({});
  const [supported, setSupported] = useState<PidDef[]>([]);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [tick, setTick] = useState(0);
  const [reading, setReading] = useState(false);

  const history = useRef<Record<string, Sample[]>>({});
  const valuesRef = useRef<Record<string, number>>({});
  const supportedRef = useRef<PidDef[]>([]);
  const elmRef = useRef<Elm327 | null>(null);
  const simRef = useRef<ReturnType<typeof createSim> | null>(null);
  const runRef = useRef(0);
  const logId = useRef(0);

  const pushLog = useCallback((dir: 'info' | 'tx' | 'rx' | 'err', text: string) => {
    setLog((prev) => [{ id: ++logId.current, t: Date.now(), dir, text }, ...prev].slice(0, 60));
  }, []);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, []);

  const loop = useCallback(async () => {
    const token = ++runRef.current;
    const plan = supportedRef.current.map((p) => ({ def: p, next: 0 }));
    if (!plan.length) return;
    let cycles = 0;

    while (runRef.current === token) {
      const now = Date.now();
      const ready = plan.filter((d) => d.next <= now).slice(0, 3);
      if (!ready.length) {
        await sleep(20);
        continue;
      }

      for (const item of ready) {
        if (runRef.current !== token) return;
        const { def } = item;
        let value: number | null = null;
        if (simRef.current) {
          value = simRef.current.sample(def.pid);
        } else if (elmRef.current) {
          try {
            const raw = await elmRef.current.command(cmdFor(def.pid), def.group === 'fast' ? 1500 : 3000);
            value = decodePid(raw, def);
          } catch {
            value = null;
          }
        }
        if (value != null) {
          valuesRef.current[def.key] = value;
          const series = (history.current[def.key] ??= []);
          series.push({ t: Date.now(), v: value });
        }
        item.next = Date.now() + RATE[def.group];
      }

      if (cycles++ % 5 === 0) {
        const cut = Date.now() - HISTORY_MS;
        for (const key of Object.keys(history.current)) {
          const series = history.current[key];
          let first = 0;
          while (first < series.length && series[first].t < cut) first++;
          if (first > 0) history.current[key] = series.slice(first);
        }
      }
      setValues({ ...valuesRef.current });
    }
  }, []);

  const connect = useCallback(
    async (demo = false, saved: BluetoothLike | null = null, allDevices = false) => {
      runRef.current++;
      elmRef.current?.disconnect();
      elmRef.current = null;
      simRef.current = null;
      supportedRef.current = [];
      valuesRef.current = {};
      history.current = {};
      setValues({});
      setSupported([]);
      setCodes(null);
      setError('');
      setInfo(null);

      if (demo) {
        const sim = createSim();
        simRef.current = sim;
        const defs = PIDS.filter((p) => SIM_SUPPORTED.includes(p.pid));
        supportedRef.current = defs;
        setSupported(defs);
        setInfo({ name: 'Demo car', protocol: 'Simulated · 1.2 i-VTEC', supported: new Set(SIM_SUPPORTED) });
        setStatus('live');
        void loop();
        return;
      }

      setStatus('connecting');
      try {
        const elm = new Elm327(pushLog);
        await elm.connect(saved, allDevices);
        pushLog('info', 'Starting adapter, please wait');
        const adapter = await elm.init();
        const defs = PIDS.filter((p) => adapter.supported.has(p.pid));
        elmRef.current = elm;
        supportedRef.current = defs.length ? defs : PIDS;
        setSupported(supportedRef.current);
        setInfo(adapter);
        setStatus('live');
        if (!defs.length) {
          setError('The adapter reported no supported sensors. Check the ignition is on.');
        }
        pushLog('info', `${supportedRef.current.length} sensors found`);
        void loop();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        setStatus('error');
        elmRef.current?.disconnect();
        elmRef.current = null;
        simRef.current = null;
        pushLog('err', message);
      }
    },
    [loop, pushLog],
  );

  const disconnect = useCallback(() => {
    runRef.current++;
    elmRef.current?.disconnect();
    elmRef.current = null;
    simRef.current = null;
    supportedRef.current = [];
    valuesRef.current = {};
    history.current = {};
    setValues({});
    setSupported([]);
    setStatus('idle');
    setInfo(null);
    setCodes(null);
    setError('');
    pushLog('info', 'Disconnected');
  }, [pushLog]);

  const readCodes = useCallback(async () => {
    if (!elmRef.current) return;
    setReading(true);
    try {
      const result = await elmRef.current.readDtcs();
      setCodes(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
    }
  }, []);

  const clearCodes = useCallback(async () => {
    if (!elmRef.current) return;
    setReading(true);
    try {
      await elmRef.current.clearDtcs();
      setCodes([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
    }
  }, []);

  return {
    status,
    error,
    info,
    values,
    supported,
    codes,
    log,
    tick,
    reading,
    history,
    isDemo: simRef.current !== null,
    canReadCodes: elmRef.current !== null,
    connect,
    disconnect,
    readCodes,
    clearCodes,
  };
}
