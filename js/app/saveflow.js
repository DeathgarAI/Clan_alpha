"use strict";
/* js/app/saveflow.js — сохранения (план «Переезд на ES», 5.3, задача № 5
 * очереди): выделено из main.js. Сериализация (saveReplacer/
 * buildSavePayload), автосейв (save), чтение и загрузка (readStoredSave/
 * loadSave/loadSaveFromJsonText/resumeGame), обмен файлами (exportSaveFile/
 * openImportPicker) и каталог сохранений (pickSavesFolder/
 * openSavesDirModal, savesDirHandle). */
import {
  SAVE_KEY,
} from "../data.js";
import {
  S, setS,
} from "../state.js";
import {
  $,
} from "../core/dom.js";
import {
  esc,
} from "../core/format.js";
import {
  getRng, mulberry32, setRng,
} from "../core/rng.js";
import {
  invalidateDynIndex, setPausePrefs, submitted, toast,
} from "../util.js";
import {
  loadPrefs, migrateSave, validateSaveData,
} from "../storage.js";
import {
  AU, audioInit, droneEra,
} from "../audio.js";
import {
  rebuildTerritory,
} from "../map.js";
import {
  closeModal, openModal, openProclaim, openSuccession, showGameOver,
} from "../modals.js";
import {
  layout, markAll, rebuildLog, renderAll, renderDecision, renderFilters,
} from "../ui.js";

import {
  resetLoopTimers,
} from "./loop.js";

let savesDirHandle = null;

function saveReplacer(key, val) {
  if (key && key[0] === "_") return undefined;
  return val;
}

function buildSavePayload() {
  if (!S) return null;
  const curRng = typeof getRng === "function" ? getRng() : null;
  if (curRng && typeof curRng.getState === "function") {
    S.rngState = curRng.getState();
  }
  return JSON.stringify(S, saveReplacer);
}

function saveFileName() {
  const base =
    (S && S.setName ? S.setName : "rod")
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
      .trim() || "rod";
  const y = S ? Math.floor(S.tick / 4) + 1 : 1;
  return `rod_${base}_y${y}.json`;
}

async function writeSaveToDir(json, filename) {
  if (!savesDirHandle) return false;
  try {
    const perm = await savesDirHandle.queryPermission({ mode: "readwrite" });
    if (perm !== "granted") {
      const req = await savesDirHandle.requestPermission({ mode: "readwrite" });
      if (req !== "granted") return false;
    }
    const fh = await savesDirHandle.getFileHandle(filename, { create: true });
    const w = await fh.createWritable();
    await w.write(json);
    await w.close();
    return true;
  } catch (e) {
    return false;
  }
}

async function exportSaveFile() {
  const json = buildSavePayload();
  if (!json) return;
  const fname = saveFileName();
  if (savesDirHandle && (await writeSaveToDir(json, fname))) {
    toast(`Сохранено в папку: ${fname}`, "ok", "📁");
    return;
  }
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fname;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast(`Файл скачан: ${fname}`, "ok", "📤");
}

async function pickSavesFolder() {
  if (
    typeof window.showDirectoryPicker !== "function" ||
    location.protocol === "file:"
  ) {
    toast(
      "Выбор папки напрямую работает через http://localhost (не file://)",
      "warn",
    );
    return;
  }
  try {
    savesDirHandle = await window.showDirectoryPicker({
      id: "rod_saves",
      mode: "readwrite",
    });
    const btn = $("btnPickSavesDir");
    if (btn) btn.textContent = `📁 Папка: ${savesDirHandle.name}`;
    toast(`Папка подключена: ${savesDirHandle.name}`, "ok", "📁");
    if (S) await exportSaveFile();
  } catch (e) {
    if (e && e.name !== "AbortError")
      toast("Не удалось подключить папку", "warn");
  }
}

function loadSaveFromJsonText(text) {
  try {
    const parsed = JSON.parse(String(text || ""));
    if (typeof validateSaveData === "function" && !validateSaveData(parsed)) {
      toast("Этот JSON не является сохранением игры РОД", "bad");
      return false;
    }
    const d = migrateSave(parsed);
    if (!d) {
      toast("Повреждённое или неподходящее сохранение", "bad");
      return false;
    }
    setS(d);
    rebuildTerritory();
    save(true);
    closeModal();
    resumeGame();
    toast("Летопись загружена из файла", "ok", "📂");
    return true;
  } catch (err) {
    toast("Не удалось прочитать JSON-файл сохранения", "bad");
    return false;
  }
}

async function openImportPicker() {
  if (
    typeof window.showOpenFilePicker === "function" &&
    location.protocol !== "file:"
  ) {
    try {
      const [fh] = await window.showOpenFilePicker({
        id: "rod_saves",
        startIn: savesDirHandle || undefined,
        types: [
          {
            description: "Сохранения РОД (*.json)",
            accept: { "application/json": [".json"] },
          },
        ],
        multiple: false,
      });
      if (!fh) return;
      const f = await fh.getFile();
      if (f.size <= 0 || f.size > 10 * 1024 * 1024) {
        toast("Недопустимый размер файла сохранения", "bad");
        return;
      }
      loadSaveFromJsonText(await f.text());
      return;
    } catch (e) {
      if (e && e.name === "AbortError") return;
    }
  }
  const inp = $("inSaveFile");
  if (inp) {
    inp.value = "";
    inp.click();
  }
}

