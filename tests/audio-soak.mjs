import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
const duration = Number(process.env.DD_SOAK_SECONDS || 65);
assert.ok(Number.isInteger(duration) && duration >= 10 && duration <= 14400);
process.env.PORT = "4293";
const { server } = await import("../serve.mjs");
if (!server.listening) await once(server, "listening");
let b;
try {
  b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  const cd = await p.context().newCDPSession(p);
  await cd.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.addInitScript(() => {
    Object.defineProperty(navigator, "deviceMemory", { value: 2 });
    const Base = window.Audio,
      Context = window.AudioContext;
    window.players = [];
    window.meters = [];
    window.sources = 0;
    window.urls = new Set();
    const make = URL.createObjectURL.bind(URL),
      drop = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = make(blob);
      window.urls.add(url);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      window.urls.delete(url);
      drop(url);
    };
    window.Audio = class extends Base {
      constructor(src) {
        super(src);
        window.players.push(this);
      }
    };
    window.AudioContext = class extends Context {
      createBufferSource() {
        const source = super.createBufferSource();
        window.sources++;
        source.addEventListener("ended", () => window.sources--, {
          once: true,
        });
        return source;
      }
      createGain() {
        const g = super.createGain(),
          a = this.createAnalyser();
        g.connect(a);
        if (window.meters.length < 4) window.meters.push(a);
        return g;
      }
    };
  });
  p.setDefaultTimeout(7500);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto("http://127.0.0.1:4293/");
  await p.getByText("Сохранено локально").waitFor();
  await p.context().setOffline(true);
  await p.reload();
  await click("Настройки");
  assert.ok(await p.getByLabel(/Экономия памяти/).isChecked());
  await click("Музыка");
  const a = Buffer.alloc(44 + 8000 * 2 * (duration + 45));
  a.write("RIFF");
  a.writeUInt32LE(a.length - 8, 4);
  a.write("WAVEfmt ", 8);
  a.writeUInt32LE(16, 16);
  a.writeUInt16LE(1, 20);
  a.writeUInt16LE(1, 22);
  a.writeUInt32LE(8000, 24);
  a.writeUInt32LE(16000, 28);
  a.writeUInt16LE(2, 32);
  a.writeUInt16LE(16, 34);
  a.write("data", 36);
  a.writeUInt32LE(a.length - 44, 40);
  for (let i = 44; i < a.length; i += 2)
    a.writeInt16LE(400 * Math.sin(i / 9), i);
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: a });
  await p
    .locator("main")
    .getByRole("button", { name: "Музыка", exact: true })
    .click();
  await click("Саундпад");
  await click("Ночной лагерь");
  await click("Лес");
  await click("Сценарий");
  await click("Открыть бой");
  const started = Date.now();
  let last = 0,
    samples = 0;
  do {
    await click("Следующий ход");
    await click("Следующая сцена");
    if (samples % 3 === 0) {
      await click("Быстрый саундпад");
      await click("Эффекты");
      await p
        .getByRole("dialog")
        .getByRole("button", { name: "Колокол", exact: true })
        .click();
      await click("Закрыть");
    }
    await p.waitForTimeout(2400);
    const state = await p.evaluate(() => ({
      time: window.players[0].currentTime,
      count: window.players.length,
      urls: window.urls.size,
      sources: window.sources,
      active: window.meters.slice(0, 4).filter((m) => {
        const a = new Float32Array(2048);
        m.getFloatTimeDomainData(a);
        return a.some((n) => Math.abs(n) > 0.0001);
      }).length,
    }));
    assert.equal(state.count, 1);
    assert.equal(state.urls, 1);
    assert.ok(state.sources >= 4 && state.sources <= 5);
    assert.ok(state.time > last + 1);
    assert.ok(state.active >= 3);
    last = state.time;
    samples++;
  } while (Date.now() - started < duration * 1000);
  assert.deepEqual(errors, []);
  await click("Выключить все звуки");
  assert.ok(await p.evaluate(() => window.players[0].paused));
  await p.waitForFunction(() => window.sources === 0 && window.urls.size === 0);
  console.log({ seconds: last, samples, errors });
} finally {
  await b?.close();
  server.closeAllConnections();
  server.close();
}
