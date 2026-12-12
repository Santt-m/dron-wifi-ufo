// Datos de vuelo (horizonte y datos del header). El dron no informa inclinación ni batería: el horizonte muestra la
// inclinación que le ORDENAMOS (palancas + trim + corrección), y la deriva la mide la cámara.

const GRADOS_TOPE = 25; // aprox. cuánto se inclina con la palanca al tope (no lo informa el dron)

const reloj = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// Panel del horizonte, solo: la inclinación ordenada (no la real, el dron no la informa).
export function DatosVuelo({ datos }) {
  if (!datos) return null;
  const o = datos.ordenado ?? { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
  return (
    <div className="pointer-events-none absolute left-5 top-14 w-44 space-y-1.5 rounded-xl border border-white/10 bg-black/45 p-2 text-[10px] text-tenue shadow-xl backdrop-blur-md"
      title="Inclinación que le ordenamos al dron (palancas + trim). El dron no informa la real.">
      <div className="flex items-stretch gap-1.5">
        <Horizonte roll={o.roll} pitch={o.pitch} />
        <Barra valor={o.throttle} vertical titulo="Subir / bajar ordenado" />
      </div>
      <Barra valor={o.yaw} titulo="Giro ordenado" />
      <div className="flex justify-between font-mono">
        <span>costado {grados(o.roll)}</span>
        <span>adelante {grados(o.pitch)}</span>
      </div>
    </div>
  );
}

// Datos para el header: tiempo de vuelo, deriva, señal y tasas.
export function DatosHeader({ datos, volando }) {
  if (!datos) return null;
  const tonoTiempo = datos.totalSeg >= 360 ? 'text-peligro' : datos.totalSeg >= 240 ? 'text-alerta' : 'text-zinc-100';
  return (
    <span className="flex items-center gap-3 text-xs text-zinc-300">
      <Senal dbm={datos.senal} />
      <span className="hidden font-mono text-tenue md:inline">
        <span className={datos.hz < 10 ? 'text-alerta' : ''} title="Respuestas del dron por segundo (normal: 20)">{datos.hz} Hz</span>
        {' · '}
        <span title="Cuadros de video por segundo">{datos.fps} fps</span>
      </span>
      <Deriva datos={datos} />
      <span className="flex items-baseline gap-1" title="Vuelo actual / total desde que se prendió el dron (la batería dura ~5-7 min)">
        <span className={`font-mono ${volando ? tonoTiempo : 'text-tenue'}`}>{reloj(datos.vueloSeg)}</span>
        <span className={`font-mono text-[10px] ${tonoTiempo === 'text-zinc-100' ? 'text-tenue' : tonoTiempo}`}>/ {reloj(datos.totalSeg)}</span>
      </span>
    </span>
  );
}

const grados = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * GRADOS_TOPE))}°`;

// Horizonte artificial: roll gira la línea, pitch (adelante = nariz abajo) la sube.
function Horizonte({ roll, pitch }) {
  const r = roll * GRADOS_TOPE;
  const p = pitch * GRADOS_TOPE;
  return (
    <svg viewBox="-60 -40 120 80" className="h-20 flex-1 overflow-hidden rounded-lg" aria-label="Inclinación ordenada">
      <defs>
        <clipPath id="marco"><rect x="-60" y="-40" width="120" height="80" rx="8" /></clipPath>
      </defs>
      <g clipPath="url(#marco)">
        <g transform={`rotate(${-r}) translate(0 ${-p * 1.6})`}>
          <rect x="-150" y="-150" width="300" height="150" fill="oklch(0.55 0.09 235)" />
          <rect x="-150" y="0" width="300" height="150" fill="oklch(0.42 0.06 60)" />
          <line x1="-150" x2="150" y1="0" y2="0" stroke="white" strokeWidth="1" />
          {[-20, -10, 10, 20].map((g) => (
            <line key={g} x1={-8} x2={8} y1={-g * 1.6} y2={-g * 1.6} stroke="white" strokeOpacity="0.6" strokeWidth="0.8" />
          ))}
        </g>
        {/* símbolo fijo del dron */}
        <path d="M-26 0 H-9 L-4 5 M26 0 H9 L4 5" fill="none" stroke="oklch(0.85 0.17 90)" strokeWidth="2.5" strokeLinecap="round" />
        <circle r="1.8" fill="oklch(0.85 0.17 90)" />
      </g>
    </svg>
  );
}

function Barra({ valor, vertical = false, titulo }) {
  const v = Math.max(-1, Math.min(1, valor || 0));
  const largo = `${Math.abs(v) * 50}%`;
  const estilo = vertical
    ? { height: largo, left: 0, right: 0, ...(v >= 0 ? { bottom: '50%' } : { top: '50%' }) }
    : { width: largo, top: 0, bottom: 0, ...(v >= 0 ? { left: '50%' } : { right: '50%' }) };
  return (
    <div title={titulo} className={`relative overflow-hidden rounded-full bg-white/10 ${vertical ? 'w-2' : 'h-2 flex-1'}`}>
      <div className="absolute bg-acento" style={estilo} />
      <div className={`absolute bg-white/40 ${vertical ? 'inset-x-0 top-1/2 h-px' : 'inset-y-0 left-1/2 w-px'}`} />
    </div>
  );
}

// Flecha de deriva: hacia dónde se desliza el dron, medido con la cámara de abajo.
function Deriva({ datos }) {
  const sinPiso = datos.calidad < 8;
  // en ejes del dron si la cámara está calibrada (arriba = adelante); si no, en ejes de la imagen
  const enDron = !!datos.derivaDron;
  const dx = enDron ? datos.derivaDron.der : datos.deriva.x;
  const dy = enDron ? -datos.derivaDron.ade : datos.deriva.y;
  const vel = Math.hypot(dx, dy);
  const escala = Math.min(1, vel / 60) * 20 / (vel || 1);
  const titulo = 'Deriva: ' + (sinPiso
    ? 'La cámara no ve el piso con claridad'
    : `Se desliza ${Math.round(vel)} px/s ${enDron ? '(arriba = adelante del dron)' : '(en la imagen: cámara sin calibrar)'}`);
  return (
    <span className="flex items-center gap-1" title={titulo}>
      <svg viewBox="-25 -25 50 50" className="size-5 shrink-0">
        <circle r="23" fill="none" stroke="white" strokeOpacity="0.3" strokeWidth="2" />
        <circle r="11" fill="none" stroke="white" strokeOpacity="0.1" />
        {!sinPiso && vel > 1 && (
          <>
            <line x1="0" y1="0" x2={dx * escala} y2={dy * escala} stroke="oklch(0.78 0.14 195)" strokeWidth="4" strokeLinecap="round" />
            <circle cx={dx * escala} cy={dy * escala} r="5" fill="oklch(0.78 0.14 195)" />
          </>
        )}
        <circle r="1.8" fill="white" fillOpacity="0.7" />
      </svg>
      <span className={`font-mono ${sinPiso ? 'text-alerta' : ''}`}>{sinPiso ? 'sin piso' : `${Math.round(vel)} px/s`}</span>
    </span>
  );
}

function Senal({ dbm }) {
  const nivel = dbm == null ? 0 : dbm > -55 ? 4 : dbm > -65 ? 3 : dbm > -75 ? 2 : dbm > -85 ? 1 : 0;
  const tono = nivel <= 1 ? 'bg-peligro' : nivel === 2 ? 'bg-alerta' : 'bg-ok';
  return (
    <span className="flex items-center gap-1.5" title="Señal del wifi del dron">
      <span className="flex items-end gap-0.5">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`w-1 rounded-sm ${i < nivel ? tono : 'bg-white/20'}`} style={{ height: 4 + i * 2.5 }} />
        ))}
      </span>
      <span className="font-mono">{dbm == null ? '—' : `${dbm} dBm`}</span>
    </span>
  );
}
