# dron-wifi-ufo

**App de escritorio abierta para manejar drones baratos con wifi "WIFI-UFO" / "RC UFO"** (Y3, E88, E99 y
parecidos) desde la compu, sin la app del fabricante. Tiene video a pantalla completa, teclado y joysticks,
fotos y video, datos de vuelo y "mantener posición" usando la cámara de abajo.

> *English:* open-source desktop app (Node + React + Tauri) to fly cheap "WIFI-UFO" / "RC UFO" toy drones
> (Y3, E88, E99 family) from a laptop: full-screen video, keyboard and on-screen sticks, photo/video capture,
> flight data and camera-based position hold. The protocol is documented in [docs/dron-y3.md](docs/dron-y3.md).
> The UI and docs are in Spanish.

![La app con el dron simulado](docs/captura.png)

> ⚠️ **Proyecto de aficionado, sin relación con el fabricante.** Usalo solo con tu propio dron, en un
> lugar despejado y con el botón **STOP** a mano. Las hélices lastiman.

## Qué hace

- **Control completo por wifi**: despegar, aterrizar, emergencia, calibrar giroscopio, flip, modo sin cabeza,
  trim y 5 velocidades.
- **Teclado y joysticks en pantalla**: los joysticks se mueven también cuando manejás con el teclado.
- **Video a pantalla completa** de la cámara del dron, que se puede rotar y espejar.
- **Fotos y videos** (MP4), con galería para verlos.
- **Datos de vuelo** en el header: señal del wifi, enlace (Hz), video (fps), **deriva** medida con la cámara y
  tiempo de vuelo como aviso de batería. Un **horizonte** muestra la inclinación ordenada.
- **Mantener posición** (experimental): mide el desplazamiento con la cámara de abajo (correlación de fase con
  FFT) y corrige con un PID.
- **Simulador** incluido, para desarrollar sin el dron.
- **Seguridad**: si la interfaz deja de mandar datos, el dron flota con todo al centro. Si se cierra la ventana en
  vuelo, aterriza. Despegar con el botón pide confirmación.

## Drones compatibles

Cualquier dron que:

- cree una red wifi tipo `WIFI-UFO-xxxxxx` (o similar), con el dron en `192.168.1.1`,
- reciba comandos por **UDP 7099** con paquetes `03 66 … 99`,
- transmita video por **RTSP** en `rtsp://192.168.1.1:7070/webcam`.

Normalmente son los que se usan con las apps "WiFi UFO" o "RC UFO" (`com.cooingdv.rcfpv`). Probado con un
**Y3 RC UFO**. Si lo probás con otro modelo, abrí un issue y contanos.

## Instalación

### Descargar (recomendado)

