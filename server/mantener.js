// "Mantener posición": usa la cámara de abajo para medir el deslizamiento del dron
// y le suma una corrección a las palancas (control PID sobre la posición).
//
// - Unidades: posición en píxeles de la imagen de medición (128x128); corrección en
//   valor de palanca (1..255, centro 128).
// - Sólo corrige cuando las palancas de movimiento están sueltas. Si el usuario las
//   mueve, el punto a mantener se vuelve a fijar donde esté al soltarlas.
// - Los ejes (qué dirección de la imagen es "derecha" y "adelante" del dron) se
//   aprenden en tierra con calibrarEjes().
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Seguidor } from './vision.js';

const MIN_CALIDAD = 8;        // nitidez mínima para confiar en la medición
const SIN_MEDIR_MS = 1200;    // sin medición válida -> pausa (corrección 0)
const MAX_DESVIO = 120;       // px: más lejos que esto -> se apaga solo
const MAX_CORR = 30;          // corrección máxima sobre la palanca
const MAX_INTEGRAL = 25;
const ALFA_VEL = 0.4;         // suavizado de la velocidad

const limitar = (v, a) => Math.max(-a, Math.min(a, v));

export class Mantener extends EventEmitter {
  constructor({ archivo }) {
    super();
    this.archivo = archivo;
    const guardado = this.#leer();
    this.ejes = guardado.ejes ?? null;         // { derecha: ['x'|'y', ±1], adelante: [...] }
    this.ganancias = { kp: 0.25, kd: 0.35, ki: 0.04, ...guardado.ganancias };
    this.seg = new Seguidor();
    this.activo = false;
    this.pausado = false;
    this.calibrando = null;                    // { paso, hasta, resolve }
    this.#resetEstado();
  }

