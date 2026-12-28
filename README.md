# Analemmas

[![CI](https://github.com/abarriuso/Analemas/actions/workflows/ci.yml/badge.svg)](https://github.com/abarriuso/Analemas/actions/workflows/ci.yml)
[![Deploy](https://github.com/abarriuso/Analemas/actions/workflows/deploy.yml/badge.svg)](https://github.com/abarriuso/Analemas/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

**English** · [Español](README.es.md)

A website that draws the solar analemma, the equation of time, the retrograde loops of the planets and the pentagram of Venus. The positions come from its own ephemeris engine, checked against NASA/JPL Horizons data. It is JavaScript with Canvas 2D, with no dependencies and no build step.

**[→ Live demo](https://abarriuso.github.io/Analemas/)** · [Spanish version](https://abarriuso.github.io/Analemas/es/) · [The engine](#the-engine) · [Validation](#validation) · [Limits](#limits) · [Credits](#credits)

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/solar.jpg" alt="The whole solar analemma of 2026, with the equation of time and the figures of the day"><br><b>Solar analemma</b>: the whole year, day by day, with the equation of time</td>
    <td width="50%" valign="top"><img src="docs/screenshots/planets.jpg" alt="The retrograde loop of Mars at the opposition of February 2027, from above and on the sky"><br><b>Retrograde loops</b>: Mars in 2027, from above and on the sky</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/venus.jpg" alt="The pentagram drawn by the conjunctions of Venus over eight years"><br><b>The pentagram of Venus</b>: one eight-year cycle</td>
    <td width="50%" valign="top"><img src="docs/screenshots/home.jpg" alt="The home page, with today's position of the Sun on the analemma"><br><b>Home page</b>: where the Sun is on its analemma today</td>
  </tr>
</table>

## What you can do with it

- **Solar analemma of any year from 1800 to 2050**, day by day: equation of time, sundial noon in local mean time, the eccentricity and obliquity terms on their own, declination, and that year's equinox, perihelion and aphelion.
- **Retrograde loops**: every real opposition (or inferior conjunction) of each planet between 1800 and 2050, shown from above, with the Earth's lines of sight, and on the sky, with the stationary points, the retrograde arc and its duration. Ecliptic or equatorial coordinates.
- **The pentagram of Venus**, any 8-year cycle, seen from Earth (elongation) or from above (the Earth–Venus line, which draws a five-petalled rose), with later cycles overlaid to show the drift.
- Timeline slider, keyboard control (← →), hover readouts, English and Spanish, and `prefers-reduced-motion` support.

## The engine

`astro.js` turns a date into apparent geocentric positions, the ones seen in the sky. It starts from the VSOP87 planetary theory, which includes the pull of the planets on each other:

```mermaid
flowchart TB
  A["VSOP87B series<br/>1871 terms"] --> B["Heliocentric xyz<br/>of the Earth and the planet<br/>J2000 ecliptic"]
  B --> C["Geocentric<br/>planet − Earth<br/>light-time"]
  C --> D["Annual aberration"]
  D --> E["FK5 equinox<br/>Precession IAU 2006<br/>Nutation IAU 1980"]
  E --> F["α δ λ β, distance,<br/>elongation"]
  F --> G["Equation of time<br/>E = GHA☉ − (UT − 12 h)"]
  F --> H["Events: conjunctions,<br/>oppositions, stations"]
```

- **Positions:** VSOP87B (Bretagnon & Francou, 1988). Of its 35 080 terms, the 1871 that move a planet by at least 0.1″ as seen from the Earth between 1800 and 2050 are kept. They are in `vsop87.js` (19 KB compressed), which `tools/build-vsop87.mjs` generates from the npm package [astronomia](https://github.com/commenthol/astronomia) 4.3.1 (MIT licence). A finer cut only adds weight: the theory itself departs from DE441 by up to 2″ for Uranus and Neptune.
- **Frame:** VSOP87 ecliptic → FK5 J2000 equator (the matrix published with the theory, which turns the equinox by 0.099″) → IAU 2006 precession (Capitaine et al., 2003) → IAU 1980 nutation, 106 terms (ERFA `nut80`) → true equator and equinox of date.
- **Equation of time:** from its definition, with the Earth rotation angle in UT1 (ΔT from a table by decades) and the IAU 2006 sidereal-time polynomial. The classic series `E_exc + E_obl` (Meeus, 1998, chap. 28) is kept to show the two effects apart.
- **Events:** conjunctions and oppositions in ecliptic longitude, and stationary points where dλ/dt = 0, refined to the second.
- **Keplerian elements** (Standish & Williams, JPL, table 1): only to draw the orbits, for the mean periods and to split the two effects.

## Validation

`validacion.mjs` runs on every push. Its reference data (`data/horizons.json`) comes from the NASA/JPL Horizons API (DE441) and is rebuilt with `node tools/fetch-horizons.mjs`. Tolerances are 1.5 times the measured error.

| Error against Horizons, 1800–2050 | Sun | Mercury | Venus | Mars | Jupiter | Saturn | Uranus | Neptune |
|---|---|---|---|---|---|---|---|---|
| RMS | 0.3″ | 0.3″ | 0.3″ | 0.3″ | 0.3″ | 0.4″ | 0.9″ | 1.1″ |
| Maximum (367 dates per body) | 0.7″ | 0.9″ | 0.9″ | 1.2″ | 1.8″ | 1.2″ | 2.1″ | 2.3″ |

| Check | Cases | Result |
|---|---|---|
| Truncated series against the full VSOP87B | 16 | ≤ 1.2″ as seen from the Sun |
| Nutation, ERFA test value and Meeus example 22.a | 2 | 10⁻¹⁹ rad; 0.001″ |
| Equation of time, 1805–2050 | 440 | ≤ 0.3 s (≤ 0.1 s without the year 2000) |
| Series `E_exc + E_obl` against the exact E | 440 | ≤ 1.6 s |
| Inferior conjunctions of Venus and Mercury, 1995–2035 | 151 | ≤ 0.2 min |
| Oppositions of Mars, Jupiter and Saturn, 1995–2035 | 94 | ≤ 0.4 min |
| Stations of Mars, Jupiter and Saturn, 1995–2035 | 188 | ≤ 5 min |
| Transits of Venus, 1995–2035 | 2 | 2004-06-08 and 2012-06-06 found, no false ones |

Part of the difference is not an error of the engine:

- **Precession.** Before 1962 Horizons uses the IAU 1976 one, which drifts from IAU 2006 by 0.30″ per century. From 1962 on it adds the measured motion of the pole, and there the mean offset of the Sun is 0.01″.
- **UTC.** From 1962 on Horizons counts time in UTC, which in 2000 was up to 0.36 s away from UT1.

## Limits

- **Dates:** from 1800 to 2050. Positions are checked over that whole span; the times of events, only between 1995 and 2035. The events of Uranus and Neptune and the stations of Mercury and Venus have not been compared.
- **What it is not for:** rising and setting times, the height of a body at a given place, navigation, or eclipses, occultations and transit contacts to the second. Official ephemerides such as JPL Horizons are there for that.

| What is missing | What difference it makes |
|---|---|
| Refraction by the air | About 34′ near the horizon |
| Place of the observer (parallax) | Everything is computed from the centre of the Earth: up to 9″ for the Sun, 24″ for Mars and 33″ for Venus |
| Bending of light by the Sun | Up to 1.75″ next to the Sun's edge; under 0.1″ more than 5° away from it |
| Terms of VSOP87 left out | Up to 1.2″ as seen from the Sun, for Mercury; already counted in the errors above |
| Future rotation of the Earth | ΔT can only be predicted: an error of 10 s moves the equation of time by 0.03 s |

## Tests

```text
pnpm install
pnpm test        # build-vsop87.mjs --check + validacion.mjs + smoke-test.cjs + ESLint, html-validate and Stylelint
```

Pull requests also run Lighthouse CI, which fails below the thresholds in `.lighthouserc.json`.

## Layout

```mermaid
flowchart TB
  subgraph site["Static site (GitHub Pages)"]
    html["index.html · es/index.html"] --> lang["lang.js<br/>language choice"]
    html --> scripts["scripts.js<br/>simulations, controls, I18N"]
    scripts --> astro["astro.js<br/>orbital engine"]
    astro --> vsop["vsop87.js<br/>planetary series"]
  end
  subgraph checks["Checks (CI)"]
    val["validacion.mjs"] --> astro
    val --> data["data/horizons.json"]
    smoke["smoke-test.cjs"] --> scripts
  end
  build["tools/build-vsop87.mjs"] -->|astronomia (npm)| vsop
  tool["tools/fetch-horizons.mjs"] -->|JPL Horizons API| data
```

| File | Contents |
|---|---|
| `astro.js` | Orbital engine, no dependencies |
| `vsop87.js`, `tools/build-vsop87.mjs` | VSOP87 coefficients and the tool that generates them |
| `scripts.js` | Simulations, timeline controls and interface; interface strings in `I18N` |
| `index.html`, `es/index.html`, `styles.css` | Content in English and in Spanish, and styles |
| `lang.js` | Picks the language (see [Languages](#languages)) |
| `validacion.mjs`, `data/horizons.json`, `tools/fetch-horizons.mjs` | Validation against JPL Horizons and the tool that downloads its reference data |
| `smoke-test.cjs` | Runs the page on a minimal DOM in both languages and works every control |

## Running it

Open `index.html` (English) or `es/index.html` (Spanish) in a browser: no server needed.

## Languages

The site is in English at the root and in Spanish under `es/`, with an EN/ES link in the menu. `lang.js` sends Spanish-speaking browsers from the root to `es/` the first time; once a visitor picks a language with that link, the choice is remembered. Text drawn from JavaScript comes from the `I18N` block in `scripts.js`, chosen by `<html lang>`.

## Related work

The analemma is a classic subject and there are other open-source tools about it. This project was developed independently (its history starts on 26 May 2026); the list below was put together afterwards, in September 2026, to place it among them.

| Project | What it does |
|---|---|
| [bhagany/snowth](https://github.com/bhagany/snowth) (Clojure, 2016) | Analemmas from orbital parameters, including other planets |
| [VinnieM-3/Equation-of-Time-and-Analemma](https://github.com/VinnieM-3/Equation-of-Time-and-Analemma) (Python, 2019) | Sliders for obliquity, eccentricity and perihelion |
| [benlansdell/analemma](https://github.com/benlansdell/analemma) (three.js, 2023) | 3D solar system to explore the equation of time |
| [russellgoyder/analemma](https://github.com/russellgoyder/analemma) (Python, 2023) | Package for analemmas and sundials on Earth or any planet |

This project adds the retrograde loops and the pentagram of Venus, which none of the projects above covers, and uses real dates from 1800 to 2050. The calculation includes the perturbations between planets, IAU precession and nutation, light-time and aberration, and is compared with JPL Horizons on every push.

## Credits

- **Idea and first prototype:** [Sandra Fernández Domínguez](https://www.linkedin.com/in/sandra-fern%C3%A1ndez-dom%C3%ADnguez-31836a323/). She came up with the project and built the first prototype of the site with an AI agent.
- **Development:** [Adrián Barriuso Pizarro](https://github.com/abarriuso). He took it from that prototype to the current site: the orbital engine and its validation, the simulations, the tests and the deployment.

Full bibliography: [`docs/references.md`](docs/references.md). MIT licence.
