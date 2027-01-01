import {test} from 'node:test';
import assert from 'node:assert/strict';
import '../logic.js';

const L = globalThis.FlowLogic;
const DAY = L.FLOW_CONSTANTS.DAY_MILLIS;

const session = (over = {}) => ({
  category: 'STUDY', subTag: 'General', location: '', focusSeconds: 1500, earnedBreakSeconds: 300,
  actualBreakSeconds: 300, focusQuality: 4, distractionCount: 0,
  startedAtMillis: Date.now() - 1500e3, endedAtMillis: Date.now(), ...over,
});

test('las etapas cambian exactamente a los 10, 20 y 40 minutos', () => {
  const id = (s) => L.computeFlowStage(s).currentStage.id;
  assert.deepEqual([0, 599, 600, 1199, 1200, 2399, 2400].map(id),
    ['STRUGGLE', 'STRUGGLE', 'WARM_UP', 'WARM_UP', 'FLOW', 'FLOW', 'DEEP_FLOW']);
});

test('la marea sube un cuarto por etapa y se llena a los 90 minutos', () => {
  assert.deepEqual([0, 600, 1200, 2400, 5400, 99999].map(L.computeTideLevel), [0, 0.25, 0.5, 0.75, 1, 1]);
  let prev = -1;
  for (let s = 0; s <= 5400; s += 30) {
    const level = L.computeTideLevel(s);
    assert.ok(level > prev, `la marea debe subir en ${s}s`);
    prev = level;
  }
});

test('el descanso ganado respeta la proporción y el mínimo', () => {
  assert.equal(L.calculateEarnedBreakSeconds(3000, 5), 600);
  assert.equal(L.calculateEarnedBreakSeconds(60, 5), 30);
  assert.equal(L.calculateEarnedBreakSeconds(0, 5), 0);
});

test('un descanso olvidado registra solo lo programado', () => {
  assert.equal(L.recordedBreakSeconds(8 * 3600, 300), 300);
  assert.equal(L.recordedBreakSeconds(120, 300), 120);
  assert.equal(L.recordedBreakSeconds(-5, 300), 0);
});

test('la racha de días cuenta días seguidos y tolera que hoy esté vacío', () => {
  const at = (days) => session({endedAtMillis: L.startOfDayMillis(Date.now()) - days * DAY + 12 * 3600e3});
  assert.equal(L.computeStreakDays([at(1), at(2), at(3), at(5)], Date.now()), 3);
  assert.equal(L.computeStreakDays([at(2)], Date.now()), 0);
  assert.equal(L.computeLongestStreakDays([at(1), at(5), at(6), at(7), at(8)]), 4);
});

test('las estadísticas suman el periodo elegido', () => {
  const list = [session(), session({category: 'WORK', focusSeconds: 2700}), session({endedAtMillis: Date.now() - 60 * DAY})];
  const week = L.computeStats(list, 'WEEK', 120, 5);
  assert.equal(week.sessionCount, 2);
  assert.equal(week.totalFocusSeconds, 4200);
  assert.equal(week.flow20PlusRatePercent, 100);
  assert.equal(L.computeStats(list, 'ALL', 120, 5).sessionCount, 3);
  assert.equal(L.computeStats([], 'WEEK', 120, 5).sessionCount, 0);
});

test('las pausas son tiempo perdido y no descanso, también en sesiones antiguas', () => {
  const s = session({focusSeconds: 2400, earnedBreakSeconds: 480, actualBreakSeconds: 480 + 600, pausedSeconds: 600});
  const stats = L.computeStats([s, session()], 'TODAY', 120, 5);
  assert.equal(stats.totalBreakSeconds, 780);
  assert.equal(stats.breakAdherencePercent, 100);
  assert.equal(stats.totalLostSeconds, 600);
  assert.equal(stats.pausedSessionCount, 1);
  assert.equal(stats.dailySeries.at(-1).lostMinutes, 10);
  assert.equal(stats.timeOfDayInsights.reduce((a, b) => a + b.lostSeconds, 0), 600);
});

test('la comparación corta el periodo anterior a la misma hora', () => {
  const now = new Date(2026, 5, 17, 12).getTime(); // miércoles
  const at = (days, hour, over = {}) => session({endedAtMillis: new Date(2026, 5, 17 - days, hour).getTime(), ...over});
  const list = [at(0, 10), at(1, 11, {focusSeconds: 600, pausedSeconds: 60}), at(1, 18), at(8, 10), at(13, 10), at(14, 10)];
  const today = L.computeComparison(list, 'TODAY', now);
  assert.equal(today.current.focusSeconds, 1500);
  assert.deepEqual(today.previous, {focusSeconds: 600, sessionCount: 1, avgQuality: 4, lostSeconds: 60});
  const week = L.computeComparison(list, 'WEEK', now);
  assert.equal(week.current.sessionCount, 3);
  assert.equal(week.previous.sessionCount, 2);
  assert.equal(L.computeComparison(list, 'ALL', now), null);
});

test('el progreso agrupa por semanas de lunes a domingo y guarda los récords', () => {
  const now = new Date(2026, 5, 17, 12).getTime(); // miércoles
  const at = (day, focusSeconds) => session({endedAtMillis: new Date(2026, 5, day, 10).getTime(), focusSeconds});
  // lunes 15 y domingo 14 son semanas distintas; lunes 8 comparte semana con el domingo 14
  const p = L.computeProgress([at(15, 1000), at(14, 3000), at(8, 2000), at(8, 2500), at(1, 1500), at(17, 600)], now);
  assert.equal(p.weeks.length, 12);
  assert.deepEqual(p.weeks.slice(-3).map((w) => w.seconds), [1500, 7500, 1600]);
  assert.equal(p.avgWeekSeconds, 4500);
  const monday = p.weekdayAverages[0];
  assert.deepEqual([monday.label, monday.dayCount, monday.avgSeconds], ['Lunes', 3, Math.round(7000 / 3)]);
  assert.equal(p.weekdayAverages[2].avgSeconds, 0, 'hoy no cuenta en la media');
  assert.equal(p.records.bestDay.seconds, 4500);
  assert.equal(p.records.bestWeek.seconds, 7500);
  assert.equal(p.records.longestSession.seconds, 3000);
  assert.equal(p.records.totalSeconds, 10600);
});
