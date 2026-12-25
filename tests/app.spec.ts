import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
let host: import("node:http").Server;
test.beforeAll(async () => {
  process.env.PORT = "4217";
  host = (await import("../serve.mjs")).server;
  if (!host.listening) await new Promise((r) => host.once("listening", r));
});
test.afterAll(async () => {
  host.closeAllConnections();
  await new Promise((r) => host.close(r));
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const click = (p: Page, name: string) => button(p, name).click();
const promptNext = (p: Page, name: string) =>
  p.once("dialog", (d) => d.accept(name));
const saved = (p: Page) =>
  expect(p.getByText("Сохранено локально")).toBeVisible();
test.beforeEach(async ({ page: p }) => {
  await p.goto("/");
  // Each fresh browser context populates the entire offline cache once.
  await expect(p.getByText("Сохранено локально")).toBeVisible({
    timeout: 12000,
  });
});
test("campaign, tree, editing and resume", async ({ page: p }) => {
  await click(p, "Кампании");
  promptNext(p, "Пески");
  await click(p, "Новая кампания");
  for (const [kind, name] of [
    ["Арка", "Путь"],
    ["Глава", "Город"],
    ["Сессия", "Пролог"],
    ["Сцена", "Ночь"],
  ]) {
    if (kind !== "Арка") await click(p, "Структура сценария");
    promptNext(p, name);
    await click(p, kind);
    if (kind === "Сессия")
      await p.getByLabel("Название", { exact: true }).fill("Пролог II");
  }
  await p.getByLabel("Для зачитывания").fill("Луна");
  await click(p, "Проведение");
  await saved(p);
  await p.reload();
  await expect(p.getByText("Луна")).toBeVisible();
  await expect(p.locator(".session option:checked")).toContainText("Пролог II");
});
test("quick note, initiative, HP and offline restart", async ({
  page: p,
  context,
}) => {
  await click(p, "Открыть бой");
  await click(p, "Урон Кай Жэнь");
  await click(p, "Следующий ход");
  await click(p, "Быстрая заметка");
  await p.locator("textarea").fill("Тайный ход");
  await click(p, "Готово");
  await saved(p);
  await context.setOffline(true);
  await p.reload();
  await expect(p.locator(".current")).toContainText("Мэй Лин");
  await expect(p.locator("aside")).toContainText("31 / 32");
  await click(p, "Журнал");
  await expect(p.getByText("Тайный ход")).toBeVisible();
});
function wav() {
  const a = Buffer.alloc(44 + 160000);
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
    a.writeInt16LE(500 * Math.sin(i / 9), i);
  return a;
}
test("local audio, navigation, full backup and restore", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const Base = window.Audio;
    window.Audio = class extends Base {
      constructor(src?: string) {
        super(src);
        Object.assign(window, { voice: this });
      }
    } as typeof Audio;
  });
  await p.reload();
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav() });
  await p
    .locator("main")
    .getByRole("button", { name: "Музыка", exact: true })
    .click();
  const time = () =>
    p.evaluate(() => Reflect.get(window, "voice")?.currentTime || 0);
  await expect.poll(time).toBeGreaterThan(0.1);
  const t = await time();
  await click(p, "Сценарий");
  await expect.poll(time).toBeGreaterThan(t + 0.2);
  await click(p, "Кампании");
  const download = p.waitForEvent("download");
  await click(p, "Экспорт кампании");
  const path = await (await download).path();
  promptNext(p, "");
  await p.locator("input[type=file]").setInputFiles(path);
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
  await click(p, "Музыка");
  await expect(p.locator("main")).toContainText("test.wav");
});
test("quota failure and retry", async ({ page: p }) => {
  await p.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = original;
      throw new DOMException("QuotaExceededError", "QuotaExceededError");
    };
  });
  await click(p, "Открыть бой");
  await click(p, "Урон Кай Жэнь");
  await expect(p.locator(".alert")).toContainText("Недостаточно места");
  await click(p, "Повторить");
  await saved(p);
  await p.reload();
  await expect(p.locator("aside")).toContainText("31 / 32");
});
test("viewports and CPU x4", async ({ page: p }, info) => {
  const client = await p.context().newCDPSession(p);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await client.send("Performance.enable");
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [800, 1280],
    [360, 740],
  ]) {
    await p.setViewportSize({ width, height });
    await p.reload();
    await expect(p.locator("h1")).toBeVisible();
    await p.screenshot({ path: info.outputPath(width + ".png") });
    expect(
      await p.evaluate(() =>
        ["body", "header", "footer", "main"].every((s) => {
          const el = document.querySelector(s)!;
          return el.scrollWidth <= el.clientWidth + 1;
        }),
      ),
    ).toBeTruthy();
    console.log(
      width,
      await p.evaluate(() => performance.now()),
      (await client.send("Performance.getMetrics")).metrics.filter((m) =>
        ["JSHeapUsedSize", "TaskDuration"].includes(m.name),
      ),
    );
  }
});
test("waiting worker activates only on confirmation", async ({ page: p }) => {
  const sw = readFileSync("dist/sw.js", "utf8");
  let version = 1;
  // Serve the replacement from the same origin through a dedicated test server.
  const proxy = createServer(async (req, res) => {
    if (req.url === "/sw.js") {
      res.setHeader("Content-Type", "text/javascript");
      res.end(sw.replace("dd-", "dd-test" + version + "-"));
      return;
    }
    const r = await fetch("http://127.0.0.1:4217" + req.url);
    res.setHeader("Content-Type", r.headers.get("content-type")!);
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>((r) => proxy.listen(4174, "127.0.0.1", r));
  try {
    await p.goto("http://127.0.0.1:4174");
    await saved(p);
    await p.reload();
    await saved(p);
    await click(p, "Открыть бой");
    await click(p, "Урон Кай Жэнь");
    await saved(p);
    version++;
    await p.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update();
    });
    await expect(button(p, "Обновление готово")).toBeVisible();
    expect(
      await p.evaluate(
        async () => !!(await navigator.serviceWorker.ready).waiting,
      ),
    ).toBe(true);
    promptNext(p, "");
    await Promise.all([p.waitForEvent("load"), click(p, "Обновление готово")]);
    await expect(p.locator("aside")).toContainText("31 / 32");
  } finally {
    proxy.closeAllConnections();
    proxy.close();
  }
});
test("Markdown safety, NPC rename and backlinks", async ({ page: p }) => {
  await click(p, "Энциклопедия");
  await p.locator("input[type=file]").setInputFiles({
    name: "Новая.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "**Текст** <script>alert(1)</script><img src=x onerror=alert(2)>",
    ),
  });
  await p.getByText("Новая", { exact: true }).click();
  await expect(p.locator(".prose strong")).toHaveText("Текст");
  await expect(p.locator(".prose img,.prose script")).toHaveCount(0);
  await click(p, "К списку");
  await p.locator("main").getByText("Мэй Лин", { exact: true }).click();
  await click(p, "Изменить");
  await p.getByLabel("Название", { exact: true }).fill("Лин");
  await click(p, "Закрыть");
  await click(p, "Нефритовые ворота");
  await expect(p.locator("main")).toContainText("Лин");
  await click(p, "Быстрая заметка");
  await p.locator("textarea").fill("Контекст");
  await click(p, "Готово");
  await expect(p.locator("h1")).toHaveText("Нефритовые ворота");
});
test("map import and persistent pins", async ({ page: p }) => {
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await p.locator(".record").click();
  await expect
    .poll(() =>
      p.locator("canvas").evaluate((el: HTMLCanvasElement) => el.width),
    )
    .toBe(512);
  await click(p, "Метка");
  await p.locator(".atlas").click();
  await p.getByLabel("Название метки", { exact: true }).fill("Башня");
  await p
    .locator("select")
    .filter({ has: p.locator("option", { hasText: "Без связи" }) })
    .selectOption({ label: "Мэй Лин" });
  const marker = p.getByLabel("Маркер карточки");
  await marker.selectOption({ label: "✦ Боевой · Роль" });
  await expect(p.getByText("1. Башня")).toBeVisible();
  await marker.selectOption({ label: "✦ Торговец · Роль" });
  await expect(p.getByText("1. Башня")).toHaveCount(0);
  await marker.selectOption("");
  await saved(p);
  await p.reload();
  await click(p, "Карты");
  await p.locator(".record").click();
  await expect(p.getByText("1. Башня")).toBeVisible();
});
test("legacy Array.at fallback renders Markdown", async ({ page: p }) => {
  await p.addInitScript(() => Reflect.deleteProperty(Array.prototype, "at"));
  await p.reload();
  await expect(p.locator(".quote")).toContainText("колокол");
  expect(await p.evaluate(() => [1, 2].at(-1))).toBe(2);
});
test("bestiary stats, separate actors and lasting effects", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await click(p, "Бестиарий");
  promptNext(p, "Грифон");
  await click(p, "Создать");
  await click(p, "Изменить");
  await p.getByLabel("Максимум HP").fill("61");
  await p.getByLabel("Класс доспеха").fill("17");
  await p.getByLabel("Инициатива существа").fill("23");
  await p.getByLabel("Действия и способности").fill("Полёт");
  await click(p, "Закрыть");
  await click(p, "Добавить в бой");
  await click(p, "Добавить в бой");
  await expect(p.locator(".actor").first()).toContainText("61 / 61");
  await click(p, "Урон Грифон 2");
  await p.locator(".who").first().click();
  await click(p, "+ Эффект");
  await p.getByLabel("Эффект 1", { exact: true }).fill("Сон");
  await click(p, "Сохранить");
  await saved(p);
  await p.reload();
  await expect(p.locator(".actor").first()).toContainText("Сон");
  await expect(p.locator(".actor").nth(1)).toContainText("60 / 61");
});
test("upgrade real IndexedDB v1 without losing metadata or file blobs", async ({
  page: p,
}) => {
  const seed = await p.evaluate(
    async () =>
      new Promise((resolve) => {
        const r = indexedDB.open("DungeonDesk");
        r.onsuccess = () => {
          const db = r.result;
          const q = db
            .transaction("campaigns")
            .objectStore("campaigns")
            .getAll();
          q.onsuccess = () => {
            resolve(q.result[0]);
            db.close();
          };
        };
      }),
  );
  await p.evaluate(async () => {
    await (await navigator.serviceWorker.ready).unregister();
  });
  await p.goto("/gates.svg");
  await p.evaluate(
    async (c: any) =>
      new Promise<void>((resolve, reject) => {
        const d = indexedDB.deleteDatabase("DungeonDesk");
        d.onerror = () => reject(d.error);
        d.onsuccess = () => {
          const r = indexedDB.open("DungeonDesk", 10);
          r.onupgradeneeded = () => {
            const db = r.result;
            c.entries.find((x: any) => x.id === c.active).name = "Сцена из 0.1";
            c.files = [
              {
                id: "txt",
                name: "legacy.txt",
                mime: "text/plain",
                size: 5,
                tags: "",
                group: "",
                session: c.session,
              },
            ];
            db.createObjectStore("campaigns", { keyPath: "id" }).add(c);
            const store = db.createObjectStore("files", {
              keyPath: ["campaign", "id"],
            });
            store.createIndex("campaign", "campaign");
            store.add({
              campaign: c.id,
              id: "txt",
              data: new Blob(["hello"], { type: "text/plain" }),
            });
          };
          r.onsuccess = () => {
            r.result.close();
            resolve();
          };
          r.onerror = () => reject(r.error);
        };
      }),
    seed,
  );
  await p.goto("/");
  await expect(p.locator("h1")).toHaveText("Сцена из 0.1");
  await click(p, "Материалы");
  await p.locator(".record").click();
  await expect(p.locator("pre")).toHaveText("hello");
});
test("large campaign paging, keyboard focus and search on CPU x4", async ({
  page: p,
}) => {
  const cd = await p.context().newCDPSession(p);
  await cd.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const { demo, item } = await import("../src/core");
  const c = demo();
  for (let i = 0; i < 2000; i++) {
    const r = item("card", "Карта " + i);
    r.text = "Дорога к реке. ".repeat(24);
    c.entries.push(r);
  }
  const body = Buffer.from(
    JSON.stringify({ version: 2, format: "DungeonDesk", list: [c] }),
  );
  await click(p, "Кампании");
  promptNext(p, "");
  await p.locator("input[type=file]").setInputFiles({
    name: "stress.ddesk",
    mimeType: "application/octet-stream",
    buffer: Buffer.concat([
      Buffer.from(String(body.length).padStart(8, "0")),
      body,
    ]),
  });
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
  await click(p, "Энциклопедия");
  await expect(p.locator(".record")).toHaveCount(40);
  const t = Date.now();
  await p
    .getByPlaceholder("Поиск по названию, тегам и тексту")
    .fill("Карта 1337");
  await expect(p.locator(".record")).toHaveCount(1);
  console.log("2000 cards, query + assertion ms", Date.now() - t);
  await p.keyboard.press("Alt+n");
  await p.keyboard.press("Tab");
  await expect(p.locator("[role=dialog] :focus")).toHaveCount(1);
  await p.keyboard.press("Escape");
  await expect(p.locator("[role=dialog]")).toHaveCount(0);
});
test("lazy thumbnail, pinch gesture and stored scale", async ({ page: p }) => {
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await expect
    .poll(() =>
      p.locator(".thumb img").evaluate((e: HTMLImageElement) => e.naturalWidth),
    )
    .toBe(120);
  await p.locator(".record").click();
  await expect
    .poll(() => p.locator("canvas").evaluate((e: HTMLCanvasElement) => e.width))
    .toBe(512);
  const cd = await p.context().newCDPSession(p);
  await cd.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  const r = (await p.locator(".atlas").boundingBox())!;
  const points = (d: number) =>
    [-1, 1].map((s, i) => ({
      x: r.x + r.width / 2 - 60 + d * s,
      y: r.y + r.height / 2,
      id: i + 1,
    }));
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points(45),
  });
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: points(90),
  });
  await cd.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(p.locator(".atlas>div")).toHaveCSS("transform", /matrix\(2,/);
  const mapBox = (await p.locator("canvas").boundingBox())!;
  expect(mapBox.x + mapBox.width / 2 - r.x - r.width / 2).toBeCloseTo(60, 0);
  await saved(p);
  await p.reload();
  await click(p, "Карты");
  await p.locator(".record").click();
  await expect(p.locator(".atlas>div")).toHaveCSS("transform", /matrix\(2,/);
});
test("playlist preset, simultaneous channels, immediate mute", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const voices: HTMLAudioElement[] = [];
    Object.assign(window, { voices });
    const Base = window.Audio;
    window.Audio = class extends Base {
      constructor(src?: string) {
        super(src);
        voices.push(this);
      }
    } as typeof Audio;
  });
  await p.reload();
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "gong.wav", mimeType: "audio/wav", buffer: wav() });
  const active = () =>
    p.evaluate(
      () =>
        Reflect.get(window, "voices").filter(
          (v: HTMLAudioElement) => !v.paused && v.currentTime > 0,
        ).length,
    );
  for (const name of ["Музыка", "Атмосфера", "Эффекты"])
    await p.locator("main").getByRole("button", { name, exact: true }).click();
  await expect.poll(active).toBe(3);
  promptNext(p, "Храм");
  await click(p, "Сохранить пресет");
  await click(p, "Выключить все звуки");
  await expect.poll(active).toBe(0);
  await click(p, "Сценарий");
  await click(p, "Подготовка");
  await p
    .getByRole("combobox", { name: "Пресет", exact: true })
    .selectOption({ label: "Храм" });
  await click(p, "Проведение");
  await expect.poll(active).toBe(0);
  await click(p, "Включить пресет");
  await expect.poll(active).toBe(2);
  await click(p, "Выключить все звуки");
  await expect.poll(active).toBe(0);
});
test("material links, filters and return to scene", async ({ page: p }) => {
  await click(p, "Материалы");
  await p.locator("input[type=file]").setInputFiles({
    name: "route.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Северная тропа"),
  });
  await p.locator(".record").click();
  await p.getByText("Свойства и удаление").click();
  await p.getByLabel("Категория", { exact: true }).fill("Письма");
  await click(p, "Назад");
  await p.locator(".filters select").first().selectOption({ label: "Письма" });
  await expect(p.locator(".record")).toHaveCount(1);
  await click(p, "Сценарий");
  await click(p, "Подготовка");
  await p
    .locator("summary")
    .filter({ hasText: "Дополнительные материалы" })
    .click();
  await p.getByRole("checkbox", { name: "route.txt" }).check();
  await click(p, "Проведение");
  await click(p, "route.txt");
  await expect(p.locator("pre")).toHaveText("Северная тропа");
  await click(p, "У Нефритовых ворот");
  await expect(p.locator("h1")).toHaveText("У Нефритовых ворот");
});
async function observeAudio(p: Page) {
  await p.addInitScript(() => {
    const media: HTMLAudioElement[] = [],
      Base = window.Audio,
      analysers: AnalyserNode[] = [];
    const liveSources = new Set<AudioBufferSourceNode>();
    window.Audio = class extends Base {
      constructor(src?: string) {
        super(src);
        media.push(this);
      }
    } as typeof Audio;
    const Context = window.AudioContext;
    window.AudioContext = class extends Context {
      createBufferSource() {
        const source = super.createBufferSource();
        liveSources.add(source);
        source.addEventListener("ended", () => liveSources.delete(source));
        const stop = source.stop.bind(source);
        source.stop = (when = 0) => {
          liveSources.delete(source);
          stop(when);
        };
        return source;
      }
      createGain() {
        const gain = super.createGain(),
          meter = this.createAnalyser();
        meter.fftSize = 2048;
        gain.connect(meter);
        analysers.push(meter);
        return gain;
      }
    };
    Object.assign(window, {
      media,
      liveSources,
      signal: () =>
        analysers.filter((m) => {
          // A suspended context freezes its analyser's last block.
          if (m.context.state !== "running") return false;
          const a = new Float32Array(2048);
          m.getFloatTimeDomainData(a);
          return a.some((n) => Math.abs(n) > 0.0001);
        }).length,
    });
  });
  await p.reload();
  await saved(p);
}
const signal = (p: Page) => p.evaluate(() => Reflect.get(window, "signal")());
test("offline generated layers, limit, saved mix, one shot and panic", async ({
  page: p,
  context,
}) => {
  await observeAudio(p);
  await context.setOffline(true);
  await p.reload();
  await click(p, "Подготовка");
  await click(p, "Собрать атмосферу");
  await click(p, "Ночной лагерь");
  await expect.poll(() => signal(p)).toBeGreaterThanOrEqual(2);
  await click(p, "Лес");
  await click(p, "Пещера");
  await expect(p.getByRole("alert")).toContainText("четыре слоя");
  await p.locator(".alert button").click();
  const level = p.getByRole("slider", { name: "Слой Костёр" });
  await level.focus();
  await level.press("ArrowLeft");
  await expect(level).toHaveValue("82");
  promptNext(p, "Сумерки");
  await p.getByRole("button", { name: /К сцене/ }).click();
  await click(p, "Эффекты");
  await click(p, "Колокол");
  await expect(p.locator(".cues button[aria-pressed=true]")).toHaveCount(1);
  await p.locator("[role=dialog] .mute").click();
  await expect.poll(() => signal(p)).toBe(0);
  await click(p, "Закрыть");
  await click(p, "Проведение");
  await saved(p);
  await p.reload();
  await click(p, "Сумерки");
  await expect.poll(() => signal(p)).toBeGreaterThanOrEqual(2);
  await click(p, "Быстрый саундпад");
  await expect(level).toHaveValue("82");
  await expect(p.locator(".layer")).toHaveCount(4);
  await click(p, "Закрыть");
  await click(p, "Выключить все звуки");
  await expect.poll(() => signal(p)).toBe(0);
});
test("new scene changes only atmosphere while the same music keeps playing", async ({
  page: p,
}) => {
  await observeAudio(p);
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "song.wav", mimeType: "audio/wav", buffer: wav() });
  await p
    .locator("main")
    .getByRole("button", { name: "Музыка", exact: true })
    .click();
  const time = () =>
    p.evaluate(() => Reflect.get(window, "media")[0]?.currentTime || 0);
  await expect.poll(time).toBeGreaterThan(0.1);
  await click(p, "Саундпад");
  await p.getByLabel("Менять фон при переходе").check();
  await click(p, "Сценарий");
  await click(p, "Подготовка");
  await p
    .getByRole("combobox", { name: "Музыка сцены" })
    .selectOption({ label: "song.wav" });
  await click(p, "Проведение");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  const t = await time();
  await click(p, "Следующая сцена");
  await expect(p.locator("footer")).toContainText("Ночь · Костёр · Ветер");
  await expect.poll(time).toBeGreaterThan(t + 0.18);
  expect(await p.evaluate(() => Reflect.get(window, "media").length)).toBe(1);
  await click(p, "Выключить все звуки");
  await expect.poll(() => signal(p)).toBe(0);
});
test("custom atmosphere file, independent music pool and full restore", async ({
  page: p,
}) => {
  await observeAudio(p);
  await click(p, "Саундпад");
  await click(p, "Свои звуки");
  await p
    .locator(".pad input[type=file]")
    .first()
    .setInputFiles({ name: "loop.wav", mimeType: "audio/wav", buffer: wav() });
  await p.locator(".own-pad>button").click();
  await click(p, "Атмосфера");
  await click(p, "Лес");
  promptNext(p, "Роща");
  await click(p, "Сохранить микс");
  await click(p, "Музыка");
  await expect(p.locator("main")).not.toContainText("loop.wav");
  await click(p, "Кампании");
  const download = p.waitForEvent("download");
  await click(p, "Экспорт кампании");
  const path = await (await download).path();
  promptNext(p, "");
  await p.locator("input[type=file]").setInputFiles(path);
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
  await click(p, "Саундпад");
  await p.locator(".pad-picks").getByText("Роща").click();
  await expect(p.locator(".layer")).toHaveCount(2);
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  await expect
    .poll(() =>
      p.evaluate(
        () =>
          Reflect.get(window, "media").filter(
            (m: HTMLAudioElement) => !m.paused && m.loop && m.currentTime > 0,
          ).length,
      ),
    )
    .toBe(1);
});
test("scene cue plays once and a cold-start stop cannot resurrect sound", async ({
  page: p,
}) => {
  await observeAudio(p);
  await click(p, "Колокол");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  await click(p, "Выключить все звуки");
  await expect.poll(() => signal(p)).toBe(0);
  await p.setViewportSize({ width: 390, height: 844 });
  await click(p, "Быстрый саундпад");
  const panel = p.getByRole("dialog");
  await panel.getByRole("button", { name: "Лесная тропа" }).click();
  await panel.getByRole("button", { name: "Остановить все каналы" }).click();
  await expect(panel.locator(".layer")).toHaveCount(0);
  await p.waitForTimeout(600);
  expect(await signal(p)).toBe(0);
  expect(
    await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  ).toBe(true);
});

