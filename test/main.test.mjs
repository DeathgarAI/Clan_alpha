/* Тесты js/main.js в реальном окружении index.html через JSDOM:
 * tick, proclaim, checkObjectives, objDesc, distribute, cancelBuild, loadSaveFromJsonText.
 *
 * Запуск: npx vitest run test/main.test.mjs
 */
import { describe, it, expect, beforeEach } from "vitest";
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");

function createBrowserEnv() {
  const root = path.resolve(__dirname, "..");
  let html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  html = html.replace(/<link[^>]*>/g, "");
  html = html.replace(
    /<script src="js\/([a-zA-Z0-9_.-]+\.js)"><\/script>/g,
    (_, name) => {
      const code = fs.readFileSync(path.join(root, "js", name), "utf8");
      return `<script>\n${code}\n</script>`;
    },
  );
  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    url: "http://localhost/",
    pretendToBeVisual: true,
    beforeParse(win) {
      class FakeAudioContext {
        constructor() {
          this.sampleRate = 44100;
          this.currentTime = 0;
          this.state = "running";
          this.destination = {};
        }
        createGain() {
          return {
            gain: {
              value: 0,
              setValueAtTime() {},
              linearRampToValueAtTime() {},
              exponentialRampToValueAtTime() {},
              setTargetAtTime() {},
            },
            connect() {},
          };
        }
        createBiquadFilter() {
          return {
            type: "",
            frequency: { value: 0 },
            Q: { value: 0 },
            connect() {},
          };
        }
        createOscillator() {
          return {
            type: "",
            frequency: {
              value: 0,
              setValueAtTime() {},
              exponentialRampToValueAtTime() {},
            },
            connect() {},
            start() {},
            stop() {},
          };
        }
        createDelay() {
          return { delayTime: { value: 0 }, connect() {} };
        }
        createBufferSource() {
          return {
            buffer: null,
            loop: false,
            connect() {},
            start() {},
            stop() {},
          };
        }
        createBuffer() {
          return { getChannelData: () => new Float32Array(8) };
        }
        resume() {
          return Promise.resolve();
        }
      }
      win.AudioContext = FakeAudioContext;
      win.webkitAudioContext = FakeAudioContext;
      win.requestAnimationFrame = () => 0;
      win.cancelAnimationFrame = () => {};
      win.Date.now = () => 1700000000000;
      Object.defineProperty(win, "innerWidth", {
        value: 1280,
        configurable: true,
      });
      Object.defineProperty(win, "innerHeight", {
        value: 720,
        configurable: true,
      });
      win.matchMedia = () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      });
      win.HTMLCanvasElement.prototype.getContext = () => ({
        clearRect() {},
        fillRect() {},
        strokeRect() {},
        beginPath() {},
        arc() {},
        fill() {},
        stroke() {},
        moveTo() {},
        lineTo() {},
        setLineDash() {},
        setTransform() {},
        save() {},
        restore() {},
        fillText() {},
        createRadialGradient: () => ({ addColorStop() {} }),
      });
    },
  });
  return dom.window;
}