async function openSavesDirModal() {
  if (!savesDirHandle) {
    await openImportPicker();
    return;
  }
  try {
    const perm = await savesDirHandle.queryPermission({ mode: "read" });
    if (perm !== "granted") {
      const req = await savesDirHandle.requestPermission({ mode: "read" });
      if (req !== "granted") return;
    }
    const files = [];
    for await (const [name, handle] of savesDirHandle.entries()) {
      if (handle.kind === "file" && /\.json$/i.test(name)) files.push(name);
    }
    files.sort().reverse();
    const listHtml = files.length
      ? files
          .map(
            (n) =>
              `<button class="btn" style="justify-content:flex-start;width:100%;text-align:left" data-a="loadDirSave" data-name="${esc(n)}">📜 ${esc(n)}</button>`,
          )
          .join("")
      : `<p class="hint">В папке ${esc(savesDirHandle.name)} пока нет .json сохранений.</p>`;
    openModal(
      `<h2>📂 Сохранения (${esc(savesDirHandle.name)})</h2>
       <div style="display:flex;flex-direction:column;gap:8px;max-height:300px;overflow:auto;margin:12px 0">${listHtml}</div>
       <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
         <button class="btn" data-a="importSavePicker">Выбрать другой файл…</button>
         <button class="btn btn-p" data-a="modalClose">Отмена</button>
       </div>`,
      true,
    );
  } catch (e) {
    await openImportPicker();
  }
}

function isQuotaError(e) {
  return !!(
    e &&
    (e.name === "QuotaExceededError" ||
      e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      e.code === 22 ||
      e.code === 1014)
  );
}

function save(silent) {
  if (!S) return false;
  const tmpKey = SAVE_KEY + "_tmp";
  let tmpWritten = false;
  try {
    const json = buildSavePayload();
    if (!json) return false;
    localStorage.setItem(tmpKey, json);
    tmpWritten = true;
    localStorage.removeItem(SAVE_KEY);
    localStorage.setItem(SAVE_KEY, json);
    localStorage.removeItem(tmpKey);
    if (savesDirHandle) {
      writeSaveToDir(json, silent ? "autosave.json" : saveFileName());
    }
    if (!silent) toast("Летопись сохранена", "ok", "💾");
    const dot = $("saveDot");
    if (dot) {
      dot.classList.add("flash");
      setTimeout(() => dot.classList.remove("flash"), 900);
    }
    return true;
  } catch (e) {
    if (tmpWritten) {
      try {
        if (localStorage.getItem(SAVE_KEY)) localStorage.removeItem(tmpKey);
      } catch (_) {}
    }
    if (isQuotaError(e)) {
      console.error("Ошибка сохранения (квота localStorage):", e);
      toast("Хранилище переполнено — экспортируйте сейв в файл", "bad", "💾");
    } else {
      console.error("Ошибка сохранения:", e);
      if (!silent) toast("Не удалось сохранить летопись", "bad", "💾");
    }
    return false;
  }
}

function readStoredSave() {
  const keys = [
    SAVE_KEY,
    SAVE_KEY + "_tmp",
    "rod_chronicle_v3",
    "rod_chronicle_v2",
    "rod_chronicle",
  ];
  for (const k of keys) {
    try {
      const raw = localStorage.getItem(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (typeof validateSaveData === "function" && !validateSaveData(parsed))
        continue;
      const d = migrateSave(parsed);
      if (d) return d;
    } catch (_) {}
  }
  return null;
}

function loadSave() {
  const d = readStoredSave();
  if (!d) return false;
  setS(d);
  rebuildTerritory();
  return true;
}

function resumeGame() {
  setPausePrefs(loadPrefs());
  resetLoopTimers();
  $("title").classList.add("hidden");
  $("app").classList.add("on");
  document.body.dataset.era = String(S.era);
  if (typeof invalidateDynIndex === "function") invalidateDynIndex();
  if (S.rngSeed != null) setRng(mulberry32(S.rngSeed, S.rngState));
  audioInit();
  if (AU.ctx && AU.ctx.state === "suspended") AU.ctx.resume();
  droneEra(S.era);
  if (AU.master) AU.master.gain.value = S.muted ? 0 : 0.5;
  $("muteBtn").textContent = S.muted ? "🔇" : "🔊";
  if (
    (!S.decisionQueue || !S.decisionQueue.length) &&
    !S.pendingDecision &&
    $("decision")
  )
    $("decision").innerHTML = "";
  if (!S.gameOver && !S.succession && !S.pendingProclaim) closeModal();
  if (
    S.world &&
    Array.isArray(S.world.ents) &&
    S.world.ents.length > 0 &&
    submitted().length === S.world.ents.length
  ) {
    S.map.tiles.forEach((t) => (t.owned = true));
    rebuildTerritory();
  }
  document
    .querySelectorAll(".spd")
    .forEach((b) => b.classList.toggle("sel", +b.dataset.id === S.speed));
  markAll();
  renderFilters();
  layout();
  renderAll();
  rebuildLog();
  if (S.gameOver) showGameOver();
  else if (S.succession) openSuccession(S.succession.cause);
  else if (S.pendingProclaim) openProclaim();
  else if (S.pendingDecision) renderDecision();
}
export {
  buildSavePayload, exportSaveFile, loadSave, loadSaveFromJsonText, openImportPicker, openSavesDirModal, pickSavesFolder, readStoredSave, resumeGame, save, savesDirHandle,
};