test("session boards persist, reorder and play through quick pad", async ({
  page: p,
}) => {
  await click(p, "Саундпад");
  await click(p, "Панели");
  promptNext(p, "Дозор");
  await click(p, "Новая панель");
  for (const key of ["@owl", "@gong"])
    await p.getByLabel("Добавить на панель").selectOption(key);
  await click(p, "Раньше · Гонг");
  promptNext(p, "Тревога");
  await button(p, "Подпись").first().click();
  await click(p, "Готово");
  await saved(p);
  await p.reload();
  await saved(p);
  await observeAudio(p);
  await p.keyboard.press("Alt+s");
  await expect(p.locator(".session-grid .tile").first()).toHaveAccessibleName(
    "Играть · Тревога",
  );
  await click(p, "Играть · Тревога");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  promptNext(p, "Лес");
  await click(p, "Новая панель");
  await expect(p.locator(".session-grid .tile")).toHaveCount(0);
  await click(p, "Дозор");
  await expect(p.locator(".session-grid .tile")).toHaveCount(2);
  await p.keyboard.press("Escape");
  await click(p, "Сценарий");
  await click(p, "Подготовка");
  await click(p, "Структура сценария");
  promptNext(p, "Другой день");
  await button(p, "Сессия").first().click();
  await click(p, "Саундпад");
  await click(p, "Панели");
  await expect(p.locator(".pad")).toContainText("Другой день");
  await expect(button(p, "Дозор")).toHaveCount(0);
  await p.locator(".session select").selectOption({ index: 0 });
  await p.keyboard.press("Alt+s");
  await expect(button(p, "Играть · Тревога")).toBeVisible();
});

