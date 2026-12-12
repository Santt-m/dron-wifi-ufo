import { useEffect, useRef, useState } from 'react';
import {
  IcAterrizar, IcAyuda, IcCalibrar, IcCamara, IcCerrar, IcDespegar, IcEmergencia, IcFlip, IcGaleria,
  IcGrabar, IcJoystick, IcMantener, IcParar, IcPlay, IcRotarDer, IcRotarIzq, IcTrim, IcVelocidad, IcVista,
} from './Iconos.jsx';
import { DatosHeader, DatosVuelo } from './DatosVuelo.jsx';
import { Joystick } from './Joystick.jsx';
import { Mira, MantenerPanel } from './MantenerPanel.jsx';
import { useDron } from './useDron.js';

// Teclas que mueven las palancas: [eje, sentido]
const TECLAS_EJES = {
  KeyW: ['pitch', 1], KeyS: ['pitch', -1],       // adelante / atrás
  KeyD: ['roll', 1], KeyA: ['roll', -1],         // derecha / izquierda
  KeyE: ['yaw', 1], KeyQ: ['yaw', -1],           // girar sobre sí mismo
  KeyZ: ['throttle', 1], KeyX: ['throttle', -1], // subir / bajar
};
const TECLAS_COMANDOS = { KeyT: 'despegar', KeyL: 'aterrizar', KeyC: 'calibrar', KeyF: 'flip' };
const MARCHAS = 5;
const NOMBRES_MARCHA = ['Muy suave', 'Suave', 'Media', 'Rápida', 'Máxima'];

// Con teclado las palancas no saltan: van al tope en ~¼ s y vuelven al centro en ~⅛ s.
const SUBIDA_POR_SEG = 4;
const VUELTA_POR_SEG = 8;
const DOBLE_ESC_MS = 1500;

const acercar = (v, objetivo, paso) => (v < objetivo ? Math.min(objetivo, v + paso) : Math.max(objetivo, v - paso));
const CERO = { roll: 0, pitch: 0, throttle: 0, yaw: 0 };
// Vista por defecto; lo que el usuario cambia se guarda en el backend (data/preferencias.json).
const VISTA_INICIAL = { rotacion: 0, espejo: false, llenar: false, joysticks: true, datos: true };
const girar = (grados, paso) => (((grados + paso) % 360) + 360) % 360;

