// Original procedural sound design. Fixed seeds make loops reproducible on all devices.
export const beds = {
  forest: "Лес",
  night: "Ночь",
  fire: "Костёр",
  cave: "Пещера",
  rain: "Дождь",
  wind: "Ветер",
  river: "Ручей",
  steps: "Шаги",
  surf: "Прибой",
  marsh: "Болото",
  shrine: "Святилище",
  mill: "Мельница",
  forge: "Кузница",
  ship: "Палуба",
  blizzard: "Метель",
  clock: "Часовая башня",
  roof: "Дождь по крыше",
  ruins: "Древние руины",
};
export const cues = {
  knock: "Стук в дверь",
  bell: "Колокол",
  thunder: "Гром",
  twig: "Хруст ветки",
  walk: "Шаги вдали",
  drop: "Капля",
  latch: "Засов",
  chains: "Цепи",
  owl: "Сова",
  coins: "Монеты",
  spell: "Чары",
  door: "Скрип двери",
  splash: "Всплеск",
  gong: "Гонг",
  horse: "Копыта",
  glass: "Звон стекла",
  horn: "Сигнальный рог",
  arrow: "Свист стрелы",
  blade: "Клинок из ножен",
  anvil: "Удар по наковальне",
  scroll: "Шелест свитка",
  rocks: "Обвал",
  lockpick: "Отмычка",
  heartbeat: "Сердцебиение",
  portal: "Портал",
  raven: "Ворон",
};
export type Tone = keyof typeof beds | keyof typeof cues;
export const rate = 22050;
export function renderTone(kind: Tone) {
  let seed = kind.split("").reduce((n, c) => n * 31 + c.charCodeAt(0), 11) | 0;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  }
  const loop = Object.hasOwnProperty.call(beds, kind);
  const seconds = loop
    ? 16
    : kind === "thunder" || kind === "bell" || kind === "gong"
      ? 6
      : ["walk", "rocks", "portal", "horn", "heartbeat"].includes(kind)
        ? 4
        : 2;
  const out = new Float32Array(seconds * rate);
  const tau = 2 * Math.PI;
  // A short tonal or filtered noise event with a continuous attack and decay.
  function event(
    at: number,
    len: number,
    amp: number,
    hz: number,
    sweep = 0,
    noise = 0,
    attack = 0.006,
  ) {
    let phase = rand() * tau,
      lp = 0;
    const base = Math.round(at * rate),
      end = Math.floor(len * rate);
    for (let i = 0; i < end; i++) {
      const j = base + i;
      if (!loop && j >= out.length) break;
      const t = i / rate,
        k = i / end;
      phase += (tau * (hz + sweep * k)) / rate;
      lp += noise * (rand() * 2 - 1 - lp);
      const sample = noise ? lp : Math.sin(phase);
      out[j % out.length] +=
        amp * sample * Math.min(1, t / attack) * Math.exp(-5 * k) * (1 - k * k);
    }
  }
  // Inharmonic overtones, with the brightest components dying first.
  function metal(t: number, h: number, gain: number) {
    event(t, 0.095, gain * 1.5, 0, 0, 0.74, 0.001);
    for (const [ratio, length, level] of [
      [1, 1.42, 0.65],
      [1.009, 1.1, 0.24],
      [1.93, 0.74, 0.42],
      [2.67, 0.5, 0.26],
      [4.12, 0.24, 0.14],
    ])
      event(t, length, gain * level, h * ratio, -5, 0, 0.002);
  }
  function creak(t: number, gain: number) {
    const f = 92 + rand() * 39;
    for (let j = 0; j < 21; j++) {
      const h = f + Math.sin(j * 0.19) * 45 + rand() * 9;
      event(t + j * 0.026, 0.13, gain, h, 32);
      event(t + j * 0.026, 0.095, gain * 0.32, h * 3, 84);
      event(t + j * 0.026, 0.07, gain * 0.7, 0, 0, 0.14);
    }
  }
  let low = 0,
    slow = 0,
    bass = 0;
  if (loop && kind !== "steps") {
    for (let i = 0; i < out.length; i++) {
      const x = rand() * 2 - 1;
      low += 0.18 * (x - low);
      slow += 0.035 * (low - slow);
      bass += 0.008 * (slow - bass);
      const t = i / out.length;
      const gust =
        0.77 + 0.14 * Math.sin(t * tau * 3) + 0.09 * Math.sin(t * tau * 7);
      switch (kind) {
        case "forge":
          out[i] =
            (0.29 * low + 0.36 * slow) * (0.7 + 0.25 * Math.sin(t * tau * 9));
          break;
        case "ship":
          out[i] =
            (0.48 * slow + 0.49 * bass + 0.066 * x) *
            (0.55 + 0.35 * Math.sin(t * tau * 5));
          break;
        case "blizzard":
          out[i] = (0.28 * low + 0.65 * slow + 0.55 * bass) * gust;
          break;
        case "clock":
          out[i] = 0.25 * bass + 0.025 * low;
          break;
        case "roof":
          out[i] = (0.55 * slow + 0.13 * low + 0.04 * x) * gust;
          break;
        case "ruins":
          out[i] =
            0.36 * bass +
            0.021 * Math.sin(t * tau * 1168) * gust +
            0.015 * Math.sin(t * tau * 1751);
          break;
        case "surf": {
          const wave = (1 - Math.cos(t * tau * 4)) / 2;
          out[i] =
            (0.18 * low + 0.51 * slow + 0.19 * x * wave) *
            (0.23 + 0.77 * wave) *
            gust;
          break;
        }
        case "marsh":
          out[i] = (0.11 * low + 0.15 * slow) * gust;
          break;
        case "shrine":
          out[i] =
            0.32 * bass +
            0.077 * gust * Math.sin(t * tau * 1760) +
            0.041 * Math.sin(t * tau * 2640);
          break;
        case "mill":
          out[i] = (0.21 * low + 0.24 * slow) * gust;
          break;
        case "forest":
          out[i] = (0.28 * low + 0.36 * slow) * gust;
          break;
        case "night":
          out[i] = (0.09 * low + 0.22 * slow) * gust;
          break;
        case "fire":
          out[i] =
            (0.52 * slow + 0.24 * bass + 0.033 * x) *
            (0.8 +
              0.15 * Math.sin(t * tau * 11) +
              0.09 * Math.sin(t * tau * 21));
          break;
        case "cave":
          out[i] = 0.67 * bass + 0.025 * Math.sin(t * tau * 923) * gust;
          break;
        case "rain":
          out[i] = (0.22 * x + 0.18 * low + 0.33 * slow) * gust;
          break;
        case "wind":
          out[i] = (0.77 * slow + 0.88 * bass) * gust;
          break;
        case "river":
          out[i] = (0.35 * low + 0.2 * slow + 0.1 * x) * gust;
          break;
      }
      // Blend the two sides of the noise bed without a periodic dip.
      if (i >= out.length - 512) {
        const k = (i - out.length + 512) / 511;
        out[i] =
          out[i] * Math.cos((k * tau) / 4) +
          out[511 - (i - out.length + 512)] * Math.sin((k * tau) / 4);
      }
    }
  }
  function drip(t: number, v: number, hz: number) {
    event(t, 0.14, v, hz, hz * 1.1);
    event(t + 0.02, 0.25, v * 0.25, hz * 1.6, 220);
    event(t, 0.08, v, 0.1, 0, 0.4);
  }
  function foot(t: number, v: number) {
    event(t, 0.18, v, 78 + rand() * 19, -35);
    event(t + 0.069 + rand() * 0.028, 0.19, v * 0.39, 131 + rand() * 18, -43);
    event(t + 0.14, 0.24, v * 0.41, 0, 0, 0.16, 0.03);
    event(t, 0.23, v * 1.6, 0, 0, 0.23);
    event(t + 0.085, 0.14, v * 0.65, 0, 0, 0.6);
    for (let i = 0; i < 12; i++)
      event(t + 0.12 * rand(), 0.023, v * 0.44, 0, 0, 0.8, 0.001);
  }
  switch (kind) {
    case "forge":
      for (const start of [0.4, 5.7, 10.8]) {
        for (const offset of [0, 0.78, 1.52, 2.1])
          metal(start + offset, 690 + rand() * 74, 0.19);
        event(start + 3.1, 1.8, 0.4, 0, 0, 0.49, 0.21);
      }
      break;
    case "ship":
      for (let j = 0; j < 7; j++) {
        creak(2.2 * j + rand(), 0.14);
        event(2.2 * j, 2.5, 0.29, 0, 0, 0.29, 0.26);
      }
      for (const t of [3.7, 3.98, 9.3, 14]) event(t, 0.31, 0.2, 171, -54);
      break;
    case "blizzard":
      for (let j = 0; j < 12; j++) {
        const t = rand() * 16,
          h = 264 + rand() * 196;
        event(t, 4, 0.109, h, rand() * 220 - 120, 0, 0.73);
        event(t, 3, 0.18, 0, 0, 0.29, 0.34);
      }
      break;
    case "clock":
      for (let i = 0; i < 32; i++) {
        const h = i % 2 ? 560 : 760;
        event(i * 0.5, 0.091, 0.27, h, -45, 0, 0.001);
        event(i * 0.5, 0.047, 0.39, 0, 0, 0.49, 0.001);
        event(i * 0.5 + 0.024, 0.21, 0.08, h * 0.49);
        if (i % 4 === 0) event(i * 0.5, 0.55, 0.18, 82, -23);
      }
      break;
    case "roof":
      for (let i = 0; i < 660; i++) {
        const t = rand() * 16,
          v = 0.04 + 0.18 * rand() ** 3;
        event(t, 0.061, v, 143 + rand() * 390, -80, 0, 0.002);
        event(t, 0.044, v * 1.6, 0, 0, 0.48, 0.001);
      }
      break;
    case "ruins":
      for (let i = 0; i < 9; i++) {
        const h = [146, 219, 292, 329][i % 4],
          t = rand() * 16;
        event(t, 6, 0.067, h, 1, 0, 1.37);
        event(t + 0.15, 5, 0.048, h + 2, -3, 0, 0.94);
      }
      for (const t of [1, 6.1, 12.6])
        for (let i = 0; i < 8; i++)
          event(t + rand() * 0.6, 0.34, 0.18, 0, 0, 0.14);
      break;
    case "anvil":
      metal(0.036, 710, 0.77);
      event(0.04, 0.31, 0.51, 126, -42);
      break;
    case "blade":
      for (let j = 0; j < 19; j++)
        event(j * 0.018, 0.14, 0.4, 0, 0, 0.55, 0.012);
      metal(0.33, 1169, 0.47);
      event(0.19, 0.62, 0.17, 989, 790);
      break;
    case "horn":
      for (const [t, h, len] of [
        [0.02, 147, 1.15],
        [0.89, 196, 3.1],
      ]) {
        for (let i = 1; i <= 9; i++)
          event(t, len, 0.64 / i, h * i, i * 6, 0, 0.19);
        event(t + 0.26, len, 0.12, 2 * h, -4, 0, 0.32);
      }
      break;
    case "arrow":
      event(0.01, 0.21, 0.36, 148, -83);
      event(0.09, 0.66, 0.48, 0, 0, 0.65, 0.085);
      event(0.08, 0.55, 0.31, 1820, -1380, 0, 0.094);
      event(0.49, 0.29, 0.71, 142, -75);
      event(0.49, 0.14, 0.75, 0, 0, 0.39);
      break;
    case "scroll":
      for (const t of [0.08, 0.32, 0.71, 1.19])
        for (let i = 0; i < 29; i++)
          event(
            t + rand() * 0.18,
            0.092,
            0.13 + rand() * 0.1,
            0,
            0,
            0.8,
            0.003,
          );
      break;
    case "rocks":
      for (let i = 0; i < 105; i++) {
        const t = rand() ** 1.5 * 2.7;
        event(t, 0.92, 0.59, 0, 0, 0.075);
        event(t, 0.28, 0.21, 61 + rand() * 124, -47);
        event(t + 0.064, 0.11, 0.44, 0, 0, 0.51);
      }
      break;
    case "lockpick":
      for (const t of [0.02, 0.18, 0.27, 0.68, 0.78, 1.11]) {
        event(t, 0.074, 0.34, 1260, -319, 0, 0.001);
        event(t, 0.07, 0.45, 0, 0, 0.56);
      }
      event(1.37, 0.21, 0.65, 163, -48);
      event(1.39, 0.12, 0.6, 0, 0, 0.43);
      break;
    case "heartbeat":
      for (let j = 0; j < 5; j++) {
        const t = j * 0.77;
        event(t, 0.35, 0.69, 74, -37, 0, 0.022);
        event(t + 0.19, 0.29, 0.42, 92, -42, 0, 0.025);
        event(t, 0.22, 0.35, 0, 0, 0.1, 0.02);
      }
      break;
    case "portal":
      for (const h of [98, 147, 196, 294, 392, 588]) {
        event(0.02, 3.1, 0.39, h, h * 2, 0, 0.87);
        event(1.34, 2.6, 0.25, h * 1.5, -h * 0.5, 0, 0.12);
      }
      event(1.29, 1.8, 0.85, 0, 0, 0.23, 0.09);
      break;
    case "raven":
      for (const t of [0, 0.86])
        for (let i = 0; i < 31; i++) {
          const h = 403 + Math.sin(i * 0.14) * 67 + rand() * 29;
          for (let j = 1; j <= 5; j++)
            event(t + i * 0.016, 0.078, 0.31 / j, h * j, -58 * j);
          event(t + i * 0.016, 0.083, 0.32, 0, 0, 0.36);
        }
      break;
    case "surf":
      for (let i = 0; i < 190; i++) {
        const t = rand() * 16;
        event(t, 0.2, 0.3 * Math.sin((t * Math.PI) / 4) ** 2, 0, 0, 0.4, 0.024);
      }
      break;
    case "marsh":
      for (let i = 0; i < 13; i++) {
        const t = rand() * 16,
          h = 109 + rand() * 74;
        for (let j = 0; j < 9; j++) {
          event(t + j * 0.029, 0.085, 0.12, h, h * 0.4);
          event(t + j * 0.029, 0.08, 0.066, h * 2, h);
        }
      }
      for (let i = 0; i < 80; i++)
        event(rand() * 16, 0.09, 0.055, 3450, 350, 0, 0.015);
      break;
    case "shrine":
      for (const t of [0.5, 6.2, 12.9])
        for (const h of [330, 495, 664, 983])
          event(t + rand() * 0.04, 3.8, 0.12, h);
      break;
    case "mill":
      for (let i = 0; i < 16; i++) {
        event(i, 0.65, 0.36, 72, -18);
        event(i + 0.05, 0.35, 0.64, 0, 0, 0.19);
        event(i + 0.37, 0.5, 0.13, 307, -97, 0, 0.09);
        event(i + 0.58, 0.18, 0.23, 133, 45);
      }
      break;
    case "latch":
      for (const t of [0.02, 0.38, 0.54]) {
        event(t, 0.16, 0.63, 113, -32);
        event(t, 0.36, 0.19, 837, 30);
        event(t, 0.12, 0.8, 0, 0, 0.43);
      }
      for (let i = 0; i < 22; i++)
        event(0.08 + i * 0.013, 0.042, 0.32, 0, 0, 0.59);
      break;
    case "chains":
      for (let i = 0; i < 27; i++) {
        const t = rand() * 1.47;
        for (const h of [652, 1309, 1907])
          event(t, 0.26, 0.17, h + rand() * 85);
        event(t, 0.092, 0.33, 0, 0, 0.7);
      }
      break;
    case "owl":
      for (const [t, h, len] of [
        [0.02, 354, 0.43],
        [0.38, 398, 0.28],
        [0.72, 367, 1.22],
      ]) {
        event(t, len, 0.68, h, -85, 0, 0.12);
        event(t, len, 0.14, 2 * h, -170, 0, 0.11);
      }
      break;
    case "coins":
      for (let i = 0; i < 11; i++) {
        const t = rand() * 0.87,
          h = 1160 + rand() * 950;
        for (let j = 0; j < 4; j++) {
          event(t + 0.09 * j, 0.23, 0.17 / (j + 1), h);
          event(t + 0.09 * j, 0.12, 0.13 / (j + 1), h * 2.23);
        }
      }
      break;
    case "spell":
      for (let i = 0; i < 13; i++) {
        const h = 220 * 2 ** (i / 4);
        event(i * 0.076, 1, 0.21, h, 53, 0, 0.05);
        event(i * 0.076, 1, 0.14, h * 1.5, -25, 0, 0.045);
      }
      break;
    case "door":
      for (let i = 0; i < 48; i++) {
        const h = 188 + 61 * Math.sin(i / 9) + rand() * 12;
        for (let n = 1; n < 5; n++)
          event(i * 0.033, 0.135, 0.29 / n, h * n, 38 * n, 0, 0.012);
      }
      event(1.58, 0.35, 0.74, 76, -27);
      event(1.6, 0.2, 0.64, 0, 0, 0.22);
      break;
    case "splash":
      event(0.02, 1.34, 0.94, 0, 0, 0.35, 0.092);
      event(0.05, 0.81, 0.47, 95, -64);
      for (let i = 0; i < 96; i++)
        drip(rand() ** 2 * 1.4, 0.11, 300 + rand() * 1020);
      break;
    case "gong":
      for (const f of [73, 110, 146, 153, 219, 334, 481, 762, 1084])
        event(0, 6, 0.29, f, -f * 0.034, 0, 0.024);
      event(0.01, 0.29, 0.86, 0, 0, 0.16);
      break;
    case "horse":
      for (const t of [
        0, 0.14, 0.26, 0.57, 0.72, 0.84, 1.15, 1.29, 1.41, 1.72,
      ]) {
        event(t, 0.2, 0.48, 108, -41);
        event(t, 0.095, 0.35, 328, -28);
        event(t, 0.13, 0.61, 0, 0, 0.32);
      }
      break;
    case "glass":
      for (const h of [1320, 2080, 2900, 4560]) event(0.01, 1.84, 0.25, h);
      for (let i = 0; i < 17; i++)
        event(0.07 + rand() * 0.73, 0.28, 0.1, 950 + rand() * 3350);
      break;
    case "forest":
      for (let j = 0; j < 22; j++)
        event(rand() * 16, 0.45 + rand() * 1.1, 0.14, 0, 0, 0.33, 0.13);
      for (let i = 0; i < 7; i++) {
        const t = rand() * 16,
          h = 1750 + rand() * 1250;
        for (let j = 0; j < 3; j++)
          event(
            t + j * (0.13 + rand() * 0.055),
            0.22,
            0.04 + rand() * 0.05,
            h + j * 145,
            j === 2 ? -1250 : 980,
            0,
            0.034,
          );
      }
      break;
    case "night":
      for (let i = 0; i < 25; i++)
        for (let j = 0; j < 4; j++)
          event(
            i * 0.64 + 0.18 * Math.sin(i * 1.5) + 0.2 + j * 0.053,
            0.065,
            0.029 + rand() * 0.014,
            3530 + rand() * 40,
            64,
            0,
            0.013,
          );
      for (const t of [3, 3.54, 10.6])
        event(t, 0.68, 0.094, 462, -78, 0, 0.109);
      break;
    case "fire":
      for (let i = 0; i < 225; i++) {
        const a = rand() ** 3;
        if (a > 0.72) {
          const t = rand() * 16;
          event(t, 0.1, 0.16, 180 + rand() * 60, -84);
          event(t + 0.006, 0.12, 0.43, 0, 0, 0.3, 0.001);
        }
        event(
          rand() * 16,
          0.014 + rand() * 0.12,
          0.07 + 0.64 * a,
          0,
          0,
          0.28 + 0.7 * rand(),
          0.0005,
        );
      }
      break;
    case "cave":
      for (const t of [0.4, 3.8, 4.2, 9.3, 14]) {
        const h = 560 + rand() * 490;
        for (let i = 0; i < 9; i++)
          drip(
            t + i * 0.117 + rand() * 0.027,
            0.18 * 0.62 ** i,
            h + rand() * 15,
          );
      }
      break;
    case "rain":
      for (let i = 0; i < 790; i++)
        event(rand() * 16, 0.036, 0.2 * rand(), 0, 0, 0.79, 0.001);
      break;
    case "wind":
      for (let i = 0; i < 6; i++)
        event(rand() * 16, 5, 0.06, 251 + rand() * 83, 71, 0, 0.86);
      break;
    case "river":
      for (let i = 0; i < 380; i++)
        drip(rand() * 16, 0.015 + 0.046 * rand(), 270 + rand() * 1050);
      break;
    case "walk":
    case "steps":
      for (let i = 0; i < (loop ? 28 : 6); i++)
        foot(
          (i * 16) / 28 + 0.024 * rand(),
          (i % 2 ? 0.24 : 0.31) * (loop ? 1 : 1 - i * 0.11),
        );
      break;
    case "knock":
      for (const t of [0.03, 0.28, 0.69]) {
        event(t, 0.21, 0.56, 127, -18);
        event(t, 0.117, 0.31, 236);
        event(t, 0.11, 0.68, 0, 0, 0.66, 0.001);
      }
      break;
    case "bell":
      for (const [h, a] of [
        [196, 0.36],
        [392, 0.24],
        [393, 0.14],
        [587, 0.13],
        [956, 0.1],
        [1321, 0.06],
        [1912, 0.045],
      ])
        event(0, 6, a, h);
      break;
    case "thunder":
      for (let i = 0; i < 43; i++)
        event(
          rand() ** 2 * 3.1,
          1.3 + rand() * 2,
          0.84,
          0,
          0,
          0.012 + rand() * 0.024,
          0.09,
        );
      event(0.04, 0.64, 1.25, 0, 0, 0.17);
      for (const t of [0.09, 0.2, 0.39, 0.61, 1.5, 2.4])
        event(t, 3.4, 0.34 / (1 + t), 42 + rand() * 21, -19, 0, 0.085);
      break;
    case "twig":
      for (let i = 0; i < 14; i++)
        event(rand() * 0.24, 0.12, 0.58, 0, 0, 0.5, 0.001);
      break;
    case "drop":
      drip(0.04, 0.5, 750);
      break;
  }
  if (!loop) for (let i = 0; i < 220; i++) out[out.length - 1 - i] *= i / 220;
  let peak = 0,
    power = 0;
  for (const x of out) {
    peak = Math.max(peak, Math.abs(x));
    power += x * x;
  }
  // Keep rain and the river behind spoken narration, and leave peak headroom.
  const rms = Math.sqrt(power / out.length);
  const gain = Math.min(
    loop ? 0.069 / Math.max(0.001, rms) : 1.65,
    0.85 / Math.max(0.001, peak),
  );
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}