test("Android asset origin runs without service worker and exports by port", async ({
  page: p,
}) => {
  const origin = "https://appassets.androidplatform.net";
  await p.route(origin + "/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    await route.fulfill({ path: "dist" + path });
  });
  await observeAudio(p);
  await p.goto(origin + "/index.html");
  await saved(p);
  await click(p, "Настройки");
  await expect(p.getByLabel("Пауза при сворачивании")).toBeChecked();
  await expect(p.getByLabel(/Экономия памяти/)).toBeChecked();
  await click(p, "Сценарий");
  expect(
    await p.evaluate(
      async () => (await navigator.serviceWorker.getRegistrations()).length,
    ),
  ).toBe(0);
  await p.evaluate(() => {
    const channel = new MessageChannel();
    let file = "",
      cancel = true;
    channel.port1.onmessage = ({ data }) => {
      if (data.startsWith("open:") && cancel) {
        cancel = false;
        channel.port1.postMessage("cancel");
        document.title = "cancel";
        return;
      }
      if (data.startsWith("data:")) file += atob(data.slice(5));
      if (data === "close") {
        Reflect.set(window, "file", file);
        document.title = "exported";
      }
      channel.port1.postMessage("ok");
    };
    window.postMessage("DungeonDesk:files", location.origin, [channel.port2]);
  });
  await click(p, "Колокол");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  await click(p, "Саундпад");
  await click(p, "Свои звуки");
  await p
    .locator(".pad input[type=file]")
    .last()
    .setInputFiles({ name: "cue.wav", mimeType: "audio/wav", buffer: wav() });
  await expect(p.locator(".own-pad")).toBeVisible();
  await click(p, "Кампании");
  await click(p, "Экспорт кампании");
  await expect(p).toHaveTitle("cancel");
  await click(p, "Экспорт кампании");
  await expect(p).toHaveTitle("exported");
  const file = Buffer.from(
    await p.evaluate(() => Reflect.get(window, "file")),
    "latin1",
  );
  expect(file.subarray(8 + Number(file.subarray(0, 8).toString()))).toEqual(
    wav(),
  );
});

test("low memory map renders directly and preserves the original for full resolution", async ({
  page: p,
}) => {
  await p.addInitScript(() =>
    Object.defineProperty(navigator, "deviceMemory", { value: 2 }),
  );
  await p.reload();
  await saved(p);
  await click(p, "Настройки");
  const low = p.getByLabel(/Экономия памяти/);
  await expect(low).toBeChecked();
  const url = await p.evaluate(() => {
    const el = document.createElement("canvas");
    el.width = 2600;
    el.height = 1300;
    return el.toDataURL();
  });
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles({
    name: "atlas.png",
    mimeType: "image/png",
    buffer: Buffer.from(url.split(",")[1], "base64"),
  });
  await p.locator(".record").click();
  const dimensions = () =>
    p
      .locator("canvas")
      .evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  await expect.poll(dimensions).toEqual([1536, 768]);
  await click(p, "Настройки");
  await low.uncheck();
  await p.reload();
  await saved(p);
  await click(p, "Карты");
  await p.locator(".record").click();
  await expect.poll(dimensions).toEqual([2400, 1200]);
});

test("tablet controls: tap cue, adjust gain, rotate and persist", async ({
  browser,
}) => {
  const p = await browser.newPage({
    hasTouch: true,
    viewport: { width: 1024, height: 600 },
  });
  try {
    await p.goto("http://127.0.0.1:4217/");
    await saved(p);
    await button(p, "Быстрый саундпад").tap();
    await button(p, "Эффекты").tap();
    const pad = p.getByRole("dialog");
    const cue = pad.getByRole("button", { name: "Гонг", exact: true });
    await cue.tap();
    await expect(cue).toHaveAttribute("aria-pressed", "true");
    const slider = pad.locator("input[type=range]");
    const r = (await slider.boundingBox())!;
    expect(r.height).toBeGreaterThanOrEqual(44);
    await slider.tap({ position: { x: r.width * 0.3, y: r.height / 2 } });
    await expect
      .poll(async () => Number(await slider.inputValue()))
      .toBeLessThan(45);
    const level = await slider.inputValue();
    expect(+level).toBeLessThan(45);
    await p.setViewportSize({ width: 600, height: 1024 });
    await expect(slider).toHaveValue(level);
    await p.setViewportSize({ width: 1024, height: 600 });
    await p.keyboard.press("Escape");
    await saved(p);
    await p.reload();
    await saved(p);
    await button(p, "Быстрый саундпад").tap();
    await button(p, "Эффекты").tap();
    await expect(slider).toHaveValue(level);
  } finally {
    await p.close();
  }
});

test("pause on app switch preserves track position and layers but not cues", async ({
  page: p,
}) => {
  await observeAudio(p);
  await click(p, "Настройки");
  const option = p.getByLabel("Пауза при сворачивании");
  await expect(option).not.toBeChecked();
  await option.check();
  await p.reload();
  await saved(p);
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "song.wav", mimeType: "audio/wav", buffer: wav() });
  await p
    .locator("main")
    .getByRole("button", { name: "Музыка", exact: true })
    .click();
  const time = () =>
    p.evaluate(() => Reflect.get(window, "media")[0]?.currentTime ?? 0);
  await expect.poll(time).toBeGreaterThan(0.1);
  await click(p, "Быстрый саундпад");
  await click(p, "Лес");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  const tab = (name: string) =>
    p.locator(".pad-tabs").getByRole("button", { name, exact: true }).click();
  await tab("Эффекты");
  await click(p, "Гонг");
  const hide = () =>
    p.evaluate(() => {
      window.dispatchEvent(new Event("desk-pause"));
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("desk-trim"));
    });
  await hide();
  await expect(button(p, "Продолжить звук")).toBeVisible();
  const sourceCount = () =>
    p.evaluate(() => Reflect.get(window, "liveSources").size);
  await expect.poll(sourceCount).toBe(0);
  const position = await time();
  await p.waitForTimeout(300);
  expect(await time()).toBeCloseTo(position, 2);
  await expect(button(p, "Гонг")).toHaveAttribute("aria-pressed", "false");
  await click(p, "Продолжить звук");
  await expect.poll(time).toBeGreaterThan(position + 0.1);
  await tab("Атмосфера");
  await expect(button(p, "Лес")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  await hide();
  await click(p, "Оставить тишину");
  await expect.poll(sourceCount).toBe(0);
  expect(
    await p.evaluate(() =>
      Reflect.get(window, "media").every((el: HTMLAudioElement) => el.paused),
    ),
  ).toBe(true);
  await expect(p.locator(".layer")).toHaveCount(0);
  await hide();
  await expect(button(p, "Продолжить звук")).toHaveCount(0);
  await expect.poll(() => signal(p)).toBe(0);
});

test("browser background policy and repeated visibility changes", async ({
  page: p,
}) => {
  await observeAudio(p);
  await click(p, "Саундпад");
  await click(p, "Лес");
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  const hidden = (value: boolean) =>
    p.evaluate((flag) => {
      Object.defineProperty(document, "hidden", {
        value: flag,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  await hidden(true);
  await p.waitForTimeout(150);
  expect(await signal(p)).toBeGreaterThan(0);
  await hidden(false);
  await click(p, "Настройки");
  await p.getByLabel("Пауза при сворачивании").check();
  for (let i = 0; i < 3; i++) {
    await hidden(true);
    await hidden(false);
    await expect
      .poll(() => p.evaluate(() => Reflect.get(window, "liveSources").size))
      .toBe(0);
    await click(p, "Продолжить звук");
    await expect.poll(() => signal(p)).toBeGreaterThan(0);
    expect(
      await p.evaluate(() => Reflect.get(window, "liveSources").size),
    ).toBe(1);
  }
  await hidden(true);
  await hidden(false);
  await expect(button(p, "Продолжить звук")).toBeFocused();
  await p.keyboard.press("Escape");
  await expect(button(p, "Продолжить звук")).toHaveCount(0);
  await expect.poll(() => signal(p)).toBe(0);
});

test("large JPEG: reuse bounded copies, change detail and clear cache", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const make = window.createImageBitmap;
    const decoded: number[] = [];
    Reflect.set(window, "decoded", decoded);
    window.createImageBitmap = ((...args: any[]) => {
      decoded.push(args[0].size);
      return Reflect.apply(make, window, args);
    }) as typeof make;
  });
  await p.reload();
  await saved(p);
  await click(p, "Настройки");
  await p.getByLabel(/Экономия памяти/).check();
  const jpeg = await p.evaluate(() => {
    const el = document.createElement("canvas");
    el.width = 8200;
    el.height = 4000;
    const url = el.toDataURL("image/jpeg");
    el.width = 1;
    return url.split(",")[1];
  });
  const buffer = Buffer.from(jpeg, "base64");
  await click(p, "Карты");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "world.jpg", mimeType: "image/jpeg", buffer });
  await p.locator(".thumb img").waitFor();
  await p.locator(".record").click();
  await expect(button(p, "Детали")).toBeEnabled();
  await expect(p.locator("canvas")).toHaveAttribute("width", "1536");
  await click(p, "+");
  await click(p, "Детали");
  await expect(button(p, "Обзор")).toBeEnabled();
  await expect(p.locator("canvas")).toHaveAttribute("width", "2400");
  await click(p, "Обзор");
  await expect(p.getByText(/1536 × .*125%/)).toBeVisible();
  await saved(p);
  await p.reload();
  await saved(p);
  await click(p, "Карты");
  await p.locator(".thumb img").waitFor();
  await p.locator(".record").click();
  await expect(button(p, "Детали")).toBeEnabled();
  expect(await p.evaluate(() => Reflect.get(window, "decoded"))).not.toContain(
    buffer.length,
  );
  await click(p, "Настройки");
  await click(p, "Очистить кеш карт");
  await click(p, "Карты");
  await p.locator(".thumb img").waitFor();
  expect(await p.evaluate(() => Reflect.get(window, "decoded"))).toContain(
    buffer.length,
  );
});