export default function App() {
  const dron = useDron();
  const { estado, enLinea } = dron;
  const [izq, setIzq] = useState({ x: 0, y: 0 }); // joystick en pantalla: giro (x) / altura (y)
  const [der, setDer] = useState({ x: 0, y: 0 }); // joystick en pantalla: costado (x) / adelante (y)
  const [teclado, setTeclado] = useState(CERO);   // palancas que marca el teclado (con rampa)
  const [panel, setPanel] = useState(null);
  const vista = { ...VISTA_INICIAL, ...dron.preferencias };
  const setVista = dron.setPreferencias;
  const [visor, setVisor] = useState(null);       // foto o video abierto de la galería
  const [avisoVisible, setAvisoVisible] = useState(null);
  const [destello, setDestello] = useState(0);
  const [bajando, setBajando] = useState(false);  // se apretó Esc: está aterrizando

  const teclas = useRef(new Set());
  const ultimoEsc = useRef(0);
  const vivo = useRef({});
  vivo.current = { estado, visor, vista };

  useEffect(() => {
    if (!dron.aviso) return;
    setAvisoVisible(dron.aviso.texto);
    const t = setTimeout(() => setAvisoVisible(null), 4000);
    return () => clearTimeout(t);
  }, [dron.aviso]);

  useEffect(() => {
    const m = dron.ultimoMedio;
    if (!m) return;
    setAvisoVisible(m.tipo === 'foto' ? `Foto guardada: ${m.nombre}` : `Video guardado: ${m.nombre} (${m.seg} s)`);
    const t = setTimeout(() => setAvisoVisible(null), 3000);
    return () => clearTimeout(t);
  }, [dron.ultimoMedio]);

  useEffect(() => {
    if (!bajando) return;
    const t = setTimeout(() => setBajando(false), DOBLE_ESC_MS);
    return () => clearTimeout(t);
  }, [bajando]);

  const sacarFoto = () => {
    dron.foto();
    setDestello((n) => n + 1);
  };
  const alternarGrabacion = () => dron.grabar(!vivo.current.estado?.medios?.grabando);
  const cambiarMarcha = (m) => dron.setMarcha(Math.max(1, Math.min(MARCHAS, m)));

  // Esc: aterriza (baja y apaga motores al tocar el piso); un segundo Esc corta los motores ya.
  const escape = () => {
    const { estado: e, visor: v } = vivo.current;
    if (v && !e?.volando) { setVisor(null); return; }
    setVisor(null);
    const ahora = Date.now();
    if (ahora - ultimoEsc.current < DOBLE_ESC_MS || !e?.volando) {
      ultimoEsc.current = 0;
      setBajando(false);
      dron.comando('emergencia');
    } else {
      ultimoEsc.current = ahora;
      setBajando(true);
      dron.comando('aterrizar');
    }
  };

  useEffect(() => {
    const abajo = (e) => {
      if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
      const est = vivo.current.estado;
      if (TECLAS_EJES[e.code]) {
        e.preventDefault();
        teclas.current.add(e.code);
        return;
      }
      if (e.repeat) return;
      const digito = /^(Digit|Numpad)([1-9])$/.exec(e.code);
      if (digito) { cambiarMarcha(+digito[2]); return; }
      // + y − por tecla escrita (en teclado español el + está en otro lugar que en inglés)
      if (e.key === '+' || e.code === 'NumpadAdd') { cambiarMarcha((est?.marcha ?? 1) + 1); return; }
      if (e.key === '-' || e.code === 'NumpadSubtract') { cambiarMarcha((est?.marcha ?? 1) - 1); return; }
      if (e.code === 'Escape') { e.preventDefault(); escape(); return; }
      if (e.code === 'KeyH') { dron.setMantener(!est?.mantener?.activo); return; }
      if (e.code === 'KeyP') { sacarFoto(); return; }
      if (e.code === 'KeyI') { setVista({ datos: !vivo.current.vista.datos }); return; }
      if (e.code === 'KeyV') { setVista({ rotacion: girar(vivo.current.vista.rotacion, 90) }); return; }
      if (e.code === 'KeyR') { alternarGrabacion(); return; }
      if (TECLAS_COMANDOS[e.code]) { e.preventDefault(); dron.comando(TECLAS_COMANDOS[e.code]); }
    };
    const arriba = (e) => teclas.current.delete(e.code);
    // si la ventana pierde el foco, soltar todo al instante (no esperar la rampa)
    const blur = () => { teclas.current.clear(); setTeclado(CERO); };
    window.addEventListener('keydown', abajo);
    window.addEventListener('keyup', arriba);
    window.addEventListener('blur', blur);

    // rampa: acerca las palancas del teclado a lo que piden las teclas apretadas.
    // Con setInterval y no requestAnimationFrame: rAF se congela con la ventana oculta y la
    // palanca podría quedar trabada en el último valor.
    let anterior = performance.now();
    const animar = () => {
      const ahora = performance.now();
      const dt = Math.min(0.1, (ahora - anterior) / 1000);
      anterior = ahora;
      const objetivo = { ...CERO };
      for (const c of teclas.current) {
        const t = TECLAS_EJES[c];
        if (t) objetivo[t[0]] += t[1];
      }
      setTeclado((v) => {
        let cambio = false;
        const n = {};
        for (const k in v) {
          const sube = Math.abs(objetivo[k]) > Math.abs(v[k]) && Math.sign(objetivo[k]) !== -Math.sign(v[k]);
          n[k] = acercar(v[k], objetivo[k], (sube ? SUBIDA_POR_SEG : VUELTA_POR_SEG) * dt);
          if (n[k] !== v[k]) cambio = true;
        }
        return cambio ? n : v;
      });
    };
    const intervalo = setInterval(animar, 16);
    document.addEventListener('visibilitychange', blur);
    return () => {
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', blur);
      window.removeEventListener('keydown', abajo);
      window.removeEventListener('keyup', arriba);
      window.removeEventListener('blur', blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // combinar joysticks + teclado; lo que se manda es también lo que dibujan los joysticks
  const palancas = {
    roll: teclado.roll || der.x,
    pitch: teclado.pitch || der.y,
    throttle: teclado.throttle || izq.y,
    yaw: teclado.yaw || izq.x,
  };
  useEffect(() => { dron.setPalancas(palancas); });
  const tecladoIzq = !!(teclado.yaw || teclado.throttle);
  const tecladoDer = !!(teclado.roll || teclado.pitch);

  const conectado = enLinea && estado?.conectado;
  const volando = estado?.volando;
  const mantener = estado?.mantener;
  const grabando = estado?.medios?.grabando;
  const hayVideo = !!estado?.video?.activo;
  const alternar = (p) => setPanel((a) => (a === p ? null : p));

  // Video: el <img> no se reconecta solo si se corta el stream (p. ej. se reinicia el backend).
  // Se vuelve a pedir al reconectar el backend y si el video sigue apagado 3 s estando en línea.
  const [videoN, setVideoN] = useState(0);
  useEffect(() => { if (enLinea) setVideoN((n) => n + 1); }, [enLinea]);
  useEffect(() => {
    if (!enLinea || hayVideo) return;
    const t = setTimeout(() => setVideoN((n) => n + 1), 3000);
    return () => clearTimeout(t);
  }, [enLinea, hayVideo, videoN]);

  // Despegar pide dos toques (evita despegues por error); la tecla T despega directo.
  const [armado, setArmado] = useState(false);
  useEffect(() => {
    if (!armado) return;
    const t = setTimeout(() => setArmado(false), 3000);
    return () => clearTimeout(t);
  }, [armado]);
  const despegar = () => {
    if (armado) { setArmado(false); dron.comando('despegar'); } else setArmado(true);
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-black">
      <img
        key={videoN}
        src={`/video?n=${videoN}`}
        alt=""
        className={`absolute left-1/2 top-1/2 transition-transform duration-200 [image-rendering:pixelated] ${vista.llenar ? 'object-cover' : 'object-contain'}`}
        style={estiloVideo(vista)}
      />
      {destello > 0 && <div key={destello} className="destello pointer-events-none absolute inset-0 bg-white" />}

      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-3 whitespace-nowrap bg-gradient-to-b from-black/75 to-transparent px-5 pb-8 pt-3 text-sm">
        <span className="hidden font-semibold tracking-tight lg:inline">Dron Y3</span>
        <Chip ok={enLinea} si="Backend" no="Sin backend" />
        <Chip ok={conectado} si="Dron conectado" no="Dron desconectado" />
        {conectado && <DatosHeader datos={estado?.datos} volando={volando} />}
        <span className="ml-auto flex items-center gap-2">
          {grabando && (
            <span className="flex items-center gap-1.5 rounded-md bg-peligro/25 px-2 py-0.5 text-xs font-semibold text-red-300">
              <span className="latido size-2 rounded-full bg-peligro" />
              REC {reloj(grabando.seg)}
            </span>
          )}
          {mantener?.activo && (
            <Etiqueta tono={mantener.pausado ? 'alerta' : 'ok'}>
              {mantener.pausado ? 'Mantener: sin piso' : 'Manteniendo posición'}
            </Etiqueta>
          )}
          {estado?.pulso && <Etiqueta tono="alerta">{estado.pulso}…</Etiqueta>}
          <Etiqueta tono={volando ? 'acento' : 'tenue'}>{volando ? 'En vuelo' : 'En tierra'}</Etiqueta>
          <Medidor marcha={estado?.marcha} />
        </span>
      </header>

      {!conectado && enLinea && (
        <Flotante className="top-16">Conectá la compu al wifi del dron (WIFI-UFO-…)</Flotante>
      )}
      {avisoVisible && <Flotante className="top-28 bg-alerta/90 font-medium text-black">{avisoVisible}</Flotante>}
      {armado && <Flotante className="bottom-24 bg-acento/90 font-medium text-black">Tocá Despegar de nuevo para confirmar</Flotante>}
      {bajando && (
        <Flotante className="bottom-24 bg-alerta/90 font-medium text-black">
          Aterrizando… <kbd className="font-mono">Esc</kbd> otra vez corta los motores ya
        </Flotante>
      )}

      {vista.datos && <DatosVuelo datos={estado?.datos} />}

      {mantener?.activo && panel !== 'mantener' && (
        <div className="absolute right-5 top-16 rounded-xl bg-black/50 p-2 backdrop-blur-md">
          <Mira pos={mantener.pos} corr={mantener.corr} />
        </div>
      )}

      {/* joysticks: se mueven tanto al arrastrarlos como con el teclado */}
      {vista.joysticks && (
        <>
          <div className="absolute bottom-24 left-6">
            <Joystick etiqueta="altura Z X · giro Q E" teclado={tecladoIzq}
              valor={{ x: palancas.yaw, y: palancas.throttle }} onChange={setIzq} />
          </div>
          <div className="absolute bottom-24 right-6">
            <Joystick etiqueta="adelante W S · costado A D" teclado={tecladoDer}
              valor={{ x: palancas.roll, y: palancas.pitch }} onChange={setDer} />
          </div>
        </>
      )}

      {panel && (
        <div className="absolute bottom-24 left-1/2 w-80 -translate-x-1/2 rounded-2xl border border-white/10 bg-panel/85 p-4 shadow-2xl backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-tenue">{TITULOS[panel]}</h2>
            <button onClick={() => setPanel(null)} className="text-tenue hover:text-zinc-100" aria-label="Cerrar">
              <IcCerrar width={16} height={16} />
            </button>
          </div>
          {panel === 'mantener' && <MantenerPanel dron={dron} conectado={conectado} />}
          {panel === 'velocidad' && <PanelVelocidad dron={dron} />}
          {panel === 'trim' && <PanelTrim dron={dron} />}
          {panel === 'vista' && <PanelVista vista={vista} setVista={setVista} />}
          {panel === 'galeria' && <PanelGaleria dron={dron} abrir={setVisor} />}
          {panel === 'ayuda' && <PanelAyuda estado={estado} />}
        </div>
      )}

      {visor && <Visor medio={visor} cerrar={() => setVisor(null)} />}

      <nav className="absolute bottom-4 left-1/2 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 rounded-2xl border border-white/10 bg-black/55 p-1.5 shadow-2xl backdrop-blur-xl">
        <BotonBarra icono={IcDespegar} texto={armado ? 'Tocá de nuevo para despegar' : 'Despegar'} atajo="T"
          disabled={!conectado || volando} encendido={armado} onClick={despegar} />
        <BotonBarra icono={IcAterrizar} texto="Aterrizar" atajo="L" disabled={!conectado} onClick={() => dron.comando('aterrizar')} />
        <Separador />
        <BotonBarra icono={IcMantener} texto="Mantener posición" atajo="H" activo={panel === 'mantener'}
          encendido={mantener?.activo} onClick={() => alternar('mantener')} />
        <BotonBarra icono={IcCalibrar} texto="Calibrar giroscopio" atajo="C" disabled={!conectado || volando} onClick={() => dron.comando('calibrar')} />
        <BotonBarra icono={IcFlip} texto="Flip" atajo="F" disabled={!conectado || !volando} onClick={() => dron.comando('flip')} />
        <Separador />
        <BotonBarra icono={IcCamara} texto="Sacar foto" atajo="P" disabled={!hayVideo} onClick={sacarFoto} />
        <BotonBarra icono={grabando ? IcParar : IcGrabar} texto={grabando ? 'Parar grabación' : 'Grabar video'} atajo="R"
          disabled={!hayVideo && !grabando} grabando={!!grabando} onClick={alternarGrabacion} />
        <BotonBarra icono={IcGaleria} texto="Fotos y videos" activo={panel === 'galeria'} onClick={() => alternar('galeria')} />
        <Separador />
        <BotonBarra icono={IcVelocidad} texto="Velocidad" atajo="1-5" activo={panel === 'velocidad'} onClick={() => alternar('velocidad')} />
        <BotonBarra icono={IcTrim} texto="Trim" activo={panel === 'trim'} onClick={() => alternar('trim')} />
        <BotonBarra icono={IcRotarDer} texto="Rotar cámara 90°" atajo="V" onClick={() => setVista({ rotacion: girar(vista.rotacion, 90) })} />
        <BotonBarra icono={IcVista} texto="Vista" activo={panel === 'vista'} onClick={() => alternar('vista')} />
        <BotonBarra icono={IcAyuda} texto="Teclado y datos" activo={panel === 'ayuda'} onClick={() => alternar('ayuda')} />
        <Separador />
        <button
          onClick={() => dron.comando('emergencia')}
          title="STOP: corta los motores en el acto (Esc Esc)"
          className="flex h-9 shrink-0 items-center gap-2 rounded-xl bg-peligro px-3 text-sm font-bold md:h-10 lg:h-11 lg:px-4 tracking-wide text-white shadow-lg shadow-peligro/30 transition hover:brightness-110 active:scale-95"
        >
          <IcEmergencia width={20} height={20} />
          STOP
        </button>
      </nav>
    </div>
  );
}

// Girada 90° o 270°, la imagen ocupa una caja con ancho y alto intercambiados para que siga
// encuadrando bien en la ventana.
function estiloVideo({ rotacion, espejo }) {
  const acostada = rotacion % 180 !== 0;
  return {
    width: acostada ? '100vh' : '100vw',
    height: acostada ? '100vw' : '100vh',
    transform: `translate(-50%, -50%) rotate(${rotacion}deg)${espejo ? ' scaleX(-1)' : ''}`,
  };
}

const reloj = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

const TITULOS = {
  mantener: 'Mantener posición', velocidad: 'Velocidad', trim: 'Trim', vista: 'Vista',
  galeria: 'Fotos y videos', ayuda: 'Teclado y datos',
};

const TONOS = {
  ok: 'bg-ok/20 text-ok', alerta: 'bg-alerta/20 text-alerta', acento: 'bg-acento/20 text-acento',
  tenue: 'bg-white/10 text-zinc-300',
};

function Etiqueta({ tono, children }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium backdrop-blur ${TONOS[tono]}`}>{children}</span>;
}

function Medidor({ marcha }) {
  return (
    <span className="flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1 text-xs text-zinc-300 backdrop-blur"
      title={`Velocidad ${marcha ?? '–'} de ${MARCHAS}`}>
      Vel.
      <span className="flex items-end gap-0.5">
        {Array.from({ length: MARCHAS }, (_, i) => (
          <span key={i} className={`w-1 rounded-sm ${i < (marcha ?? 0) ? 'bg-acento' : 'bg-white/20'}`}
            style={{ height: 4 + i * 2 }} />
        ))}
      </span>
    </span>
  );
}

// En pantallas angostas queda sólo el punto (el texto va en el title).
function Chip({ ok, si, no }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-zinc-300" title={ok ? si : no}>
      <span className={`size-2 rounded-full ${ok ? 'bg-ok shadow-[0_0_8px] shadow-ok' : 'bg-peligro'}`} />
      <span className={ok ? 'hidden lg:inline' : ''}>{ok ? si : no}</span>
    </span>
  );
}

function Flotante({ className = '', children }) {
  return (
    <div className={`absolute inset-x-0 mx-auto w-fit rounded-lg bg-black/70 px-3 py-1.5 text-sm text-zinc-200 backdrop-blur ${className}`}>
      {children}
    </div>
  );
}

function Separador() {
  return <span className="mx-0.5 h-7 w-px shrink-0 bg-white/15 lg:mx-1" />;
}

function BotonBarra({ icono: Icono, texto, atajo, activo, encendido, grabando, ...props }) {
  return (
    <button
      {...props}
      title={atajo ? `${texto} (${atajo})` : texto}
      aria-label={texto}
      className={`group relative flex size-9 shrink-0 items-center justify-center rounded-xl transition md:size-10 lg:size-11
        disabled:pointer-events-none disabled:opacity-30
        ${activo ? 'bg-white/15 text-zinc-50' : 'text-zinc-300 hover:bg-white/10 hover:text-zinc-50'}
        ${encendido ? 'text-ok' : ''} ${grabando ? 'bg-peligro/20 text-red-400' : ''}`}
    >
      <Icono />
      {encendido && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-ok" />}
    </button>
  );
}

function PanelVelocidad({ dron }) {
  const e = dron.estado;
  const k = (t) => <kbd className="font-mono text-zinc-200">{t}</kbd>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-5 gap-1.5">
        {Array.from({ length: MARCHAS }, (_, i) => i + 1).map((m) => (
          <button key={m} onClick={() => dron.setMarcha(m)} title={NOMBRES_MARCHA[m - 1]}
            className={`rounded-lg border py-2 font-mono text-sm transition ${
              e?.marcha === m ? 'border-acento bg-acento/15 text-acento' : 'border-borde text-tenue hover:text-zinc-100'
            }`}>
            {m}
          </button>
        ))}
      </div>
      <p className="text-xs text-tenue">
        {NOMBRES_MARCHA[(e?.marcha ?? 1) - 1]}. Teclas {k('1')}–{k('5')}, o {k('+')} {k('−')} para subir o bajar.
      </p>
      <label className="flex items-center justify-between text-sm text-tenue">
        Modo sin cabeza (headless)
        <input type="checkbox" checked={!!e?.headless} onChange={(ev) => dron.setHeadless(ev.target.checked)} className="accent-acento" />
      </label>
    </div>
  );
}

function PanelTrim({ dron }) {
  const trim = dron.estado?.trim ?? { roll: 0, pitch: 0, yaw: 0 };
  return (
    <div>
      {[
        ['roll', 'Costado', 'izquierda', 'derecha'],
        ['pitch', 'Adelante / atrás', 'atrás', 'adelante'],
        ['yaw', 'Giro', 'izquierda', 'derecha'],
      ].map(([eje, nombre, menos, mas]) => (
        <div key={eje} className="flex items-center gap-2 py-1 text-sm">
          <span className="flex-1 text-tenue">{nombre}</span>
          <button className="size-7 rounded-lg border border-borde text-tenue hover:text-zinc-100" title={menos}
            onClick={() => dron.ajustarTrim(eje, -1)}>−</button>
          <span className="w-9 text-center font-mono">{trim[eje]}</span>
          <button className="size-7 rounded-lg border border-borde text-tenue hover:text-zinc-100" title={mas}
            onClick={() => dron.ajustarTrim(eje, 1)}>+</button>
        </div>
      ))}
      <button className="mt-2 text-xs text-tenue underline-offset-2 hover:underline"
        onClick={() => dron.setTrim({ roll: 0, pitch: 0, yaw: 0 })}>poner en 0</button>
    </div>
  );
}

function PanelVista({ vista, setVista }) {
  const boton = 'flex size-9 items-center justify-center rounded-lg border border-borde text-zinc-200 transition hover:border-acento/60 hover:text-acento';
  return (
    <div className="space-y-3 text-sm text-tenue">
      <div className="flex items-center gap-2">
        <span className="flex-1">Rotar cámara</span>
        <button className={boton} title="Rotar a la izquierda" aria-label="Rotar a la izquierda"
          onClick={() => setVista({ rotacion: girar(vista.rotacion, -90) })}><IcRotarIzq width={18} height={18} /></button>
        <span className="w-10 text-center font-mono text-zinc-100">{vista.rotacion}°</span>
        <button className={boton} title="Rotar a la derecha (V)" aria-label="Rotar a la derecha"
          onClick={() => setVista({ rotacion: girar(vista.rotacion, 90) })}><IcRotarDer width={18} height={18} /></button>
      </div>
      {[
        ['espejo', 'Espejar (dar vuelta izquierda/derecha)'],
        ['llenar', 'Llenar la pantalla (recorta bordes)'],
        ['joysticks', 'Mostrar joysticks en pantalla'],
        ['datos', 'Mostrar horizonte (I)'],
      ].map(([k, texto]) => (
        <label key={k} className="flex items-center justify-between">
          {texto}
          <input type="checkbox" checked={!!vista[k]} onChange={() => setVista({ [k]: !vista[k] })} className="accent-acento" />
        </label>
      ))}
      <p className="text-[11px]">Se guarda solo: la próxima vez abre igual.</p>
    </div>
  );
}

function PanelGaleria({ dron, abrir }) {
  const [datos, setDatos] = useState(null);
  useEffect(() => {
    let vigente = true;
    fetch('/api/medios').then((r) => r.json())
      .then((d) => vigente && setDatos(d))
      .catch(() => vigente && setDatos({ archivos: [] }));
    return () => { vigente = false; };
  }, [dron.ultimoMedio]);

  if (!datos) return <p className="text-sm text-tenue">Cargando…</p>;
  const k = (t) => <kbd className="font-mono text-zinc-200">{t}</kbd>;
  return (
    <div className="space-y-3">
      {datos.archivos.length === 0 ? (
        <p className="text-sm text-tenue">Todavía no hay fotos ni videos. Sacá una foto con {k('P')} o grabá con {k('R')}.</p>
      ) : (
        <div className="grid max-h-64 grid-cols-3 gap-1.5 overflow-y-auto">
          {datos.archivos.map((a) => (
            <button key={a.nombre} onClick={() => abrir(a)} title={a.nombre}
              className="relative aspect-[3/4] overflow-hidden rounded-md bg-black/40 outline-none ring-acento transition hover:ring-2 focus-visible:ring-2">
              {a.tipo === 'foto' ? (
                <img src={`/medios/${a.nombre}`} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <>
                  <video src={`/medios/${a.nombre}#t=0.5`} preload="metadata" muted className="size-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="flex size-8 items-center justify-center rounded-full bg-black/60 text-white">
                      <IcPlay width={14} height={14} />
                    </span>
                  </span>
                </>
              )}
            </button>
          ))}
        </div>
      )}
      <p className="break-all text-[11px] text-tenue">Se guardan en {datos.carpeta}</p>
    </div>
  );
}

