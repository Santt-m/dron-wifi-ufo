import { useRef, useState } from 'react';

// Joystick en pantalla (mouse o táctil). Vuelve solo al centro al soltarlo.
// onChange({ x, y }) con valores -1..1 (y positivo = arriba).
// `teclado`: la posición la está marcando el teclado (se dibuja igual que si lo arrastraras).
export function Joystick({ etiqueta, valor, onChange, teclado = false }) {
  const ref = useRef(null);
  const [arrastrando, setArrastrando] = useState(false);
  const activo = useRef(false);

  const mover = (e) => {
    const r = ref.current.getBoundingClientRect();
    const radio = r.width / 2;
    let x = (e.clientX - (r.left + radio)) / radio;
    let y = -(e.clientY - (r.top + radio)) / radio;
    const largo = Math.hypot(x, y);
    if (largo > 1) { x /= largo; y /= largo; }
    onChange({ x, y });
  };

  const soltar = () => {
    activo.current = false;
    setArrastrando(false);
    onChange({ x: 0, y: 0 });
  };

  // para dibujar, dentro del círculo (con teclado en diagonal llegan x=1, y=1)
  let x = valor?.x ?? 0;
  let y = valor?.y ?? 0;
  const largo = Math.hypot(x, y);
  if (largo > 1) { x /= largo; y /= largo; }

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={ref}
        className="relative size-36 touch-none rounded-full border border-white/15 bg-black/25 backdrop-blur-sm"
        onPointerDown={(e) => {
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ }
          activo.current = true;
          setArrastrando(true);
          mover(e);
        }}
        onPointerMove={(e) => activo.current && mover(e)}
        onPointerUp={soltar}
        onPointerCancel={soltar}
      >
        <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
        <div
          className={`absolute size-14 rounded-full border-2 transition-colors ${
            arrastrando || teclado ? 'border-acento bg-acento/30' : 'border-tenue/60 bg-tenue/15'
          }`}
          style={{
            left: `calc(50% + ${x * 50}% - 1.75rem)`,
            top: `calc(50% - ${y * 50}% - 1.75rem)`,
            transition: arrastrando || teclado ? 'none' : 'left 120ms ease-out, top 120ms ease-out',
          }}
        />
      </div>
      <div className="text-center text-[11px] text-zinc-300/70 drop-shadow">{etiqueta}</div>
    </div>
  );
}
