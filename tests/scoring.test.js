// Scoring tests on synthetic, obviously fictional profiles.
// Run: node --test tests/
// Item ids only; no item text and no thresholds live in this file.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const zlib = require('node:zlib');
const path = require('node:path');

global.window = {};
require(path.join(__dirname, '..', 'site', 'data.js'));
const data = JSON.parse(zlib.gunzipSync(Buffer.from(global.window.NM_DATA, 'base64')));
const S = require(path.join(__dirname, '..', 'site', 'scoring.js'));

const ASD = ['A1', 'A2', 'A3', 'A4', 'A5'];
const ADHD = ['H1', 'H2', 'H3', 'H5'];

/** Raw answer giving keyed value t (0..1) for an item. */
function rawFor(item, t) {
  const max = data.scales[item.scale].max;
  return Math.round((item.rev ? 1 - t : t) * max);
}

/**
 * Build answers. `level(item)` returns a keyed target 0..1, or null for
 * "I don't know". Infrequency items get `trap` (keyed target, default 0).
 */
function build(level, { trap = 0 } = {}) {
  const answers = {};
  for (const item of data.items) {
    const t = item.trap ? trap : level(item);
    answers[item.id] = t === null ? null : rawFor(item, t);
  }
  return answers;
}

const neutralLevel = (item) => {
  if (item.part === 'S') return 0;
  if (item.dim === 'D') return 0;
  return 0.25;
};

function asdLevel(item) {
  if (ASD.includes(item.dim) || item.dim === 'C') return 1;
  if (item.dim === 'EA') return 1;
  if (item.dim === 'EH' || item.dim === 'EX') return 0;
  if (item.part === 'R') return 0.67;
  if (item.part === 'S' || item.dim === 'D') return 0;
  return 0.1;
}

function adhdLevel(item) {
  if (ADHD.includes(item.dim)) return 1;
  if (item.dim === 'EH') return 1;
  if (item.dim === 'EA') return 0;
  if (item.part === 'R') return 0.67;
  if (item.part === 'S' || item.dim === 'D') return 0;
  return 0.1;
}

test('bundle is complete and ordered', () => {
  const ids = new Set(data.items.map((i) => i.id));
  const ordered = [...data.order.Q, ...data.order.E, ...data.order.R, ...data.order.S];
  assert.strictEqual(new Set(ordered).size, ordered.length, 'no duplicates in order');
  assert.strictEqual(ordered.length, ids.size, 'every item ordered once');
  for (const p of Object.values(data.pairs)) {
    assert.ok(Math.abs(data.order.Q.indexOf(p.a) - data.order.Q.indexOf(p.b)) >= 25, 'pairs far apart');
  }
});

test('neutral profile: nothing marked, high reliability', () => {
  const r = S.score(data, { answers: build(neutralLevel) });
  assert.strictEqual(r.profiles.TSA.status, 'faible');
  assert.strictEqual(r.profiles.TDAH.status, 'faible');
  assert.strictEqual(r.reliability.level, 'elevee');
  assert.deepStrictEqual(r.flags, []);
  assert.strictEqual(r.support, false);
});

test('fictional ASD profile is marked, ADHD is not', () => {
  const r = S.score(data, { answers: build(asdLevel) });
  for (const d of ASD) assert.strictEqual(r.dims[d].level, 'marque', d);
  assert.strictEqual(r.childhood.EA.status, 'present');
  assert.strictEqual(r.profiles.TSA.status, 'marque');
  assert.strictEqual(r.profiles.TDAH.status, 'faible');
  assert.strictEqual(r.reliability.level, 'elevee');
  assert.strictEqual(r.reliability.components.incoherence.count, 0);
});

test('fictional ADHD profile is marked, ASD is not', () => {
  const r = S.score(data, { answers: build(adhdLevel) });
  assert.strictEqual(r.profiles.TDAH.status, 'marque');
  assert.strictEqual(r.profiles.TSA.status, 'faible');
  assert.ok(r.impact.multi);
  assert.strictEqual(r.reliability.level, 'elevee');
});

test('emotional regulation never drives the ADHD profile', () => {
  const answers = build((item) => (item.dim === 'H4' ? 1 : neutralLevel(item)));
  const r = S.score(data, { answers });
  assert.strictEqual(r.dims.H4.level, 'marque');
  assert.strictEqual(r.profiles.TDAH.status, 'faible');
});

test('no childhood memories: profile not marked, childhood not assessable', () => {
  const answers = build((item) => (item.part === 'E' ? null : asdLevel(item)));
  const r = S.score(data, { answers });
  assert.strictEqual(r.childhood.EA.status, 'na');
  assert.notStrictEqual(r.profiles.TSA.status, 'marque');
  assert.ok(r.profiles.TSA.missing.includes('enfance_na'));
  assert.strictEqual(r.reliability.level, 'elevee', 'unknown childhood does not lower reliability');
});

test('maxing every answer, infrequency items included, gives limited reliability', () => {
  const answers = {};
  for (const item of data.items) answers[item.id] = data.scales[item.scale].max;
  const r = S.score(data, { answers });
  assert.strictEqual(r.reliability.level, 'limitee');
  assert.ok(r.reliability.components.traps.points > 0);
  assert.ok(r.reliability.components.incoherence.count >= 4);
});

test('a severe but consistent profile is not penalized', () => {
  const r = S.score(data, { answers: build((i) => Math.max(asdLevel(i), adhdLevel(i))) });
  assert.strictEqual(r.profiles.TSA.status, 'marque');
  assert.strictEqual(r.profiles.TDAH.status, 'marque');
  assert.strictEqual(r.reliability.components.over.points, 0, 'no trap, no over-endorsement point');
  assert.strictEqual(r.reliability.level, 'elevee');
});

test('very fast answers add a pace point', () => {
  const answers = build(neutralLevel);
  const times = Object.fromEntries(Object.keys(answers).map((id) => [id, 300]));
  const r = S.score(data, { answers, times });
  assert.strictEqual(r.reliability.components.pace.points, 1);
});

test('informant confirming childhood gives a reliability bonus', () => {
  const answers = build(asdLevel);
  const enfance = { answers: Object.fromEntries(data.informant.enfance.map((i) => [i.id, i.dim === 'EA' ? 2 : 0])) };
  const actuel = { answers: Object.fromEntries(data.informant.actuel.map((i) => [i.id, ASD.includes(i.dim) ? 4 : 0])) };
  const r = S.score(data, { answers, informants: { actuel, enfance } });
  assert.ok(r.informant.enfance.convergent);
  assert.strictEqual(r.reliability.components.informant.points, data.config.reliability.informant_bonus);
  assert.strictEqual(r.informant.actuel.compare.A1, 'convergent');
});

test('camouflage alert on a moderate profile', () => {
  const answers = build((item) => {
    if (item.dim === 'C') return 1;
    if (item.dim === 'EA') return 0.5;
    if (ASD.includes(item.dim)) return 0.45;
    return neutralLevel(item);
  });
  const r = S.score(data, { answers });
  assert.notStrictEqual(r.profiles.TSA.status, 'marque');
  assert.ok(r.camouflage.alert);
});

test('differential answers raise flags and support', () => {
  const answers = build((item) => (item.dim === 'D' ? 1 : neutralLevel(item)));
  const r = S.score(data, { answers });
  assert.ok(r.flags.length >= 10);
  assert.ok(r.flags.every((f) => data.messages[f]), 'every flag has a message');
  assert.strictEqual(r.support, true);
});
