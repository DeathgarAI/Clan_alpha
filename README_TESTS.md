# Тесты для игры «РОД» на Vitest

Папка с тестами и патчами для браузерной игры. Тесты покрывают
**общие и edge-кейсы** игровой логики, **не ломая саму игру в браузере**.

---

## Что внутри

```
.
├── js/                          ← игровые скрипты (с патчами)
│   ├── data.js                  ← данные мира (RES, JOBS, RECIPES, TECHS, ...)
│   ├── util.js                  ← утилиты (clamp, fmt, esc, canPay, ...)
│   ├── audio.js                 ← звук (не тестируется, но нужен для загрузки)
│   ├── people.js                ← люди, династии, наследие
│   ├── economy.js               ← производство, постройки, исследования
│   ├── world.js                 ← соседние племена, ИИ, война
│   ├── events.js                ← случайные события игрока
│   ├── ui.js                    ← (НЕ загружается в тестах, нужен браузеру)
│   └── main.js                  ← (НЕ загружается в тестах, нужен браузеру)
├── test/
│   ├── setup.js                 ← setup для Vitest: мок AudioContext + загрузка
│   │                              игровых скриптов в порядке index.html
│   ├── util.test.mjs            ← 114 тестов на util.js
│   ├── economy.test.mjs         ← 22 теста на economy.js
│   ├── people.test.mjs          ← 26 тестов на people.js
│   ├── world.test.mjs           ← 15 тестов на world.js
│   └── data.test.mjs            ← 38 тестов на data.js (целостность данных)
├── vitest.config.mjs            ← конфиг Vitest (jsdom environment)
├── package.json                 ← добавлены scripts.test/test:watch/test:ui
└── README_TESTS.md              ← этот файл
```

**Итого: 215 тестов.**

---

## Что было изменено в игре (и почему это безопасно)

Игра написана классическими `<script>`-тегами **без ES-модулей** — все функции
и данные живут в глобальной области видимости. Чтобы Vitest мог их тестировать,
в конец **каждого** `.js`-файла добавлен безопасный блок:

```js
// В самом низу, например, js/economy.js:
if (typeof module !== 'undefined' && module.exports) {
  Object.assign(globalThis, { toolMult, minerYields, produce, ... });
  module.exports = { toolMult, minerYields, ... };
}
```

### Почему это не ломает браузер

В браузере `module` **не определён** (`typeof module === 'undefined'`), поэтому
условие ложно и весь блок пропускается. Игра работает ровно так же, как и
до патчей.

Это проверено: в `browser_check.mjs` (запускается `node browser_check.mjs`)
мы открываем `index.html` через JSDOM с `runScripts: 'dangerously'` — он
исполняет `<script src>` точно как браузер. Проверка подтверждает:
- все 50 ключевых функций и данных доступны как глобальные,
- `typeof module === 'undefined'` (блок не сработал),
- `newGame()` исполняется, игра стартует (title скрывается, app появляется).

### Особый случай: `util.js`

В `util.js` есть `let S = null;` — глобальное состояние игры. В браузере
`let` в `<script>` без `type="module"` создаёт глобальную lexical binding,
видимую из других скриптов. В CommonJS-модуле (Vitest, `require`) `let`
остаётся **локальной** переменной модуля — её не поменять через `globalThis.S`.

Поэтому в `util.js` блок экспорта дополнительно связывает локальную `S`
с `globalThis.S` через accessor:

```js
if (typeof module !== 'undefined' && module.exports) {
  Object.defineProperty(globalThis, 'S', {
    get() { return S; },      // при чтении globalThis.S вернёт локальную S
    set(v) { S = v; },        // при записи globalThis.S = newObj обновит локальную S
    configurable: true,
    enumerable: true
  });
  Object.assign(globalThis, { /* остальные функции */ });
  module.exports = { /* ... */ };
}
```

