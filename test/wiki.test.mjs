/* Тесты js/wiki.js и js/tutorial.js:
 * полнота статей Кодекса, отсутствие NaN/undefined, валидность ссылок data-wl / data-wiki,
 * корректность шагов TUT_STEPS и советов ADVISOR_TIPS.
 *
 * Запуск: npx vitest run test/wiki.test.mjs
 *
 * После перехода на ESM данные Кодекса и обучения импортируются напрямую
 * (раньше тест поднимал JSDOM и инлайнил все 30 скриптов из index.html).
 * DOM-зависимые модули (ui/modals/main) заменены стабами через vi.mock —
 * как в остальных тестах; wiki/tutorial/tooltip загружаются настоящими.
 */
import { vi } from "vitest";
vi.mock("../js/ai_diplomacy.js", () => import("./stubs/ai_diplomacy.js"));
vi.mock("../js/events_era2.js", () => import("./stubs/events_era2.js"));
vi.mock("../js/events_era3.js", () => import("./stubs/events_era3.js"));
vi.mock("../js/events_era4.js", () => import("./stubs/events_era4.js"));
vi.mock("../js/events_era5.js", () => import("./stubs/events_era5.js"));
vi.mock("../js/events_surplus.js", () => import("./stubs/events_surplus.js"));
vi.mock("../js/app/boot.js", () => import("./stubs/boot.js"));
vi.mock("../js/app/saveflow.js", () => import("./stubs/saveflow.js"));
vi.mock("../js/mapView.js", () => import("./stubs/mapView.js"));
vi.mock("../js/modals.js", () => import("./stubs/modals.js"));
vi.mock("../js/ui.js", () => import("./stubs/ui.js"));

import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ANIMALS, BUILDINGS, ERAS, FISH, JOBS, RES,
  SKILLS, STAGES, TECHS, TRAITS, XENOFISH,
} from "../js/data.js";
import { WIKI } from "../js/wiki.js";
import { ADVISOR_TIPS, TUT_STEPS } from "../js/tutorial.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// DOM из index.html — для проверки селекторов шагов обучения
const __html = fs.readFileSync(path.join(root, "index.html"), "utf8");
document.body.innerHTML = __html
  .match(/<body[^>]*>([\s\S]*)<\/body>/)[1]
  .replace(/<script[\s\S]*?<\/script>/g, "");

describe("Кодекс (WIKI) и Обучение (tutorial.js)", () => {

  it("ни одна статья в WIKI не содержит NaN или undefined в тексте", () => {
    for (const [catKey, cat] of Object.entries(WIKI)) {
      expect(Object.keys(cat.articles).length).toBeGreaterThan(0);
      for (const [artKey, art] of Object.entries(cat.articles)) {
        expect(typeof art.title).toBe("string");
        expect(art.title.length).toBeGreaterThan(0);
        expect(typeof art.body).toBe("string");
        expect(
          /\bNaN\b/.test(art.body),
          `Найдено NaN в статье ${catKey}:${artKey}`,
        ).toBe(false);
        expect(
          /\bundefined\b/.test(art.body),
          `Найдено undefined в статье ${catKey}:${artKey}`,
        ).toBe(false);
      }
    }
  });

  it("все ресурсы, профессии, постройки, техи, навыки, черты, звери, рыбы, эпохи и строи есть в WIKI", () => {
    for (const k of Object.keys(RES))
      expect(
        WIKI.resources.articles[k],
        `Нет статьи resources:${k}`,
      ).toBeDefined();
    for (const k of Object.keys(JOBS))
      expect(WIKI.jobs.articles[k], `Нет статьи jobs:${k}`).toBeDefined();
    for (const k of Object.keys(BUILDINGS))
      expect(
        WIKI.buildings.articles[k],
        `Нет статьи buildings:${k}`,
      ).toBeDefined();
    for (const t of TECHS)
      expect(
        WIKI.techs.articles[t[0]],
        `Нет статьи techs:${t[0]}`,
      ).toBeDefined();
    for (const k of Object.keys(SKILLS))
      expect(WIKI.skills.articles[k], `Нет статьи skills:${k}`).toBeDefined();
    for (const k of Object.keys(TRAITS))
      expect(WIKI.traits.articles[k], `Нет статьи traits:${k}`).toBeDefined();
    for (const k of Object.keys(ANIMALS))
      expect(
        WIKI.animals.articles["a_" + k],
        `Нет статьи animals:a_${k}`,
      ).toBeDefined();
    for (const k of Object.keys(FISH))
      expect(
        WIKI.animals.articles["f_" + k],
        `Нет статьи animals:f_${k}`,
      ).toBeDefined();
    for (const k of Object.keys(XENOFISH))
      expect(
        WIKI.animals.articles["f_" + k],
        `Нет статьи animals:f_${k}`,
      ).toBeDefined();
    ERAS.forEach((_, i) =>
      expect(
        WIKI.eras.articles[String(i)],
        `Нет статьи eras:${i}`,
      ).toBeDefined(),
    );
    STAGES.forEach((_, i) =>
      expect(
        WIKI.stages.articles[String(i)],
        `Нет статьи stages:${i}`,
      ).toBeDefined(),
    );
  });

  it("все внутренние ссылки data-wl в статьях WIKI ведут на существующие статьи", () => {
    const re = /data-wl="([^"]+)"/g;
    for (const [catKey, cat] of Object.entries(WIKI)) {
      for (const [artKey, art] of Object.entries(cat.articles)) {
        let m;
        while ((m = re.exec(art.body)) !== null) {
          const [c, k] = m[1].split(":");
          expect(
            WIKI[c] && WIKI[c].articles[k],
            `Битая ссылка data-wl="${m[1]}" в статье ${catKey}:${artKey}`,
          ).toBeDefined();
        }
      }
    }
  });

  it("статические ссылки data-wiki / data-wl в index.html и скриптах ведут на существующие статьи WIKI", () => {
    const files = [
      path.join(root, "index.html"),
      path.join(root, "js", "events.js"),
      path.join(root, "js", "tutorial.js"),
    ];
    const re = /data-(?:wiki|wl)="([a-z_]+:[a-zA-Z0-9_]+)"/g;
    for (const fp of files) {
      const src = fs.readFileSync(fp, "utf8");
      let m;
      while ((m = re.exec(src)) !== null) {
        const [c, k] = m[1].split(":");
        expect(
          WIKI[c] && WIKI[c].articles[k],
          `Битая ссылка ${m[1]} в ${path.basename(fp)}`,
        ).toBeDefined();
      }
    }
  });

  it("все шаги TUT_STEPS имеют валидный селектор в DOM, а советы ADVISOR_TIPS — валидную статью WIKI", () => {
    TUT_STEPS.forEach((step) => {
      expect(typeof step.title).toBe("string");
      expect(typeof step.text).toBe("string");
      if (step.target) {
        expect(
          document.querySelector(step.target),
          `Селектор обучения не найден в index.html: ${step.target}`,
        ).not.toBeNull();
      }
    });

    ADVISOR_TIPS.forEach((tip) => {
      expect(typeof tip.id).toBe("string");
      expect(typeof tip.cond).toBe("function");
      if (tip.wiki) {
        const [c, k] = tip.wiki.split(":");
        expect(
          WIKI[c] && WIKI[c].articles[k],
          `Битая ссылка в ADVISOR_TIPS (${tip.id}): ${tip.wiki}`,
        ).toBeDefined();
      }
    });
  });
});
