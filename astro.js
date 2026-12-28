// Orbital engine shared by the page (scripts.js) and the validation
// (validacion.mjs). Classic script with no dependencies other than the
// coefficients in vsop87.js, loaded before it: it exposes globalThis.Astro so
// that index.html also works opened from file://.
//
// Time argument: d = days since J2000.0 (JD 2451545.0) in Terrestrial Time.
// The equation of time also needs Universal Time, which it gets from deltaT().
//
// Pipeline for an apparent geocentric place:
//   VSOP87B series → heliocentric J2000 ecliptic → minus the Earth,
//   light-time → annual aberration → J2000 equator → IAU 2006 precession →
//   IAU 1980 nutation → true equator and equinox of date (α, δ) and true
//   ecliptic (λ, β).
(function (root) {
  'use strict';

  const { VSOP87 } = root;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const ARCSEC = DEG / 3600;
  const C_AU_DAY = 173.1446326742403; // speed of light, au per day
  const DAYS_PER_CENTURY = 36525;
  const DAYS_PER_MILLENNIUM = 365250;

  const wrapPi = x => x - TAU * Math.round(x / TAU);

  // ── Mean orbits ──────────────────────────────────────────────────────────
  // Positions never come from here: these ellipses serve to draw the orbits,
  // for the mean periods and to split the equation of time into its two effects.
  //
  // Keplerian elements and their rates per Julian century with respect to the
  // mean ecliptic and equinox of J2000, valid 1800–2050 (Standish & Williams,
  // JPL Solar System Dynamics, "Approximate positions of the planets", table 1).
  //   [a (au), e, I (°), L (°), ϖ (°), Ω (°)]  then the same six rates.
  // The "earth" row is the Earth–Moon barycentre (EMB).
  const ELEMENTS = {
    mercury: [[0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
              [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081]],
    venus:   [[0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
              [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418]],
    earth:   [[1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0.0],
              [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0.0]],
    mars:    [[1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
              [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343]],
    jupiter: [[5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
              [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106]],
    saturn:  [[9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
              [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794]],
    uranus:  [[19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
              [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589]],
    neptune: [[30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
              [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664]]
  };
  const PLANET_IDS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];

  // Range offered by the page, the one validated: 1800-01-01 to 2050-12-31.
  // It is also that of table 1 (days since J2000.0).
  const RANGE = { from: -73048.5, to: 18627 };

  // Mean periods from the mean-longitude rates (days).
  const period = id => DAYS_PER_CENTURY * 360 / ELEMENTS[id][1][3];
  const synodic = id => 1 / Math.abs(1 / period(id) - 1 / period('earth'));

  // Elements at day d (angles in rad).
  function elements(id, d) {
    const [e0, r] = ELEMENTS[id], T = d / DAYS_PER_CENTURY;
    const v = e0.map((x, k) => x + r[k] * T);
    return { a: v[0], e: v[1], i: v[2] * DEG, L: v[3] * DEG, peri: v[4] * DEG, node: v[5] * DEG };
  }

  // Points of the mean ellipse of `id` at day d (for orbit drawings).
  function orbit(id, d, n) {
    const el = elements(id, d), pts = [];
    const w = el.peri - el.node, b = el.a * Math.sqrt(1 - el.e * el.e);
    const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(el.node), sO = Math.sin(el.node);
    const ci = Math.cos(el.i);
    for (let k = 0; k <= n; k++) {
      const E = k / n * TAU, xp = el.a * (Math.cos(E) - el.e), yp = b * Math.sin(E);
      pts.push({ x: (cw * cO - sw * sO * ci) * xp + (-sw * cO - cw * sO * ci) * yp,
                 y: (cw * sO + sw * cO * ci) * xp + (-sw * sO + cw * cO * ci) * yp });
    }
    return pts;
  }

  // ── Heliocentric positions (VSOP87B) ─────────────────────────────────────
  // Coefficients of one planet as typed arrays, amplitudes in rad or au.
  function unpack(planet) {
    const terms = list => Float64Array.from(list, (x, k) => k % 3 ? x : x * VSOP87.amplitudeUnit);
    return { L: planet.L.map(terms), B: planet.B.map(terms), R: planet.R.map(terms) };
  }
  const SERIES = Object.fromEntries(['earth', ...PLANET_IDS].map(id => [id, unpack(VSOP87[id])]));

  // Σ a·cos(b + c·T) over one list a, b, c, a, b, c…
  function sumTerms(terms, T) {
    let sum = 0;
    for (let k = 0; k < terms.length; k += 3) sum += terms[k] * Math.cos(terms[k + 1] + terms[k + 2] * T);
    return sum;
  }

  // Coordinate Σₙ Tⁿ·(sum of terms n), T in millennia since J2000.0.
  const coordinate = (powers, T) => powers.reduceRight((acc, terms) => acc * T + sumTerms(terms, T), 0);

  function spherical(id, d) {
    const { L, B, R } = SERIES[id], T = d / DAYS_PER_MILLENNIUM;
    return { lon: coordinate(L, T), lat: coordinate(B, T), r: coordinate(R, T) };
  }

  function toRectangular({ lon, lat, r }) {
    const inPlane = r * Math.cos(lat);
    return { x: inPlane * Math.cos(lon), y: inPlane * Math.sin(lon), z: r * Math.sin(lat) };
  }

  // Heliocentric position (au) in the J2000 ecliptic, +x towards the equinox.
  // "earth" is the centre of the Earth, not the Earth–Moon barycentre.
  const heliocentric = (id, d) => toRectangular(spherical(id, d));

  // Series of dL/dT, dB/dT or dR/dT for the Earth, derived term by term:
  // a·cos(b + cT) → a·c·cos(b + π/2 + cT). Only the aberration uses them, so
  // terms slower than 10⁻⁵ of the orbital speed (0.0002″ each) are left out.
  // The factors T¹, T²… are taken as constant: they change too slowly to count.
  const SLOWEST_RATE = 1e-5 * TAU * 1000;
  function rateSeries(powers) {
    return powers.map(terms => {
      const rates = [];
      for (let k = 0; k < terms.length; k += 3) {
        const [a, b, c] = terms.subarray(k, k + 3);
        if (a * c >= SLOWEST_RATE) rates.push(a * c, b + Math.PI / 2, c);
      }
      return Float64Array.from(rates);
    });
  }
  const EARTH_RATES = { L: rateSeries(SERIES.earth.L), B: rateSeries(SERIES.earth.B), R: rateSeries(SERIES.earth.R) };
  // The mean motion is the only secular term that counts: L₁, its first entry.
  const EARTH_MEAN_MOTION = SERIES.earth.L[1][0];

  // Heliocentric velocity of the Earth (au/day) at day d, given its spherical
  // coordinates s and its position p.
  function earthVelocity(d, s, p) {
    const T = d / DAYS_PER_MILLENNIUM;
    const lonRate = (EARTH_MEAN_MOTION + coordinate(EARTH_RATES.L, T)) / DAYS_PER_MILLENNIUM;
    const latRate = coordinate(EARTH_RATES.B, T) / DAYS_PER_MILLENNIUM;
    const stretch = coordinate(EARTH_RATES.R, T) / DAYS_PER_MILLENNIUM / s.r;
    const polar = p.z * latRate;
    return [
      p.x * stretch - polar * Math.cos(s.lon) - p.y * lonRate,
      p.y * stretch - polar * Math.sin(s.lon) + p.x * lonRate,
      p.z * stretch + s.r * Math.cos(s.lat) * latRate
    ];
  }

  // The Earth at day d: its position and its velocity v.
  function earthState(d) {
    const s = spherical('earth', d), p = toRectangular(s);
    return { ...p, v: earthVelocity(d, s, p) };
  }

  // ── Nutation IAU 1980, 106 terms (ERFA nut80.c) ──────────────────────────
  // Per row: multipliers of l, l', F, D, Ω and coefficients of Δψ (sin) and
  // Δε (cos) with their rates, in units of 0.1 mas.
  const NUT80 = [
    [0,0,0,0,1,-171996.0,-174.2,92025.0,8.9],[0,0,0,0,2,2062.0,0.2,-895.0,0.5],
    [-2,0,2,0,1,46.0,0.0,-24.0,0.0],[2,0,-2,0,0,11.0,0.0,0.0,0.0],[-2,0,2,0,2,-3.0,0.0,1.0,0.0],
    [1,-1,0,-1,0,-3.0,0.0,0.0,0.0],[0,-2,2,-2,1,-2.0,0.0,1.0,0.0],[2,0,-2,0,1,1.0,0.0,0.0,0.0],
    [0,0,2,-2,2,-13187.0,-1.6,5736.0,-3.1],[0,1,0,0,0,1426.0,-3.4,54.0,-0.1],
    [0,1,2,-2,2,-517.0,1.2,224.0,-0.6],[0,-1,2,-2,2,217.0,-0.5,-95.0,0.3],
    [0,0,2,-2,1,129.0,0.1,-70.0,0.0],[2,0,0,-2,0,48.0,0.0,1.0,0.0],[0,0,2,-2,0,-22.0,0.0,0.0,0.0],
    [0,2,0,0,0,17.0,-0.1,0.0,0.0],[0,1,0,0,1,-15.0,0.0,9.0,0.0],[0,2,2,-2,2,-16.0,0.1,7.0,0.0],
    [0,-1,0,0,1,-12.0,0.0,6.0,0.0],[-2,0,0,2,1,-6.0,0.0,3.0,0.0],[0,-1,2,-2,1,-5.0,0.0,3.0,0.0],
    [2,0,0,-2,1,4.0,0.0,-2.0,0.0],[0,1,2,-2,1,4.0,0.0,-2.0,0.0],[1,0,0,-1,0,-4.0,0.0,0.0,0.0],
    [2,1,0,-2,0,1.0,0.0,0.0,0.0],[0,0,-2,2,1,1.0,0.0,0.0,0.0],[0,1,-2,2,0,-1.0,0.0,0.0,0.0],
    [0,1,0,0,2,1.0,0.0,0.0,0.0],[-1,0,0,1,1,1.0,0.0,0.0,0.0],[0,1,2,-2,0,-1.0,0.0,0.0,0.0],
    [0,0,2,0,2,-2274.0,-0.2,977.0,-0.5],[1,0,0,0,0,712.0,0.1,-7.0,0.0],[0,0,2,0,1,-386.0,-0.4,200.0,0.0],
    [1,0,2,0,2,-301.0,0.0,129.0,-0.1],[1,0,0,-2,0,-158.0,0.0,-1.0,0.0],[-1,0,2,0,2,123.0,0.0,-53.0,0.0],
    [0,0,0,2,0,63.0,0.0,-2.0,0.0],[1,0,0,0,1,63.0,0.1,-33.0,0.0],[-1,0,0,0,1,-58.0,-0.1,32.0,0.0],
    [-1,0,2,2,2,-59.0,0.0,26.0,0.0],[1,0,2,0,1,-51.0,0.0,27.0,0.0],[0,0,2,2,2,-38.0,0.0,16.0,0.0],
    [2,0,0,0,0,29.0,0.0,-1.0,0.0],[1,0,2,-2,2,29.0,0.0,-12.0,0.0],[2,0,2,0,2,-31.0,0.0,13.0,0.0],
    [0,0,2,0,0,26.0,0.0,-1.0,0.0],[-1,0,2,0,1,21.0,0.0,-10.0,0.0],[-1,0,0,2,1,16.0,0.0,-8.0,0.0],
    [1,0,0,-2,1,-13.0,0.0,7.0,0.0],[-1,0,2,2,1,-10.0,0.0,5.0,0.0],[1,1,0,-2,0,-7.0,0.0,0.0,0.0],
    [0,1,2,0,2,7.0,0.0,-3.0,0.0],[0,-1,2,0,2,-7.0,0.0,3.0,0.0],[1,0,2,2,2,-8.0,0.0,3.0,0.0],
    [1,0,0,2,0,6.0,0.0,0.0,0.0],[2,0,2,-2,2,6.0,0.0,-3.0,0.0],[0,0,0,2,1,-6.0,0.0,3.0,0.0],
    [0,0,2,2,1,-7.0,0.0,3.0,0.0],[1,0,2,-2,1,6.0,0.0,-3.0,0.0],[0,0,0,-2,1,-5.0,0.0,3.0,0.0],
    [1,-1,0,0,0,5.0,0.0,0.0,0.0],[2,0,2,0,1,-5.0,0.0,3.0,0.0],[0,1,0,-2,0,-4.0,0.0,0.0,0.0],
    [1,0,-2,0,0,4.0,0.0,0.0,0.0],[0,0,0,1,0,-4.0,0.0,0.0,0.0],[1,1,0,0,0,-3.0,0.0,0.0,0.0],
    [1,0,2,0,0,3.0,0.0,0.0,0.0],[1,-1,2,0,2,-3.0,0.0,1.0,0.0],[-1,-1,2,2,2,-3.0,0.0,1.0,0.0],
    [-2,0,0,0,1,-2.0,0.0,1.0,0.0],[3,0,2,0,2,-3.0,0.0,1.0,0.0],[0,-1,2,2,2,-3.0,0.0,1.0,0.0],
    [1,1,2,0,2,2.0,0.0,-1.0,0.0],[-1,0,2,-2,1,-2.0,0.0,1.0,0.0],[2,0,0,0,1,2.0,0.0,-1.0,0.0],
    [1,0,0,0,2,-2.0,0.0,1.0,0.0],[3,0,0,0,0,2.0,0.0,0.0,0.0],[0,0,2,1,2,2.0,0.0,-1.0,0.0],
    [-1,0,0,0,2,1.0,0.0,-1.0,0.0],[1,0,0,-4,0,-1.0,0.0,0.0,0.0],[-2,0,2,2,2,1.0,0.0,-1.0,0.0],
    [-1,0,2,4,2,-2.0,0.0,1.0,0.0],[2,0,0,-4,0,-1.0,0.0,0.0,0.0],[1,1,2,-2,2,1.0,0.0,-1.0,0.0],
    [1,0,2,2,1,-1.0,0.0,1.0,0.0],[-2,0,2,4,2,-1.0,0.0,1.0,0.0],[-1,0,4,0,2,1.0,0.0,0.0,0.0],
    [1,-1,0,-2,0,1.0,0.0,0.0,0.0],[2,0,2,-2,1,1.0,0.0,-1.0,0.0],[2,0,2,2,2,-1.0,0.0,0.0,0.0],
    [1,0,0,2,1,-1.0,0.0,0.0,0.0],[0,0,4,-2,2,1.0,0.0,0.0,0.0],[3,0,2,-2,2,1.0,0.0,0.0,0.0],
    [1,0,2,-2,0,-1.0,0.0,0.0,0.0],[0,1,2,0,1,1.0,0.0,0.0,0.0],[-1,-1,0,2,1,1.0,0.0,0.0,0.0],
    [0,0,-2,0,1,-1.0,0.0,0.0,0.0],[0,0,2,-1,2,-1.0,0.0,0.0,0.0],[0,1,0,2,0,-1.0,0.0,0.0,0.0],
    [1,0,-2,-2,0,-1.0,0.0,0.0,0.0],[0,-1,2,0,1,-1.0,0.0,0.0,0.0],[1,1,0,-2,1,-1.0,0.0,0.0,0.0],
    [1,0,-2,2,0,-1.0,0.0,0.0,0.0],[2,0,0,2,0,1.0,0.0,0.0,0.0],[0,0,2,4,2,-1.0,0.0,0.0,0.0],
    [0,1,0,1,0,1.0,0.0,0.0,0.0]
  ];

  // Fundamental arguments of the 1980 theory (ERFA nut80.c): arcseconds plus
  // whole revolutions per century, so that no precision is lost.
  const fundArg = (c0, c1, c2, c3, rev, T) =>
    ((c0 + (c1 + (c2 + c3 * T) * T) * T) * ARCSEC) + TAU * ((rev * T) % 1);

  function nutation(T) {
    const l = fundArg(485866.733, 715922.633, 31.310, 0.064, 1325, T);
    const lp = fundArg(1287099.804, 1292581.224, -0.577, -0.012, 99, T);
    const F = fundArg(335778.877, 295263.137, -13.257, 0.011, 1342, T);
    const D = fundArg(1072261.307, 1105601.328, -6.891, 0.019, 1236, T);
    const Om = fundArg(450160.280, -482890.539, 7.455, 0.008, -5, T);
    let dp = 0, de = 0;
    for (let k = NUT80.length - 1; k >= 0; k--) {
      const t = NUT80[k];
      const arg = t[0] * l + t[1] * lp + t[2] * F + t[3] * D + t[4] * Om;
      dp += (t[5] + t[6] * T) * Math.sin(arg);
      de += (t[7] + t[8] * T) * Math.cos(arg);
    }
    return { dpsi: dp * 1e-4 * ARCSEC, deps: de * 1e-4 * ARCSEC };
  }

  // ── Rotation matrices (IERS convention: rotation of the frame) ────────────
  const R1 = a => { const c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0], [0, c, s], [0, -s, c]]; };
  const R2 = a => { const c = Math.cos(a), s = Math.sin(a); return [[c, 0, -s], [0, 1, 0], [s, 0, c]]; };
  const R3 = a => { const c = Math.cos(a), s = Math.sin(a); return [[c, s, 0], [-s, c, 0], [0, 0, 1]]; };
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const apply = (A, v) => [0, 1, 2].map(i => A[i][0] * v[0] + A[i][1] * v[1] + A[i][2] * v[2]);

  // VSOP87 ecliptic and equinox → FK5 equator and equinox, both J2000: the
  // matrix published with the theory. Besides the obliquity it turns the
  // equinox by 0.099″, an offset the comparison with Horizons shows as well.
  const ECLIPTIC_TO_EQUATOR = [
    [1.000000000000, 0.000000440360, -0.000000190919],
    [-0.000000479966, 0.917482137087, -0.397776982902],
    [0.000000000000, 0.397776982902, 0.917482137087]
  ];

  // Reference frame at day d:
  //   epsA: mean obliquity, eps: true obliquity, dpsi: nutation in longitude,
  //   Q: matrix J2000 ecliptic → true equator and equinox of date.
  // Precession: IAU 2006 (Capitaine et al., 2003).
  const frameCache = new Map();
  function frame(d) {
    const key = Math.round(d * 1e4);
    const hit = frameCache.get(key);
    if (hit) return hit;
    const t = d / DAYS_PER_CENTURY;
    const poly = c => c.reduceRight((acc, x) => acc * t + x, 0) * ARCSEC;
    const zetaA = poly([2.650545, 2306.083227, 0.2988499, 0.01801828, -0.000005971, -0.0000003173]);
    const zA = poly([-2.650545, 2306.077181, 1.0927348, 0.01826837, -0.000028596, -0.0000002904]);
    const thetaA = poly([0, 2004.191903, -0.4294934, -0.04182264, -0.000007089, -0.0000001274]);
    const epsA = poly([84381.406, -46.836769, -0.0001831, 0.00200340, -0.000000576, -0.0000000434]);
    const { dpsi, deps } = nutation(t);
    const eps = epsA + deps;
    const P = mul(R3(-zA), mul(R2(thetaA), R3(-zetaA)));
    const N = mul(R1(-eps), mul(R3(-dpsi), R1(epsA)));
    const f = { epsA, eps, dpsi, Q: mul(N, mul(P, ECLIPTIC_TO_EQUATOR)) };
    if (frameCache.size > 20000) frameCache.clear();
    frameCache.set(key, f);
    return f;
  }

  // Apparent place of a geocentric J2000-ecliptic vector g seen by an
  // observer moving with velocity v: annual aberration to first order,
  // then rotation to the true equator/ecliptic of date.
  function place(g, v, f) {
    const r = Math.hypot(g[0], g[1], g[2]);
    let u = g.map(x => x / r);
    const uv = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / C_AU_DAY;
    u = u.map((x, k) => x + v[k] / C_AU_DAY - x * uv);
    const q = apply(f.Q, u), n = Math.hypot(q[0], q[1], q[2]);
    const ce = Math.cos(f.eps), se = Math.sin(f.eps);
    const ex = q[0], ey = ce * q[1] + se * q[2], ez = -se * q[1] + ce * q[2];
    return {
      ra: (Math.atan2(q[1], q[0]) + TAU) % TAU,
      dec: Math.asin(q[2] / n),
      lon: (Math.atan2(ey, ex) + TAU) % TAU,
      lat: Math.asin(ez / n),
      dist: r
    };
  }

  // ── Equation of time ─────────────────────────────────────────────────────
  // ΔT = TT − UT1 (s) on 1 January of 1800, 1810… 2060, interpolated in
  // between: USNO data up to 2020, predictions from 2030 (USNO, and Espenak &
  // Meeus, 2006, for the last two), as compiled in the npm package astronomia.
  const DELTA_T = [12.6, 11.2, 11.1, 8.0, 6.2, 6.5, 7.3, 1.0, -5.4, -5.9, -2.7, 10.4, 21.4, 24.0,
    24.4, 29.1, 33.1, 40.2, 50.5, 56.9, 63.8, 66.1, 69.4, 69.9, 84.7, 93.0, 113.7];
  function deltaT(d) {
    const decade = Math.max(0, Math.min(DELTA_T.length - 1, 20 + d / 3652.5));
    const k = Math.min(Math.floor(decade), DELTA_T.length - 2);
    return DELTA_T[k] + (decade - k) * (DELTA_T[k + 1] - DELTA_T[k]);
  }

  // Greenwich sidereal time minus mean solar time since noon, at day d: the
  // right ascension of the mean Sun. Earth rotation angle (in UT1) plus the
  // IAU 2006 sidereal-time polynomial (Petit & Luzum, 2010, eq. 5.32).
  function meanSunRA(d) {
    const t = d / DAYS_PER_CENTURY, ut = d - deltaT(d) / 86400;
    const precession = (0.014506 + (4612.156534 + (1.3915817 + (-0.00000044 +
      (-0.000029956 - 0.0000000368 * t) * t) * t) * t) * t) * ARCSEC;
    return TAU * ((0.7790572732640 + 0.00273781191135448 * ut) % 1) + precession;
  }

  // Classic series of the equation of time (Meeus, 1998, chap. 28), kept to
  // show its two causes apart: exc, the eccentricity of the orbit, and obl, the
  // obliquity of the ecliptic. λ and ε are those of date.
  function eccentricityAndObliquity(d, lon, eps) {
    const { e, L, peri } = elements('earth', d), M = L - peri, y = Math.tan(eps / 2) ** 2;
    return {
      exc: -(2 * e - e ** 3 / 4) * Math.sin(M) - (5 / 4) * e * e * Math.sin(2 * M) - (13 / 12) * e ** 3 * Math.sin(3 * M),
      obl: y * Math.sin(2 * lon) - (y * y / 2) * Math.sin(4 * lon) + (y ** 3 / 3) * Math.sin(6 * lon)
    };
  }

  // ── Apparent places ──────────────────────────────────────────────────────
  const sunPlace = (earth, f) => place([-earth.x, -earth.y, -earth.z], earth.v, f);

  // Apparent geocentric Sun at day d: ra, dec, lon, lat, dist and
  //   eqTime: equation of time (rad; > 0 → the true Sun is ahead of the mean
  //   Sun), from its definition E = GHA(true Sun) − (UT − 12 h);
  //   exc, obl: its two terms in the classic series.
  function sun(d) {
    const f = frame(d), s = sunPlace(earthState(d), f);
    const equinoxes = f.dpsi * Math.cos(f.epsA);
    return {
      ...s,
      eqTime: wrapPi(meanSunRA(d) + equinoxes - s.ra),
      ...eccentricityAndObliquity(d, s.lon, f.eps)
    };
  }

  // Where planet `id` was when the light that reaches the Earth at day d left
  // it. One correction is enough: a second one would move no planet by 0.02″.
  function planetSeenFrom(earth, id, d) {
    const now = heliocentric(id, d);
    const lightTime = Math.hypot(now.x - earth.x, now.y - earth.y, now.z - earth.z) / C_AU_DAY;
    return heliocentric(id, d - lightTime);
  }

  // Angle between two directions given by longitude and latitude.
  function separation(a, b) {
    const cos = Math.cos(a.lat) * Math.cos(b.lat) * Math.cos(a.lon - b.lon) + Math.sin(a.lat) * Math.sin(b.lat);
    return Math.acos(Math.max(-1, Math.min(1, cos)));
  }

  // Apparent geocentric position of a planet at day d (light-time corrected).
  //   ra, dec: true equator of date;  lon, lat: true ecliptic of date (rad)
  //   dist: au;  elong: elongation (°);  east: east of the Sun;
  //   inferior: closer than the Sun;  sunLon: apparent Sun (rad)
  //   helio / earthPos: heliocentric J2000 positions used (for drawings)
  function geo(id, d) {
    const f = frame(d), earth = earthState(d), planet = planetSeenFrom(earth, id, d);
    const p = place([planet.x - earth.x, planet.y - earth.y, planet.z - earth.z], earth.v, f);
    const s = sunPlace(earth, f);
    return {
      ...p,
      sunLon: s.lon,
      elong: separation(p, s) / DEG,
      east: wrapPi(p.lon - s.lon) > 0,
      inferior: p.dist < s.dist,
      helio: planet, earthPos: earth
    };
  }

  // ── Event search ─────────────────────────────────────────────────────────
  const ROOT_TOLERANCE = 1e-5; // days: about a second

  // Root of fn between a and b, where it takes opposite signs: false position,
  // halving the value kept at an end that does not move (Illinois rule).
  function findRoot(fn, a, b, fa, fb) {
    let last = Infinity;
    for (let k = 0; k < 60; k++) {
      const x = (a * fb - b * fa) / (fb - fa), fx = fn(x);
      if (Math.abs(x - last) < ROOT_TOLERANCE || fx === 0) return x;
      last = x;
      if ((fx < 0) === (fb < 0)) fa /= 2; else { a = b; fa = fb; }
      b = x; fb = fx;
    }
    return b;
  }

  // Days in [from, to] where fn (an angle) crosses zero, sampled every `step`
  // days. The jump from +180° to −180° is not a crossing.
  function crossings(fn, from, to, step) {
    const found = [];
    let a = from, fa = fn(a);
    while (a < to) {
      const b = Math.min(a + step, to), fb = fn(b);
      if ((fa < 0) !== (fb < 0) && Math.abs(fb - fa) < Math.PI) found.push(findRoot(fn, a, b, fa, fb));
      a = b; fa = fb;
    }
    return found;
  }

  // Sampling step for the events of a planet: a 25th of its synodic period is
  // shorter than any gap between two of them (the tightest are the two stations
  // of Mercury, 20 days apart, sampled every 4.6).
  const eventStep = id => synodic(id) / 25;
  const eventAt = (id, day) => ({ day, ...geo(id, day) });

  // Days in [from, to] when a planet is `angle` away from the Sun in longitude.
  function alignments(id, from, to, angle) {
    const offset = d => { const g = geo(id, d); return wrapPi(g.lon - g.sunLon - angle); };
    return crossings(offset, from, to, eventStep(id)).map(day => eventAt(id, day));
  }

  // Conjunctions of an inner planet with the Sun, keeping the inferior ones
  // (planet between the Earth and the Sun).
  const inferiorConjunctions = (id, from, to) => alignments(id, from, to, 0).filter(c => c.inferior);

  const oppositions = (id, from, to) => alignments(id, from, to, Math.PI);

  // Stationary points in longitude (dλ/dt = 0) in [from, to]: type 'retro'
  // where retrograde motion begins, 'direct' where it ends.
  function stations(id, from, to) {
    const advance = d => wrapPi(geo(id, d + 0.05).lon - geo(id, d - 0.05).lon);
    return crossings(advance, from, to, eventStep(id))
      .map(day => ({ type: advance(day + 1) < 0 ? 'retro' : 'direct', ...eventAt(id, day) }));
  }

  // ── Calendar ─────────────────────────────────────────────────────────────
  const MS_J2000 = Date.UTC(2000, 0, 1, 12);
  const toDate = d => new Date(MS_J2000 + d * 864e5);
  const fromDate = (y, m, day) => (Date.UTC(y, m - 1, day, 12) - MS_J2000) / 864e5;

  root.Astro = {
    TAU, DEG, RANGE, PLANET_IDS,
    elements, synodic, orbit, heliocentric, earthState, frame, nutation, deltaT,
    sun, geo, inferiorConjunctions, oppositions, stations, crossings, wrapPi,
    toDate, fromDate
  };
})(globalThis);
