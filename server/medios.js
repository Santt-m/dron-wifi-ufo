// Fotos y grabaciones de la cámara del dron.
// Se guardan en DRON_MEDIOS, o en la carpeta de imágenes del usuario (~/Imágenes/Dron).
// Las fotos son el último cuadro JPEG tal cual; los videos se codifican a MP4 (H.264) con ffmpeg.
// El dron manda ~9 cuadros/s irregulares: para que el video dure lo mismo que la grabación, se le
// pasa a ffmpeg el último cuadro cada 1/FPS s (repitiendo si no llegó uno nuevo).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FFMPEG } from './video.js';

function carpetaImagenes() {
  if (process.platform === 'linux') {
    try {
      const d = execFileSync('xdg-user-dir', ['PICTURES'], { encoding: 'utf8' }).trim();
      if (d && d !== os.homedir()) return d;
    } catch { /* sin xdg-user-dir */ }
  }
  return path.join(os.homedir(), 'Pictures');
}

const sello = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

const FPS = 10;

// Filtro de ffmpeg para que lo guardado quede como se ve en pantalla (rotación en grados, horario).
function filtroVista({ rotacion = 0, espejo = false } = {}) {
  const f = [];
  if (espejo) f.push('hflip');
  if (rotacion === 90) f.push('transpose=1');
  if (rotacion === 180) f.push('hflip', 'vflip');
  if (rotacion === 270) f.push('transpose=2');
  return f.join(',');
}
const TIPOS = { '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

export class Medios extends EventEmitter {
  constructor({ video, vista = () => ({}), carpeta = process.env.DRON_MEDIOS || path.join(carpetaImagenes(), 'Dron') }) {
    super();
    this.video = video;
    this.vista = vista; // () => { rotacion, espejo }: cómo la ve el usuario
    this.carpeta = carpeta;
    this.grab = null; // { proc, archivo, desde, cuadros, alCuadro }
  }

  #asegurarCarpeta() {
    fs.mkdirSync(this.carpeta, { recursive: true });
  }

  foto() {
    const jpeg = this.video.ultimo;
    if (!jpeg || !this.video.activo) throw new Error('No hay imagen de la cámara');
    this.#asegurarCarpeta();
    const nombre = `dron-${sello()}.jpg`;
    let salida = jpeg;
    const filtro = filtroVista(this.vista());
    if (filtro) {
      const r = spawnSync(FFMPEG, ['-loglevel', 'error', '-f', 'mjpeg', '-i', 'pipe:0', '-vf', filtro,
        '-q:v', '2', '-f', 'mjpeg', 'pipe:1'], { input: jpeg, maxBuffer: 10_000_000, windowsHide: true });
      if (r.status === 0 && r.stdout.length) salida = r.stdout;
    }
    fs.writeFileSync(path.join(this.carpeta, nombre), salida);
    this.emit('log', `foto ${nombre}`);
    return nombre;
  }

  get grabando() {
    return !!this.grab;
  }

  empezarGrabacion() {
    if (this.grab) return this.grab.nombre;
    if (!this.video.activo) throw new Error('No hay imagen de la cámara');
    this.#asegurarCarpeta();
    const nombre = `dron-${sello()}.mp4`;
    const archivo = path.join(this.carpeta, nombre);
    const proc = spawn(FFMPEG, [
      '-loglevel', 'error', '-y',
      '-f', 'mjpeg', '-framerate', String(FPS), '-i', 'pipe:0',
      ...(filtroVista(this.vista()) ? ['-vf', filtroVista(this.vista())] : []),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-r', String(FPS), '-movflags', '+faststart', archivo,
    ], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
    proc.stderr.on('data', (d) => this.emit('log', `grabación: ${d.toString().trim()}`));
    proc.stdin.on('error', () => {});
    const grab = { proc, nombre, archivo, desde: Date.now(), cuadros: 0, nuevos: 0 };
    grab.alCuadro = () => { grab.nuevos++; };
    grab.reloj = setInterval(() => {
      const jpeg = this.video.ultimo;
      if (!jpeg) return;
      grab.cuadros++;
      proc.stdin.write(jpeg);
    }, 1000 / FPS);
    grab.terminado = new Promise((ok) => proc.on('exit', ok));
    proc.on('error', (e) => this.emit('log', `no pude ejecutar ffmpeg: ${e.message}`));
    // si ffmpeg muere solo, dejar de grabar
    grab.terminado.then(() => { if (this.grab === grab) this.#soltar(); });
    this.video.on('cuadro', grab.alCuadro);
    this.video.agregarEspectador(); // que el video siga aunque se cierre la ventana
    this.grab = grab;
    this.emit('log', `grabando ${nombre}`);
    return nombre;
  }

  #soltar() {
    const g = this.grab;
    this.grab = null;
    clearInterval(g.reloj);
    this.video.off('cuadro', g.alCuadro);
    this.video.quitarEspectador();
    return g;
  }

  async pararGrabacion() {
    if (!this.grab) return null;
    const g = this.#soltar();
    g.proc.stdin.end();
    const timeout = setTimeout(() => g.proc.kill('SIGKILL'), 5000);
    await g.terminado;
    clearTimeout(timeout);
    if (g.cuadros === 0 || g.nuevos === 0) {
      fs.rmSync(g.archivo, { force: true });
      throw new Error('La grabación quedó vacía (no llegaron cuadros)');
    }
    const seg = Math.round(g.cuadros / FPS);
    this.emit('log', `grabación ${g.nombre}: ${seg} s, ${g.cuadros} cuadros`);
    return { nombre: g.nombre, seg };
  }

  estado() {
    return {
      carpeta: this.carpeta,
      grabando: this.grab ? { nombre: this.grab.nombre, seg: Math.floor((Date.now() - this.grab.desde) / 1000) } : null,
    };
  }

  lista(max = 60) {
    let nombres;
    try { nombres = fs.readdirSync(this.carpeta); } catch { return []; }
    return nombres
      .filter((n) => /^dron-.*\.(jpg|mp4)$/.test(n) && n !== this.grab?.nombre)
      .map((n) => {
        const st = fs.statSync(path.join(this.carpeta, n));
        return { nombre: n, tipo: n.endsWith('.mp4') ? 'video' : 'foto', tam: st.size, fecha: st.mtimeMs };
      })
      .sort((a, b) => b.fecha - a.fecha)
      .slice(0, max);
  }

  // Sirve un archivo de la carpeta, con soporte de Range para poder adelantar los videos.
  servir(nombre, req, res) {
    const limpio = path.basename(nombre);
    const archivo = path.join(this.carpeta, limpio);
    const tipo = TIPOS[path.extname(limpio)];
    if (!tipo || !/^dron-/.test(limpio) || !fs.existsSync(archivo)) return res.writeHead(404).end();
    const tam = fs.statSync(archivo).size;
    const rango = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (rango) {
      const ini = rango[1] ? +rango[1] : 0;
      const fin = rango[2] ? Math.min(+rango[2], tam - 1) : tam - 1;
      if (ini > fin) return res.writeHead(416, { 'content-range': `bytes */${tam}` }).end();
      res.writeHead(206, {
        'content-type': tipo, 'accept-ranges': 'bytes',
        'content-range': `bytes ${ini}-${fin}/${tam}`, 'content-length': fin - ini + 1,
      });
      return fs.createReadStream(archivo, { start: ini, end: fin }).pipe(res);
    }
    res.writeHead(200, { 'content-type': tipo, 'accept-ranges': 'bytes', 'content-length': tam });
    fs.createReadStream(archivo).pipe(res);
  }
}
