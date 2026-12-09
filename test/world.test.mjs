/* Тесты js/world.js — соседние племена и ИИ.
 * Покрываем: aiWeapon, aiTechIdx, knMultAI.
 *
 * Запуск: npx vitest run test/world.test.mjs
 */
import { describe, it, expect } from 'vitest';

describe('aiWeapon — множитель силы оружия по эпохам', () => {
  // function aiWeapon(era){return era>=6?3.2:era>=3?2.4:era>=2?1.7:1.25}
  it('era 0-1: 1.25', () => {
    expect(aiWeapon(0)).toBe(1.25);
    expect(aiWeapon(1)).toBe(1.25);
  });
  it('era 2: 1.7', () => {
    expect(aiWeapon(2)).toBe(1.7);
  });
  it('era 3-5: 2.4', () => {
    expect(aiWeapon(3)).toBe(2.4);
    expect(aiWeapon(5)).toBe(2.4);
  });
  it('era 6+: 3.2', () => {
    expect(aiWeapon(6)).toBe(3.2);
    expect(aiWeapon(11)).toBe(3.2);
  });
  it('edge: отрицательная era → 1.25 (все пороги не пройдены)', () => {
    expect(aiWeapon(-5)).toBe(1.25);
  });
});

describe('aiTechIdx — индекс технологии ИИ по эпохе', () => {
  // Считает сколько техов из AI_PATH имеют t[2] <= era
  it('era 0: 5 техник с era=0 и cost>0 (drying, sewing, traps, dog, pottery)', () => {
    // aiTechIdx считает сколько тех из AI_PATH имеют t[2] <= era.
    // AI_PATH = TECHS.filter(t => t[3] > 0). 5 техов с era=0 имеют cost>0.
    expect(aiTechIdx(0)).toBe(5);
  });
  it('монотонно растёт с эпохой', () => {
    let prev = -1;
    for (let e = 0; e <= 11; e++) {
      const idx = aiTechIdx(e);
      expect(idx).toBeGreaterThanOrEqual(prev);
      prev = idx;
    }
  });
  it('era 11: ровно AI_PATH.length', () => {
    expect(aiTechIdx(11)).toBe(AI_PATH.length);
  });
  it('не превышает длину AI_PATH', () => {
    for (let e = 0; e <= 11; e++) {
      expect(aiTechIdx(e)).toBeLessThanOrEqual(AI_PATH.length);
    }
  });
  it('edge: отрицательная era → 0', () => {
    expect(aiTechIdx(-1)).toBe(0);
  });
});

describe('knMultAI — множитель знаний ИИ', () => {
  // function knMultAI(e){return 1+Math.min(2,e.pop*.008)}
  it('pop 0 → 1', () => {
    expect(knMultAI({ pop: 0 })).toBe(1);
  });
  it('pop 100 → 1.8 (1 + min(2, 100*0.008)=1+0.8)', () => {
    expect(knMultAI({ pop: 100 })).toBeCloseTo(1.8, 5);
  });
  it('поп 250 → 3 (1 + min(2, 250*0.008)=1+2=3, лимит)', () => {
    expect(knMultAI({ pop: 250 })).toBe(3);
  });
  it('поп 1000 → 3 (лимит 3 не превышается)', () => {
    expect(knMultAI({ pop: 1000 })).toBe(3);
  });
  it('монотонно растёт до лимита', () => {
    let prev = 0;
    for (let p = 0; p <= 300; p += 10) {
      const v = knMultAI({ pop: p });
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});
