// Behaviour of the engine around the positions that validacion.mjs measures:
// angles, calendar, ΔT, event search. Known dates: USNO / IMCCE almanacs.
//   node --test tests/*.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../vsop87.js';
import '../astro.js';

const { Astro } = globalThis;
const day = iso => (Date.parse(iso) - Date.UTC(2000, 0, 1, 12)) / 864e5;
const minutes = (a, iso) => Math.abs(a - Astro.deltaT(a) / 86400 - day(iso)) * 1440;

test('wrapPi leaves any angle within half a turn, and the same angle', () => {
  for (let x = -50; x <= 50; x += 0.37) {
    const w = Astro.wrapPi(x);
    assert.ok(Math.abs(w) <= Math.PI + 1e-12);
    assert.ok(Math.abs(Math.sin(w) - Math.sin(x)) < 1e-12 && Math.abs(Math.cos(w) - Math.cos(x)) < 1e-12);
  }
});

test('dates go to days and back, leap years included', () => {
  assert.equal(Astro.fromDate(2000, 1, 1), 0);
  assert.equal(Astro.fromDate(1900, 3, 1) - Astro.fromDate(1900, 2, 28), 1);
  assert.equal(Astro.fromDate(2024, 3, 1) - Astro.fromDate(2024, 2, 28), 2);
  for (const [y, m, d] of [[1800, 1, 1], [1999, 12, 31], [2050, 12, 31]]) {
    assert.equal(Astro.toDate(Astro.fromDate(y, m, d)).toISOString(), new Date(Date.UTC(y, m - 1, d, 12)).toISOString());
  }
  assert.ok(Astro.fromDate(1800, 1, 1) >= Astro.RANGE.from && Astro.fromDate(2050, 12, 31) <= Astro.RANGE.to);
});

test('ΔT has no jumps and stays finite outside its table', () => {
  for (let d = Astro.RANGE.from; d < Astro.RANGE.to; d += 30) {
    assert.ok(Math.abs(Astro.deltaT(d + 30) - Astro.deltaT(d)) < 0.2, `day ${d}`);
  }
  assert.ok(Math.abs(Astro.deltaT(0) - 63.8) < 0.01);
  assert.ok(Math.abs(Astro.deltaT(Astro.fromDate(2026, 1, 1)) - 69.2) < 1);   // measured by the IERS
  for (const d of [-1e6, 1e6]) assert.ok(Number.isFinite(Astro.deltaT(d)));
});

test('the equinoxes and solstices of 2026 fall on their minute', () => {
  const when = ['2026-03-20T14:46Z', '2026-06-21T08:25Z', '2026-09-23T00:05Z', '2026-12-21T20:50Z'];
  for (const [k, iso] of when.entries()) {
    const [found, ...rest] = Astro.crossings(d => Astro.wrapPi(Astro.sun(d).lon - k * Math.PI / 2), day(iso) - 5, day(iso) + 5, 1);
    assert.equal(rest.length, 0);
    assert.ok(minutes(found, iso) < 1.5, `${iso}: ${minutes(found, iso)} min`);
  }
});

test('the equation of time crosses zero four times and has its known extremes', () => {
  const eq = d => Astro.sun(d).eqTime;
  const from = Astro.fromDate(2026, 1, 1), to = Astro.fromDate(2026, 12, 31);
  assert.equal(Astro.crossings(eq, from, to, 5).length, 4);
  const year = Array.from({ length: 365 }, (_, k) => eq(from + k) * 1440 / Astro.TAU);
  assert.ok(Math.abs(Math.min(...year) + 14.2) < 0.1, `${Math.min(...year)}`);
  assert.ok(Math.abs(Math.max(...year) - 16.4) < 0.1, `${Math.max(...year)}`);
});

test('its two causes add up to the whole, within the classic series', () => {
  for (let d = 9500; d < 9865; d += 7) {
    const s = Astro.sun(d);
    assert.ok(Math.abs(s.exc + s.obl - s.eqTime) * 86400 / Astro.TAU < 5, `day ${d}`);
  }
});

test('known conjunctions, oppositions and stations are found', () => {
  const one = (list, iso, type) => {
    const near = list.filter(e => Math.abs(e.day - day(iso)) < 1 && (!type || e.type === type));
    assert.equal(near.length, 1, `${iso}: ${list.map(e => Astro.toDate(e.day).toISOString())}`);
  };
  const y = n => Astro.fromDate(n, 1, 1);
  one(Astro.inferiorConjunctions('venus', y(2025), y(2026)), '2025-03-23T01:00Z');
  one(Astro.oppositions('mars', y(2025), y(2026)), '2025-01-16T02:30Z');
  one(Astro.oppositions('saturn', y(2025), y(2026)), '2025-09-21T05:45Z');
  one(Astro.stations('mars', y(2024), y(2026)), '2024-12-07T00:00Z', 'retro');
  one(Astro.stations('mars', y(2024), y(2026)), '2025-02-24T00:00Z', 'direct');
});

test('stations take turns, and an inner planet never opposes the Sun', () => {
  for (const id of Astro.PLANET_IDS) {
    const types = Astro.stations(id, 9000, 9000 + 4 * Astro.synodic(id)).map(s => s.type);
    assert.ok(types.length >= 7, `${id}: ${types.length}`);
    for (let k = 1; k < types.length; k++) assert.notEqual(types[k], types[k - 1], id);
  }
  for (const id of ['mercury', 'venus']) assert.equal(Astro.oppositions(id, 9000, 9700).length, 0);
});

test('a search does not take the jump from +180° to −180° for a crossing', () => {
  assert.deepEqual(Astro.crossings(d => Astro.wrapPi(d + Math.PI), -1, 1, 0.3), []);
  const [root] = Astro.crossings(d => Math.sin(d), 3, 3.5, 0.5);
  assert.ok(Math.abs(root - Math.PI) < 1e-5);
});