Когда тест делает `globalThis.S = newState`, локальная `S` в `util.js`
обновляется через setter — и все функции её видят.

---

## Как запустить тесты

### 1. Установить зависимости (один раз)

```bash
cd /путь/к/папке/с/игрой
npm install
```

Это поставит `vitest` и `jsdom` из `devDependencies`. Они уже прописаны
в `package.json`.

### 2. Запустить все тесты

```bash
npm test
# или эквивалент:
npx vitest run
```

Ожидаемый вывод:

```
 ✓ test/data.test.mjs (38 tests) 16ms
 ✓ test/people.test.mjs (26 tests) 7ms
 ✓ test/world.test.mjs (15 tests) 5ms
 ✓ test/util.test.mjs (114 tests) 16ms
 ✓ test/economy.test.mjs (22 tests) 10ms

 Test Files  5 passed (5)
      Tests  215 passed (215)
```

### 3. Запустить один файл тестов

```bash
npx vitest run test/util.test.mjs
npx vitest run test/economy.test.mjs
# и т.д.
```

### 4. Запустить в watch-режиме (тесты перезапускаются при изменениях)

```bash
npm run test:watch
# или
npx vitest
```

### 5. Запустить с UI-интерфейсом (браузерная панель)

```bash
npm run test:ui
# или
npx vitest --ui
```

### 6. Запустить проверку, что игра в браузере не сломана

```bash
node browser_check.mjs
```

Эта команда открывает `index.html` через JSDOM, исполняет все `<script>`-теги
как настоящий браузер и проверяет, что:
- все ключевые функции доступны как глобальные,
- безопасный экспорт не сработал (`typeof module === 'undefined'`),
- `newGame()` исполняется без ошибок.

---

## Что покрывают тесты

### `test/util.test.mjs` (114 тестов) — `js/util.js`

- **Чистые функции**: `clamp` (включая edge-кейсы с NaN, обратным диапазоном),
  `fmt` (от 0 до миллиардов, отрицательные, NaN), `fmt1` (знак прироста),
  `esc` (HTML-экранирование, пустая строка, null, число, не трогает `'`).
- **Случайность**: `pick` (пустой массив → undefined), `irnd` (0, 1,
  отрицательное n), `chance` (0, 1, >1, <0, 0.5).
- **`stageBasePop`** — монотонность, edge при s=0 и отрицательных.
- **Ресурсы**: `stock`, `addRes` (создание, сложение, обрезка в 0 при минусе,
  пометка seen), `canPay` (пустой cost, погрешность 1e-6), `pay` (атомарность:
  не списывает если не хватает).
- **Пища**: `foodUnits` (по FOOD_ORDER и питательности RES[][4]),
  `removeFood` (порядок поедания, false при нехватке, разная питательность).
- **Технологии/здания**: `has`, `bcount`, `jobUnlocked`, `recUnlocked`
  (с tech и need-зданием).
- **Население**: `popTotal`, `realmPop`, `submittedPop` (только
  conquered/assimilated/vassal), `byId`, `alive`, `ruler`, `kidsOf`,
  `spouseOf`.
- **Возраст/уровни**: `age` (4 тика = 1 год), `lvl` (12 опыта = 1 уровень),
  `jlvl` (с evolve-навыком).
- **`housingCap`** (база 2, +4 за хижину, +10 за стадию).
- **`eraAvg`**, **`knMult`** (лимит 3 при большом населении).
- **Военная мощь**: `warHeat` (война/недавний бой → 2.5, иначе 1, защита
  при S=null), `prestige` (компоненты), `militaryPower`, `defensePower`.
- **Работники**: `namedWorkers` (фильтр по job/возрасту/правитель),
  `workersOf` (объединение named + abstract, avg), `assigned`
  (abstractFree, namedIdle, защита от минуса).

### `test/economy.test.mjs` (22 теста) — `js/economy.js`