function Visor({ medio, cerrar }) {
  const url = `/medios/${medio.nombre}`;
  const boton = 'rounded-lg border border-borde px-3 py-1 text-zinc-200 hover:border-acento/60 hover:text-acento';
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 p-8 backdrop-blur-sm" onClick={cerrar}>
      <div className="flex min-h-0 flex-1 items-center" onClick={(e) => e.stopPropagation()}>
        {medio.tipo === 'foto' ? (
          <img src={url} alt={medio.nombre} className="max-h-full w-auto object-contain [image-rendering:pixelated]" />
        ) : (
          <video src={url} controls autoPlay className="max-h-full w-auto" />
        )}
      </div>
      <div className="flex items-center gap-3 text-sm" onClick={(e) => e.stopPropagation()}>
        <span className="font-mono text-tenue">{medio.nombre}</span>
        <a href={url} download={medio.nombre} className={boton}>Descargar</a>
        <button onClick={cerrar} className={boton}>Cerrar</button>
      </div>
    </div>
  );
}

function PanelAyuda({ estado }) {
  const filas = [
    ['W  S', 'adelante / atrás'], ['A  D', 'izquierda / derecha'], ['Q  E', 'girar sobre sí mismo'],
    ['Z  X', 'subir / bajar'], ['1 … 5   + −', 'velocidad'], ['T  L', 'despegar / aterrizar'],
    ['H', 'mantener posición'], ['P  R', 'foto / grabar'], ['V', 'rotar cámara'], ['I', 'horizonte'], ['C', 'calibrar giroscopio'], ['F', 'flip'],
    ['Esc', 'bajar y apagar motores'], ['Esc Esc', 'STOP: cortar motores ya'],
  ];
  return (
    <div className="space-y-3">
      <ul className="space-y-1 text-xs">
        {filas.map(([t, a]) => (
          <li key={t} className="flex justify-between">
            <span className="font-mono text-zinc-200">{t}</span><span className="text-tenue">{a}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-1.5 border-t border-white/10 pt-2 text-[11px] text-tenue">
        <IcJoystick width={14} height={14} />
        <span className="font-mono">dron {estado?.estadoHex || '—'} · enviado {estado?.enviado || '—'}</span>
      </div>
    </div>
  );
}