test("Android cold start restores map, note and audio only after consent", async ({
  page: p,
}) => {
  const origin = "https://appassets.androidplatform.net";
  await p.route(origin + "/**", async (route) =>
    route.fulfill({ path: "dist" + new URL(route.request().url()).pathname }),
  );
  await observeAudio(p);
  await p.goto(origin + "/index.html");
  await saved(p);
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "song.wav", mimeType: "audio/wav", buffer: wav() });
  await p
    .locator("main")
    .getByRole("button", { name: "Музыка", exact: true })
    .click();
  const time = () =>
    p.evaluate(() => Reflect.get(window, "media")[0]?.currentTime ?? 0);
  await click(p, "Саундпад");
  await click(p, "Лес");
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await p.locator(".record").click();
  await expect(button(p, "Детали")).toBeEnabled();
  await click(p, "+");
  await click(p, "Быстрая заметка");
  await p.locator("textarea").fill("Тайник у ворот");
  await saved(p);
  await expect.poll(time).toBeGreaterThan(1.05);
  await p.evaluate(() => window.dispatchEvent(new Event("desk-pause")));
  await p.reload();
  await saved(p);
  await expect(p.getByText("Сессия восстановлена")).toBeVisible();
  await expect(p.locator(".atlas>div")).toHaveCSS("transform", /matrix\(1.25,/);
  expect(await time()).toBe(0);
  expect(await signal(p)).toBe(0);
  await click(p, "Продолжить звук");
  await expect.poll(time).toBeGreaterThan(1);
  await expect.poll(() => signal(p)).toBeGreaterThan(0);
  await expect(p.locator("textarea")).toHaveValue("Тайник у ворот");
  await click(p, "Готово");
  await click(p, "Выключить все звуки");
  await p.reload();
  await saved(p);
  await expect(p.getByRole("dialog")).toHaveCount(0);
  await p.evaluate(() => {
    localStorage.setItem("desk.resume.v1", "{broken");
    window.stop();
  });
  await p.goto(origin + "/index.html?restart=1");
  await saved(p);
});

test("Android workspace survives abrupt Chromium renderer loss without pagehide", async ({
  context,
}) => {
  const origin = "https://appassets.androidplatform.net";
  await context.route(origin + "/**", async (route) =>
    route.fulfill({ path: "dist" + new URL(route.request().url()).pathname }),
  );
  const first = await context.newPage();
  await first.goto(origin + "/index.html");
  await saved(first);
  await click(first, "Открыть бой");
  await click(first, "Следующий ход");
  await click(first, "Быстрая заметка");
  await first.locator("textarea").fill("Договор с хранителем");
  await saved(first);
  await expect
    .poll(() =>
      first.evaluate(
        () => JSON.parse(localStorage.getItem("desk.resume.v1") || "{}").note,
      ),
    )
    .toBeTruthy();
  const cd = await context.newCDPSession(first);
  const crash = first.waitForEvent("crash");
  void cd.send("Page.crash").catch(() => {});
  await crash;
  await first.close();
  const fresh = await context.newPage();
  await fresh.goto(origin + "/index.html");
  await saved(fresh);
  await expect(fresh.locator("textarea")).toHaveValue("Договор с хранителем");
  await click(fresh, "Готово");
  await fresh.close();
});

test("map overview navigation, pin visibility and high zoom region", async ({
  page: p,
}) => {
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await p.locator(".record").click();
  await expect(button(p, "Детали")).toBeEnabled();
  await click(p, "Метка");
  await p.locator(".atlas").click();
  await p.getByLabel("Категория", { exact: true }).first().fill("Тайники");
  await p.getByLabel("Категория меток").selectOption("Тайники");
  await click(p, "Скрыть метки");
  await expect(p.locator(".atlas .primary")).toHaveCount(0);
  await click(p, "Показать метки");
  await expect(p.locator(".atlas .primary")).toHaveCount(1);
  await click(p, "Мини-карта");
  await click(p, "Детали");
  await expect(button(p, "Обзор")).toBeEnabled();
  for (let i = 0; i < 4; i++) await click(p, "+");
  await expect(p.locator(".map-region")).toBeVisible();
  await p.locator(".map-mini").click({ position: { x: 12, y: 12 } });
  await expect
    .poll(() =>
      p
        .locator(".atlas>div")
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m41),
    )
    .toBeGreaterThan(0);
  await click(p, "Сброс");
  await expect(p.locator(".map-region")).toHaveCount(0);
});

test("scheduled full backups rotate and restore media into a separate campaign", async ({
  page: p,
}) => {
  await p.clock.install();
  await p.reload();
  await saved(p);
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await p.locator(".record").waitFor();
  await click(p, "Кампании");
  await p.clock.fastForward(61000);
  await expect(button(p, "Открыть копию")).toHaveCount(1);
  for (let i = 0; i < 3; i++) {
    await p.getByLabel("Название кампании", { exact: true }).fill("Игра " + i);
    await saved(p);
    await p.clock.fastForward(16 * 60000);
    await expect(p.locator(".saved-pad b").first()).toHaveText("Игра " + i);
  }
  await expect(button(p, "Открыть копию")).toHaveCount(3);
  await p.reload();
  await saved(p);
  await click(p, "Кампании");
  promptNext(p, "");
  await button(p, "Открыть копию").last().click();
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
  await click(p, "Карты");
  await p.locator(".thumb img").waitFor();
});

test("failed rotation keeps the previous three backups", async ({
  page: p,
}) => {
  await click(p, "Кампании");
  for (let n = 1; n <= 3; n++) {
    await click(p, "Создать копию сейчас");
    await expect(button(p, "Скачать копию")).toHaveCount(n);
  }
  await p.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
      if (this.name === "snapshots")
        throw new DOMException("QuotaExceededError", "QuotaExceededError");
      return add.apply(this, args);
    };
  });
  await click(p, "Создать копию сейчас");
  await expect(p.getByRole("alert")).toContainText("Недостаточно места");
  await p.reload();
  await saved(p);
  await click(p, "Кампании");
  await expect(button(p, "Скачать копию")).toHaveCount(3);
});

test("interrupted import rolls back and resumes exactly once after reload", async ({
  page: p,
}) => {
  await click(p, "Карты");
  await p.locator("input[type=file]").setInputFiles("public/icon-512.png");
  await p.locator(".record").waitFor();
  await click(p, "Кампании");
  const download = p.waitForEvent("download");
  await click(p, "Экспорт кампании");
  const file = await (await download).path();
  await p.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args: Parameters<typeof add>) {
      if (this.name === "files") throw Error("Прерывание");
      return add.apply(this, args);
    };
  });
  promptNext(p, "");
  await p.locator("input[type=file]").setInputFiles(file);
  await expect(p.getByRole("alert")).toBeVisible();
  await p.reload();
  await saved(p);
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(2);
  await click(p, "Незавершённый импорт · Кампании");
  promptNext(p, "");
  await click(p, "Продолжить импорт");
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
  await p.reload();
  await saved(p);
  await expect(button(p, "Незавершённый импорт · Кампании")).toHaveCount(0);
  await click(p, "Карты");
  await p.locator(".thumb img").waitFor();
});
test("multipart import keeps accepted parts through restart and rejects a different set", async ({
  page: p,
}) => {
  await click(p, "Кампании");
  const download = p.waitForEvent("download");
  await click(p, "Экспорт кампании");
  const file = readFileSync(await (await download).path());
  const part = (index: number, group = "a") => ({
    name: index + ".ddpart",
    mimeType: "application/octet-stream",
    buffer: Buffer.concat([
      Buffer.from("DDP1" + group.repeat(24) + "000" + index + "0002"),
      index === 1 ? file.subarray(0, 200) : file.subarray(200),
    ]),
  });
  const input = p.locator("input[type=file]");
  await input.setInputFiles(part(2));
  await expect(p.getByText(/недостающие части · 1/)).toBeVisible();
  await p.reload();
  await saved(p);
  await click(p, "Кампании");
  await input.setInputFiles(part(1, "b"));
  await expect(p.getByRole("alert")).toContainText("одной копии");
  await click(p, "Закрыть");
  promptNext(p, "");
  await input.setInputFiles(part(1));
  await expect(p.locator(".selector").first().locator("option")).toHaveCount(3);
});

test("clear dice input separately from the durable roll log", async ({
  page: p,
}) => {
  const input = p.getByLabel("Формула", { exact: true });
  await input.fill("2d6+3");
  await input.press("Enter");
  await expect(p.locator(".roll-log")).toContainText("2d6+3");
  await click(p, "Очистить формулу");
  await expect(input).toHaveValue("");
  await expect(input).toBeFocused();
  await expect(p.locator(".roll-log p")).toHaveCount(1);
  await input.fill("1d8");
  await click(p, "Очистить историю бросков");
  await expect(input).toHaveValue("1d8");
  await saved(p);
  await p.reload();
  await saved(p);
  await expect(p.locator(".roll-log p")).toHaveCount(0);
  await expect(button(p, "Очистить историю бросков")).toBeDisabled();
});

