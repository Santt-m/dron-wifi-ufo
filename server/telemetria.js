// Datos de vuelo para el HUD. Este dron NO informa inclinación, altura ni batería (sólo responde
// "53 01 00 00 00"), así que se junta lo que sí se puede saber:
//  - lo que le estamos ordenando (inclinación pedida por palancas + trim + corrección)
//  - cuánto y hacia dónde se desliza, medido con la cámara de abajo
//  - tiempo de vuelo (la batería dura ~5-7 min de vuelo)
//  - señal del wifi, respuestas del dron por segundo y cuadros de video por segundo
import { execFile } from 'node:child_process';
import fs from 'node:fs';

const CADA_MS = 500;
const ALFA = 0.5;            // suavizado de la deriva
const SIN_DRON_RESET_MS = 15000; // si el dron no responde tanto tiempo, se asume batería nueva

export class Telemetria {
  constructor({ dron, video, mantener }) {
    this.dron = dron;
    this.video = video;
    this.mantener = mantener;
    this.deriva = { x: 0, y: 0 };
    this.cuadros = 0;
    this.fps = 0;
    this.respuestas = 0;
    this.hz = 0;
    this.senal = null;           // dBm
    this.vueloDesde = null;
    this.acumulado = 0;          // ms volados desde que se prendió el dron
    this.ultimoConectado = 0;
    this.ant = null;

    video.on('cuadro', () => this.cuadros++);
    dron.on('respuesta', () => this.respuestas++);
    this.timer = setInterval(() => this.#tick(), CADA_MS);
  }

  detener() {
    clearInterval(this.timer);
  }

  #tick() {
    const ahora = Date.now();
    const seg = CADA_MS / 1000;
    this.fps = this.cuadros / seg;
    this.hz = this.respuestas / seg;
    this.cuadros = 0;
    this.respuestas = 0;
    leerSenal((dbm) => { this.senal = dbm; });

    // deriva: velocidad de la imagen del piso (px/s), con la imagen fresca y nítida
    const s = this.mantener.seg;
    const vx = this.ant ? (s.x - this.ant.x) / seg : 0;
    const vy = this.ant ? (s.y - this.ant.y) / seg : 0;
    const salto = Math.hypot(vx, vy) > 400; // el seguidor se reinició (p. ej. al activar mantener)
    if (this.ant && this.video.activo && s.calidad >= 8 && !salto) {
      this.deriva.x += ALFA * (vx - this.deriva.x);
      this.deriva.y += ALFA * (vy - this.deriva.y);
    } else {
      this.deriva = { x: 0, y: 0 };
    }
    this.ant = { x: s.x, y: s.y };

    // tiempo de vuelo
    if (this.dron.conectado) this.ultimoConectado = ahora;
    else if (ahora - this.ultimoConectado > SIN_DRON_RESET_MS) this.acumulado = 0;
    if (this.dron.volando && !this.vueloDesde) this.vueloDesde = ahora;
    if (!this.dron.volando && this.vueloDesde) {
      this.acumulado += ahora - this.vueloDesde;
      this.vueloDesde = null;
    }
  }

  // Deriva en ejes del dron (derecha / adelante) si la cámara está calibrada.
  #derivaDron() {
    const ejes = this.mantener.ejes;
    if (!ejes) return null;
    const comp = ([eje, signo]) => this.deriva[eje] * signo;
    return { der: +comp(ejes.derecha).toFixed(1), ade: +comp(ejes.adelante).toFixed(1) };
  }

  estado() {
    const vuelo = this.vueloDesde ? Date.now() - this.vueloDesde : 0;
    return {
      ordenado: this.dron.salida,                     // -1..1 por eje, lo que se manda al dron
      deriva: { x: +this.deriva.x.toFixed(1), y: +this.deriva.y.toFixed(1) },
      derivaDron: this.#derivaDron(),
      calidad: this.mantener.seg.calidad,
      vueloSeg: Math.floor(vuelo / 1000),
      totalSeg: Math.floor((this.acumulado + vuelo) / 1000),
      senal: this.senal,
      hz: Math.round(this.hz),
      fps: Math.round(this.fps * 10) / 10,
    };
  }
}

// Nivel de señal del wifi en dBm. Linux: /proc/net/wireless. Windows: netsh (da %, se pasa a dBm
// aproximado). macOS: no hay una forma simple y estable, queda null ("—").
let consultandoWindows = false;
function leerSenal(listo) {
  if (process.platform === 'linux') {
    try {
      const lineas = fs.readFileSync('/proc/net/wireless', 'utf8').trim().split('\n').slice(2);
      for (const l of lineas) {
        const nivel = parseFloat(l.trim().split(/\s+/)[3]);
        if (Number.isFinite(nivel) && nivel < 0) return listo(Math.round(nivel));
      }
    } catch { /* sin wifi */ }
    return listo(null);
  }
  if (process.platform === 'win32' && !consultandoWindows) {
    consultandoWindows = true;
    execFile('netsh', ['wlan', 'show', 'interfaces'], { windowsHide: true, timeout: 2000 }, (error, salida) => {
      consultandoWindows = false;
      const pct = !error && /^\s*(?:Signal|Señal)\s*:\s*(\d+)\s*%/mi.exec(salida);
      listo(pct ? Math.round(+pct[1] / 2 - 100) : null);
    });
    return;
  }
  if (process.platform !== 'win32') listo(null);
}