describe("js/main.js — игровой цикл, цели, провозглашение, распределение и сохранения", () => {
  let w;

  beforeEach(() => {
    w = createBrowserEnv();
    w.localStorage.setItem("rod_onboarded_v1", "1");
    w.document.getElementById("inName").value = "Вождь";
    w.document.getElementById("inSet").value = "Костёр";
    w.newGame();
  });

  it("newGame стартует на паузе и tick корректно двигает сезон и экономику", () => {
    expect(w.eval("S.speed")).toBe(0);
    expect(w.eval("S.tick")).toBe(0);

    w.tick();
    expect(w.eval("S.tick")).toBe(1);
    expect(w.eval("S.stability")).toBeGreaterThan(0);
  });

  it("proclaim подтягивает ядро и население державы и переносит прежние земли в S.lands", () => {
    w.eval(`
      S.world.ents.forEach(e => { e.status = "conquered"; e.pop = 5; });
      S.stage = 3; // после proclaim станет 4 (Страна)
    `);
    w.proclaim();
    const stage = w.eval("S.stage");
    const minCore = Math.round(w.eval("stageBasePop(4)") * 0.25);
    expect(stage).toBe(4);
    expect(w.eval("S.lands.length")).toBe(1);
    expect(w.eval("popTotal()")).toBeGreaterThanOrEqual(minCore);
    expect(w.eval("realmPop()")).toBeGreaterThanOrEqual(
      w.eval("stageBasePop(4)"),
    );
  });

  it("checkObjectives и objDesc продолжают работать после запуска Ковчега (S.launched = true) до 10-й стадии", () => {
    w.eval(`
      S.stage = 7;
      S.era = 8;
      S.objIndex = 26; // Провозгласить: Звёздная держава
      S.launched = true;
      S.victoryShown = true;
      S.world.ents.forEach(e => { e.status = "conquered"; });
    `);
    const o = w.objDesc(26);
    expect(o.t).toContain("Звёздная держава");

    w.checkObjectives();
    expect(w.eval("S.proclaimReady")).toBe(true);
    expect(w.eval("S.pendingProclaim")).toBe(true);

    // После достижения финальной стадии (10) и запущенного Ковчега — «Звёздная вечность»
    w.eval("S.stage = 10;");
    expect(w.objDesc(33).t).toBe("Звёздная вечность");
  });

  it("distribute ограничивает число охотников и лесорубов от запасов на карте", () => {
    w.eval(`
      S.map.tiles.forEach(t => { t.owned = false; t.animals = {}; t.trees = 0; t.water = false; });
      const c = tileAt(S.map.cx, S.map.cy);
      c.owned = true;
      c.animals = { deer: 30 }; // лимит охотников = floor(30 / 15) = 2
      c.trees = 25;             // лимит лесорубов = floor(25 / 25) = 1
      rebuildTerritory();
      S.demo.a = 40;
    `);
    w.distribute();
    const huntCount = w.workersOf("hunt").count;
    const woodCount = w.workersOf("wood").count;
    const gatherCount = w.workersOf("gather").count;
    expect(huntCount).toBeLessThanOrEqual(2);
    expect(woodCount).toBeLessThanOrEqual(1);
    expect(gatherCount).toBeGreaterThan(0);
  });

  it("cancelBuild возвращает 100% за неначатую стройку в очереди и 50% за уже начатую", () => {
    w.eval(`
      S.res = { berries: 50, wood: 200, sticks: 100, hides: 20, cord: 20 };
      const cost = BUILDINGS.hut.cost;
      pay(cost); S.queue.push({ id: "hut", left: BUILDINGS.hut.time });
      pay(cost); S.queue.push({ id: "hut", left: BUILDINGS.hut.time });
      S.ui.tab = "build";
      markAll(); renderAll();
    `);
    const woodBefore = w.eval('stock("wood")');

    // Отменяем 2-ю постройку в очереди (не начата) -> возврат 100% (45 wood)
    w.document.querySelector('[data-a="cancelBuild"][data-i="1"]').click();
    expect(w.eval('stock("wood")')).toBe(woodBefore + 45);

    // Имитируем прогресс 1-й постройки (left < time) -> возврат 50% (22.5 wood)
    w.eval("S.queue[0].left = 2; markAll(); renderAll();");
    const woodMid = w.eval('stock("wood")');
    w.document.querySelector('[data-a="cancelBuild"][data-i="0"]').click();
    expect(w.eval('stock("wood")')).toBeCloseTo(woodMid + 22.5, 5);
  });

  it("loadSaveFromJsonText загружает валидный сейв и отклоняет битый JSON/чужую структуру", () => {
    w.eval('S.setName = "Звезда"; S.tick = 16; addRes("flint", 50);');
    const json = w.buildSavePayload();

    // Меняем текущее состояние и пробуем битые варианты
    w.eval('S.setName = "Другой";');
    expect(w.loadSaveFromJsonText("не json")).toBe(false);
    expect(w.loadSaveFromJsonText('{"v":4,"setName":"X"}')).toBe(false);
    expect(w.eval("S.setName")).toBe("Другой"); // не перезаписалось

    // Грузим валидный сейв
    expect(w.loadSaveFromJsonText(json)).toBe(true);
    expect(w.eval("S.setName")).toBe("Звезда");
    expect(w.eval("S.tick")).toBe(16);
    expect(w.eval('stock("flint")')).toBe(55);
  });

  it("вкладка «Род» по умолчанию показывает правящий род и переключается между родами", () => {
    w.eval(`
      const r = ruler();
      foundDynasty(r, "gather");
      const p2 = newPerson({ name: "Мастер", sex: "m", age: 25, job: "knap", sk: { knap: 140 } });
      foundDynasty(p2, "knap");
      S.ui.tab = "rod";
      markAll(); renderPanel(true);
    `);
    const panel = w.document.getElementById("panel");
    expect(panel.textContent).toContain("Род: Собирателей");

    const secondId = w.eval("S.dyn[1].id");
    w.document
      .querySelector(`[data-a="selDyn"][data-id="${secondId}"]`)
      .click();
    expect(panel.textContent).toContain("Род: Кремнёвого Скола");
    expect(panel.textContent).toContain("Мастер");
  });

  it("в дипломатии открывается вкладка «Справка» со статусами и сравнением Ассимиляции и Вассалитета", () => {
    w.eval(`
      S.ui.tab = "map";
      S.ui.overlay = "diplomacy";
      markAll(); renderPanel(true);
    `);
    w.document.querySelector('[data-a="dipGuide"]').click();
    const panel = w.document.getElementById("panel");
    expect(panel.textContent).toContain(
      "В чём разница: Ассимиляция и Вассалитет",
    );
    expect(panel.textContent).toContain("Вассалитет (Старшинство)");
    expect(panel.textContent).toContain("Ассимилированы");

    // Возврат к списку связей по кнопке «Все связи»
    w.document.querySelector('[data-a="clearEnt"]').click();
    expect(w.eval("S.ui.dipGuide")).toBe(false);
    expect(panel.textContent).toContain("Дипломатические связи");
  });

  it("база под-тиков двигает S.sub внутри сезона и завершает сезон на SUB_TICKS-м шаге без поломки tick()", () => {
    expect(w.eval("S.tick")).toBe(0);
    expect(w.eval("S.sub")).toBe(0);

    w.subTick();
    expect(w.eval("S.sub")).toBe(1);
    expect(w.eval("S.tick")).toBe(0);
    expect(w.eval("nowTick()")).toBeCloseTo(0.25, 5);

    w.subTick();
    w.subTick();
    expect(w.eval("S.sub")).toBe(3);
    expect(w.eval("S.tick")).toBe(0);

    // 4-й под-тик закрывает сезон
    w.subTick();
    expect(w.eval("S.sub")).toBe(0);
    expect(w.eval("S.tick")).toBe(1);
    expect(w.eval("nowTick()")).toBe(1);

    // Прямой вызов tick() из середины сезона корректно завершает сезон
    w.subTick();
    expect(w.eval("S.sub")).toBe(1);
    w.tick();
    expect(w.eval("S.sub")).toBe(0);
    expect(w.eval("S.tick")).toBe(2);
  });

  it("в очереди строительства можно менять порядок элементов с сохранением прогресса", () => {
    w.eval(`
      S.queue = [
        { id: "walls", left: 6 },
        { id: "hut", left: 6 },
      ];
      S.ui.tab = "build";
      markAll(); renderAll();
    `);
    w.document
      .querySelector('[data-a="moveBuild"][data-i="1"][data-dir="-1"]')
      .click();
    expect(w.eval("S.queue[0].id")).toBe("hut");
    expect(w.eval("S.queue[1].id")).toBe("walls");
    expect(w.eval("S.queue[1].left")).toBe(6);
  });
});
