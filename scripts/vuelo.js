// Vuelos de prueba automáticos contra el backend (tiene que estar corriendo).
//
//   node scripts/vuelo.js ejes       -> despega, empujoncitos derecha/izquierda/adelante/atrás,
//                                      aprende hacia dónde se mueve la imagen y guarda los ejes
//   node scripts/vuelo.js mantener 8 -> despega, activa "mantener posición" N segundos y aterriza
//   node scripts/vuelo.js flotar 5   -> despega, flota N segundos sin correcciones y aterriza
//
// Seguridad: Ctrl+C o cualquier error -> parada de emergencia. Si se pierde la imagen del
// piso en la calibración, aterriza. Nunca vuela más de 20 s.
import http from 'node:http';
import WebSocket from 'ws';

const URL_WS = 'ws://127.0.0.1:5199/ws';
const [modo = 'flotar', segArg] = process.argv.slice(2);
const MAX_VUELO = 20000;

let estado = null;
let palancas = { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(`[${(performance.now() / 1000).toFixed(1)}s]`, ...a);

const ws = new WebSocket(URL_WS);
await new Promise((ok, mal) => { ws.on('open', ok); ws.on('error', mal); });
ws.on('message', (m) => {
  const d = JSON.parse(m);
  if (d.t === 'estado') estado = d;
  if (d.t === 'aviso') log('AVISO:', d.texto);
});
const enviar = (m) => ws.send(JSON.stringify(m));
const latido = setInterval(() => enviar({ t: 'palancas', ...palancas }), 40);

// mantener el video corriendo mientras dura el vuelo (hace falta para medir)
const video = http.get('http://127.0.0.1:5199/video', (res) => res.resume());
video.on('error', () => {});

let enVuelo = false;
async function emergencia(motivo) {
  log('¡EMERGENCIA!', motivo);
  palancas = { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
  enviar({ t: 'comando', nombre: 'emergencia' });
  await esperar(1200);
  salir(1);
}
function salir(codigo = 0) {
  clearInterval(latido);
  video.destroy();
  ws.close();
  setTimeout(() => process.exit(codigo), 200);
}
process.on('SIGINT', () => emergencia('Ctrl+C'));
process.on('unhandledRejection', (e) => emergencia(e?.message ?? e));

async function despegar() {
  await esperar(1500);
  if (!estado?.conectado) throw new Error('el dron no está conectado');
  if (estado.mantener.calidad < 8) log('ojo: la cámara casi no ve el piso (calidad', estado.mantener.calidad + ')');
  log('despegando…');
  enviar({ t: 'comando', nombre: 'despegar' });
  enVuelo = true;
  setTimeout(() => enVuelo && emergencia('límite de tiempo de vuelo'), MAX_VUELO);
  await esperar(3000); // que suba y se estabilice
}

async function aterrizar() {
  palancas = { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
  enviar({ t: 'mantener', valor: false });
  log('aterrizando…');
  enviar({ t: 'comando', nombre: 'aterrizar' });
  await esperar(3500);
  enVuelo = false;
}

const img = () => ({ ...estado.mantener.img, t: performance.now() / 1000, calidad: estado.mantener.calidad });

// Mide el corrimiento de la imagen mientras se aplica `p` durante `ms`, descontando la deriva previa.
async function empujar(nombre, p, ms = 700) {
  const a0 = img();
  await esperar(600);
  const a1 = img();
  const deriva = { x: (a1.x - a0.x) / (a1.t - a0.t), y: (a1.y - a0.y) / (a1.t - a0.t) };
  palancas = { ...palancas, ...p };
  await esperar(ms);
  palancas = { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
  await esperar(500);
  const a2 = img();
  const dt = a2.t - a1.t;
  const res = { x: a2.x - a1.x - deriva.x * dt, y: a2.y - a1.y - deriva.y * dt, calidad: a2.calidad };
  log(`${nombre}: imagen x=${res.x.toFixed(1)} y=${res.y.toFixed(1)} (deriva ${deriva.x.toFixed(1)},${deriva.y.toFixed(1)} px/s, calidad ${res.calidad})`);
  if (res.calidad < 8) throw new Error('la cámara perdió el piso');
  return res;
}

const eje = (v) => (Math.abs(v.x) > Math.abs(v.y) ? ['x', Math.sign(v.x)] : ['y', Math.sign(v.y)]);

try {
  if (modo === 'ejes') {
    await despegar();
    const F = 0.5; // fuerza del empujón (en velocidad 1 son ~22 unidades de palanca)
    const der = await empujar('derecha', { roll: F });
    const izq = await empujar('izquierda', { roll: -F });
    const ade = await empujar('adelante', { pitch: F });
    const atr = await empujar('atrás', { pitch: -F });
    await aterrizar();
    const vDer = { x: (der.x - izq.x) / 2, y: (der.y - izq.y) / 2 };
    const vAde = { x: (ade.x - atr.x) / 2, y: (ade.y - atr.y) / 2 };
    const ejes = { derecha: eje(vDer), adelante: eje(vAde) };
    log('derecha mueve la imagen', vDer, '-> eje', ejes.derecha);
    log('adelante mueve la imagen', vAde, '-> eje', ejes.adelante);
    const fuerza = (v) => Math.max(Math.abs(v.x), Math.abs(v.y));
    if (ejes.derecha[0] === ejes.adelante[0]) {
      log('NO guardo: los dos empujones movieron la imagen en la misma dirección');
    } else if (fuerza(vDer) < 3 || fuerza(vAde) < 3) {
      log('NO guardo: el movimiento medido es muy chico para estar seguro');
    } else {
      enviar({ t: 'ejes', ...ejes });
      await esperar(300);
      log('ejes guardados:', JSON.stringify(estado.mantener.ejes));
    }
  } else if (modo === 'mantener') {
    const seg = Math.min(+segArg || 8, 15);
    await despegar();
    enviar({ t: 'mantener', valor: true });
    const fin = performance.now() + seg * 1000;
    while (performance.now() < fin) {
      await esperar(1000);
      const m = estado.mantener;
      log(`pos der=${m.pos.der} ade=${m.pos.ade}  corr roll=${m.corr.roll} pitch=${m.corr.pitch}  calidad ${m.calidad}${m.pausado ? ' PAUSADO' : ''}${m.activo ? '' : ' APAGADO'}`);
      if (!m.activo) break;
    }
    log('aprendido:', JSON.stringify(estado.mantener.aprendido));
    await aterrizar();
  } else {
    const seg = Math.min(+segArg || 5, 15);
    await despegar();
    const a0 = img();
    for (let i = 0; i < seg * 2; i++) {
      await esperar(500);
      const a = img();
      log(`imagen x=${(a.x - a0.x).toFixed(1)} y=${(a.y - a0.y).toFixed(1)}  calidad ${a.calidad}`);
    }
    const a1 = img();
    log(`deriva de la imagen en ${seg}s: x=${(a1.x - a0.x).toFixed(1)} y=${(a1.y - a0.y).toFixed(1)}`);
    await aterrizar();
  }
  salir(0);
} catch (e) {
  if (enVuelo) await emergencia(e.message);
  else { log('error:', e.message); salir(1); }
}
