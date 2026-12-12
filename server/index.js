// Backend: habla con el dron (UDP), reparte el video y atiende a la interfaz.
//
//   node server/index.js          -> dron real en 192.168.1.1
//   node server/index.js --sim    -> simulador local (correr también server/simulador.js)
//
// Variables: DRON_PORT (5199), DRONE_HOST, DRON_DATA (carpeta para config.json), DRON_WEB (carpeta del build),
//            DRON_MEDIOS (fotos y videos; por defecto ~/Imágenes/Dron), DRON_FFMPEG (ruta a ffmpeg),
//            DRON_TOKEN (clave para POST /api/salir; la pone la ventana de Tauri)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Dron } from './dron.js';
import { Mantener } from './mantener.js';
import { Medios } from './medios.js';
import { Telemetria } from './telemetria.js';
import { Video } from './video.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const SIM = process.argv.includes('--sim');
const PORT = +(process.env.DRON_PORT || 5199);
const HOST = process.env.DRONE_HOST || (SIM ? '127.0.0.1' : '192.168.1.1');
const DATA = process.env.DRON_DATA || path.join(AQUI, '..', 'data');
const WEB = process.env.DRON_WEB || path.join(AQUI, '..', 'dist');

const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const dron = new Dron({ host: HOST, archivoConfig: path.join(DATA, 'config.json') });
// En simulación, DERIVA="x,y" (px/s) hace que el video se deslice como un dron que se va de lado.
const [dx = 0, dy = 0] = (process.env.DERIVA || '').split(',').map(Number);
const video = new Video({ host: HOST, simulado: SIM, deriva: { x: dx || 0, y: dy || 0 } });
const mantener = new Mantener({ archivo: path.join(DATA, 'mantener.json') });
dron.mantener = mantener;
const medios = new Medios({ video, vista: () => ({ rotacion: +preferencias.rotacion || 0, espejo: !!preferencias.espejo }) });
medios.on('log', (m) => log('[medios]', m));
const telemetria = new Telemetria({ dron, video, mantener });

// Preferencias de la interfaz (rotación de la cámara, qué se muestra…). Se guardan acá y no en el
// navegador para que sean las mismas en la app instalada y en modo desarrollo.
const ARCHIVO_PREFS = path.join(DATA, 'preferencias.json');
let preferencias = {};
try { preferencias = JSON.parse(fs.readFileSync(ARCHIVO_PREFS, 'utf8')); } catch { /* primera vez */ }
function guardarPreferencias(cambios) {
  for (const [k, v] of Object.entries(cambios)) {
    if (/^[a-zA-Z]{1,30}$/.test(k) && ['boolean', 'number', 'string'].includes(typeof v)) preferencias[k] = v;
  }
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(ARCHIVO_PREFS, JSON.stringify(preferencias, null, 2));
}
dron.on('log', (m) => log('[dron]', m));
video.on('log', (m) => log('[video]', m));
mantener.on('log', (m) => log('[mantener]', m));
video.on('gris', (g, t) => mantener.cuadro(g, t));
dron.iniciar();

// mientras "mantener posición" o la calibración están activos, el video tiene que estar corriendo
let videoParaMedir = false;
const necesitarVideo = (si) => {
  if (si && !videoParaMedir) video.agregarEspectador();
  if (!si && videoParaMedir) video.quitarEspectador();
  videoParaMedir = si;
};
mantener.on('aviso', () => necesitarVideo(false));
const estadoCompleto = () => ({
  ...dron.estado(),
  video: { activo: video.activo, cuadros: video.cuadros },
  mantener: mantener.estado(),
  medios: medios.estado(),
  datos: telemetria.estado(),
});

// las ventanas conectadas, para avisarles a todas cuando hay una foto o video nuevo
const clientes = new Set();
const difundir = (m) => { for (const c of clientes) c(m); };

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

function servirEstatico(req, res) {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let archivo = path.join(WEB, path.normalize(url).replace(/^(\.\.[/\\])+/, ''));
  if (!archivo.startsWith(WEB)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) archivo = path.join(WEB, 'index.html');
  if (!fs.existsSync(archivo)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      .end('Falta el build de la interfaz: corré "npm run build" (o usá "npm run dev").');
    return;
  }
  res.writeHead(200, { 'content-type': TIPOS[path.extname(archivo)] || 'application/octet-stream' });
  fs.createReadStream(archivo).pipe(res);
}

function servirVideo(req, res) {
  const borde = 'cuadro';
  res.writeHead(200, {
    'content-type': `multipart/x-mixed-replace; boundary=${borde}`,
    'cache-control': 'no-store', connection: 'close',
  });
  const enviar = (jpeg) => {
    res.write(`--${borde}\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpeg.length}\r\n\r\n`);
    res.write(jpeg);
    res.write('\r\n');
  };
  video.on('cuadro', enviar);
  video.agregarEspectador();
  req.on('close', () => {
    video.off('cuadro', enviar);
    video.quitarEspectador();
  });
}

// Sólo la propia interfaz puede manejar el dron: cualquier página web abierta en el navegador
// podría intentar conectarse a localhost, así que se rechaza todo Origin que no sea local.
function origenLocal(req) {
  const origen = req.headers.origin;
  if (!origen) return true; // no viene de un navegador (scripts, Tauri en algunos sistemas)
  try {
    const { hostname, protocol } = new URL(origen);
    return ['localhost', '127.0.0.1', '[::1]', 'tauri.localhost'].includes(hostname) || protocol === 'tauri:';
  } catch {
    return false;
  }
}

