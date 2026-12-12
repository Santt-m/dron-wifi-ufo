// Desarrollo: levanta backend + Vite (y el dron simulado con --sim), todo en una terminal.
import { spawn } from 'node:child_process';

const sim = process.argv.includes('--sim');
const procesos = [];

function correr(nombre, cmd, args, color) {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const pref = `\x1b[${color}m[${nombre}]\x1b[0m `;
  const salida = (d) => d.toString().split('\n').filter(Boolean).forEach((l) => console.log(pref + l));
  p.stdout.on('data', salida);
  p.stderr.on('data', salida);
  p.on('exit', (c) => console.log(`${pref}terminó (${c})`));
  procesos.push(p);
}

if (sim) correr('sim', 'node', ['server/simulador.js'], 35);
correr('server', 'node', ['--watch', 'server/index.js', ...(sim ? ['--sim'] : [])], 36);
correr('vite', 'npx', ['vite'], 33);

const salir = () => {
  for (const p of procesos) p.kill('SIGTERM');
  process.exit(0);
};
process.on('SIGINT', salir);
process.on('SIGTERM', salir);
