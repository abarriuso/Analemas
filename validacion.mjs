// Checks the orbital engine (astro.js, the same file the page runs) against
// independent references and exits with code 1 if any case is out of
// tolerance.
//   node validacion.mjs
//
// References: the full VSOP87B series for the truncated one; ERFA/SOFA test
// values and Meeus (1998) for nutation;
// NASA/JPL Horizons (DE441) for positions, the equation of time and events,
// stored in data/horizons.json by tools/fetch-horizons.mjs.
import { readFileSync } from 'node:fs';
import './vsop87.js';
import './astro.js';

const { Astro } = globalThis;
const REF = JSON.parse(readFileSync(new URL('./data/horizons.json', import.meta.url), 'utf8'));
const DEG = Math.PI / 180, ARCSEC = DEG / 3600, SEC_PER_RAD = 86400 / (2 * Math.PI);
const J2000 = 2451545.0;
let pass = true;
const check = (ok, msg) => { if (!ok) { pass = false; console.error('   FAIL: ' + msg); } };
const iso = jd => new Date((jd - 2440587.5) * 864e5).toISOString().slice(0, 16).replace('T', ' ');
const rms = xs => Math.sqrt(xs.reduce((sum, x) => sum + x * x, 0) / xs.length);
const minus = s => s.replace('-', '−');
const wrap180 = x => ((x % 360) + 540) % 360 - 180;

// Tolerances are 1.5 × the worst error measured when they were set, so that any
// regression in the pipeline shows up.

// ── 1. Truncated VSOP87 ─────────────────────────────────────────────────────
console.log('1. Heliocentric positions: truncated VSOP87B against the full series\n');
{
  // Full series (35 080 terms) evaluated once with the npm package astronomia,
  // at both ends of the range: x, y, z in au, J2000 ecliptic, by Julian day.
  const FULL_SERIES = {
    2378497: {
      mercury: [-0.22439568, 0.24174793, 0.04039646],
      venus: [-0.61987018, 0.36129651, 0.04061602],
      earth: [-0.23352429, 0.95508547, 0.00042528],
      mars: [-1.09100897, -1.11371091, 0.00403491],
      jupiter: [-0.03331877, 5.13240281, -0.01970395],
      saturn: [-5.68843951, 7.10825365, 0.09834626],
      uranus: [-18.27133573, 0.97954454, 0.24201025],
      neptune: [-20.30928985, -22.49499834, 0.93089502]
    },
    2469807: {
      mercury: [-0.16480158, 0.27480719, 0.03757178],
      venus: [0.13191816, -0.71525209, -0.01748263],
      earth: [-0.16299671, 0.96975823, -0.00011026],
      mars: [-1.54564906, -0.49753317, 0.02738814],
      jupiter: [-2.38764527, 4.66561736, 0.03388400],
      saturn: [4.76394258, -8.77503771, -0.03776505],
      uranus: [-17.82271645, 4.07352343, 0.24585264],
      neptune: [17.39921480, 24.19700160, -0.89923776]
    }
  };
  const TOLERANCE = 1.8; // arcsec, as seen from the Sun
  for (const [jd, planets] of Object.entries(FULL_SERIES)) {
    const errors = Object.entries(planets).map(([id, [x, y, z]]) => {
      const p = Astro.heliocentric(id, jd - J2000);
      const error = Math.hypot(p.x - x, p.y - y, p.z - z) / Math.hypot(x, y, z) / ARCSEC;
      check(error < TOLERANCE, `${id} on ${jd}: ${error.toFixed(2)}″ from the full series`);
      return `${id} ${error.toFixed(2)}″`;
    });
    console.log(`   ${iso(Number(jd)).slice(0, 10)}: ${errors.join(', ')}`);
  }

  // Velocity of the Earth against the slope of its position.
  const worst = Math.max(...Array.from({ length: 200 }, (_, k) => {
    const d = Astro.RANGE.from + k * 457.3, h = 0.02;
    const before = Astro.heliocentric('earth', d - h), after = Astro.heliocentric('earth', d + h);
    return Math.hypot(...['x', 'y', 'z'].map((axis, i) => (after[axis] - before[axis]) / (2 * h) - Astro.earthState(d).v[i]));
  }));
  const aberrationError = worst / 173.1446 / ARCSEC;
  console.log(`   Velocity of the Earth: changes the aberration by ${aberrationError.toFixed(4)}″ at most`);
  check(aberrationError < 0.0015, 'velocity of the Earth');
}