const server = http.createServer((req, res) => {
  const ruta = new URL(req.url, 'http://x').pathname;
  if (ruta === '/api/salir' && req.method === 'POST') {
    // la ventana de Tauri pide cerrar (funciona igual en Windows, donde no hay SIGTERM)
    if (!process.env.DRON_TOKEN || req.headers['x-dron-token'] !== process.env.DRON_TOKEN) {
      return res.writeHead(403).end();
    }
    res.writeHead(200).end('chau');
    return salir();
  }
  if (ruta === '/video') return servirVideo(req, res);
  if (ruta === '/foto.jpg') {
    if (!video.ultimo) return res.writeHead(404).end();
    return res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }).end(video.ultimo);
  }
  if (ruta === '/api/medios') {
    return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify({ carpeta: medios.carpeta, archivos: medios.lista() }));
  }
  if (ruta.startsWith('/medios/')) return medios.servir(decodeURIComponent(ruta.slice(8)), req, res);
  if (ruta === '/api/estado') {
    return res.writeHead(200, { 'content-type': 'application/json' })
      .end(JSON.stringify(estadoCompleto()));
  }
  return servirEstatico(req, res);
});

// WebSocket: la interfaz manda palancas/comandos y recibe el estado 5 veces por segundo.
const wss = new WebSocketServer({ noServer: true });
server.on('upgrade', (req, sock, head) => {
  if (new URL(req.url, 'http://x').pathname !== '/ws' || !origenLocal(req)) return sock.destroy();
  wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws));
});

wss.on('connection', (ws) => {
  dron.clienteConectado();
  log('[ws] interfaz conectada');
  const mandar = (m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
  const mandarEstado = () => mandar({ t: 'estado', ...estadoCompleto() });
  const aviso = (texto) => mandar({ t: 'aviso', texto });
  mantener.on('aviso', aviso);
  clientes.add(mandar);
  mandar({ t: 'preferencias', valores: preferencias });
  const timer = setInterval(mandarEstado, 200);
  mandarEstado();
  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case 'palancas': dron.setPalancas(m); break;
      case 'comando': dron.comando(m.nombre); break;
      case 'trim': dron.setTrim(m); break;
      case 'trimDelta': dron.ajustarTrim(m.eje, m.delta); break;
      case 'marcha': dron.setMarcha(m.valor); break;
      case 'headless': dron.setHeadless(m.valor); break;
      case 'camara': dron.camara(m.valor); break;
      case 'mantener':
        if (m.valor) {
          if (!dron.volando) { aviso('Primero despegá'); break; }
          const error = mantener.activar();
          if (error) aviso(error); else necesitarVideo(true);
        } else {
          mantener.desactivar();
          necesitarVideo(false);
        }
        break;
      case 'preferencias':
        if (m.valores && typeof m.valores === 'object') {
          guardarPreferencias(m.valores);
          difundir({ t: 'preferencias', valores: preferencias });
        }
        break;
      case 'foto':
        try {
          const nombre = medios.foto();
          difundir({ t: 'medio', tipo: 'foto', nombre });
        } catch (e) { aviso(e.message); }
        break;
      case 'grabar':
        if (m.valor) {
          try { medios.empezarGrabacion(); } catch (e) { aviso(e.message); }
        } else {
          medios.pararGrabacion()
            .then((r) => r && difundir({ t: 'medio', tipo: 'video', nombre: r.nombre, seg: r.seg }))
            .catch((e) => aviso(e.message));
        }
        break;
      case 'ganancias': mantener.setGanancias(m); break;
      case 'ejes': if (!mantener.setEjes(m)) aviso('Ejes inválidos'); break;
      case 'aprendidoATrim': {
        const a = mantener.aprendido();
        dron.setTrim({ roll: dron.config.trim.roll + a.roll, pitch: dron.config.trim.pitch + a.pitch });
        aviso(`Trim actualizado: roll ${a.roll >= 0 ? '+' : ''}${a.roll}, pitch ${a.pitch >= 0 ? '+' : ''}${a.pitch}`);
        break;
      }
      case 'calibrarEjes':
        if (dron.volando) { aviso('La cámara se calibra en tierra'); break; }
        necesitarVideo(true);
        mantener.calibrarEjes(m.paso, Math.min(+m.ms || 4000, 10000))
          .then((r) => mandar({ t: 'calibracion', ...r }))
          .catch((e) => aviso(e.message))
          .finally(() => { if (!mantener.activo) necesitarVideo(false); });
        break;
    }
  });
  ws.on('close', () => {
    clearInterval(timer);
    clientes.delete(mandar);
    mantener.off('aviso', aviso);
    dron.clienteDesconectado();
    log('[ws] interfaz desconectada');
  });
});

server.listen(PORT, '127.0.0.1', () => {
  log(`Dron app en http://localhost:${PORT}  (dron: ${HOST}${SIM ? ', SIMULADO' : ''})`);
});

let saliendo = false;
const salir = () => {
  if (saliendo) return;
  saliendo = true;
  const terminar = () => {
    dron.detener();
    medios.pararGrabacion().catch(() => {}).finally(() => process.exit(0));
  };
  if (dron.volando) {
    log('[dron] cerrando en vuelo: aterrizando antes de salir');
    dron.comando('aterrizar');
    setTimeout(terminar, 1500);
  } else {
    terminar();
  }
};
process.on('SIGINT', salir);
process.on('SIGTERM', salir);
