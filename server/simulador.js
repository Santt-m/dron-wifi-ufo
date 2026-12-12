// Dron simulado: escucha en 127.0.0.1:7099 como el dron real, contesta el estado
// (53 01 00 00 00 a 20 Hz) y muestra los comandos que recibe. Sirve para probar
// la app sin el dron (o sin batería).
import dgram from 'node:dgram';
import { PUERTO, leerControl, nombresFlags } from './protocolo.js';

const sock = dgram.createSocket('udp4');
let cliente = null;
let ultimoFlags = -1;
let ultimoLog = 0;
let paquetes = 0;

sock.on('message', (msg, rinfo) => {
  cliente = rinfo;
  paquetes++;
  if (msg.length === 2) {
    if (msg[0] === 0x06) console.log(`[sim] cámara ${msg[1]}`);
    if (msg[0] === 0x08) console.log('[sim] stop');
    return;
  }
  const c = leerControl(msg);
  if (!c) return console.log('[sim] paquete desconocido', msg.toString('hex'));
  if (!c.checksumOk) console.log('[sim] ⚠ checksum incorrecto', msg.toString('hex'));
  const ahora = Date.now();
  if (c.flags !== ultimoFlags || ahora - ultimoLog > 2000) {
    const f = nombresFlags(c.flags);
    console.log(`[sim] roll=${c.roll} pitch=${c.pitch} throttle=${c.throttle} yaw=${c.yaw}` +
      (f.length ? `  flags: ${f.join(', ')}` : '') + `  (${paquetes} paquetes)`);
    ultimoFlags = c.flags;
    ultimoLog = ahora;
  }
});

setInterval(() => {
  if (cliente) sock.send(Buffer.from([0x53, 0x01, 0x00, 0x00, 0x00]), cliente.port, cliente.address);
}, 50);

sock.bind(PUERTO, '127.0.0.1', () => console.log(`[sim] dron simulado en 127.0.0.1:${PUERTO}`));