test("hero sheet: expertise, attacks, slots and persistence", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await click(p, "Герои");
  promptNext(p, "Лис");
  await click(p, "Создать");
  await click(p, "Изменить");
  const dialog = p.getByRole("dialog"),
    tab = (name: string) =>
      dialog.getByRole("button", { name, exact: true }).click();
  const field = (name: string) => dialog.getByLabel(name, { exact: true });
  await field("Уровень").fill("5");
  await tab("Проверки");
  await field("Значение · Ловкость").fill("16");
  await field("Владение · Скрытность").selectOption("2");
  await field("Итог · Атлетика").fill("-1");
  await tab("Защита");
  await field("Текущие HP").fill("7");
  await field("Временные HP").fill("3");
  await tab("Атаки");
  await tab("Добавить атаку");
  await field("Название атаки").fill("Клинок");
  await field("Бонус атаки").fill("6");
  await field("Урон · формула").fill("1d6+3");
  await tab("Магия");
  await dialog
    .getByRole("combobox", { name: "Базовая характеристика" })
    .selectOption("1");
  await field("Всего · Ячейки 1").fill("3");
  await tab("Добавить заклинание");
  await field("Заклинание").fill("Свет луны");
  await tab("Запасы");
  await tab("Добавить ресурс");
  await field("Название ресурса").fill("Искры");
  await tab("Отыгрыш");
  await field("Секрет мастера").fill("Королевский агент");
  await click(p, "Закрыть");
  await expect(p.locator("main")).toContainText("7 / 10 +3");
  await click(p, "Проверки");
  await click(p, "Бросить · Скрытность");
  await expect(p.locator(".sheet output")).toContainText(
    "Лис · Скрытность · 1d20+9",
  );
  await click(p, "Бросить · Атлетика");
  await expect(p.locator(".sheet output")).toContainText("1d20-1");
  await click(p, "Атаки");
  await click(p, "Бросить · Клинок");
  await expect(p.locator(".sheet output")).toContainText("1d20+6");
  await click(p, "1d6+3");
  await expect(p.locator(".sheet output")).toContainText("Урон · Клинок");
  await click(p, "Магия");
  await click(p, "Потратить · Ячейки 1");
  await click(p, "Запасы");
  await click(p, "Потратить · Искры");
  await expect(button(p, "Потратить · Искры")).toBeDisabled();
  await saved(p);
  await p.reload();
  await saved(p);
  await click(p, "Энциклопедия");
  await p
    .getByPlaceholder("Поиск по названию, тегам и тексту")
    .fill("Свет луны");
  await p.locator(".record").filter({ hasText: "Лис" }).click();
  await click(p, "Магия");
  await expect(p.locator(".sheet-pool")).toContainText("2 / 3");
  await expect(p.locator(".sheet")).toContainText("Свет луны");
  await click(p, "Отыгрыш");
  await expect(p.getByText("Королевский агент")).toBeHidden();
  await click(p, "Добавить в бой");
  await expect(p.locator(".actor").filter({ hasText: "Лис" })).toContainText(
    "7 / 10",
  );
});
test("monster sheet: small screen and CR", async ({ page: p }) => {
  await click(p, "Энциклопедия");
  await click(p, "Бестиарий");
  promptNext(p, "Ворон");
  await click(p, "Создать");
  await click(p, "Изменить");
  await p.setViewportSize({ width: 375, height: 760 });
  const d = p.getByRole("dialog");
  await d.getByLabel("Опасность (CR)").fill("9");
  for (const name of [
    "Проверки",
    "Защита",
    "Атаки",
    "Магия",
    "Запасы",
    "Отыгрыш",
  ]) {
    await d.getByRole("button", { name, exact: true }).click();
    expect(
      await d
        .locator(".sheet")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
      name,
    ).toBeLessThanOrEqual(1);
  }
  await click(p, "Закрыть");
  await click(p, "Проверки");
  await expect(p.locator(".sheet")).toContainText("Мастерство +4");
});

test("offline SRD preview, copy and independent summon", async ({
  page: p,
}) => {
  await p.context().setOffline(true);
  await click(p, "Энциклопедия");
  await click(p, "Бестиарий SRD");
  const d = p.getByRole("dialog");
  await d.getByLabel("Опасность SRD").selectOption("1/4");
  await d.getByLabel("Поиск в SRD").fill("скел");
  await expect(d.locator("summary").first()).toContainText("Скелет");
  await d.locator("summary").first().click();
  await click(p, "В энциклопедию");
  await click(p, "Атаки");
  await click(p, "Бросить · Короткий меч");
  await expect(p.locator(".sheet output")).toContainText("1d20+5");
  await click(p, "К списку");
  await click(p, "Бестиарий SRD");
  await d.getByLabel("Поиск в SRD").fill("крыса");
  await d.locator("summary").first().click();
  await click(p, "Сразу в бой");
  await expect(
    p.locator(".actor").filter({ hasText: "Гигантская крыса" }),
  ).toContainText("7 / 7");
});

test("builder estimates XP, saves an independent encounter and supports undo", async ({
  page: p,
}) => {
  await click(p, "Открыть бой");
  await click(p, "Управление боем");
  await click(p, "Собрать столкновение");
  const d = p.getByRole("dialog");
  await p.getByLabel("Поиск противника").fill("Волк");
  await click(p, "Добавить · Волк");
  await click(p, "Ещё · Волк");
  await expect(d.locator("output")).toContainText("Осталось 200 XP");
  await click(p, "Добавить · Лютый волк");
  await expect(d.locator("output")).toContainText("Умеренная");
  await d.getByLabel("Бросить инициативу при сборке").uncheck();
  await d.getByLabel("Название столкновения").fill("Волчья тропа");
  await click(p, "В шаблоны");
  await expect(p.locator(".actor")).toHaveCount(4);
  await click(p, "Волчья тропа");
  await expect(p.locator(".actor")).toHaveCount(3);
  await expect(p.locator(".actor.current")).toContainText("Волк");
  await click(p, "Урон Волк 2");
  await expect(p.locator(".actor").nth(1)).toContainText("10 / 11");
  await click(p, "Управление боем");
  await click(p, "Волчья тропа");
  await expect(p.locator(".actor").nth(1)).toContainText("11 / 11");
  await p.getByTitle("Отменить", { exact: true }).click();
  await expect(p.locator(".actor").nth(1)).toContainText("10 / 11");
});
test("builder on a narrow screen, campaign foes and cancellation", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await click(p, "Собрать столкновение");
  await p.setViewportSize({ width: 375, height: 720 });
  const d = p.getByRole("dialog");
  await click(p, "Кампания");
  await click(p, "Добавить · Мэй Лин");
  expect(
    await d.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  p.once("dialog", (x) => x.dismiss());
  await click(p, "Начать столкновение");
  await expect(d).toBeVisible();
  p.once("dialog", (x) => x.accept());
  await click(p, "Начать столкновение");
  await expect(p.locator(".actor")).toHaveCount(1);
});

