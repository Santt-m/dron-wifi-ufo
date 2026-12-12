// Video: ffmpeg lee el RTSP del dron (MJPEG) y lo reparte como cuadros JPEG.
// Además saca cuadros en gris de LADO x LADO por otro tubo (fd 3) para medir el movimiento.
// Sólo corre mientras alguien mira; si ffmpeg se cae, se reinicia solo.
//
// Simulado: `deriva` (px/s) hace que la imagen se deslice, como un dron que se va de lado.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { LADO } from './vision.js';

// ffmpeg incluido en la app instalada (lo pasa Tauri) o el del sistema.
export const FFMPEG = process.env.DRON_FFMPEG || 'ffmpeg';

const SOI = Buffer.from([0xff, 0xd8]);
const EOI = Buffer.from([0xff, 0xd9]);

function texturaSimulada() {
  const archivo = path.join(os.tmpdir(), 'dron-sim-piso.png');
  if (!fs.existsSync(archivo)) {
    spawnSync(FFMPEG, ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
      'color=c=0x3a6b5a:s=1400x1400,noise=alls=90:allf=u,gblur=sigma=2.5,eq=contrast=1.6',
      '-frames:v', '1', archivo], { windowsHide: true });
  }
  return archivo;
}

export class Video extends EventEmitter {
  constructor({ host, simulado = false, deriva = { x: 0, y: 0 } }) {
    super();
    this.host = host;
    this.simulado = simulado;
    this.deriva = deriva;
    this.bufGris = Buffer.alloc(0);
    this.ultimo = null;      // último JPEG
    this.cuadros = 0;
    this.espectadores = 0;
    this.proc = null;
    this.buf = Buffer.alloc(0);
  }

  argumentos() {
    const gris = ['-map', '0:v', '-vf', `scale=${LADO}:${LADO}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:3'];
    if (this.simulado) {
      // un "piso" fijo con textura que se desliza según la deriva
      const { x, y } = this.deriva;
      const textura = texturaSimulada();
      const filtro = `crop=240:320:x='400+mod(t*${x},600)':y='400+mod(t*${y},600)'`;
      return ['-loglevel', 'error', '-re', '-loop', '1', '-framerate', '9', '-i', textura,
        '-vf', filtro, '-map', '0:v', '-f', 'mjpeg', '-q:v', '6', 'pipe:1',
        '-map', '0:v', '-vf', `${filtro},scale=${LADO}:${LADO}`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:3'];
    }
    return ['-loglevel', 'error', '-fflags', 'nobuffer', '-flags', 'low_delay',
      '-rtsp_transport', 'udp', '-i', `rtsp://${this.host}:7070/webcam`,
      '-map', '0:v', '-c:v', 'copy', '-f', 'mjpeg', 'pipe:1', ...gris];
  }

  agregarEspectador() {
    this.espectadores++;
    if (!this.proc) this.#arrancar();
  }

  quitarEspectador() {
    this.espectadores = Math.max(0, this.espectadores - 1);
    if (this.espectadores === 0) this.#parar();
  }

  get activo() {
    return !!this.proc;
  }

  #arrancar() {
    this.buf = Buffer.alloc(0);
    this.bufGris = Buffer.alloc(0);
    const proc = spawn(FFMPEG, this.argumentos(), { stdio: ['ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true });
    this.proc = proc;
    proc.stdout.on('data', (d) => this.#datos(d));
    proc.stdio[3].on('data', (d) => this.#datosGris(d));
    proc.stderr.on('data', (d) => this.emit('log', `ffmpeg: ${d.toString().trim()}`));
    proc.on('error', (e) => this.emit('log', `no pude ejecutar ffmpeg: ${e.message}`));
    proc.on('exit', () => {
      if (this.proc !== proc) return;
      this.proc = null;
      if (this.espectadores > 0) setTimeout(() => !this.proc && this.espectadores > 0 && this.#arrancar(), 2000);
    });
  }

  #parar() {
    const p = this.proc;
    this.proc = null;
    p?.kill('SIGKILL');
  }

  #datosGris(d) {
    const tam = LADO * LADO;
    this.bufGris = Buffer.concat([this.bufGris, d]);
    while (this.bufGris.length >= tam) {
      const cuadro = new Uint8Array(this.bufGris.subarray(0, tam));
      this.bufGris = this.bufGris.subarray(tam);
      this.emit('gris', cuadro, Date.now());
    }
  }

  #datos(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const ini = this.buf.indexOf(SOI);
      if (ini < 0) { this.buf = Buffer.alloc(0); return; }
      const fin = this.buf.indexOf(EOI, ini + 2);
      if (fin < 0) {
        if (ini > 0) this.buf = this.buf.subarray(ini);
        if (this.buf.length > 2_000_000) this.buf = Buffer.alloc(0);
        return;
      }
      const jpeg = Buffer.from(this.buf.subarray(ini, fin + 2));
      this.buf = this.buf.subarray(fin + 2);
      this.ultimo = jpeg;
      this.cuadros++;
      this.emit('cuadro', jpeg);
    }
  }
}
