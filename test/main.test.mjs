/* Тесты js/main.js в реальном окружении index.html:
 * tick, proclaim, checkObjectives, objDesc, distribute, cancelBuild, loadSaveFromJsonText.
 *
 * Запуск: npx vitest run test/main.test.mjs
 *
 * После перехода на ESM игра грузится ПРЯМЫМИ ИМПОРТАМИ: сначала готовим DOM
 * из тела index.html и мокаем браузерное окружение (canvas, audio, rAF), затем
 * динамический import("../js/main.js") запускает boot() на готовом документе.
 * Состояние читаем напрямую через live-binding S; сценарии — те же, что раньше
 * выполнялись через w.eval().
 */
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- 1. Окружение: DOM из index.html + моки ДО импорта игры ---------- */

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
document.body.innerHTML = html
  .match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replace(/<script[\s\S]*?<\/script>/g, "");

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
    return { type: "", frequency: { value: 0 }, Q: { value: 0 }, connect() {} };
  }
  createOscillator() {
    return {
      type: "",
      frequency: { value: 0, setValueAtTime() {} },
      connect() {},
      start() {},
      stop() {},
    };
  }
  createDelay() {
    return { delayTime: { value: 0 }, connect() {} };
  }
  createBufferSource() {
    return { buffer: null, loop: false, connect() {}, start() {}, stop() {} };
  }
  createBuffer() {
    return { getChannelData: () => new Float32Array(8) };
  }
  resume() {
    return Promise.resolve();
  }
}
window.AudioContext = FakeAudioContext;
window.webkitAudioContext = FakeAudioContext;
window.requestAnimationFrame = () => 0;
window.cancelAnimationFrame = () => {};
window.HTMLCanvasElement.prototype.getContext = () => ({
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

/* ---------- 2. Импорт игры (динамически, после подготовки окружения) ------- */

const main = await import("../js/main.js");
const util = await import("../js/util.js");
const state = await import("../js/state.js");
const { popTotal, realmPop, stageBasePop, workersOf } = util;
const { stock, pay, addRes, ruler, nowTick } = state;
/* S — live-binding: деструктуризация зафиксировала бы текущее значение (null),
 * поэтому доступ идёт через Proxy к актуальному state.S при каждом обращении. */
const S = new Proxy(
  {},
  {
    get: (_, k) => state.S?.[k],
    set: (_, k, v) => {
      state.S[k] = v;
      return true;
    },
  },
);
const { BUILDINGS } = await import("../js/data.js");
const { newPerson, foundDynasty } = await import("../js/people.js");
const { tileAt, rebuildTerritory } = await import("../js/map.js");
const { markAll, renderAll, renderPanel } = await import("../js/ui.js");
const { objDesc, checkObjectives, proclaim, distribute } = await import("../js/simulation.js");
const { newGame } = await import("../js/app/boot.js");
const { tick, subTick } = await import("../js/app/loop.js");
const { buildSavePayload, loadSaveFromJsonText } = await import("../js/app/saveflow.js");

/* ---------- 3. Тесты (сценарии сохранены из версии с JSDOM/eval) ------------- */

describe("js/main.js — игровой цикл, цели, провозглашение, распределение и сохранения", () => {
  beforeEach(() => {
    localStorage.setItem("rod_onboarded_v1", "1");
    document.getElementById("inName").value = "Вождь";
    document.getElementById("inSet").value = "Костёр";
    newGame();
  });

  it("newGame стартует на паузе и tick корректно двигает сезон и экономику", () => {
    expect(S.speed).toBe(0);
    expect(S.tick).toBe(0);

    tick();
    expect(S.tick).toBe(1);
    expect(S.stability).toBeGreaterThan(0);
  });

  it("proclaim подтягивает ядро и население державы и переносит прежние земли в S.lands", () => {
    S.world.ents.forEach((e) => {
      e.status = "conquered";
      e.pop = 5;
    });
    S.stage = 3; // после proclaim станет 4 (Страна)

    proclaim();
    const minCore = Math.round(stageBasePop(4) * 0.25);
    expect(S.stage).toBe(4);
    expect(S.lands.length).toBe(1);
    expect(popTotal()).toBeGreaterThanOrEqual(minCore);
    expect(realmPop()).toBeGreaterThanOrEqual(stageBasePop(4));
  });

  it("checkObjectives и objDesc продолжают работать после запуска Ковчега (S.launched = true) до 10-й стадии", () => {
    S.stage = 7;
    S.era = 8;
    S.objIndex = 26; // Провозгласить: Звёздная держава
    S.launched = true;
    S.victoryShown = true;
    S.world.ents.forEach((e) => {
      e.status = "conquered";
    });
    const o = objDesc(26);
    expect(o.t).toContain("Звёздная держава");

    checkObjectives();
    expect(S.proclaimReady).toBe(true);
    expect(S.pendingProclaim).toBe(true);

    // После достижения финальной стадии (10) и запущенного Ковчега — «Звёздная вечность»
    S.stage = 10;
    expect(objDesc(33).t).toBe("Звёздная вечность");
  });

  it("distribute ограничивает число охотников и лесорубов от запасов на карте", () => {
    S.map.tiles.forEach((t) => {
      t.owned = false;
      t.animals = {};
      t.trees = 0;
      t.water = false;
    });
    const c = tileAt(S.map.cx, S.map.cy);
    c.owned = true;
    c.animals = { deer: 30 }; // лимит охотников = floor(30 / 15) = 2
    c.trees = 25; // лимит лесорубов = floor(25 / 25) = 1
    rebuildTerritory();
    S.demo.a = 40;

    distribute();
    const huntCount = workersOf("hunt").count;
    const woodCount = workersOf("wood").count;
    const gatherCount = workersOf("gather").count;
    expect(huntCount).toBeLessThanOrEqual(2);
    expect(woodCount).toBeLessThanOrEqual(1);
    expect(gatherCount).toBeGreaterThan(0);
  });

  it("cancelBuild возвращает 100% за неначатую стройку в очереди и 50% за уже начатую", () => {
    S.res = { berries: 50, wood: 200, sticks: 100, hides: 20, cord: 20 };
    const cost = BUILDINGS.hut.cost;
    pay(cost);
    S.queue.push({ id: "hut", left: BUILDINGS.hut.time });
    pay(cost);
    S.queue.push({ id: "hut", left: BUILDINGS.hut.time });
    S.ui.tab = "build";
    markAll();
    renderAll();
    const woodBefore = stock("wood");

    // Отменяем 2-ю постройку в очереди (не начата) -> возврат 100% (45 wood)
    document.querySelector('[data-a="cancelBuild"][data-i="1"]').click();
    expect(stock("wood")).toBe(woodBefore + 45);

    // Имитируем прогресс 1-й постройки (left < time) -> возврат 50% (22.5 wood)
    S.queue[0].left = 2;
    markAll();
    renderAll();
    const woodMid = stock("wood");
    document.querySelector('[data-a="cancelBuild"][data-i="0"]').click();
    expect(stock("wood")).toBeCloseTo(woodMid + 22.5, 5);
  });

  it("loadSaveFromJsonText загружает валидный сейв и отклоняет битый JSON/чужую структуру", () => {
    S.setName = "Звезда";
    S.tick = 16;
    addRes("flint", 50);
    const json = buildSavePayload();

    // Меняем текущее состояние и пробуем битые варианты
    S.setName = "Другой";
    expect(loadSaveFromJsonText("не json")).toBe(false);
    expect(loadSaveFromJsonText('{"v":4,"setName":"X"}')).toBe(false);
    expect(S.setName).toBe("Другой"); // не перезаписалось

    // Грузим валидный сейв
    expect(loadSaveFromJsonText(json)).toBe(true);
    expect(S.setName).toBe("Звезда");
    expect(S.tick).toBe(16);
    expect(stock("flint")).toBe(55);
  });

  it("вкладка «Род» по умолчанию показывает правящий род и переключается между родами", () => {
    const r = ruler();
    foundDynasty(r, "gather");
    const p2 = newPerson({ name: "Мастер", sex: "m", age: 25, job: "knap", sk: { knap: 140 } });
    foundDynasty(p2, "knap");
    S.ui.tab = "rod";
    markAll();
    renderPanel(true);

    const panel = document.getElementById("panel");
    expect(panel.textContent).toContain("Род: Собирателей");

    const secondId = S.dyn[1].id;
    document.querySelector(`[data-a="selDyn"][data-id="${secondId}"]`).click();
    expect(panel.textContent).toContain("Род: Кремнёвого Скола");
    expect(panel.textContent).toContain("Мастер");
  });

  it("в дипломатии открывается вкладка «Справка» со статусами и сравнением Ассимиляции и Вассалитета", () => {
    S.ui.tab = "map";
    S.ui.overlay = "diplomacy";
    markAll();
    renderPanel(true);
    document.querySelector('[data-a="dipGuide"]').click();
    const panel = document.getElementById("panel");
    expect(panel.textContent).toContain(
      "В чём разница: Ассимиляция и Вассалитет",
    );
    expect(panel.textContent).toContain("Вассалитет (Старшинство)");
    expect(panel.textContent).toContain("Ассимилированы");

    // Возврат к списку связей по кнопке «Все связи»
    document.querySelector('[data-a="clearEnt"]').click();
    expect(S.ui.dipGuide).toBe(false);
    expect(panel.textContent).toContain("Дипломатические связи");
  });

  it("база под-тиков двигает S.sub внутри сезона и завершает сезон на SUB_TICKS-м шаге без поломки tick()", () => {
    expect(S.tick).toBe(0);
    expect(S.sub).toBe(0);

    subTick();
    expect(S.sub).toBe(1);
    expect(S.tick).toBe(0);
    expect(nowTick()).toBeCloseTo(0.25, 5);

    subTick();
    subTick();
    expect(S.sub).toBe(3);
    expect(S.tick).toBe(0);

    // 4-й под-тик закрывает сезон
    subTick();
    expect(S.sub).toBe(0);
    expect(S.tick).toBe(1);
    expect(nowTick()).toBe(1);

    // Прямой вызов tick() из середины сезона корректно завершает сезон
    subTick();
    expect(S.sub).toBe(1);
    tick();
    expect(S.sub).toBe(0);
    expect(S.tick).toBe(2);
  });

  it("в очереди строительства можно менять порядок элементов с сохранением прогресса", () => {
    S.queue = [
      { id: "walls", left: 6 },
      { id: "hut", left: 6 },
    ];
    S.ui.tab = "build";
    markAll();
    renderAll();
    document
      .querySelector('[data-a="moveBuild"][data-i="1"][data-dir="-1"]')
      .click();
    expect(S.queue[0].id).toBe("hut");
    expect(S.queue[1].id).toBe("walls");
    expect(S.queue[1].left).toBe(6);
  });
});