  #resetEstado() {
    this.pos = { der: 0, ade: 0 };
    this.vel = { der: 0, ade: 0 };
    this.integral = { der: 0, ade: 0 };
    this.corr = { roll: 0, pitch: 0 };
    this.ultimoOk = 0;
    this.ultimaT = 0;
    this.registro = [];
  }

  // Cada cuadro en gris del video.
  cuadro(gris, t) {
    const m = this.seg.paso(gris);
    if (!m) return;
    if (this.calibrando) return; // en calibración sólo acumula seg.x / seg.y
    if (!this.activo || m.calidad < MIN_CALIDAD) return;
    const dt = this.ultimaT ? (t - this.ultimaT) / 1000 : 0;
    this.ultimaT = t;
    this.ultimoOk = t;
    const d = this.#aDron(m.dx, m.dy);
    this.pos.der += d.der;
    this.pos.ade += d.ade;
    if (dt > 0 && dt < 1) {
      this.vel.der += ALFA_VEL * (d.der / dt - this.vel.der);
      this.vel.ade += ALFA_VEL * (d.ade / dt - this.vel.ade);
      this.integral.der = limitar(this.integral.der + this.pos.der * dt * this.ganancias.ki, MAX_INTEGRAL);
      this.integral.ade = limitar(this.integral.ade + this.pos.ade * dt * this.ganancias.ki, MAX_INTEGRAL);
    }
    if (Math.max(Math.abs(this.pos.der), Math.abs(this.pos.ade)) > MAX_DESVIO) {
      this.desactivar('se alejó demasiado del punto: apagado');
      return;
    }
    const { kp, kd } = this.ganancias;
    this.corr = {
      roll: limitar(-(kp * this.pos.der + kd * this.vel.der + this.integral.der), MAX_CORR),
      pitch: limitar(-(kp * this.pos.ade + kd * this.vel.ade + this.integral.ade), MAX_CORR),
    };
    this.registro.push([t, this.pos.der, this.pos.ade, this.vel.der, this.vel.ade, this.corr.roll, this.corr.pitch, m.calidad]);
  }

  // Corrección a sumar a las palancas en este instante (la llama el lazo de control a 25 Hz).
  correccion(palancasSueltas) {
    if (!this.activo) return { roll: 0, pitch: 0 };
    if (!palancasSueltas) {
      this.#refijar();
      return { roll: 0, pitch: 0 };
    }
    this.pausado = Date.now() - this.ultimoOk > SIN_MEDIR_MS;
    if (this.pausado) return { roll: 0, pitch: 0 };
    return this.corr;
  }

  #refijar() {
    this.pos = { der: 0, ade: 0 };
    this.vel = { der: 0, ade: 0 };
    this.corr = { roll: 0, pitch: 0 };
    // la integral (lo aprendido) se conserva
  }

  activar() {
    if (!this.ejes) return 'Primero calibrá la cámara (en tierra)';
    this.#resetEstado();
    this.ultimoOk = Date.now();
    this.activo = true;
    this.emit('log', 'mantener posición: activado');
    return null;
  }

  desactivar(motivo = 'desactivado') {
    if (!this.activo) return;
    this.activo = false;
    this.corr = { roll: 0, pitch: 0 };
    this.#guardarRegistro();
    this.emit('log', `mantener posición: ${motivo}`);
    this.emit('aviso', motivo);
  }

  // Lo que aprendió la parte integral, para pasarlo al trim.
  aprendido() {
    return { roll: -Math.round(this.integral.der), pitch: -Math.round(this.integral.ade) };
  }

  setEjes(ejes) {
    const ok = (e) => Array.isArray(e) && ['x', 'y'].includes(e[0]) && [1, -1].includes(e[1]);
    if (!ok(ejes?.derecha) || !ok(ejes?.adelante) || ejes.derecha[0] === ejes.adelante[0]) return false;
    this.ejes = { derecha: ejes.derecha, adelante: ejes.adelante };
    this.#guardar();
    this.emit('log', `ejes de cámara: ${JSON.stringify(this.ejes)}`);
    return true;
  }

  setGanancias(g) {
    for (const k of ['kp', 'kd', 'ki']) if (k in g && Number.isFinite(+g[k])) this.ganancias[k] = Math.max(0, +g[k]);
    this.#guardar();
  }

  // Calibración en tierra: el usuario desliza el dron con la mano durante `ms`.
  // paso = 'derecha' | 'adelante'. Devuelve lo medido; al completar ambos guarda los ejes.
  async calibrarEjes(paso, ms = 4000) {
    if (this.activo) throw new Error('Apagá "mantener posición" antes de calibrar');
    this.seg.reset();
    this.calibrando = { paso };
    const calidades = [];
    const muestrear = setInterval(() => calidades.push(this.seg.calidad), 100);
    await new Promise((r) => setTimeout(r, ms));
    clearInterval(muestrear);
    this.calibrando = null;
    const x = this.seg.x, y = this.seg.y;
    const calidad = calidades.sort((a, b) => a - b)[Math.floor(calidades.length / 2)] ?? 0;
    const res = { paso, x: Math.round(x), y: Math.round(y), calidad };
    if (Math.max(Math.abs(x), Math.abs(y)) < 8) {
      res.error = 'Casi no detecté movimiento. Deslizalo más (15-20 cm) o poné algo con dibujo abajo.';
      return res;
    }
    const eje = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
    this.ejesParciales = { ...this.ejesParciales, [paso]: [eje, Math.sign(eje === 'x' ? x : y)] };
    const p = this.ejesParciales;
    if (p.derecha && p.adelante) {
      if (p.derecha[0] === p.adelante[0]) {
        res.error = 'Los dos movimientos dieron la misma dirección. Repetí la calibración.';
        this.ejesParciales = {};
      } else {
        this.ejes = p;
        this.ejesParciales = {};
        this.#guardar();
        res.listo = true;
      }
    }
    return res;
  }

  estado() {
    return {
      listo: !!this.ejes,
      activo: this.activo,
      pausado: this.activo && this.pausado,
      calidad: this.seg.calidad,
      img: { x: +this.seg.x.toFixed(1), y: +this.seg.y.toFixed(1) },  // movimiento crudo acumulado
      ejes: this.ejes,
      pos: { der: Math.round(this.pos.der), ade: Math.round(this.pos.ade) },
      corr: { roll: Math.round(this.corr.roll), pitch: Math.round(this.corr.pitch) },
      aprendido: this.aprendido(),
      ganancias: this.ganancias,
      calibrando: this.calibrando?.paso ?? null,
    };
  }

  #aDron(dx, dy) {
    const v = { x: dx, y: dy };
    const [ed, sd] = this.ejes.derecha;
    const [ea, sa] = this.ejes.adelante;
    return { der: sd * v[ed], ade: sa * v[ea] };
  }

  #leer() {
    try { return JSON.parse(fs.readFileSync(this.archivo, 'utf8')); } catch { return {}; }
  }

  #guardar() {
    fs.mkdirSync(path.dirname(this.archivo), { recursive: true });
    fs.writeFileSync(this.archivo, JSON.stringify({ ejes: this.ejes, ganancias: this.ganancias }, null, 2));
  }

  #guardarRegistro() {
    if (!this.registro.length) return;
    const dir = path.join(path.dirname(this.archivo), 'vuelos');
    fs.mkdirSync(dir, { recursive: true });
    const nombre = path.join(dir, `mantener-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`);
    const filas = ['t,pos_der,pos_ade,vel_der,vel_ade,corr_roll,corr_pitch,calidad',
      ...this.registro.map((r) => r.map((v) => (typeof v === 'number' ? +v.toFixed(2) : v)).join(','))];
    fs.writeFileSync(nombre, filas.join('\n'));
    this.emit('log', `registro guardado en ${nombre}`);
    this.registro = [];
  }
}
