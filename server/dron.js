// Conexión con el dron: heartbeat, lazo de control a 25 Hz, comandos y seguridad.
import dgram from 'node:dgram';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { CENTRO, FLAGS, HEARTBEAT, PUERTO, STOP, paqueteCamara, paqueteControl } from './protocolo.js';

const HZ = 25;
const SIN_INPUT_MS = 500;      // sin noticias de la ventana -> palancas al centro (flota)
const SIN_ESTADO_MS = 2000;    // sin respuesta del dron -> desconectado
const MARCHAS = { 1: 0.2, 2: 0.35, 3: 0.55, 4: 0.75, 5: 1.0 }; // cuánto mueven las palancas roll/pitch/yaw

// Duración (ms) de cada comando: se manda el flag repetido durante ese tiempo.
const PULSOS = { despegar: 1000, aterrizar: 1000, emergencia: 1000, flip: 400, calibrar: 2000 };

const limitar = (v, a, b) => Math.max(a, Math.min(b, v));

export class Dron extends EventEmitter {
  constructor({ host = '192.168.1.1', archivoConfig }) {
    super();
    this.host = host;
    this.archivoConfig = archivoConfig;
    this.config = { trim: { roll: 0, pitch: 0, yaw: 0 }, marcha: 1, headless: false, ...this.#leerConfig() };
    this.palancas = { roll: 0, pitch: 0, throttle: 0, yaw: 0 }; // -1..1
    this.ultimoInput = 0;
    this.pulso = null;            // { nombre, hasta }
    this.volando = false;         // estimado: el dron no informa si vuela
    this.ultimoEstado = 0;
    this.estadoHex = '';
    this.paquetes = 0;
    this.ultimoEnviado = null;
    this.salida = { roll: 0, pitch: 0, throttle: 0, yaw: 0 }; // lo último mandado, -1..1
    this.clientes = 0;
    this.mantener = null;         // opcional: Mantener (corrección por cámara)
  }

  iniciar() {
    this.sock = dgram.createSocket('udp4');
    this.sock.on('message', (msg, rinfo) => {
      if (rinfo.address !== this.host) return;
      this.ultimoEstado = Date.now();
      this.estadoHex = msg.toString('hex').match(/../g).join(' ');
      this.emit('respuesta', msg);
    });
    this.sock.on('error', (e) => this.emit('log', `UDP: ${e.message}`));
    this.sock.bind(() => {
      this.#enviar(HEARTBEAT);
      this.timerHb = setInterval(() => this.#enviar(HEARTBEAT), 1000);
      this.timerCtl = setInterval(() => this.#tick(), 1000 / HZ);
    });
  }

  detener() {
    clearInterval(this.timerHb);
    clearInterval(this.timerCtl);
    try { this.#enviar(STOP); } catch {}
    this.sock?.close();
  }

  get conectado() {
    return Date.now() - this.ultimoEstado < SIN_ESTADO_MS;
  }

  // ---------- entradas desde la interfaz ----------

  setPalancas({ roll = 0, pitch = 0, throttle = 0, yaw = 0 }) {
    this.palancas = {
      roll: limitar(+roll || 0, -1, 1), pitch: limitar(+pitch || 0, -1, 1),
      throttle: limitar(+throttle || 0, -1, 1), yaw: limitar(+yaw || 0, -1, 1),
    };
    this.ultimoInput = Date.now();
  }

  comando(nombre) {
    if (!(nombre in PULSOS)) return;
    if (nombre === 'calibrar' && this.volando) {
      this.emit('log', 'No se calibra en vuelo');
      return;
    }
    this.pulso = { nombre, hasta: Date.now() + PULSOS[nombre] };
    if (nombre === 'despegar') this.volando = true;
    if (nombre === 'aterrizar' || nombre === 'emergencia') {
      this.volando = false;
      this.mantener?.desactivar(nombre === 'emergencia' ? 'apagado por emergencia' : 'apagado al aterrizar');
    }
    this.emit('log', `comando: ${nombre}`);
  }

  setTrim(trim) {
    for (const eje of ['roll', 'pitch', 'yaw']) {
      if (eje in trim) this.config.trim[eje] = limitar(Math.round(+trim[eje] || 0), -48, 48);
    }
    this.#guardarConfig();
  }

  ajustarTrim(eje, delta) {
    if (!(eje in this.config.trim)) return;
    this.setTrim({ [eje]: this.config.trim[eje] + Math.round(+delta || 0) });
  }

  setMarcha(m) {
    if (MARCHAS[m]) { this.config.marcha = +m; this.#guardarConfig(); }
  }

  setHeadless(v) {
    this.config.headless = !!v;
    this.#guardarConfig();
  }

  camara(n) {
    this.#enviar(paqueteCamara(n === 2 ? 2 : 1));
  }

  clienteConectado() { this.clientes++; }

  clienteDesconectado() {
    this.clientes = Math.max(0, this.clientes - 1);
    if (this.clientes === 0 && this.volando) {
      this.emit('log', 'Se cerró la ventana en vuelo: aterrizando');
      this.comando('aterrizar');
    }
  }

  estado() {
    return {
      host: this.host,
      conectado: this.conectado,
      estadoHex: this.estadoHex,
      volando: this.volando,
      pulso: this.pulso && this.pulso.hasta > Date.now() ? this.pulso.nombre : null,
      paquetes: this.paquetes,
      enviado: this.ultimoEnviado,
      ...this.config,
    };
  }

  // ---------- lazo de control ----------

  #tick() {
    const ahora = Date.now();
    if (this.pulso && this.pulso.hasta <= ahora) this.pulso = null;

    const fresco = ahora - this.ultimoInput < SIN_INPUT_MS;
    const p = fresco ? this.palancas : { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
    const k = MARCHAS[this.config.marcha] ?? MARCHAS[1];
    const { trim } = this.config;

    let flags = this.config.headless ? FLAGS.headless : 0;
    let valores;
    if (this.pulso?.nombre === 'calibrar') {
      // al calibrar: todo exactamente al centro, sin trim ni headless
      flags = FLAGS.calibrar;
      valores = { roll: CENTRO, pitch: CENTRO, throttle: CENTRO, yaw: CENTRO };
    } else {
      if (this.pulso) flags |= FLAGS[this.pulso.nombre];
      const sueltas = Math.abs(p.roll) < 0.08 && Math.abs(p.pitch) < 0.08;
      const c = this.volando && !this.pulso && this.mantener
        ? this.mantener.correccion(sueltas) : { roll: 0, pitch: 0 };
      valores = {
        roll: CENTRO + trim.roll + c.roll + p.roll * 127 * k,
        pitch: CENTRO + trim.pitch + c.pitch + p.pitch * 127 * k,
        throttle: CENTRO + p.throttle * 127,
        yaw: CENTRO + trim.yaw + p.yaw * 127 * k,
      };
      if (this.pulso?.nombre === 'emergencia') {
        valores = { roll: CENTRO, pitch: CENTRO, throttle: CENTRO, yaw: CENTRO };
      }
    }
    const pkt = paqueteControl({ ...valores, flags });
    const norm = (v) => Math.round(((Math.max(1, Math.min(255, Math.round(v))) - CENTRO) / 127) * 100) / 100;
    this.salida = { roll: norm(valores.roll), pitch: norm(valores.pitch), throttle: norm(valores.throttle), yaw: norm(valores.yaw) };
    this.ultimoEnviado = pkt.toString('hex').match(/../g).join(' ');
    this.#enviar(pkt);
  }

  #enviar(buf) {
    if (!this.sock) return;
    this.sock.send(buf, PUERTO, this.host);
    this.paquetes++;
  }

  // ---------- config persistente (trim, marcha, headless) ----------

  #leerConfig() {
    try {
      return JSON.parse(fs.readFileSync(this.archivoConfig, 'utf8'));
    } catch {
      return {};
    }
  }

  #guardarConfig() {
    fs.mkdirSync(path.dirname(this.archivoConfig), { recursive: true });
    fs.writeFileSync(this.archivoConfig, JSON.stringify(this.config, null, 2));
  }
}