- **`toolMult`** — все множители: топоры для лесорубов (с капом 2),
  бронзовые орудия (×2), копьё для охоты, собака, шахта (×1.5),
  порт для моряков (×1.5), электростанция, robotics, регент-штраф,
  множители сложности (soft/normal/hard), edge при 0 рабочих.
- **`minerYields`** — какие ресурсы открываются какими техами:
  mining → copperOre/tinOre/coal, iron_t → ironOre, gunpowder →
  saltpeter/sulfur, petrochem → oil, electricity → bauxite, atom_t →
  uranium. Все техи сразу — все ресурсы.

### `test/people.test.mjs` (26 тестов) — `js/people.js`

- **`isCloseKin`** — родитель-ребёнок (в обе стороны), братья, сводные,
  чужие, без родителей, тот же человек (edge: не считается близким).
- **`inheritBirth`** — доля 0–0.5 без genetics, 0.15–0.6 с genetics,
  двое родителей (делится поровну), родитель null, множественные навыки,
  сохранение `inheritShare`.
- **`jobForSkill`** — прямой навык (gather→gather, farm→farmer),
  эволюционный (strat→warrior, med→healer), несуществующий → gather,
  null → farmer (особенность реализации).
- **`heirPresumptive`** — старший ребёнок, нет детей → null, чужие дети
  не учитываются, только живые, нет правителя → null.

### `test/world.test.mjs` (15 тестов) — `js/world.js`

- **`aiWeapon`** — множитель оружия по эпохам (1.25 / 1.7 / 2.4 / 3.2),
  отрицательная era.
- **`aiTechIdx`** — индекс технологии ИИ по эпохе (5 тех с era=0 и
  cost>0, монотонность, лимит = AI_PATH.length, отрицательная era → 0).
- **`knMultAI`** — множитель знаний ИИ (1 + min(2, pop×0.008),
  лимит 3 при pop≥250, монотонность).

### `test/data.test.mjs` (38 тестов) — `js/data.js`

Проверка целостности данных мира:
- **`smult`** — сезонный множитель, выход за границы → undefined.
- **`RES`** — структура (массив из 6 элементов), FOOD_ORDER состоит
  только из food, пища имеет питательность > 0, материалы — 0.
- **`RECIPES`** — структура, выходной и входные ресурсы существуют,
  tech-требования валидны, need-здание существует.
- **`BUILDINGS`** — структура, cost из существующих ресурсов, tech-требования
  валидны, max > 0.
- **`TECHS`** — структура (массив из 6 элементов), id уникальны, era в
  [0,11], 3 базовых с cost=0, зависимости ссылаются на существующие техи.
- **`ERA_GATES`** — 12 элементов, первый null, остальные — валидные техи.
- **`STAGES`** — 11 элементов по 3 поля.
- **`DIFF`** — три сложности, каждая с mort/kn/food/aggr, hard сложнее soft.
- **`JOBS`** — структура, навыки существуют в SKILLS, tech в TECHS, y(s)
  возвращает валидные ресурсы.
- **`AI_PATH`** — только техи с era≥0 и cost>0.

---

## Как добавлять свои тесты

1. Создай файл `test/<имя>.test.mjs` (расширение `.mjs` обязательно —
   Vitest 5 не работает с `require('vitest')` в CommonJS).
2. Вверху:
   ```js
   import { describe, it, expect, beforeEach } from 'vitest';
   ```
3. Все игровые функции и данные уже в `globalThis` — обращайся к ним
   напрямую: `clamp(...)`, `RES`, `JOBS` и т.д.
4. Если функции dependят от состояния `S`, используй хелпер:
   ```js
   const __setS = globalThis.__setS;
   beforeEach(() => __setS());          // пустое состояние
   // или с override:
   __setS({ era: 3, tech: { farming: 1 } });
   ```
5. Запусти: `npx vitest run test/<имя>.test.mjs`.

### Что НЕ стоит тестировать