// ── 2. Nutation IAU 1980 ────────────────────────────────────────────────────
console.log('\n2. Nutation (IAU 1980, 106 terms)\n');
{
  // ERFA t_erfa_c.c, eraNut80(2400000.5, 53736.0).
  const n = Astro.nutation((2400000.5 + 53736.0 - J2000) / 36525);
  const e1 = Math.abs(n.dpsi - -0.000009643658353226563), e2 = Math.abs(n.deps - 0.4060051006879713e-4);
  console.log(`   ERFA test value:  Δψ ${n.dpsi.toExponential(10)} rad, Δε ${n.deps.toExponential(10)} rad (|error| ${Math.max(e1, e2).toExponential(1)})`);
  check(e1 < 1e-12 && e2 < 1e-12, 'nutation differs from ERFA');
  // Meeus (1998), example 22.a: 1987 April 10, 0h TD.
  const m = Astro.nutation((2446895.5 - J2000) / 36525);
  console.log(`   Meeus ex. 22.a:   Δψ ${(m.dpsi / ARCSEC).toFixed(3)}″ (−3.788″), Δε ${(m.deps / ARCSEC).toFixed(3)}″ (+9.443″)`);
  check(Math.abs(m.dpsi / ARCSEC + 3.788) < 0.001 && Math.abs(m.deps / ARCSEC - 9.443) < 0.001, 'Meeus example 22.a');
}

// ── 3. Apparent positions, 1800–2050 ────────────────────────────────────────
const POS_TOL = { sun: 1.1, mercury: 1.4, venus: 1.4, mars: 1.9, jupiter: 2.8, saturn: 1.8, uranus: 3.2, neptune: 3.5 };
console.log('\n3. Apparent geocentric α, δ against JPL Horizons, 1800–2050 (every 250 days)\n');
{
  const place = (body, d) => body === 'sun' ? Astro.sun(d) : Astro.geo(body, d);
  const separation = (g, ra, dec) => Math.hypot(wrap180(g.ra / DEG - ra) * Math.cos(dec * DEG), g.dec / DEG - dec) * 3600;
  for (const [body, tol] of Object.entries(POS_TOL)) {
    const errors = REF.positions[body].map(([jd, ra, dec]) => separation(place(body, jd - J2000), ra, dec));
    const max = Math.max(...errors), worst = REF.positions[body][errors.indexOf(max)][0];
    console.log(`   ${body.padEnd(8)} rms ${rms(errors).toFixed(2)}″   max ${max.toFixed(2)}″ (${iso(worst).slice(0, 10)})   tolerance ${tol}″`);
    check(max <= tol, `${body}: ${max.toFixed(2)}″ > ${tol}″`);
  }

  // Most of what is left for the Sun is not an error of the engine. Before 1962
  // Horizons uses the IAU 1976 precession, 0.30″ per century faster than the
  // IAU 2006 one; from 1962 on it adds the measured motion of the pole, and
  // there the mean difference must vanish. It reads 0.10″ without the rotation
  // from the VSOP87 equinox to the FK5 one.
  const since1962 = REF.positions.sun.filter(([jd]) => jd > 2437665);
  const mean = since1962.reduce((sum, [jd, ra, dec]) => {
    return sum + wrap180(Astro.sun(jd - J2000).ra / DEG - ra) * Math.cos(dec * DEG) * 3600;
  }, 0) / since1962.length;
  console.log(`   Sun since 1962: mean offset in right ascension ${minus(mean.toFixed(3))}″`);
  check(Math.abs(mean) < 0.03, `the equinox is off by ${mean.toFixed(3)}″`);
}

// ── 4. Equation of time ─────────────────────────────────────────────────────
console.log('\n4. Equation of time against JPL Horizons (sundial time at longitude 0, 12:00 UT)\n');
{
  // Horizons takes UT to be UTC from 1962 on: up to 0.36 s away from UT1 during
  // 2000, the difference that shows that year and hardly any in 2024.
  const TOLERANCE = { 1805: 0.15, 1900: 0.15, 1950: 0.15, 2000: 0.47, 2024: 0.15, 2050: 0.15 };
  const ttFromUt = jd => { const d = jd - J2000; return d + Astro.deltaT(d) / 86400; };
  let maxSeries = 0;
  for (const [year, rows] of Object.entries(REF.eot)) {
    if (!Array.isArray(rows)) continue;
    let max = 0;
    for (const [jd, sec] of rows) {
      const s = Astro.sun(ttFromUt(jd));
      max = Math.max(max, Math.abs(s.eqTime * SEC_PER_RAD - sec));
      maxSeries = Math.max(maxSeries, Math.abs((s.exc + s.obl - s.eqTime) * SEC_PER_RAD));
    }
    console.log(`   ${year}: max |ΔE| = ${max.toFixed(2)} s   tolerance ${TOLERANCE[year]} s   (ΔT ${minus(Astro.deltaT(rows[0][0] - J2000).toFixed(1))} s)`);
    check(max < TOLERANCE[year], `equation of time off by ${max.toFixed(2)} s in ${year}`);
  }
  console.log(`   Series E_exc + E_obl against the exact E: max ${maxSeries.toFixed(2)} s`);
  check(maxSeries < 2.4, 'series decomposition drifts from the exact equation of time');

  // Extremes in 2024, model and reference found the same way.
  const extremes = f => {
    const out = [];
    for (let i = 1; i < f.length - 1; i++) {
      const [a, b, c] = [f[i - 1][1], f[i][1], f[i + 1][1]];
      if ((b > a && b >= c) || (b < a && b <= c)) {
        const x = 0.5 * (a - c) / (a - 2 * b + c);
        out.push([f[i][0] + x * (f[1][0] - f[0][0]), b - 0.25 * (a - c) * x]);
      }
    }
    return out;
  };
  const d0 = Astro.fromDate(2024, 1, 1);
  const model = extremes(Array.from({ length: 367 }, (_, k) => [d0 + k + J2000, Astro.sun(ttFromUt(d0 + k + J2000)).eqTime * SEC_PER_RAD]));
  const ref = extremes(REF.eot[2024]);
  console.log('\n   2024 extremes (reference sampled every 5 days, parabolic peak):');
  check(model.length === 4 && ref.length === 4, 'expected four extremes in 2024');
  model.slice(0, 4).forEach(([jd, v], k) => {
    const r = ref[k];
    console.log(`   ${iso(jd).slice(0, 10)}  model ${(v / 60).toFixed(3).padStart(7)} min   Horizons ${(r[1] / 60).toFixed(3).padStart(7)} min   Δ ${(v - r[1]).toFixed(2)} s`);
    check(Math.abs(v - r[1]) < 0.15, `2024 extreme ${k + 1}`);
  });
}