test("guided attack: critical, vulnerability, concentration, undo and miss", async ({
  page: p,
}) => {
  await click(p, "Открыть бой");
  await click(p, "Управление боем");
  await click(p, "Собрать столкновение");
  const d = p.getByRole("dialog");
  await d.getByLabel("Бросить инициативу при сборке").uncheck();
  await click(p, "Добавить · Огр");
  await click(p, "Добавить · Скелет");
  p.once("dialog", (x) => x.accept());
  await click(p, "Начать столкновение");
  const skeleton = p.locator(".actor").filter({ hasText: "Скелет" });
  await skeleton.locator(".who").click();
  await d.getByLabel("Концентрация").check();
  await d.getByLabel("Врем. HP").fill("3");
  await click(p, "Сохранить");
  await click(p, "Атака по цели");
  await d
    .getByRole("combobox", { name: "Атакующий" })
    .selectOption({ index: 1 });
  await p.evaluate(() => {
    Math.random = () => 0.99;
  });
  await click(p, "Бросить атаку");
  await expect(d.locator("output")).toContainText("Критическое попадание");
  await expect(d.getByLabel("Итоговый урон")).toHaveValue("72");
  await d.getByLabel("Итоговый урон").fill("9");
  await p.evaluate(() => {
    Math.random = () => 0;
  });
  await click(p, "Применить урон");
  await expect(skeleton).toContainText("7 / 13");
  await expect(skeleton).not.toContainText("Конц.");
  await expect(p.locator(".roll-log")).toContainText("Концентрация потеряна");
  await p.getByTitle("Отменить", { exact: true }).click();
  await expect(skeleton).toContainText("13 / 13 HP +3");
  await expect(skeleton).toContainText("Конц.");
  await click(p, "Атака по цели");
  await click(p, "Преимущество");
  await click(p, "Бросить атаку");
  await expect(d.locator("output")).toContainText("Промах");
  await click(p, "Записать промах");
  await expect(p.locator(".roll-log")).toContainText("Промах");
  await click(p, "Управление боем");
  await click(p, "Перебросить инициативу по бонусам");
  await expect(skeleton.locator("strong")).toHaveText("4");
});
test("manual attack can be cancelled and invalid formulas cannot change health", async ({
  page: p,
}) => {
  await click(p, "Открыть бой");
  await click(p, "Атака по цели");
  const d = p.getByRole("dialog");
  await p.setViewportSize({ width: 375, height: 720 });
  await d.getByLabel("Формула урона").fill("999d20");
  await click(p, "Бросить атаку");
  await expect(d.getByRole("alert")).toBeVisible();
  await d.getByLabel("Формула урона").fill("3");
  await p.evaluate(() => {
    Math.random = () => 0.99;
  });
  await click(p, "Бросить атаку");
  await expect(d.getByLabel("Итоговый урон")).toHaveValue("3");
  expect(
    await d.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await click(p, "Закрыть");
  await p.setViewportSize({ width: 1280, height: 800 });
  await expect(p.locator(".actor").nth(1)).toContainText("17 / 24");
});

test("session journal: thread, quest progress, decisions and editable recap", async ({
  page: p,
}) => {
  await click(p, "Журнал");
  await click(p, "Задания");
  const d = p.getByRole("dialog");
  const press = (name: string) =>
    d.getByRole("button", { name, exact: true }).click();
  const name = d.getByLabel("Название задания или линии");
  await d.getByLabel("Что создать").selectOption("Сюжетная линия");
  await name.fill("Исчезновение");
  await name.press("Enter");
  await name.fill("Опросить купца");
  await press("Добавить");
  await expect(
    d
      .getByRole("combobox", { name: "Сюжетная линия", exact: true })
      .locator("option:checked"),
  ).toHaveText("Исчезновение");
  await d.getByLabel("Следующий шаг").fill("Проверить лавку");
  await d
    .getByRole("combobox", { name: "Состояние задания" })
    .selectOption("Выполнено");
  await press("Хроника");
  await expect(d).toContainText("Опросить купца · Выполнено");
  await press("+ Решение");
  await d
    .getByPlaceholder("Запишите мысль…")
    .fill("Группа решила перейти мост");
  await press("Готово");
  await click(p, "Хроника");
  await d.getByLabel("Фильтр хроники").selectOption("Решение");
  await expect(d.locator(".event")).toHaveCount(1);
  await expect(d.locator(".event")).toContainText("У Нефритовых ворот");
  await press("Итоги");
  const recap = d.getByLabel("Как прошла игра");
  await expect(recap).toHaveValue(/Группа решила перейти мост/);
  await expect(recap).not.toHaveValue(/Проверить лавку/);
  await press("Сохранить итоги");
  await recap.fill("Прошли мост");
  await d.getByLabel("С чего начать следующую игру").fill("Рассвет у стены");
  await press("Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await click(p, "Журнал");
  await click(p, "Итоги");
  await expect(recap).toHaveValue("Прошли мост");
  await expect(d.getByLabel("С чего начать следующую игру")).toHaveValue(
    "Рассвет у стены",
  );
  const download = p.waitForEvent("download");
  await press("Скачать Markdown");
  expect(readFileSync((await (await download).path())!, "utf8")).toContain(
    "Рассвет у стены",
  );
  await press("Закрыть");
  await expect(p.locator(".record").filter({ hasText: "Итоги ·" })).toHaveCount(
    1,
  );
});

test("live desk tracks played scenes, meetings and decisions without opening combat", async ({
  page: p,
}) => {
  await expect(p.locator(".actor")).toHaveCount(0);
  await expect(p.locator("aside")).toContainText("Проницательность");
  await click(p, "Встреча · Мэй Лин");
  await click(p, "Мэй Лин");
  await click(p, "Вернуться к сцене");
  await click(p, "+ Решение");
  await p.getByPlaceholder("Запишите мысль…").fill("Доверились стражнице");
  await click(p, "Готово");
  await click(p, "Отметить пройденной");
  await click(p, "Следующая сцена");
  await expect(p.locator("h1")).toHaveText("Рынок фонарей");
  await click(p, "Итоги");
  const recap = p.getByLabel("Как прошла игра");
  await expect(recap).toHaveValue(/Пройденные сцены\s+- У Нефритовых ворот/);
  await expect(recap).not.toHaveValue(/Пройденные сцены\s+- Рынок фонарей/);
  await expect(recap).toHaveValue(/Встречи\s+- Мэй Лин/);
  await expect(recap).toHaveValue(/Доверились стражнице/);
  await p.getByLabel("С чего начать следующую игру").fill("Найти чайный дом");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await expect(p.locator("h1")).toHaveText("Рынок фонарей");
  await click(p, "К сцене 1 · У Нефритовых ворот");
  await expect(button(p, "Сцена пройдена")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(button(p, "Встреча · Мэй Лин")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("session handoff restores bookmarks, filters the log and carries ongoing tasks", async ({
  page: p,
}) => {
  await click(p, "+ Событие");
  await p.keyboard.press("Escape");
  await click(p, "Журнал");
  await expect(p.locator(".record")).toHaveCount(0);
  await click(p, "Сценарий");
  await click(p, "Следующая сцена");
  await click(p, "Задания");
  const d = p.getByRole("dialog");
  await d
    .getByLabel("Название задания или линии")
    .fill("Дойти до чайного дома");
  await d.getByRole("button", { name: "Добавить", exact: true }).click();
  await click(p, "Закрыть");
  await click(p, "+ Событие");
  await d.locator("textarea").fill("Найден пропуск");
  await click(p, "Готово");
  await click(p, "Итоги");
  await d.getByLabel("С чего начать следующую игру").fill("Показать пропуск");
  await click(p, "Закрыть");
  await click(p, "Подготовка");
  await click(p, "Структура сценария");
  promptNext(p, "Погоня");
  await click(p, "Сессия");
  await click(p, "Структура сценария");
  promptNext(p, "На крыше");
  await d.getByRole("button", { name: "Сцена", exact: true }).last().click();
  await click(p, "Проведение");
  await p.locator(".previous-game summary").click();
  await expect(p.locator(".previous-game")).toContainText("Показать пропуск");
  await expect(p.locator(".reminder")).toContainText("Дойти до чайного дома");
  await click(p, "Хроника");
  await expect(d.locator(".event")).toHaveCount(0);
  await d
    .getByRole("combobox", { name: "Сессия журнала" })
    .selectOption({ index: 1 });
  await expect(d.locator(".event")).toContainText("Найден пропуск");
  await click(p, "Закрыть");
  await p.locator(".session select").selectOption({ index: 0 });
  await expect(p.locator("h1")).toHaveText("Рынок фонарей");
  await expect(p.locator(".previous-game")).toHaveCount(0);
});
test("phone journal and scene tools work offline with touch", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    hasTouch: true,
    viewport: { width: 375, height: 740 },
  });
  try {
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:4217/");
    await button(p, "Навигация").tap();
    await saved(p);
    await button(p, "Навигация").tap();
    await ctx.setOffline(true);
    await button(p, "Встреча · Мэй Лин").tap();
    await button(p, "Итоги").tap();
    const d = p.getByRole("dialog");
    await expect(d.getByLabel("Как прошла игра")).toHaveValue(
      /Встречи\s+- Мэй Лин/,
    );
    for (const name of ["Итоги", "Задания", "Хроника"]) {
      await d.getByRole("button", { name, exact: true }).tap();
      expect(
        await d.evaluate((x) => x.scrollWidth - x.clientWidth),
      ).toBeLessThanOrEqual(1);
    }
    await button(p, "Закрыть").tap();
    await button(p, "Следующая сцена").tap();
    await expect(p.locator("h1")).toHaveText("Рынок фонарей");
  } finally {
    await ctx.close();
  }
});

test("decision reminder stays private, can be cancelled, restored and played once offline", async ({
  page: p,
}) => {
  await click(p, "+ Решение");
  const d = p.getByRole("dialog");
  await d.getByPlaceholder("Запишите мысль…").fill("Взяли печать");
  await click(p, "+ Последствие");
  await d.getByLabel("Последствие 1").fill("Дозорный устроит обыск");
  await d
    .getByRole("combobox", { name: "Когда напомнить" })
    .selectOption({ label: "Врата Дарука / Рынок фонарей" });
  await click(p, "Готово");
  await expect(
    p.locator("summary").filter({ hasText: "Последствия решений" }),
  ).toHaveCount(0);
  await click(p, "Следующая сцена");
  await saved(p);
  await p.context().setOffline(true);
  await p.reload();
  await saved(p);
  await expect(
    p.getByText("Дозорный устроит обыск", { exact: true }),
  ).toBeHidden();
  await p.locator("summary").filter({ hasText: "Последствия решений" }).click();
  await click(p, "Отменить");
  await click(p, "Хроника");
  await d.getByRole("button", { name: "Последствия" }).click();
  await d.getByLabel("Состояние последствия").selectOption("cancelled");
  await click(p, "Вернуть");
  await d.getByLabel("Состояние последствия").selectOption("waiting");
  await d.getByRole("button", { name: "Сыграно" }).click();
  await d.getByRole("button", { name: "Итоги" }).click();
  await expect(d.getByLabel("Как прошла игра")).toHaveValue(
    /Событие · Рынок фонарей · Дозорный устроит обыск/,
  );
  await click(p, "Закрыть");
  await expect(
    p.locator("summary").filter({ hasText: "Последствия решений" }),
  ).toHaveCount(0);
});

test("improv: offline name, editable NPC, previous draft, save and return", async ({
  page: p,
}) => {
  await p.context().setOffline(true);
  await p.keyboard.press("Alt+i");
  const d = p.getByRole("dialog"),
    act = (name: string) =>
      d.getByRole("button", { name, exact: true }).click();
  await act("Имя");
  await d.getByLabel("Имя персонажа").fill("Сун Вэй");
  await act("NPC");
  await expect(d.getByLabel("Имя персонажа")).toHaveValue("Сун Вэй");
  await d.getByLabel("Цель").fill("Увести патруль от ворот");
  await act("Ещё вариант");
  await act("Предыдущий");
  await expect(d.getByLabel("Цель")).toHaveValue("Увести патруль от ворот");
  await act("Сохранить NPC");
  await expect(d.getByText("Сохранено · Сун Вэй")).toBeVisible();
  await expect(d.getByRole("button", { name: "Сохранить NPC" })).toHaveCount(0);
  await act("Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await expect(p.locator("aside")).toContainText("Увести патруль от ворот");
  await click(p, "Сун Вэй");
  await expect(
    p.locator(".mark-text").filter({ hasText: "Мотивация" }),
  ).toContainText("Увести патруль от ворот");
  await expect(p.locator(".sheet")).toHaveCount(0);
  await click(p, "Вернуться к сцене");
  await expect(p.locator("h1")).toHaveText("У Нефритовых ворот");
});
test("improv: mobile drafts become a task, location and future scene without revealing secrets", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 740 });
  await p.reload();
  await click(p, "Импровизация");
  const d = p.getByRole("dialog"),
    act = (name: string) =>
      d.getByRole("button", { name, exact: true }).click();
  await act("Лавка");
  await d.getByRole("combobox", { name: "Обстановка" }).selectOption("Дорога");
  await d.getByLabel("Название", { exact: true }).fill("Три свечи");
  expect(
    await d.evaluate((x) => x.scrollWidth - x.clientWidth),
  ).toBeLessThanOrEqual(1);
  await act("Сохранить локацию");
  await act("Слух");
  await d.getByLabel("Название", { exact: true }).fill("Звон на мосту");
  await act("Создать задание");
  await act("Встреча");
  await d.getByLabel("Название", { exact: true }).fill("На мельнице");
  await d.locator("summary").click();
  await d.getByLabel("Скрытая деталь").fill("Лаз под полом");
  await act("Добавить сцену");
  await act("Закрыть");
  await expect(p.locator("h1")).toHaveText("У Нефритовых ворот");
  await expect(button(p, "Три свечи")).toBeVisible();
  await expect(p.locator(".reminder")).toContainText("Звон на мосту");
  await click(p, "Итоги");
  await expect(d.getByLabel("Как прошла игра")).not.toHaveValue(
    /Лаз под полом/,
  );
  await act("Закрыть");
  await click(p, "Предыдущая сцена");
  await expect(p.locator("h1")).toHaveText("На мельнице");
  await expect(p.getByText("Лаз под полом")).toBeHidden();
});

test("consequence can wait for a session that has not been created yet", async ({
  page: p,
}) => {
  await click(p, "+ Решение");
  const d = p.getByRole("dialog");
  await d.getByPlaceholder("Запишите мысль…").fill("Дали обещание");
  await click(p, "+ Последствие");
  await d.getByLabel("Последствие 1").fill("Прибудет курьер");
  await d
    .getByRole("combobox", { name: "Когда напомнить" })
    .selectOption("@later");
  await click(p, "Готово");
  const reminder = p
    .locator("summary")
    .filter({ hasText: "Последствия решений" });
  await expect(reminder).toHaveCount(0);
  await click(p, "Подготовка");
  await click(p, "Структура сценария");
  promptNext(p, "Следующий день");
  await click(p, "Сессия");
  await click(p, "Структура сценария");
  promptNext(p, "Мост");
  await d.getByRole("button", { name: "Сцена", exact: true }).last().click();
  await click(p, "Проведение");
  await reminder.click();
  await expect(p.getByText("Прибудет курьер", { exact: true })).toBeVisible();
  await p.locator(".session select").selectOption({ index: 0 });
  await expect(reminder).toHaveCount(0);
});

test("world calendar reminders and chronicle", async ({ page: p }) => {
  await click(p, "Календарь");
  const modal = p.getByRole("dialog");
  await modal.locator(".days button").nth(4).click();
  await expect(modal.getByLabel("День", { exact: true })).toHaveValue("5");
  await click(p, "Сегодня");
  await p.setViewportSize({ width: 360, height: 720 });
  await expect
    .poll(() => modal.evaluate((e) => e.scrollWidth - e.clientWidth))
    .toBe(0);
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.getByLabel("Название события").fill("День ветра");
  await click(p, "Добавить событие");
  await click(p, "+1 день");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await click(p, "Календарь");
  await click(p, "Сыграно");
  await click(p, "Закрыть");
  await click(p, "Журнал");
  await click(p, "Хроника");
  await expect(
    p.getByRole("dialog").getByText("День ветра").first(),
  ).toBeVisible();
});

test("world relationships with party persist", async ({ page: p }) => {
  await click(p, "Энциклопедия");
  await click(p, "Отношения");
  const d = p.getByRole("dialog");
  await d
    .getByRole("combobox", { name: "Отношение", exact: true })
    .selectOption("Союз");
  await d.getByLabel("Причина или обязательство").fill("Спасли брата");
  await click(p, "Сохранить связь");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await click(p, "Энциклопедия");
  await click(p, "Отношения");
  await expect(
    d.getByText(/Группа игроков · Союз · Спасли брата/),
  ).toBeVisible();
});

test("world custom table offline to journal", async ({ page: p }) => {
  await p.context().setOffline(true);
  await p.keyboard.press("Alt+i");
  await click(p, "Мои таблицы");
  await click(p, "Новая таблица");
  await p.getByLabel("Название таблицы").fill("Городские слухи");
  await p.getByLabel("Варианты", { exact: true }).fill("2 | Пропал гонец");
  await click(p, "Сохранить таблицу");
  await click(p, "Городские слухи");
  await expect(p.getByLabel("Результат таблицы")).toHaveValue("Пропал гонец");
  await click(p, "В журнал");
  await click(p, "Открыть запись");
  await expect(p.getByRole("heading", { name: "Пропал гонец" })).toBeVisible();
});

test("world quest deadline opens the linked task when due", async ({
  page: p,
}) => {
  const d = p.getByRole("dialog");
  await click(p, "Задания");
  await d.getByLabel("Название задания или линии").fill("Доставить печать");
  await click(p, "Добавить");
  await click(p, "Назначить срок");
  await click(p, "Закрыть");
  await click(p, "Календарь");
  await click(p, "+1 день");
  await expect(d.getByText(/Пора ·/).first()).toBeVisible();
  await click(p, "Открыть задание");
  await expect(
    p.getByRole("heading", { name: "Доставить печать" }),
  ).toBeVisible();
});

test("Adys regular and bold load offline across the desk", async ({
  page: p,
}) => {
  await p.evaluate(() =>
    navigator.serviceWorker.ready
      .then(() => document.fonts.ready)
      .then(() => true),
  );
  await p.context().setOffline(true);
  await p.reload();
  await saved(p);
  await p.keyboard.press("Alt+i");
  expect(
    await p.evaluate(async () => {
      const faces = await Promise.all(
        [400, 700].map((w) => document.fonts.load(w + " 16px Adys", "Шёпот")),
      );
      return (
        faces.every((set) => set.length === 1 && set[0].status === "loaded") &&
        Array.from(
          document.querySelectorAll("h1,h2,button,textarea,select,input"),
        ).every((el) => getComputedStyle(el).fontFamily.startsWith("Adys"))
      );
    }),
  ).toBe(true);
});

test("gender and custom generator fields persist and retain a chosen name", async ({
  page: p,
}) => {
  await p.keyboard.press("Alt+i");
  const d = p.getByRole("dialog");
  await click(p, "Мои таблицы");
  await click(p, "Новая таблица");
  await d.getByLabel("Название таблицы").fill("Жители");
  await d.getByLabel("Варианты").fill("Сана Мор");
  await click(p, "Сохранить таблицу");
  await click(p, "К генераторам");
  await click(p, "Имя");
  await d
    .getByRole("combobox", { name: "Пол", exact: true })
    .selectOption("Женский");
  await d.locator("summary").filter({ hasText: "Таблицы генератора" }).click();
  await d
    .getByRole("combobox", { name: "Таблица · Имя" })
    .selectOption({ label: "Жители" });
  await click(p, "NPC");
  await expect(d.getByLabel("Имя персонажа")).toHaveValue("Сана Мор");
  await expect(
    d.getByRole("combobox", { name: "Пол", exact: true }),
  ).toHaveValue("Женский");
  await click(p, "Сохранить NPC");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await p.keyboard.press("Alt+i");
  await expect(d.getByLabel("Имя персонажа")).toHaveValue("Сана Мор");
});

test("new offline ship mix and horn play and stop", async ({ page: p }) => {
  await observeAudio(p);
  await p.context().setOffline(true);
  await click(p, "Быстрый саундпад");
  await click(p, "В открытом море");
  await expect(p.locator(".layer")).toHaveCount(3);
  await expect.poll(() => signal(p)).toBeGreaterThanOrEqual(2);
  await click(p, "Эффекты");
  await click(p, "Сигнальный рог");
  await expect(p.locator(".cues button[aria-pressed=true]")).toHaveCount(1);
  await p.locator("[role=dialog] .mute").click();
  await expect.poll(() => signal(p)).toBe(0);
});

test("prepare a future session, pin a thread and launch explicitly", async ({
  page: p,
}) => {
  const d = p.getByRole("dialog");
  await click(p, "Задания");
  await d.getByLabel("Что создать").selectOption("Сюжетная линия");
  await d.getByLabel("Название задания или линии").fill("Тайна реки");
  await click(p, "Добавить");
  await click(p, "Закрыть");
  await click(p, "План сессии");
  await d.getByLabel("Название сессии", { exact: true }).fill("К переправе");
  await click(p, "Добавить · Название сессии");
  await d.getByLabel("Пункт подготовки", { exact: true }).fill("Карта");
  await click(p, "Добавить · Пункт подготовки");
  await d.getByLabel("Карта", { exact: true }).check();
  await d.getByLabel("Название сцены", { exact: true }).fill("Причал в тумане");
  await click(p, "Добавить · Название сцены");
  await click(p, "Выбрать из сводки");
  await d.getByLabel("Следующий шаг").fill("Найти лодку");
  await click(p, "В план · Тайна реки");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await saved(p);
  await expect(
    p.getByRole("heading", { name: "У Нефритовых ворот" }),
  ).toBeVisible();
  await click(p, "План сессии");
  await expect(d.getByLabel("Карта", { exact: true })).toBeChecked();
  await expect(d.getByText("Найти лодку")).toBeVisible();
  await click(p, "Перейти к проведению");
  await expect(
    p.getByRole("heading", { name: "Причал в тумане" }),
  ).toBeVisible();
  await p.getByText("План на сегодня").click();
  await expect(p.locator("main")).toContainText("Найти лодку");
});

test("relationship diagram navigates both ways, filters and edits on a narrow screen", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await click(p, "Отношения");
  const d = p.getByRole("dialog");
  await d
    .getByRole("combobox", { name: "Отношение", exact: true })
    .selectOption("Долг");
  await d.getByLabel("Причина или обязательство").fill("Одна услуга");
  await click(p, "Сохранить связь");
  await d.getByRole("button", { name: "Схема связей", exact: true }).click();
  await expect(d.locator(".web path[vector-effect]")).toHaveCount(2);
  await d
    .getByRole("button", { name: "В центр · Группа игроков" })
    .press("Enter");
  await expect(d.locator(".hub")).toContainText("Группа игроков");
  await p.setViewportSize({ width: 360, height: 720 });
  await expect
    .poll(() => d.evaluate((e) => e.scrollWidth - e.clientWidth))
    .toBe(0);
  await d.getByRole("combobox", { name: "Тип связи" }).selectOption("Союз");
  await expect(d.getByText(/Нет связей этого типа/)).toBeVisible();
  await d.getByRole("combobox", { name: "Тип связи" }).selectOption("Долг");
  await click(p, "В центр · Мэй Лин");
  await d.locator(".edge-detail").click();
  await expect(d.getByLabel("Причина или обязательство")).toHaveValue(
    "Одна услуга",
  );
  await d
    .getByRole("combobox", { name: "Отношение", exact: true })
    .selectOption("Союз");
  await click(p, "Обновить связь");
  await d.getByRole("button", { name: "Схема связей", exact: true }).click();
  await expect(d.locator(".branch").filter({ hasText: "Союз" })).toHaveCount(1);
  await click(p, "Открыть карточку");
  await expect(p.getByRole("heading", { name: "Мэй Лин" })).toBeVisible();
});

