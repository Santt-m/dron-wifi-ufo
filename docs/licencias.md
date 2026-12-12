# Licencias de lo que viene incluido

El código de este proyecto es [MIT](../LICENSE). Los instaladores (desde la v0.2.0) incluyen además dos
programas de terceros, como ejecutables separados que la app llama:

| Programa | Licencia | De dónde sale | Código fuente |
|---|---|---|---|
| **Node.js** | MIT (y licencias de sus dependencias) | binarios oficiales de [nodejs.org](https://nodejs.org/dist/) | https://github.com/nodejs/node |
| **ffmpeg** | **GPL** (incluye libx264) | builds estáticos de [eugeneware/ffmpeg-static](https://github.com/eugeneware/ffmpeg-static/releases) (versión `b6.1.1`) | https://ffmpeg.org/download.html · https://github.com/FFmpeg/FFmpeg |

ffmpeg se distribuye **sin modificar**, como programa aparte que la app ejecuta (para el video, las fotos y las
grabaciones). Su código fuente completo está en los enlaces de arriba. Los builds de ffmpeg-static vienen de:
Linux, [John Van Sickle](https://johnvansickle.com/ffmpeg/); Windows, [gyan.dev](https://www.gyan.dev/ffmpeg/builds/);
macOS, [evermeet.cx](https://evermeet.cx/ffmpeg/) y [osxexperts.net](https://www.osxexperts.net/).

Las dependencias de JavaScript (`react`, `ws`, etc.) tienen sus licencias en `node_modules/` y en `package-lock.json`.
