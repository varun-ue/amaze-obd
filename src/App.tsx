import { useEffect, useMemo, useState } from 'react';
import { Dial } from './components/Dial';
import { LineChart } from './components/LineChart';
import { Tile } from './components/Tile';
import { bluetoothAvailable, listSavedDevices, savedListAvailable, type SavedDevice } from './obd/elm';
import { PID_BY_KEY, type PidDef } from './obd/pids';
import { useObd } from './useObd';

const fmt = (value: number | null | undefined, decimals = 0, unit = '') =>
  value == null
    ? '--'
    : `${value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${unit ? ' ' + unit : ''}`;

function mapFuelRate(map: number, rpm: number, iat: number | null): number {
  const density = (map * 1000) / (287.05 * ((iat ?? 30) + 273.15));
  const maf = density * 0.0012 * (rpm / 120) * 0.95 * 1000;
  return (maf / 14.7 / 0.745) * 3.6;
}

function clock(seconds: number | null | undefined): string {
  if (seconds == null) return '--';
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

const CHART_KEYS = [
  'rpm', 'speed', 'throttle', 'load', 'map', 'maf', 'coolant', 'volts',
  'timing', 'stft', 'ltft', 'iat', 'o2s1', 'absLoad', 'fuelRate', 'catTemp1',
];

export default function App() {
  const obd = useObd();
  const [chartKeys, setChartKeys] = useState<string[]>(['rpm', 'throttle', 'load']);
  const [saved, setSaved] = useState<SavedDevice[]>([]);

  // Adapters this app already connected to. The browser keeps them, the app can
  // reach them again with one tap and without the search window.
  useEffect(() => {
    let alive = true;
    void listSavedDevices().then((list) => {
      if (alive) setSaved(list);
    });
    return () => {
      alive = false;
    };
  }, [obd.status]);

  const v = obd.values;
  const live = obd.status === 'live';
  const get = (key: string) => (v[key] ?? null);

  const rpm = get('rpm');
  const speed = get('speed');

  const fuelRate = useMemo(() => {
    if (v.fuelRate != null) return v.fuelRate;
    if (v.maf != null) return (v.maf / 14.7 / 0.745) * 3.6;
    if (v.map != null && v.rpm != null) return mapFuelRate(v.map, v.rpm, v.iat ?? null);
    return null;
  }, [v]);

  const economy = fuelRate != null && speed != null && speed > 5 && fuelRate > 0.3 ? speed / fuelRate : null;

  const chartPids = chartKeys
    .map((key) => PID_BY_KEY.get(key))
    .filter((def): def is PidDef => Boolean(def));

  const chartChoices = CHART_KEYS.map((key) => PID_BY_KEY.get(key)).filter((def): def is PidDef =>
    Boolean(def && obd.supported.some((p) => p.key === def.key)),
  );

  const toggleChart = (key: string) => {
    setChartKeys((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      const next = [...prev, key];
      return next.slice(-4);
    });
  };

  const statusText =
    obd.status === 'live'
      ? obd.isDemo
        ? 'Demo drive'
        : 'Live'
      : obd.status === 'connecting'
        ? 'Connecting'
        : obd.status === 'error'
          ? 'Error'
          : 'Offline';

  const codesSupported = obd.canReadCodes;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden>
            <svg viewBox="0 0 32 32" width="26" height="26">
              <circle cx="16" cy="16" r="13" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="3" />
              <path d="M 6 23 A 13 13 0 1 1 26 23" fill="none" stroke="var(--cyan)" strokeWidth="3" strokeLinecap="round" />
              <circle cx="16" cy="16" r="2.4" fill="var(--cyan)" />
            </svg>
          </span>
          <div className="brand-text">
            <b>AMAZE OBD</b>
            <small>2013 · 1.2 i-VTEC · ECU live</small>
          </div>
        </div>

        <div className="topbar-right">
          <span className={`pill ${obd.status}`}>
            <i />
            {statusText}
          </span>
          {live ? (
            <button className="btn small" onClick={obd.disconnect}>
              Disconnect
            </button>
          ) : (
            <button className="btn small primary" onClick={() => void obd.connect(false)} disabled={obd.status === 'connecting'}>
              Connect
            </button>
          )}
        </div>
      </header>

      {!live && (
        <section className="landing">
          <div className="panel landing-card">
            <p className="kicker">Honda Amaze · 2013</p>
            <h1>Live ECU dashboard</h1>
            <p className="lede">
              Read the engine computer over your Bluetooth OBD2 adapter. See RPM, speed, temperatures, load, fuel
              trims and more on dials and live graphs.
            </p>

            <div className="landing-actions">
              <button className="btn primary large" onClick={() => void obd.connect(false)} disabled={obd.status === 'connecting'}>
                {obd.status === 'connecting' ? 'Connecting…' : 'Connect Bluetooth adapter'}
              </button>
              <button className="btn large" onClick={() => void obd.connect(true)}>
                Demo mode
              </button>
            </div>

            {saved.length > 0 && (
              <div className="saved">
                <p className="saved-title">Saved adapters — tap to link again</p>
                <div className="saved-list">
                  {saved.map((item) => (
                    <button
                      key={item.id}
                      className="btn saved-btn"
                      onClick={() => void obd.connect(false, item.device)}
                      disabled={obd.status === 'connecting'}
                    >
                      <span className="saved-dot" aria-hidden />
                      {item.name}
                    </button>
                  ))}
                </div>
                <p className="saved-note">
                  {savedListAvailable()
                    ? 'The browser keeps this list. An adapter appears here after you choose it once in this app.'
                    : 'This browser cannot keep a saved list. The adapter stays here until you close the page.'}
                </p>
              </div>
            )}

            {saved.length === 0 && bluetoothAvailable() && !savedListAvailable() && (
              <p className="saved-note">
                This browser cannot keep a saved adapter. After you connect once, the adapter shows here until you close
                the page.
              </p>
            )}

            <button
              className="btn small all-devices"
              onClick={() => void obd.connect(false, null, true)}
              disabled={obd.status === 'connecting'}
            >
              Adapter not in the list? Show all Bluetooth devices
            </button>

            {obd.status === 'connecting' && <p className="hint">Pick your adapter in the browser window. It is usually named OBDII, ELM327 or Vgate.</p>}
            {obd.error && <p className="alert">{obd.error}</p>}

            <ul className="steps">
              <li>Plug the adapter into the OBD2 port under the dashboard.</li>
              <li>Switch the ignition on. Start the engine for live sensor data.</li>
              <li>Pair the adapter in your phone settings if the browser cannot see it.</li>
              <li>Press connect and choose the adapter. The app saves it, so the next time you can tap its name.</li>
            </ul>

            <details className="help">
              <summary>Which adapter works?</summary>
              <p>
                This app uses the browser Bluetooth LE (BLE) API. It needs an adapter with Bluetooth 4.0 or later, such
                as a Vgate iCar Pro BLE, OBDLink CX or a BLE ELM327 clone. Old “Bluetooth 2.0” ELM327 adapters use
                Classic Bluetooth and cannot connect from a browser. Use Chrome or Edge on Android or on a computer.
                iPhone, iPad, Firefox and Safari do not support this API.
              </p>
            </details>

            {!bluetoothAvailable() && (
              <p className="alert">
                This browser has no Bluetooth access. Open the app in Chrome on Android, or in Chrome or Edge on a
                computer. Demo mode still works.
              </p>
            )}
          </div>
        </section>
      )}

      {live && (
        <main className="dash">
          <section className="panel hero">
            <div className="hero-dial">
              <Dial major value={rpm} min={0} max={7200} label="Engine speed" unit="rpm" size={300} accent="var(--cyan)" />
            </div>
            <div className="hero-dial">
              <Dial major value={speed} min={0} max={180} label="Vehicle speed" unit="km/h" size={300} accent="var(--lime)" />
            </div>
            <div className="mini-grid">
              <Dial size={150} value={get('coolant')} min={-20} max={120} label="Coolant" unit="°C" accent="var(--cyan)" />
              <Dial size={150} value={get('throttle')} min={0} max={100} label="Throttle" unit="%" accent="var(--amber)" />
              <Dial size={150} value={get('load')} min={0} max={100} label="Engine load" unit="%" accent="var(--violet)" />
              <Dial size={150} value={get('volts')} min={8} max={16} decimals={1} label="Battery" unit="V" accent="var(--lime)" />
            </div>
          </section>

          <section className="split">
            <div className="panel">
              <LineChart pids={chartPids} history={obd.history} tick={obd.tick} />
              <div className="chips">
                {chartChoices.map((def) => (
                  <button
                    key={def.key}
                    className={`chip${chartKeys.includes(def.key) ? ' chip-on' : ''}`}
                    onClick={() => toggleChart(def.key)}
                  >
                    {def.short}
                  </button>
                ))}
              </div>
            </div>

            <div className="panel trip">
              <h3>Trip</h3>
              <dl>
                <div>
                  <dt>Fuel rate</dt>
                  <dd>{fmt(fuelRate, 1, 'L/h')}</dd>
                </div>
                <div>
                  <dt>Economy</dt>
                  <dd>{fmt(economy, 1, 'km/L')}</dd>
                </div>
                <div>
                  <dt>Fuel level</dt>
                  <dd>{fmt(get('fuelLevel'), 0, '%')}</dd>
                </div>
                <div>
                  <dt>Distance since codes cleared</dt>
                  <dd>{fmt(get('clearDistance'), 0, 'km')}</dd>
                </div>
                <div>
                  <dt>Run time</dt>
                  <dd>{clock(get('runTime'))}</dd>
                </div>
                <div>
                  <dt>Intake air</dt>
                  <dd>{fmt(get('iat'), 0, '°C')}</dd>
                </div>
              </dl>
              <p className="muted tiny">Fuel rate is calculated from air flow. Treat it as an estimate.</p>
            </div>
          </section>

          <section className="panel">
            <div className="section-head">
              <h2>All sensors</h2>
              <span className="muted tiny">
                {obd.supported.length} supported by the ECU
                {obd.info?.protocol ? ` · ${obd.info.protocol}` : ''}
              </span>
            </div>
            <div className="tiles">
              {obd.supported.map((def) => (
                <Tile key={def.key} def={def} value={v[def.key]} />
              ))}
            </div>
          </section>

          <section className="split">
            <div className="panel">
              <div className="section-head">
                <h2>Fault codes</h2>
                <div className="row">
                  <button className="btn small" onClick={() => void obd.readCodes()} disabled={!codesSupported || obd.reading}>
                    {obd.reading ? 'Reading…' : 'Read codes'}
                  </button>
                  <button
                    className="btn small ghost-danger"
                    onClick={() => {
                      if (window.confirm('Clear all fault codes? Do this only after you fixed the problem.')) void obd.clearCodes();
                    }}
                    disabled={!codesSupported || obd.reading}
                  >
                    Clear
                  </button>
                </div>
              </div>

              {!codesSupported && <p className="muted">Reading fault codes needs a real adapter. Demo mode has none.</p>}
              {codesSupported && obd.codes === null && <p className="muted">No scan yet. Press “Read codes”.</p>}
              {obd.codes && obd.codes.length === 0 && <p className="good">No fault codes stored.</p>}
              {obd.codes && obd.codes.length > 0 && (
                <ul className="codes">
                  {obd.codes.map((code) => (
                    <li key={code}>{code}</li>
                  ))}
                </ul>
              )}
              <p className="muted tiny">Do not clear codes to hide a fault. The engine light returns if the fault is still there.</p>
            </div>

            <div className="panel">
              <div className="section-head">
                <h2>Adapter</h2>
                <span className={`pill ${obd.status}`}>
                  <i />
                  {statusText}
                </span>
              </div>
              <dl className="meta">
                <div>
                  <dt>Device</dt>
                  <dd>{obd.info?.name ?? '--'}</dd>
                </div>
                <div>
                  <dt>Protocol</dt>
                  <dd>{obd.info?.protocol ?? '--'}</dd>
                </div>
                <div>
                  <dt>Sensors</dt>
                  <dd>{obd.supported.length}</dd>
                </div>
              </dl>
              <details className="help">
                <summary>Adapter log</summary>
                <div className="log">
                  {obd.log.length === 0 && <p className="muted">No messages yet.</p>}
                  {obd.log.map((entry) => (
                    <p key={entry.id} className={`log-${entry.dir}`}>
                      <span>{new Date(entry.t).toLocaleTimeString('en-US', { hour12: false })}</span>
                      {entry.text}
                    </p>
                  ))}
                </div>
              </details>
            </div>
          </section>

          <footer className="foot">
            Built for {obd.info?.name ? 'this adapter' : 'an OBD2 adapter'} · Web Bluetooth needs Chrome or Edge
          </footer>
        </main>
      )}
    </div>
  );
}
