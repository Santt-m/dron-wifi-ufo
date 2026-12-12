// Baja Node y ffmpeg para el sistema de destino y los deja donde Tauri los busca como
// "externalBin": src-tauri/binaries/node-<triple>[.exe] y src-tauri/binaries/ffmpeg-<triple>[.exe].
// Así la app instalada no necesita tener Node ni ffmpeg en el sistema.
//
//   node scripts/preparar-binarios.mjs                 -> para esta compu
//   node scripts/preparar-binarios.mjs --target x86_64-pc-windows-msvc
//
// Node: la misma versión con la que se corre este script (nodejs.org).
// ffmpeg: builds estáticos de github.com/eugeneware/ffmpeg-static (GPL: ver docs/licencias.md).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESTINO = path.join(RAIZ, 'src-tauri', 'binaries');
const FFMPEG_VERSION = 'b6.1.1';

// triple de Rust -> nombres de nodejs.org y de ffmpeg-static
const PLATAFORMAS = {
  'x86_64-unknown-linux-gnu': { node: 'linux-x64', ffmpeg: 'linux-x64', exe: '' },
  'aarch64-unknown-linux-gnu': { node: 'linux-arm64', ffmpeg: 'linux-arm64', exe: '' },
  'x86_64-pc-windows-msvc': { node: 'win-x64', ffmpeg: 'win32-x64', exe: '.exe' },
  'x86_64-apple-darwin': { node: 'darwin-x64', ffmpeg: 'darwin-x64', exe: '' },
  'aarch64-apple-darwin': { node: 'darwin-arm64', ffmpeg: 'darwin-arm64', exe: '' },
};

function tripleLocal() {
  const salida = execFileSync('rustc', ['-vV'], { encoding: 'utf8' });
  return /^host: (.+)$/m.exec(salida)[1].trim();
}

async function bajar(url) {
  console.log('  bajando', url);
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function prepararNode(p, archivo) {
  const version = process.version;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'dron-node-'));
  try {
    if (p.node.startsWith('win')) {
      const zip = path.join(temp, 'node.zip');
      fs.writeFileSync(zip, await bajar(`https://nodejs.org/dist/${version}/node-${version}-${p.node}.zip`));
      // tar de Windows 10+ (bsdtar) y de Linux/macOS (con libarchive) abren zip; si no, unzip
      try { execFileSync('tar', ['-xf', zip, '-C', temp]); } catch { execFileSync('unzip', ['-q', zip, '-d', temp]); }
      fs.copyFileSync(path.join(temp, `node-${version}-${p.node}`, 'node.exe'), archivo);
    } else {
      const tgz = path.join(temp, 'node.tar.gz');
      fs.writeFileSync(tgz, await bajar(`https://nodejs.org/dist/${version}/node-${version}-${p.node}.tar.gz`));
      execFileSync('tar', ['-xzf', tgz, '-C', temp, `node-${version}-${p.node}/bin/node`]);
      fs.copyFileSync(path.join(temp, `node-${version}-${p.node}`, 'bin', 'node'), archivo);
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

async function prepararFfmpeg(p, archivo) {
  const gz = await bajar(`https://github.com/eugeneware/ffmpeg-static/releases/download/${FFMPEG_VERSION}/ffmpeg-${p.ffmpeg}.gz`);
  fs.writeFileSync(archivo, gunzipSync(gz));
}

const i = process.argv.indexOf('--target');
const triple = i > 0 ? process.argv[i + 1] : tripleLocal();
const p = PLATAFORMAS[triple];
if (!p) {
  console.error(`No sé preparar binarios para "${triple}". Conocidos: ${Object.keys(PLATAFORMAS).join(', ')}`);
  process.exit(1);
}
fs.mkdirSync(DESTINO, { recursive: true });
console.log(`Binarios para ${triple}:`);
for (const [nombre, preparar] of [['node', prepararNode], ['ffmpeg', prepararFfmpeg]]) {
  const archivo = path.join(DESTINO, `${nombre}-${triple}${p.exe}`);
  if (fs.existsSync(archivo) && !process.argv.includes('--forzar')) {
    console.log(`  ${path.basename(archivo)} ya está`);
    continue;
  }
  await preparar(p, archivo);
  fs.chmodSync(archivo, 0o755);
  console.log(`  ${path.basename(archivo)} listo (${(fs.statSync(archivo).size / 1e6).toFixed(1)} MB)`);
}