test("offline touch plan links a participant and returns from the diagram to the same draft", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    hasTouch: true,
    viewport: { width: 360, height: 740 },
  });
  try {
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:4217/");
    const tap = (name: string) => button(p, name).tap();
    await tap("Навигация");
    await saved(p);
    await tap("Навигация");
    await ctx.setOffline(true);
    await tap("План сессии");
    const d = p.getByRole("dialog");
    await d.getByLabel("Название сессии", { exact: true }).fill("Тайный ход");
    await tap("Добавить · Название сессии");
    await d.getByLabel("Название сцены", { exact: true }).fill("Озеро");
    await tap("Добавить · Название сцены");
    await tap("Связать со сценой");
    await tap("Мэй Лин · NPC");
    await expect(d.locator(".cast-list")).toContainText("Озеро");
    await expect(d.locator(".cast-list")).not.toContainText("печать на свитке");
    const pending = d.getByLabel("Пункт подготовки", { exact: true });
    await pending.fill("Проверить улику");
    await tap("Связи · Мэй Лин");
    await expect(
      d
        .getByRole("combobox", { name: "В центре схемы" })
        .locator("option:checked"),
    ).toContainText("Мэй Лин");
    await tap("К плану сессии");
    await expect(pending).toHaveValue("Проверить улику");
    await expect(d.locator(".cast-list")).toContainText("Озеро");
    expect(
      await d.evaluate((x) => x.scrollWidth - x.clientWidth),
    ).toBeLessThanOrEqual(1);
  } finally {
    await ctx.close();
  }
});

test("Debian icon opens an offline-capable desk with touch exit", async ({
  context,
}) => {
  const p = await context.newPage();
  await p.goto("/?desktop=debian");
  await saved(p);
  await click(p, "Настройки");
  const exit = button(p, "Закрыть DungeonDesk");
  await expect(exit).toBeEnabled();
  p.once("dialog", (d) => d.dismiss());
  await exit.click();
  await expect(exit).toBeVisible();
  p.once("dialog", (d) => d.accept());
  await p.route("**/desk-exit", (r) => r.fulfill({ status: 204 }));
  const [req] = await Promise.all([
    p.waitForRequest("**/desk-exit"),
    exit.click(),
  ]);
  expect(req.method()).toBe("POST");
  expect(req.headers()["x-desk-exit"]).toBe("1");
});

