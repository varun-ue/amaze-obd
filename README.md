# Amaze OBD2

A small web app that reads live data from a Bluetooth OBD2 adapter and shows it on dials and a graph.
Built for a 2013 Honda Amaze (ISO 15765-4 CAN, 11-bit, 500 kbit/s).

Live site: https://amaze-obd-rammkp.freebuff.site

## Run it on your computer

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the address that the command prints, usually http://localhost:5173.

To make a production build:

```bash
npm run build     # writes the site to dist/
npm run preview   # serves dist/ locally
```

## How to use it in the car

1. Plug the adapter into the OBD2 port.
2. Turn the ignition on.
3. Open the site in Chrome on Android.
4. Tap **Connect Bluetooth adapter** and pick your adapter in the list.
5. If your adapter is not in the list, tap **Show all Bluetooth devices**.

Use **Demo mode** to see the screens without an adapter.

## Where the code is

| File | What it does |
| --- | --- |
| `src/App.tsx` | Screens, layout, saved adapters, connection buttons |
| `src/useObd.ts` | React hook: connection state, polling loop, DTC actions |
| `src/obd/elm.ts` | Bluetooth link and ELM327 command layer |
| `src/obd/pids.ts` | PID table (name, unit, range, decoder) |
| `src/obd/sim.ts` | Fake data for demo mode |
| `src/components/Dial.tsx` | SVG dial gauge |
| `src/components/LineChart.tsx` | SVG line graph |
| `src/components/Tile.tsx` | Small value card |
| `src/styles.css` | All styles and theme colours |
| `worker/index.js` | Worker that serves the built files |
| `sites.manifest.json` | Hosting manifest |

## Add or change a reading

1. Open `src/obd/pids.ts`.
2. Add a PID (mode `01`, the hex code, a key, label, unit, min, max and count of bytes).
3. Use the key in `src/App.tsx` where the dials are listed.

## Notes and limits

- Web Bluetooth works in Chrome and Edge on Android and on desktop. It does not work in Safari, Firefox or an Android WebView.
- A Classic Bluetooth (SPP) adapter cannot work in a browser. You need a Bluetooth Low Energy (BLE) adapter, for example a Vgate iCar Pro BLE.
- A web page cannot read the phone's own list of paired devices. The app keeps the last adapter in memory and uses the browser's saved-device list when the browser supports it.
- The adapter list is filtered to known OBD2 names and services. Use **Show all Bluetooth devices** to see everything.
