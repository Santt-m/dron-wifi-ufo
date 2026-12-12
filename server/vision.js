// Visión: mide cuánto se corrió la imagen entre dos cuadros (correlación de fase con FFT).
// Pensado para la cámara de abajo mirando el piso: el corrimiento de la imagen es el
// deslizamiento del dron. Trabaja con cuadros en gris de LADO x LADO (los da video.js).

export const LADO = 128;

// FFT compleja in-place, radix 2 (n potencia de 2).
function fft(re, im, n, inversa = false) {
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inversa ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

function fft2d(re, im, n, inversa = false) {
  const fr = new Float64Array(n), fi = new Float64Array(n);
  for (let y = 0; y < n; y++) {
    const o = y * n;
    fr.set(re.subarray(o, o + n)); fi.set(im.subarray(o, o + n));
    fft(fr, fi, n, inversa);
    re.set(fr, o); im.set(fi, o);
  }
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) { fr[y] = re[y * n + x]; fi[y] = im[y * n + x]; }
    fft(fr, fi, n, inversa);
    for (let y = 0; y < n; y++) { re[y * n + x] = fr[y]; im[y * n + x] = fi[y]; }
  }
}

const HANN = (() => {
  const w = new Float64Array(LADO);
  for (let i = 0; i < LADO; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (LADO - 1));
  return w;
})();

export class Seguidor {
  constructor() {
    this.reset();
  }

  reset() {
    this.ant = null;
    this.x = 0;
    this.y = 0;
    this.calidad = 0;
  }

  #espectro(gris) {
    const n = LADO, N = n * n;
    let media = 0;
    for (let i = 0; i < N; i++) media += gris[i];
    media /= N;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) re[y * n + x] = (gris[y * n + x] - media) * HANN[x] * HANN[y];
    }
    fft2d(re, im, n);
    return { re, im };
  }

  // Devuelve { dx, dy, calidad } del cuadro actual respecto al anterior (o null al primero).
  paso(gris) {
    const F = this.#espectro(gris);
    const A = this.ant;
    this.ant = F;
    if (!A) return null;
    const n = LADO, N = n * n;
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      // F * conj(A), normalizado
      const r = F.re[i] * A.re[i] + F.im[i] * A.im[i];
      const m = F.im[i] * A.re[i] - F.re[i] * A.im[i];
      const mag = Math.hypot(r, m) + 1e-9;
      re[i] = r / mag;
      im[i] = m / mag;
    }
    fft2d(re, im, n, true);
    let mejor = 0, pico = -Infinity;
    for (let i = 0; i < N; i++) if (re[i] > pico) { pico = re[i]; mejor = i; }
    pico /= N;
    const iy = Math.floor(mejor / n), ix = mejor % n;
    const v = (x, y) => re[((y + n) % n) * n + ((x + n) % n)] / N;
    const sub = (c, a, b) => { const d = a - 2 * c + b; return Math.abs(d) > 1e-12 ? (0.5 * (a - b)) / d : 0; };
    const fx = sub(pico, v(ix - 1, iy), v(ix + 1, iy));
    const fy = sub(pico, v(ix, iy - 1), v(ix, iy + 1));
    const dx = (ix <= n / 2 ? ix : ix - n) + fx;
    const dy = (iy <= n / 2 ? iy : iy - n) + fy;
    this.calidad = Math.max(0, Math.min(100, Math.round(pico * 100)));
    this.x += dx;
    this.y += dy;
    return { dx, dy, calidad: this.calidad };
  }
}