Bajá el instalador de tu sistema desde **[Releases](https://github.com/Santt-m/dron-wifi-ufo/releases)**.
Desde la v0.2.0, **Node y ffmpeg vienen adentro**: no hay que instalar nada más.

| Sistema | Archivo |
|---|---|
| Ubuntu / Debian | `.deb` → `sudo apt install ./Dron_*.deb` |
| Fedora / openSUSE | `.rpm` |
| Cualquier Linux | `.AppImage` → `chmod +x Dron_*.AppImage` y abrir |
| Windows 10/11 | `*-setup.exe` (o `.msi`) |
| macOS Apple Silicon | `*_aarch64.dmg` |
| macOS Intel | `*_x64.dmg` |

Los instaladores **no están firmados** (las firmas cuestan plata):

- **Windows**: si aparece "Windows protegió tu PC", tocá *Más información → Ejecutar de todas formas*.
- **macOS**: si dice que la app "está dañada" o no se puede abrir, corré `xattr -cr /Applications/Dron.app` en la
  Terminal, o habilitala en *Ajustes → Privacidad y seguridad*.

Después prendé el dron, conectá la compu a su wifi (`WIFI-UFO-…`) y abrí **Dron**.

> La app se probó con el dron real en **Linux**. Los instaladores de Windows y macOS se compilan en GitHub, pero
> todavía nadie los probó: si lo hacés, contanos en un issue cómo te fue.

### Desde el código

Requisitos:

- **Node.js 22 o más** y **ffmpeg** (`sudo apt install nodejs ffmpeg`)
- Para la app de escritorio: **Rust** y las dependencias de Tauri 2 para Linux
  (`libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`;
  ver la [guía de Tauri](https://v2.tauri.app/start/prerequisites/))

```bash
git clone https://github.com/Santt-m/dron-wifi-ufo.git
cd dron-wifi-ufo
npm install
npm run dev:sim     # con un dron simulado -> http://localhost:5173
```

Con el dron real:

1. Prendé el dron y conectá la compu a su wifi (`WIFI-UFO-…`).
2. `npm run dev` y abrí http://localhost:5173.

**Tip:** el wifi del dron no da internet. Si necesitás internet a la vez, usá otra conexión (cable, o el celular
por USB) y configurá el wifi del dron para que no sea la ruta por defecto:
`nmcli connection modify "WIFI-UFO-xxxxxx" ipv4.never-default yes`.

### App de escritorio (Tauri)

```bash
npm run tauri dev     # en ventana, para desarrollar
npm run tauri build   # genera .deb y AppImage en src-tauri/target/release/bundle/
```

Antes de `npm run tauri build`, corré `node scripts/preparar-binarios.mjs`: baja el Node y el ffmpeg que van
adentro de la app (en `src-tauri/binaries/`). Tauri es solo la ventana: arranca el backend con ese Node.

### Publicar una versión

1. Subí la versión en `package.json`, `src-tauri/tauri.conf.json` y `src-tauri/Cargo.toml`.
2. `git tag v0.X.Y && git push origin v0.X.Y`
3. GitHub Actions compila Linux, Windows y macOS y deja un release **borrador** con los instaladores. Revisalo y publicalo.

## Teclado

| Tecla | Acción |
|---|---|
| W / S | adelante / atrás |
| A / D | izquierda / derecha |
| Q / E | girar sobre sí mismo |
| Z / X | subir / bajar |
| 1 … 5, + / − | velocidad |
| T / L | despegar / aterrizar |
| H | mantener posición |
| P / R | sacar foto / grabar video |
| V | rotar la cámara 90° |
| I | mostrar / ocultar el horizonte |
| C | calibrar giroscopio (en tierra) |
| F | flip |
| **Esc** | **bajar y apagar motores (aterriza)** |
| **Esc Esc** | **STOP: corta los motores en el acto** (igual que el botón rojo) |

Las teclas mueven las palancas con una rampa corta (¼ s). Si la ventana pierde el foco, vuelven al centro al instante.

## Cómo está hecho

```
┌──────────── ventana (Tauri o navegador) ────────────┐
│  React + Tailwind 4  (web/)                         │
│  video <img>  ·  joysticks/teclado  ·  paneles      │
└───────┬───────────────────────────────▲─────────────┘
        │ WebSocket /ws (palancas 20 Hz) │ estado 5 Hz
        │                                │ + /video (MJPEG)
┌───────▼────────────────────────────────┴─────────────┐
│  Backend Node  (server/)                             │
│  dron.js       UDP 7099: latido 1 s + control 25 Hz  │
│  video.js      ffmpeg: RTSP → MJPEG + cuadros grises │
│  vision.js     FFT / correlación de fase (deriva)    │
│  mantener.js   PID de "mantener posición"            │
│  telemetria.js señal, Hz, fps, tiempo de vuelo       │
│  medios.js     fotos y videos (ffmpeg → MP4)         │
└───────┬───────────────────────────────▲──────────────┘
        │ UDP 7099                       │ RTSP 7070
     ┌──▼────────────────────────────────┴──┐
     │        dron  192.168.1.1             │
     └──────────────────────────────────────┘
```

| Carpeta | Contenido |
|---|---|
| `server/` | backend Node (sin frameworks: `node:http` + `ws`) y `simulador.js` |
| `web/` | interfaz React 19 + Tailwind 4 (Vite) |
| `src-tauri/` | ventana de escritorio (Rust, Tauri 2); en producción arranca `node server/index.js` |
| `scripts/` | `dev.js` (levanta todo) y `vuelo.js` (vuelos de prueba automáticos) |
| `docs/` | protocolo, datos del dron y cálculos de batería |

### Variables de entorno

| Variable | Por defecto | Para qué |
|---|---|---|
| `DRON_PORT` | `5199` | puerto del backend |
| `DRONE_HOST` | `192.168.1.1` | IP del dron |
| `DRON_DATA` | `./data` | trim, velocidad, preferencias, calibración |
| `DRON_MEDIOS` | `~/Imágenes/Dron` | fotos y videos |
| `DRON_FFMPEG` | `ffmpeg` | ruta a ffmpeg (la app instalada usa el suyo) |
| `DERIVA` | — | solo en el simulador: `x,y` px/s para que la imagen se deslice |

### Vuelos de prueba automáticos

Con el backend corriendo (`npm run server`):

```bash
node scripts/vuelo.js flotar 3     # despega, flota 3 s midiendo la deriva, aterriza
node scripts/vuelo.js ejes         # aprende los ejes de la cámara con empujones cortos
node scripts/vuelo.js mantener 8   # prueba "mantener posición" 8 s
```

Ctrl+C o cualquier error cortan los motores. Ningún vuelo dura más de 20 s.

## Protocolo

Está explicado en [docs/dron-y3.md](docs/dron-y3.md) y en el código (`server/protocolo.js`). En resumen: UDP a
`192.168.1.1:7099`, latido `01 01` cada segundo, y paquetes de control
`03 66 roll pitch acelerador giro flags xor 99` (0x80 = centro). El dron responde `53 01 00 00 00` y **no
informa** inclinación, altura ni batería.

Gracias a quienes lo investigaron antes:
[Hack a drone (E88)](https://cie.uoc.ac.in/projects/hack_a_drone/),
[turbodrone](https://github.com/marshallrichards/turbodrone),
[Buff220/e88pro-reverse-RC-FPV-](https://github.com/Buff220/e88pro-reverse-RC-FPV-),
[PatrickAcheson/E99-drone-reverse-engineer](https://github.com/PatrickAcheson/E99-drone-reverse-engineer),
[CraxCurl/RC-Swamp](https://github.com/CraxCurl/RC-Swamp),
[uudruid74/drone-link](https://github.com/uudruid74/drone-link).

## Estado y pendientes

- [x] Control, video, teclado/joysticks, fotos y video, datos de vuelo, simulador, app de escritorio en Linux
- [ ] Calibrar los ejes de la cámara en vuelo y ajustar "mantener posición" con el dron real
- [x] Instaladores para Linux, Windows y macOS con GitHub Actions
- [ ] Probar en Windows y macOS con un dron real
- [ ] Más modelos de drones compatibles

## Contribuir

¡Bienvenido! Mirá [CONTRIBUTING.md](CONTRIBUTING.md).

## Licencia

[MIT](LICENSE). Los instaladores incluyen Node.js (MIT) y ffmpeg (GPL): ver [docs/licencias.md](docs/licencias.md).
