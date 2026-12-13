/**
 * Demo drive: a smooth simulated 1.2 i-VTEC so the dashboard can be tried
 * without an adapter in the car.
 */

export const SIM_SUPPORTED = [
  0x04, 0x05, 0x06, 0x07, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x14, 0x1f, 0x21,
  0x2f, 0x31, 0x33, 0x42, 0x43, 0x45, 0x46, 0x47, 0x49, 0x4a, 0x5c, 0x5e,
];

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function createSim() {
  const started = performance.now();
  let fuel = 64;

  const state = () => {
    const t = (performance.now() - started) / 1000;
    const target = clamp(38 + 26 * Math.sin(t / 17) + 9 * Math.sin(t / 5.1), 0, 110);
    const speed = clamp(target + 1.6 * Math.sin(t * 1.7), 0, 110);
    const gear = speed < 18 ? 0 : speed < 34 ? 1 : speed < 50 ? 2 : speed < 68 ? 3 : 4;
    const ratios = [118, 76, 54, 40, 32];
    const rpm = speed < 1 ? 790 + 20 * Math.sin(t * 3) : clamp(speed * ratios[gear] + 40 * Math.sin(t * 2.3), 780, 6900);
    const throttle = clamp(9 + (target - speed) * 1.8 + 6 * Math.sin(t / 2.7) + rpm * 0.004, 2, 92);
    const load = clamp(12 + throttle * 0.78 + 4 * Math.sin(t / 9), 8, 96);
    const map = clamp(26 + load * 0.62, 20, 100);
    const iat = 33 + 3 * Math.sin(t / 13);
    const density = (map * 1000) / (287.05 * (iat + 273.15));
    const maf = clamp(density * 0.0012 * (rpm / 120) * 0.95 * 1000, 1, 80);
    const coolant = clamp(26 + Math.min(64, t * 0.55) + 1.2 * Math.sin(t / 11), 20, 96);
    const fuelRate = (maf / 14.7 / 0.745) * 3.6;
    fuel = Math.max(6, fuel - fuelRate / 3600 / 35 * 100);

    return {
      speed, rpm, throttle, load, map, maf, coolant, iat, fuelRate, t,
      pedal: clamp(throttle * 0.95, 0, 100),
      timing: 7 + rpm / 620 + 2 * Math.sin(t / 3),
      stft: 1.6 * Math.sin(t / 1.4) + 0.9 * Math.sin(t / 0.37),
      ltft: 2.4 + 1.1 * Math.sin(t / 40),
      o2: 0.45 + 0.38 * Math.sin(t * 7.3),
      volts: 14.1 + 0.09 * Math.sin(t / 7),
      catTemp: 320 + load * 3.4 + 12 * Math.sin(t / 15),
      runTime: t,
      milDistance: 0,
      clearDistance: 214,
      warmups: 41,
      baro: 101,
      fuelLevel: fuel,
      absLoad: load * 0.92,
      lambda: 1 + 0.012 * Math.sin(t / 2.2),
      relThrottle: throttle * 0.96,
      throttleB: throttle * 0.9,
      pedalD: throttle * 0.93,
      pedalE: throttle * 0.9,
      oilTemp: clamp(30 + Math.min(62, t * 0.5) + 1.5 * Math.sin(t / 9), 20, 104),
      catTemp1: 320 + load * 3.4,
      fuelPressure: 380,
      railPressure: 4200,
      railGauge: 420,
      ambient: 31,
      fuelType: 1,
    } as Record<string, number>;
  };

  return {
    sample(pid: number): number | null {
      const s = state();
      const table: Record<number, number> = {
        0x04: s.load,
        0x05: s.coolant,
        0x06: s.stft,
        0x07: s.ltft,
        0x0b: s.map,
        0x0c: s.rpm,
        0x0d: s.speed,
        0x0e: s.timing,
        0x0f: s.iat,
        0x10: s.maf,
        0x11: s.throttle,
        0x14: s.o2,
        0x1f: s.runTime,
        0x21: s.milDistance,
        0x2f: s.fuelLevel,
        0x31: s.clearDistance,
        0x33: s.baro,
        0x3c: s.catTemp1,
        0x42: s.volts,
        0x43: s.absLoad,
        0x45: s.relThrottle,
        0x46: s.ambient,
        0x47: s.throttleB,
        0x49: s.pedalD,
        0x4a: s.pedalE,
        0x5c: s.oilTemp,
        0x5e: s.fuelRate,
      };
      return table[pid] ?? null;
    },
  };
}