async function usbSetup(p: Page) {
  await p.addInitScript(() =>
    Object.defineProperty(window, "showDirectoryPicker", {
      configurable: true,
      value: async () =>
        (await navigator.storage.getDirectory()).getDirectoryHandle("thumb", {
          create: true,
        }),
    }),
  );
  await p.reload();
  if (p.viewportSize()!.width < 1000) await click(p, "Навигация");
  await click(p, "Кампании");
}
async function moveUsb(from: Page, to: Page) {
  const data = await from.evaluate(async () => {
    const dir = await window.showDirectoryPicker();
    const files: [string, number[]][] = [];
    for await (const [name, file] of dir.entries())
      files.push([
        name,
        Array.from(new Uint8Array(await (await file.getFile()).arrayBuffer())),
      ]);
    return files;
  });
  await to.evaluate(async (files) => {
    const dir = await window.showDirectoryPicker();
    for (const [name, bytes] of files) {
      const writer = await (
        await dir.getFileHandle(name, { create: true })
      ).createWritable();
      await writer.write(new Uint8Array(bytes));
      await writer.close();
    }
  }, data);
}
const usbName = (p: Page) => p.getByLabel("Название кампании", { exact: true });
const usbStatus = (p: Page, msg: string) =>
  expect(p.locator(".usb")).toContainText(msg, { timeout: 8500 });
async function eject(p: Page) {
  await click(p, "Завершить запись");
  await usbStatus(p, "можно извлечь");
}
test("USB desktop to touch tablet and back with external media and conflict", async ({
  page: p,
  browser,
}) => {
  test.setTimeout(45000);
  await usbSetup(p);
  await click(p, "Создать копию на флешке");
  await usbStatus(p, "версия 1");
  await usbName(p).fill("Перевал");
  await usbStatus(p, "версия 2");
  await click(p, "Музыка");
  await p
    .locator("input[type=file]")
    .setInputFiles({ name: "test.wav", mimeType: "audio/wav", buffer: wav() });
  await click(p, "Кампании");
  await usbStatus(p, "версия 3");
  await eject(p);
  expect(
    await p.evaluate(
      () =>
        new Promise((resolve) => {
          const db = indexedDB.open("DungeonDesk");
          db.onsuccess = () => {
            const req = db.result
              .transaction("files")
              .objectStore("files")
              .count();
            req.onsuccess = () => resolve(req.result);
          };
        }),
    ),
  ).toBe(0);
  const ctx = await browser.newContext({
    hasTouch: true,
    viewport: { width: 800, height: 1000 },
  });
  try {
    const t = await ctx.newPage();
    await t.goto(p.url());
    await usbSetup(t);
    await moveUsb(p, t);
    await button(t, "Открыть с флешки").tap();
    await expect(usbName(t)).toHaveValue("Перевал");
    const download = t.waitForEvent("download");
    await click(t, "Экспорт кампании");
    expect(
      readFileSync(await (await download).path()).includes(wav()),
    ).toBeTruthy();
    await usbName(t).fill("После сессии");
    await eject(t);
    await moveUsb(t, p);
    await click(p, "Открыть с флешки");
    await expect(usbName(p)).toHaveValue("После сессии");
    await eject(p);
    await usbName(p).fill("На ПК");
    await usbStatus(p, "не подключена");
    await usbName(t).fill("На планшете");
    await click(t, "Открыть с флешки");
    await usbStatus(t, "версия 5");
    await eject(t);
    await moveUsb(t, p);
    p.once("dialog", (d) => d.accept());
    await click(p, "Открыть с флешки");
    await expect(usbName(p)).toHaveValue("На планшете");
    await expect(
      p.locator(".record").filter({ hasText: "На ПК" }),
    ).toContainText("конфликт");
  } finally {
    await ctx.close();
  }
});
test("USB lost during writing keeps offline changes across restart", async ({
  page: p,
}) => {
  await usbSetup(p);
  await click(p, "Создать копию на флешке");
  await usbStatus(p, "версия 1");
  const json = await p.evaluate(async () => {
    const d = await window.showDirectoryPicker();
    const s = await (
      await (await d.getFileHandle("desk-b.json")).getFile()
    ).text();
    await d.removeEntry("desk-b.json");
    return s;
  });
  await usbName(p).fill("Локальная заметка");
  await usbStatus(p, "Только локально");
  await usbSetup(p);
  await expect(usbName(p)).toHaveValue("Локальная заметка");
  await p.evaluate(async (s) => {
    const d = await window.showDirectoryPicker();
    const w = await (
      await d.getFileHandle("desk-b.json", { create: true })
    ).createWritable();
    await w.write(s);
    await w.close();
  }, json);
  await click(p, "Открыть с флешки");
  await usbStatus(p, "версия 2");
  await eject(p);
});

test("type filters align with the search row across desktop and tablet widths", async ({
  page: p,
}) => {
  for (const section of ["Энциклопедия", "Журнал"]) {
    await p.setViewportSize({ width: 2560, height: 1320 });
    await click(p, section);
    for (const width of [2560, 1280, 800, 360]) {
      await p.setViewportSize({ width, height: 820 });
      const row = p.locator("main > .row").filter({
        has: p.getByPlaceholder("Поиск по названию, тегам и тексту"),
      });
      const field = p.locator("main > label select").first();
      await expect(field).toBeVisible();
      const a = (await row.boundingBox())!,
        b = (await field.boundingBox())!;
      expect(Math.abs(a.x - b.x)).toBeLessThan(1);
      expect(Math.abs(a.width - b.width)).toBeLessThan(1);
      expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    }
  }
});

test("marker roles hide and recover stats, custom groups persist and combine", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  promptNext(p, "Гончар");
  await click(p, "Создать");
  await expect(button(p, "Добавить в бой")).toHaveCount(0);
  await click(p, "Изменить");
  await click(p, "Назначить Боевой");
  await p.getByLabel("Максимум HP").fill("32");
  await click(p, "Назначить Торговец");
  await p.getByLabel("Ассортимент", { exact: true }).fill("Амфора");
  await click(p, "Назначить Боевой");
  await expect(p.getByLabel("Максимум HP")).toHaveCount(0);
  await click(p, "Назначить Боевой");
  await expect(p.getByLabel("Максимум HP")).toHaveValue("32");
  await click(p, "Новый маркер");
  await p.getByLabel("Имя маркера").fill("Свидетель");
  await p.getByLabel("Группа", { exact: true }).fill("Суд");
  await click(p, "Сохранить маркер");
  await click(p, "Закрыть");
  await saved(p);
  await p.reload();
  await click(p, "Энциклопедия");
  await p.locator(".marker-tools summary").first().click();
  await click(p, "Фильтр Боевой");
  await click(p, "Фильтр Свидетель");
  await expect(p.locator(".record")).toHaveCount(1);
  await p.locator(".record").click();
  await p.locator("summary").filter({ hasText: "Торговец" }).first().click();
  await expect(p.getByText("Амфора", { exact: false })).toBeVisible();
});

test("scene glance keeps scroll and checklist on a touch tablet", async ({
  browser,
}) => {
  const ctx = await browser.newContext({
    hasTouch: true,
    viewport: { width: 800, height: 720 },
  });
  try {
    const p = await ctx.newPage();
    await p.goto("http://127.0.0.1:4217/");
    const task = p.getByLabel("Познакомить отряд с Мэй Лин");
    await task.tap();
    const scroll = () => p.locator("main").evaluate((el) => el.scrollTop);
    const before = await scroll();
    await button(p, "Мэй Лин").tap();
    const dialog = p.getByRole("dialog");
    await expect(dialog.getByText(/Найти брата/).first()).toBeVisible();
    await dialog.getByText("Боевые данные").tap();
    await expect(button(p, "Добавить в бой")).toBeVisible();
    await button(p, "Закрыть").tap();
    await expect(task).toBeChecked();
    expect(await scroll()).toBe(before);
  } finally {
    await ctx.close();
  }
});
test("campaign graph persists an alternative route and navigates to the scene", async ({
  page: p,
}) => {
  await click(p, "Граф кампании");
  await p.getByLabel("Альтернативный путь").selectOption({ index: 1 });
  await p.getByLabel("Если", { exact: true }).fill("Тайный ход");
  await click(p, "Добавить переход");
  await saved(p);
  await p.reload();
  await p.getByRole("button", { name: /↳ Рынок фонарей/ }).click();
  await expect(p.locator("h1")).toHaveText("Рынок фонарей");
});

test("quick shelves combine heroes and NPCs and create factions directly", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await click(p, "Фракции");
  await expect(p.locator(".record")).toHaveCount(0);
  promptNext(p, "Гильдия");
  await click(p, "Создать");
  await click(p, "К списку");
  await expect(p.locator(".record")).toHaveCount(1);
  await expect(p.locator(".record")).toContainText("Гильдия");
  await click(p, "Герои");
  promptNext(p, "Маг");
  await click(p, "Создать");
  await click(p, "К списку");
  await click(p, "Персонажи");
  await expect(p.locator(".record")).toHaveCount(2);
  await expect(p.locator(".record").filter({ hasText: "Гильдия" })).toHaveCount(
    0,
  );
});
test("interleave private notes and speech then read only player passages after restart", async ({
  page: p,
}) => {
  await click(p, "Подготовка");
  const input = p.getByLabel("Описание · Markdown", { exact: true });
  await input.fill("Тайна. Войдите! Ловушка.");
  await input.evaluate((el: HTMLTextAreaElement) =>
    el.setSelectionRange(7, 15),
  );
  await click(p, "Выделенное вслух");
  await click(p, "Проведение");
  await expect(p.locator(".script-view .beat")).toHaveCount(4);
  await saved(p);
  await p.reload();
  await click(p, "Читать 1");
  const d = p.getByRole("dialog");
  await expect(d).toContainText("колокол");
  await click(p, "Следующий фрагмент");
  await expect(d).toContainText("Войдите!");
  await expect(d).not.toContainText("Ловушка");
  await expect(d).not.toContainText("Тайна");
  await p.keyboard.press("Escape");
  await expect(d).toHaveCount(0);
  await expect(p.locator(".beat.note").last()).toContainText("Ловушка");
});

test("locations shelf lists places but excludes their residents and creates locations", async ({
  page: p,
}) => {
  await click(p, "Энциклопедия");
  await p.getByPlaceholder("Поиск по названию, тегам и тексту").fill("Мэй");
  await click(p, "Локации");
  await expect(p.locator(".record")).toHaveCount(1);
  await expect(p.locator(".record")).toContainText("Нефритовые ворота");
  promptNext(p, "Мельница");
  await click(p, "Создать");
  await expect(p.locator("main .marks").first()).toContainText("Локация");
  await click(p, "К списку");
  await expect(button(p, "Локации")).toHaveAttribute("aria-pressed", "true");
  await expect(p.locator(".record")).toHaveCount(2);
  for (const width of [1280, 800, 360]) {
    await p.setViewportSize({ width, height: 720 });
    expect(
      await p
        .locator(".shelves")
        .evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(1);
  }
});
