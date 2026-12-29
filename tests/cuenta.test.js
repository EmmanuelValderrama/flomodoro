import {test, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import '../cuenta.js';

const C = globalThis.FlowCloud;
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const session = (id, over = {}) => ({
  id, taskTitle: 'Cálculo', category: 'STUDY', subTag: 'Examen', location: 'Casa', startedAtMillis: 1e12, endedAtMillis: 1e12 + 15e5,
  focusSeconds: 1500, earnedBreakSeconds: 300, actualBreakSeconds: 280, pausedSeconds: 0, breakRatioDivisor: 5,
  focusQuality: 4, distractionCount: 1, notes: 'Bien', isManualEntry: false, ...over,
});
const prefs = (over = {}) => ({
  breakRatioDivisor: 5, dailyGoalMinutes: 120, customTags: [], dismissedTags: [], savedLocations: [], dismissedLocations: [], ...over,
});
const reply = (status, body, headers) => {
  globalThis.fetch = async () => new Response(body === undefined ? null : JSON.stringify(body), {status, headers});
};

test('valida usuario, contraseña y nombre con las reglas de la API', () => {
  for (const ok of ['ana', 'Ana_2.b-c', 'a'.repeat(30)]) assert.equal(C.validateUser(ok), '');
  for (const bad of ['an', 'a'.repeat(31), 'josé', 'ana maria', 'ana@x']) assert.notEqual(C.validateUser(bad), '');
  assert.equal(C.validatePassword('12345678'), '');
  assert.notEqual(C.validatePassword('1234567'), '');
  assert.notEqual(C.validatePassword('a'.repeat(129)), '');
  assert.notEqual(C.validateName('a'.repeat(41)), '');
});

test('cada error de la API tiene su mensaje en español', async () => {
  const fail = async (status, call, headers, body = {}) => {
    reply(status, body, headers);
    return call().then(() => assert.fail(), (e) => e);
  };
  const login = () => C.api.login('ana', 'x');
  const register = () => C.api.register('ana', 'x');
  assert.match((await fail(401, login)).message, /incorrectos/);
  assert.match((await fail(401, () => C.api.me('t'))).message, /caducó/);
  assert.match((await fail(403, register)).message, /cerrado/);
  assert.match((await fail(409, register)).message, /ya existe/);
  assert.match((await fail(422, register)).message, /no válidos/);
  assert.match((await fail(429, login, {'Retry-After': '90'})).message, /Espera 2 minutos/);
  assert.match((await fail(429, login, {'Retry-After': '30'})).message, /Espera 30 segundos/);
  const conflict = await fail(409, () => C.api.putProgress('t', {}, 1), {}, {actual: {datos: null, version: 3}});
  assert.equal(conflict.current.version, 3);
  globalThis.fetch = async () => { throw new TypeError('x'); };
  assert.equal((await login().catch((e) => e)).status, 0);
});

test('los datos sobreviven intactos al viaje de ida y vuelta, junto a los de otras apps', () => {
  const local = {sessions: [session('a'), session('b', {category: 'WORK', isManualEntry: true})], prefs: prefs({customTags: ['Mate']})};
  const {data, rest} = C.decodeData(JSON.parse(JSON.stringify(C.encodeData(local, {piano: {nivel: 3}}))));
  assert.deepEqual(data, local);
  assert.deepEqual(rest, {piano: {nivel: 3}});
  assert.equal(C.decodeData(null).data, null);
  assert.deepEqual(C.decodeData({piano: 1}), {data: null, rest: {piano: 1}});
});

test('unir conserva las sesiones y etiquetas de ambos lados sin duplicar', () => {
  const merged = C.mergeData(
    {sessions: [session('a', {notes: 'local'}), session('b')], prefs: prefs({customTags: ['Mate'], dailyGoalMinutes: 60})},
    {sessions: [session('a', {notes: 'remota'}), session('c')], prefs: prefs({customTags: ['mate', 'Física']})},
  );
  assert.deepEqual(merged.sessions.map((s) => s.id).sort(), ['a', 'b', 'c']);
  assert.equal(merged.sessions.find((s) => s.id === 'a').notes, 'local');
  assert.deepEqual(merged.prefs.customTags, ['Mate', 'Física']);
  assert.equal(merged.prefs.dailyGoalMinutes, 60);
});

test('la huella solo cambia si cambian nuestros datos', () => {
  const data = {sessions: [session('a')], prefs: prefs()};
  const back = C.decodeData(JSON.parse(JSON.stringify(C.encodeData(data, {piano: 1})))).data;
  assert.equal(C.fingerprint(data), C.fingerprint(back));
  assert.notEqual(C.fingerprint(data), C.fingerprint({...data, sessions: []}));
});
