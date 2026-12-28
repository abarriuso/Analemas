# Analemas

[![CI](https://github.com/abarriuso/Analemas/actions/workflows/ci.yml/badge.svg)](https://github.com/abarriuso/Analemas/actions/workflows/ci.yml)
[![Deploy](https://github.com/abarriuso/Analemas/actions/workflows/deploy.yml/badge.svg)](https://github.com/abarriuso/Analemas/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

[English](README.md) · **Español**

Una web que dibuja el analema solar, la ecuación del tiempo, los bucles retrógrados de los planetas y el pentagrama de Venus. Las posiciones las calcula un motor de efemérides propio, comprobado con datos de NASA/JPL Horizons. Es JavaScript con Canvas 2D, sin dependencias ni compilación.

**[→ Ver en vivo](https://abarriuso.github.io/Analemas/es/)** · [Versión en inglés](https://abarriuso.github.io/Analemas/) · [El motor](#el-motor) · [Validación](#validación) · [Límites](#límites) · [Créditos](#créditos)

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/solar-es.jpg" alt="El analema solar de 2026 completo, con la ecuación del tiempo y los datos del día"><br><b>Analema solar</b>: el año entero, día a día, con la ecuación del tiempo</td>
    <td width="50%" valign="top"><img src="docs/screenshots/planets-es.jpg" alt="El bucle retrógrado de Marte en la oposición de febrero de 2027, desde arriba y en el cielo"><br><b>Bucles retrógrados</b>: Marte en 2027, desde arriba y en el cielo</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/venus-es.jpg" alt="El pentagrama que dibujan las conjunciones de Venus en ocho años"><br><b>El pentagrama de Venus</b>: un ciclo de ocho años</td>
    <td width="50%" valign="top"><img src="docs/screenshots/home-es.jpg" alt="La portada, con la posición del Sol de hoy sobre el analema"><br><b>Portada</b>: dónde está hoy el Sol en su analema</td>
  </tr>
</table>

## Qué se puede hacer

- **Analema solar de cualquier año entre 1800 y 2050**, día a día: ecuación del tiempo, mediodía del reloj de sol en hora solar media local, los términos de excentricidad y de oblicuidad por separado, declinación, y el equinoccio, el perihelio y el afelio de ese año.
- **Bucles retrógrados**: cada oposición (o conjunción inferior) real de cada planeta entre 1800 y 2050, vista desde arriba, con las líneas de visión desde la Tierra, y en el cielo, con los puntos estacionarios, el arco retrógrado y su duración. Coordenadas eclípticas o ecuatoriales.
- **El pentagrama de Venus**, en cualquier ciclo de 8 años, visto desde la Tierra (elongación) o desde arriba (la línea Tierra–Venus, que dibuja una rosa de cinco pétalos), con los ciclos siguientes superpuestos para ver la deriva.
- Línea de tiempo con control deslizante, teclado (← →), lectura de valores al pasar el ratón, inglés y español, y respeto de `prefers-reduced-motion`.

## El motor

`astro.js` convierte una fecha en posiciones geocéntricas aparentes, las que se ven en el cielo. Parte de la teoría planetaria VSOP87, que incluye las perturbaciones mutuas entre planetas:

```mermaid
flowchart TB
  A["Series VSOP87B<br/>1871 términos"] --> B["xyz heliocéntrico<br/>de la Tierra y del planeta<br/>eclíptica J2000"]
  B --> C["Geocéntrico<br/>planeta − Tierra<br/>tiempo de luz"]
  C --> D["Aberración anual"]
  D --> E["Equinoccio FK5<br/>Precesión IAU 2006<br/>Nutación IAU 1980"]
  E --> F["α δ λ β, distancia,<br/>elongación"]
  F --> G["Ecuación del tiempo<br/>E = AHG☉ − (UT − 12 h)"]
  F --> H["Eventos: conjunciones,<br/>oposiciones, estaciones"]
```

- **Posiciones:** VSOP87B (Bretagnon y Francou, 1988). De sus 35 080 términos quedan los 1871 que mueven un planeta al menos 0.1″ visto desde la Tierra entre 1800 y 2050. Están en `vsop87.js` (19 KB comprimido), que genera `tools/build-vsop87.mjs` a partir del paquete de npm [astronomia](https://github.com/commenthol/astronomia) 4.3.1 (licencia MIT). Un corte más fino solo añade peso: la propia teoría se separa hasta 2″ de DE441 en Urano y Neptuno.
- **Marco:** eclíptica de VSOP87 → ecuador FK5 J2000 (la matriz publicada con la teoría, que gira el equinoccio 0.099″) → precesión IAU 2006 (Capitaine et al., 2003) → nutación IAU 1980 de 106 términos (`nut80` de ERFA) → ecuador y equinoccio verdaderos de la fecha.
- **Ecuación del tiempo:** a partir de su definición, con el ángulo de rotación terrestre en UT1 (ΔT de una tabla por décadas) y el polinomio del tiempo sidéreo IAU 2006. La serie clásica `E_exc + E_obl` (Meeus, 1998, cap. 28) se conserva para mostrar los dos efectos por separado.
- **Eventos:** conjunciones y oposiciones en longitud eclíptica, y puntos estacionarios donde dλ/dt = 0, afinados hasta el segundo.
- **Elementos keplerianos** (Standish y Williams, JPL, tabla 1): solo para dibujar las órbitas, para los periodos medios y para separar los dos efectos.

## Validación

`validacion.mjs` se ejecuta en cada push. Sus datos de referencia (`data/horizons.json`) salen de la API de NASA/JPL Horizons (DE441) y se regeneran con `node tools/fetch-horizons.mjs`. Las tolerancias son 1.5 veces el error medido.

| Error frente a Horizons, 1800–2050 | Sol | Mercurio | Venus | Marte | Júpiter | Saturno | Urano | Neptuno |
|---|---|---|---|---|---|---|---|---|
| RMS | 0.3″ | 0.3″ | 0.3″ | 0.3″ | 0.3″ | 0.4″ | 0.9″ | 1.1″ |
| Máximo (367 fechas por cuerpo) | 0.7″ | 0.9″ | 0.9″ | 1.2″ | 1.8″ | 1.2″ | 2.1″ | 2.3″ |

| Comprobación | Casos | Resultado |
|---|---|---|
| Series recortadas frente a la VSOP87B completa | 16 | ≤ 1.2″ vistos desde el Sol |
| Nutación: valor de prueba de ERFA y ejemplo 22.a de Meeus | 2 | 10⁻¹⁹ rad; 0.001″ |
| Ecuación del tiempo, 1805–2050 | 440 | ≤ 0.3 s (≤ 0.1 s sin el año 2000) |
| Serie `E_exc + E_obl` frente a la E exacta | 440 | ≤ 1.6 s |
| Conjunciones inferiores de Venus y Mercurio, 1995–2035 | 151 | ≤ 0.2 min |
| Oposiciones de Marte, Júpiter y Saturno, 1995–2035 | 94 | ≤ 0.4 min |
| Estaciones de Marte, Júpiter y Saturno, 1995–2035 | 188 | ≤ 5 min |
| Tránsitos de Venus, 1995–2035 | 2 | encontrados los de 2004-06-08 y 2012-06-06, ninguno falso |

Parte de la diferencia no es error del motor:

- **Precesión.** Antes de 1962 Horizons usa la IAU 1976, que se separa 0.30″ por siglo de la IAU 2006. Desde 1962 le suma el movimiento medido del polo, y ahí la desviación media del Sol es de 0.01″.
- **UTC.** Desde 1962 Horizons cuenta la hora en UTC, que en 2000 llegó a distar 0.36 s de UT1.

## Límites

- **Fechas:** de 1800 a 2050. Las posiciones están comprobadas en todo ese intervalo; las horas de los eventos, solo entre 1995 y 2035. No se han comparado los eventos de Urano y Neptuno ni las estaciones de Mercurio y Venus.
- **Para qué no sirve:** salidas y puestas, altura de un astro en un lugar concreto, navegación, eclipses, ocultaciones o contactos de un tránsito al segundo. Para eso están las efemérides oficiales, como JPL Horizons.

| Qué falta | Qué efecto tiene |
|---|---|
| Refracción del aire | Unos 34′ cerca del horizonte |
| Lugar del observador (paralaje) | Todo se calcula desde el centro de la Tierra: hasta 9″ en el Sol, 24″ en Marte y 33″ en Venus |
| Desviación de la luz por el Sol | Hasta 1.75″ junto al borde del Sol; menos de 0.1″ a más de 5° de él |
| Términos descartados de VSOP87 | Hasta 1.2″ vistos desde el Sol, en Mercurio; ya cuentan en los errores de la tabla |
| Rotación futura de la Tierra | ΔT solo se puede prever: 10 s de error mueven la ecuación del tiempo 0.03 s |

## Pruebas

```text
pnpm install
pnpm test        # build-vsop87.mjs --check + validacion.mjs + smoke-test.cjs + ESLint, html-validate y Stylelint
```

Los pull requests pasan además Lighthouse CI, que falla por debajo de los umbrales de `.lighthouserc.json`.

## Estructura

```mermaid
flowchart TB
  subgraph site["Web estática (GitHub Pages)"]
    html["index.html · es/index.html"] --> lang["lang.js<br/>elección de idioma"]
    html --> scripts["scripts.js<br/>simulaciones, controles, I18N"]
    scripts --> astro["astro.js<br/>motor orbital"]
    astro --> vsop["vsop87.js<br/>series planetarias"]
  end
  subgraph checks["Comprobaciones (CI)"]
    val["validacion.mjs"] --> astro
    val --> data["data/horizons.json"]
    smoke["smoke-test.cjs"] --> scripts
  end
  build["tools/build-vsop87.mjs"] -->|astronomia (npm)| vsop
  tool["tools/fetch-horizons.mjs"] -->|API de JPL Horizons| data
```

| Archivo | Contenido |
|---|---|
| `astro.js` | Motor orbital, sin dependencias |
| `vsop87.js`, `tools/build-vsop87.mjs` | Coeficientes de VSOP87 y la herramienta que los genera |
| `scripts.js` | Simulaciones, controles de la línea de tiempo e interfaz; textos en `I18N` |
| `index.html`, `es/index.html`, `styles.css` | Contenido en inglés y en español, y estilos |
| `lang.js` | Elige el idioma (ver [Idiomas](#idiomas)) |
| `validacion.mjs`, `data/horizons.json`, `tools/fetch-horizons.mjs` | Validación frente a JPL Horizons y la herramienta que descarga sus datos de referencia |
| `smoke-test.cjs` | Ejecuta la página sobre un DOM mínimo en los dos idiomas y acciona todos los controles |

## Ejecución

Abre `index.html` (inglés) o `es/index.html` (español) en el navegador: funciona sin servidor.

## Idiomas

La web está en inglés en la raíz y en español en `es/`, con un enlace EN/ES en el menú. `lang.js` lleva la primera vez a `es/` a los navegadores en español; cuando el visitante elige idioma con ese enlace, la elección se recuerda. Los textos generados en JavaScript salen del bloque `I18N` de `scripts.js` según `<html lang>`.

## Trabajos relacionados

El analema es un tema clásico y existen otras herramientas de código abierto sobre él. Este proyecto se desarrolló de forma independiente (su historial empieza el 26 de mayo de 2026); la lista siguiente se hizo después, en septiembre de 2026, para situarlo entre ellas.

| Proyecto | Qué hace |
|---|---|
| [bhagany/snowth](https://github.com/bhagany/snowth) (Clojure, 2016) | Analemas a partir de parámetros orbitales, también de otros planetas |
| [VinnieM-3/Equation-of-Time-and-Analemma](https://github.com/VinnieM-3/Equation-of-Time-and-Analemma) (Python, 2019) | Controles de oblicuidad, excentricidad y perihelio |
| [benlansdell/analemma](https://github.com/benlansdell/analemma) (three.js, 2023) | Sistema solar en 3D para explorar la ecuación del tiempo |
| [russellgoyder/analemma](https://github.com/russellgoyder/analemma) (Python, 2023) | Paquete de analemas y relojes de sol en la Tierra o en cualquier planeta |

Este proyecto añade los bucles retrógrados y el pentagrama de Venus, que ninguno de los anteriores trata, y usa fechas reales de 1800 a 2050. El cálculo incluye las perturbaciones entre planetas, precesión y nutación IAU, tiempo de luz y aberración, y se compara con JPL Horizons en cada push.

## Créditos

- **Idea y primer prototipo:** [Sandra Fernández Domínguez](https://www.linkedin.com/in/sandra-fern%C3%A1ndez-dom%C3%ADnguez-31836a323/). Planteó el proyecto y construyó el primer prototipo de la web con un agente de IA.
- **Desarrollo:** [Adrián Barriuso Pizarro](https://github.com/abarriuso). Llevó ese prototipo hasta la web actual: el motor orbital y su validación, las simulaciones, los tests y el despliegue.

Bibliografía completa: [`docs/referencias-bibliograficas.md`](docs/referencias-bibliograficas.md). Licencia MIT.
