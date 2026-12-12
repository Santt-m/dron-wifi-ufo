// Protocolo "TC / legacy" de los drones wifi E88 / E99 / RC UFO (perfil 0x53).
// Confirmado en el Y3 RC UFO: la calibración por wifi funcionó (parpadearon las luces).
//
//   UDP a <dron>:7099, heartbeat y control por el MISMO socket
//   heartbeat:  01 01  (cada 1 s)
//   control:    03 66 roll pitch throttle yaw flags checksum 99
//               128 = centro, 1..255; checksum = roll ^ pitch ^ throttle ^ yaw ^ flags
//   cámara:     06 01 / 06 02
//   stop:       08 01
//   respuesta:  5 bytes de estado (este dron: 53 01 00 00 00), ~20 por segundo

export const PUERTO = 7099;
export const CENTRO = 128;

export const FLAGS = {
  despegar: 0x01,
  aterrizar: 0x02,
  emergencia: 0x04,
  flip: 0x08,
  headless: 0x10,
  calibrar: 0x80,
};

export const HEARTBEAT = Buffer.from([0x01, 0x01]);
export const STOP = Buffer.from([0x08, 0x01]);

const limitar = (v) => Math.max(1, Math.min(255, Math.round(v)));

export function paqueteControl({ roll = CENTRO, pitch = CENTRO, throttle = CENTRO, yaw = CENTRO, flags = 0 }) {
  const r = limitar(roll), p = limitar(pitch), t = limitar(throttle), y = limitar(yaw);
  const f = flags & 0xff;
  return Buffer.from([0x03, 0x66, r, p, t, y, f, (r ^ p ^ t ^ y ^ f) & 0xff, 0x99]);
}

export function paqueteCamara(n) {
  return Buffer.from([0x06, n]);
}

// Para el simulador y los logs: interpreta un paquete de control.
export function leerControl(buf) {
  if (buf.length !== 9 || buf[0] !== 0x03 || buf[1] !== 0x66 || buf[8] !== 0x99) return null;
  const [, , roll, pitch, throttle, yaw, flags, cs] = buf;
  return { roll, pitch, throttle, yaw, flags, checksumOk: ((roll ^ pitch ^ throttle ^ yaw ^ flags) & 0xff) === cs };
}

export function nombresFlags(flags) {
  return Object.entries(FLAGS).filter(([, b]) => flags & b).map(([n]) => n);
}