- `js/ui.js` и `js/main.js` — они сразу обращаются к конкретным
  DOM-элементам (`#embers`, `#title`, `#btnStart` и т.д.) и запускают
  `requestAnimationFrame`. Это не «логика», а презентация — её лучше
  тестировать руками в браузере или через Playwright.
- `js/audio.js` — звук. Мокать `AudioContext` ради тестов тона не имеет
  практического смысла.

---

## Возможные проблемы

### «Cannot find module 'vitest'»

→ Не выполнен `npm install`. Запусти его в папке с игрой.

### «Cannot find module 'jsdom'»

→ `npm install --save-dev jsdom`. В `package.json` он уже прописан, но
если что-то сломалось — переустанови.

### Тесты падают с «ReferenceError: document is not defined»

→ Vitest не подхватил `environment: 'jsdom'`. Проверь, что файл
`vitest.config.mjs` существует в корне и содержит `test.environment: 'jsdom'`.

### «Vitest cannot be imported in a CommonJS module using require()»

→ Тестовые файлы должны иметь расширение `.mjs`, не `.js`. Либо
используй `import { describe, it, expect } from 'vitest'` в `.mjs`.

### После патчей игра в браузере ведёт себя странно

→ Запусти `node browser_check.mjs`. Если он говорит «✓ Браузер НЕ сломан»,
значит проблема в чём-то другом. Если падает — пришли вывод команды
разработчику тестов.

### Хочу проверить только один edge-кейс

→ Vitest поддерживает фильтр по имени теста:
```bash
npx vitest run -t "chance"           # все тесты со словом "chance"
npx vitest run -t "edge: пустая"     # конкретный тест
```

---

## Структура безопасного экспорта в каждом файле

| Файл | Что экспортируется |
|------|-------------------|
| `js/data.js` | `RES`, `FOOD_ORDER`, `RECIPES`, `SKILLS`, `JOBS`, `BUILDINGS`, `TECHS`, `AI_PATH`, `ERAS`, `ERA_GATES`, `STAGES`, `REGIONS`, `NAME_POOLS`, `NAMES_M`, `NAMES_F`, `SET_NAMES`, `TRAITS`, `EPITHETS`, `MOTTOS`, `ALIENS`, `SEASONS`, `SEASON_I`, `DIFF`, `DYN_COLORS`, `LOGCATS`, `EVOLVE_LVL`, `TICK_MS`, `SAVE_KEY`, `AI_EVENTS`, `smult` |
| `js/util.js` | Все утилиты + `S` через accessor (см. выше) |
| `js/audio.js` | `AU`, `audioInit`, `droneEra`, `tone`, `noiseHit`, `SFX` |
| `js/people.js` | `newPerson`, `inheritBirth`, `jobForSkill`, `foundDynasty`, `foundCadet`, `isCloseKin`, `heirPresumptive`, `autoJobFor`, `assignApprentices`, `mentorPass`, `birthRoll`, `cadetBirths`, `familyYear`, `killPerson`, `yearlyPeople`, `heirCandidates`, `crown` |
| `js/economy.js` | `toolMult`, `minerYields`, `produce`, `consume`, `autoCraftTick`, `buildTick`, `researchTick`, `updateEra` |
| `js/world.js` | `aiWeapon`, `aiTechIdx`, `genEntity`, `genRegion`, `aiTick`, `knMultAI`, `worldTick`, `warsTick`, `entAction` |
| `js/events.js` | `EVENTS`, `triggerEventById`, `maybeEvent`, `resolveChoice` |
| `js/ui.js` | (без экспорта — тестируется только в браузере) |
| `js/main.js` | (без экспорта — тестируется только в браузере) |

---

## Контакты

Если тесты падают или ведут себя странно — приложи к сообщению:
1. Вывод `npm test` (или `npx vitest run`).
2. Вывод `node browser_check.mjs`.
3. Версию Node.js (`node --version`).