// ── 5. Events, 1995–2035 ────────────────────────────────────────────────────
console.log('\n5. Conjunctions, oppositions and stationary points against JPL Horizons, 1995–2035\n');
const [from, to] = [Astro.fromDate(1995, 1, 1) - 1, Astro.fromDate(2035, 1, 1)];
// The planet hardly moves at a station, so its time is the least certain.
const EVENTS = [
  ['venusInferiorConjunctions', () => Astro.inferiorConjunctions('venus', from, to), 0.3],
  ['mercuryInferiorConjunctions', () => Astro.inferiorConjunctions('mercury', from, to), 0.25],
  ['marsOppositions', () => Astro.oppositions('mars', from, to), 0.45],
  ['marsStations', () => Astro.stations('mars', from, to), 5.1],
  ['jupiterOppositions', () => Astro.oppositions('jupiter', from, to), 0.55],
  ['jupiterStations', () => Astro.stations('jupiter', from, to), 6.7],
  ['saturnOppositions', () => Astro.oppositions('saturn', from, to), 0.55],
  ['saturnStations', () => Astro.stations('saturn', from, to), 7.5]
];
for (const [key, run, tolMinutes] of EVENTS) {
  const ref = REF.events[key], model = run().map(e => e.day + J2000);
  const max = Math.max(...ref.map(jd => Math.min(...model.map(x => Math.abs(x - jd))))) * 1440;
  const extra = model.filter(x => x > ref[0] - 1 && x < ref[ref.length - 1] + 1).length - ref.length;
  console.log(`   ${key.padEnd(28)} ${String(ref.length).padStart(3)} events   max |Δt| ${max.toFixed(2).padStart(5)} min   tolerance ${tolMinutes} min`);
  check(max <= tolMinutes, `${key}: ${max.toFixed(2)} min`);
  check(extra === 0, `${key}: ${extra > 0 ? extra + ' spurious' : -extra + ' missing'} events`);
}

// ── 6. Transits of Venus and the pentagram ──────────────────────────────────
console.log('\n6. Venus: transits and the drift of the pentagram\n');
{
  const ics = Astro.inferiorConjunctions('venus', Astro.fromDate(1995, 1, 1), Astro.fromDate(2035, 1, 1));
  const transits = ics.filter(c => {
    const s = Astro.sun(c.day);
    // Angular separation of the centres against the Sun's semidiameter (959.63″ at 1 au).
    const sep = Math.acos(Math.sin(c.dec) * Math.sin(s.dec) + Math.cos(c.dec) * Math.cos(s.dec) * Math.cos(c.ra - s.ra)) / ARCSEC;
    return sep < 959.63 / s.dist;
  }).map(c => iso(c.day + J2000).slice(0, 10));
  console.log(`   Transits 1995–2035: ${transits.join(', ')} (real: 2004-06-08, 2012-06-06)`);
  check(transits.join() === '2004-06-08,2012-06-06', 'transits of Venus not reproduced');

  const cyc = Astro.inferiorConjunctions('venus', Astro.fromDate(2025, 1, 1), Astro.fromDate(2034, 1, 1));
  const drift = wrap180((cyc[5].lon - cyc[0].lon) / DEG);
  console.log(`   Pentagram drift, ${iso(cyc[0].day + J2000).slice(0, 10)} → ${iso(cyc[5].day + J2000).slice(0, 10)}: ${drift.toFixed(2)}° per 8-year cycle (full turn ≈ ${Math.round(360 / Math.abs(drift) * 8)} years)`);
  check(drift < -2 && drift > -2.7, 'pentagram drift out of range');
}

console.log(`\n${pass ? 'PASS' : 'FAIL'}`);
process.exit(pass ? 0 : 1);
