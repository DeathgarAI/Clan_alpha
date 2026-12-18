// eslint.config.js — задача № 0 очереди работ плана «Переезд на ES»:
// ESLint с предупреждением import/no-cycle (циклы этапа 1 известны и
// сохраняются сознательно — разрыв запланирован на этапы 2–3) и лимитом
// max-lines как предупреждением (крупные файлы делятся на этапе 2).
import js from "@eslint/js";
import importPlugin from "eslint-plugin-import";

const browserGlobals = {
  window: "readonly",
  document: "readonly",
  localStorage: "readonly",
  sessionStorage: "readonly",
  navigator: "readonly",
  location: "readonly",
  history: "readonly",
  performance: "readonly",
  getComputedStyle: "readonly",
  requestAnimationFrame: "readonly",
  cancelAnimationFrame: "readonly",
  setTimeout: "readonly",
  setInterval: "readonly",
  clearTimeout: "readonly",
  clearInterval: "readonly",
  queueMicrotask: "readonly",
  FileReader: "readonly",
  AudioContext: "readonly",
  webkitAudioContext: "readonly",
  Blob: "readonly",
  URL: "readonly",
  innerWidth: "readonly",
  innerHeight: "readonly",
  devicePixelRatio: "readonly",
  matchMedia: "readonly",
  alert: "readonly",
  console: "readonly",
};

export default [
  { ignores: ["dist/**", "node_modules/**"] },
  js.configs.recommended,
  {
    files: ["js/**/*.js", "test/**/*.{js,mjs}", "scripts/**/*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: browserGlobals,
    },
    plugins: { import: importPlugin },
    rules: {
      // Циклы этапа 1: известны (раздел 6 и 16.5 плана), разрыв — этапы 2–3.
      "import/no-cycle": "warn",
      // Крупные файлы — предупреждение; деление на модули — этап 2 (раздел 5).
      "max-lines": [
        "warn",
        { max: 1200, skipBlankLines: true, skipComments: true },
      ],
      // Конвертер ESM добавляет импорты по всему графу использования —
      // «неиспользованные» импорты допустимы до этапа 2.
      "no-unused-vars": "off",
      /* Стиль существующей кодовой базы (не трогаем на этапе 1):
       * пустые catch (e) {} — намеренный приём, санитайзеры управляющих
       * символов, sparse-массивы данных, константные условия-guard'ы. */
      "no-empty": "off",
      "no-control-regex": "off",
      "no-sparse-arrays": "off",
      "no-constant-condition": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: { process: "readonly", console: "readonly" } },
  },
  {
    // Корневые отладочные скрипты (debug_balance.mjs, diag_science.mjs) —
    // Node CLI: нужны process и console; браузерные глобалы им подставляет
    // headless-загрузчик в рантайме, lint их не видит и не должен.
    files: ["*.mjs"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
      globals: { process: "readonly", console: "readonly" },
    },
  },
];
