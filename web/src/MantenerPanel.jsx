import { useState } from 'react';

// Panel de "mantener posición": activar, ver qué mide, calibrar la cámara y ajustar ganancias.
export function MantenerPanel({ dron, conectado }) {
  const m = dron.estado?.mantener;
  const volando = dron.estado?.volando;
  const [asistente, setAsistente] = useState(false);
  const [avanzado, setAvanzado] = useState(false);
  if (!m) return null;

  const estadoTexto = !m.listo ? 'Falta calibrar la cámara'
    : m.activo ? (m.pausado ? 'Pausado: no veo el piso' : 'Manteniendo posición')
      : 'Apagado';
  const color = m.activo ? (m.pausado ? 'text-alerta' : 'text-ok') : 'text-tenue';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm">
        <span className={color}>{estadoTexto}</span>
        <Calidad valor={m.calidad} />
      </div>

      <button
        onClick={() => dron.setMantener(!m.activo)}
        disabled={!conectado || !m.listo || (!volando && !m.activo)}
        className={`w-full rounded-lg py-2 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-35 ${
          m.activo ? 'bg-ok/20 text-ok ring-1 ring-ok/50 hover:bg-ok/30' : 'border border-borde hover:border-acento/60 hover:text-acento'
        }`}
      >
        {m.activo ? 'Mantener posición: ON' : 'Mantener posición'}
        <span className="ml-1.5 text-[10px] font-normal text-tenue">H</span>
      </button>

      {m.activo && <Mira pos={m.pos} corr={m.corr} />}

      {(m.aprendido.roll !== 0 || m.aprendido.pitch !== 0) && (
        <button onClick={dron.aprendidoATrim}
          className="w-full rounded-lg border border-borde py-1.5 text-xs text-tenue transition hover:text-zinc-100">
          Pasar lo aprendido al trim (roll {fmt(m.aprendido.roll)}, pitch {fmt(m.aprendido.pitch)})
        </button>
      )}

      <div className="flex gap-3 text-xs">
        <button className="text-tenue underline-offset-2 hover:underline" onClick={() => setAsistente((a) => !a)}>
          {m.listo ? 'Recalibrar cámara' : 'Calibrar cámara'}
        </button>
        <button className="text-tenue underline-offset-2 hover:underline" onClick={() => setAvanzado((a) => !a)}>
          Ajustes
        </button>
      </div>

      {asistente && <Asistente dron={dron} volando={volando} calibrando={m.calibrando} onListo={() => setAsistente(false)} />}
      {avanzado && <Ganancias ganancias={m.ganancias} onChange={dron.setGanancias} />}
    </div>
  );
}

const fmt = (v) => (v > 0 ? `+${v}` : `${v}`);

function Calidad({ valor }) {
  const nivel = valor >= 20 ? 'bg-ok' : valor >= 8 ? 'bg-alerta' : 'bg-peligro';
  return (
    <span className="flex items-center gap-1.5 text-xs text-tenue" title="Qué tan bien ve el piso la cámara">
      piso
      <span className="h-1.5 w-14 overflow-hidden rounded bg-fondo">
        <span className={`block h-full ${nivel}`} style={{ width: `${Math.min(100, valor * 3)}%` }} />
      </span>
    </span>
  );
}

// Mira: el punto es dónde está el dron respecto al punto a mantener (centro).
export function Mira({ pos, corr }) {
  const esc = 0.8; // px de imagen -> px del dibujo
  const lim = (v) => Math.max(-46, Math.min(46, v * esc));
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="-50 -50 100 100" className="size-24 shrink-0 rounded-lg bg-fondo">
        <circle r="46" fill="none" className="stroke-borde" />
        <circle r="20" fill="none" className="stroke-borde" strokeDasharray="2 3" />
        <line x1="-50" x2="50" y1="0" y2="0" className="stroke-borde" />
        <line y1="-50" y2="50" x1="0" x2="0" className="stroke-borde" />
        <circle cx={lim(pos.der)} cy={-lim(pos.ade)} r="5" className="fill-acento" />
      </svg>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono text-[11px] text-tenue">
        <dt>derecha</dt><dd className="text-zinc-300">{pos.der}</dd>
        <dt>adelante</dt><dd className="text-zinc-300">{pos.ade}</dd>
        <dt>corr. roll</dt><dd className="text-zinc-300">{fmt(corr.roll)}</dd>
        <dt>corr. pitch</dt><dd className="text-zinc-300">{fmt(corr.pitch)}</dd>
      </dl>
    </div>
  );
}

function Asistente({ dron, volando, calibrando, onListo }) {
  const r = dron.calibracion;
  const paso = r?.paso === 'derecha' && !r.error ? 'adelante' : 'derecha';
  if (r?.listo) {
    return (
      <div className="rounded-lg bg-ok/10 p-2 text-xs text-ok">
        Cámara calibrada. Ya podés usar "mantener posición" en vuelo.
        <button className="ml-2 underline" onClick={onListo}>ok</button>
      </div>
    );
  }
  if (volando) return <p className="text-xs text-alerta">La cámara se calibra con el dron en el piso.</p>;
  const texto = paso === 'derecha'
    ? 'Con el dron en el piso, apretá "Empezar" y deslizalo con la mano unos 15 cm hacia SU DERECHA, sin girarlo.'
    : 'Ahora deslizalo unos 15 cm hacia ADELANTE (hacia donde mira el dron).';
  return (
    <div className="space-y-2 rounded-lg bg-fondo p-2 text-xs text-tenue">
      <p>Paso {paso === 'derecha' ? '1' : '2'} de 2: {texto}</p>
      <p>Tenés 4 segundos. Si el piso es liso, poné un diario o una alfombra abajo.</p>
      {r?.error && <p className="text-alerta">{r.error}</p>}
      {r && !r.error && r.paso === 'derecha' && <p className="text-ok">Paso 1 ok (x {r.x}, y {r.y}).</p>}
      <button
        disabled={!!calibrando}
        onClick={() => dron.calibrarEjes(paso)}
        className="w-full rounded-lg border border-acento/60 py-1.5 text-acento transition hover:bg-acento/10 disabled:opacity-50"
      >
        {calibrando ? 'Midiendo… mové el dron' : 'Empezar'}
      </button>
    </div>
  );
}

function Ganancias({ ganancias, onChange }) {
  const filas = [
    ['kp', 'Posición (P)', 'cuánto lo empuja de vuelta al punto'],
    ['kd', 'Freno (D)', 'cuánto frena el deslizamiento'],
    ['ki', 'Aprendizaje (I)', 'qué tan rápido aprende el trim'],
  ];
  return (
    <div className="space-y-1.5 rounded-lg bg-fondo p-2">
      {filas.map(([k, nombre, ayuda]) => (
        <label key={k} className="flex items-center justify-between gap-2 text-xs text-tenue" title={ayuda}>
          {nombre}
          <input
            type="number" step="0.01" min="0" defaultValue={ganancias[k]}
            onBlur={(e) => onChange({ [k]: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="w-16 rounded border border-borde bg-panel px-1.5 py-0.5 text-right font-mono text-zinc-200"
          />
        </label>
      ))}
    </div>
  );
}
