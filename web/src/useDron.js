import { useCallback, useEffect, useRef, useState } from 'react';

// Conexión con el backend: WebSocket con reconexión, estado del dron y envío de palancas a 20 Hz.
export function useDron() {
  const wsRef = useRef(null);
  const palancasRef = useRef({ roll: 0, pitch: 0, throttle: 0, yaw: 0 });
  const [estado, setEstado] = useState(null);
  const [enLinea, setEnLinea] = useState(false);
  const [aviso, setAviso] = useState(null);         // { texto, id }
  const [calibracion, setCalibracion] = useState(null); // último resultado de calibrar ejes
  const [ultimoMedio, setUltimoMedio] = useState(null); // última foto o video guardado
  const [preferencias, setPreferenciasLocal] = useState(null); // null hasta que llegan del backend

  useEffect(() => {
    let cerrado = false;
    let reintento;
    const conectar = () => {
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      wsRef.current = ws;
      ws.onopen = () => setEnLinea(true);
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'estado') setEstado(m);
        if (m.t === 'aviso') setAviso({ texto: m.texto, id: Date.now() });
        if (m.t === 'calibracion') setCalibracion(m);
        if (m.t === 'medio') setUltimoMedio({ ...m, id: Date.now() });
        if (m.t === 'preferencias') setPreferenciasLocal(m.valores);
      };
      ws.onclose = () => {
        setEnLinea(false);
        if (!cerrado) reintento = setTimeout(conectar, 1000);
      };
    };
    conectar();
    const timer = setInterval(() => {
      const ws = wsRef.current;
      if (ws?.readyState === 1) ws.send(JSON.stringify({ t: 'palancas', ...palancasRef.current }));
    }, 50);
    return () => {
      cerrado = true;
      clearTimeout(reintento);
      clearInterval(timer);
      wsRef.current?.close();
    };
  }, []);

  const enviar = useCallback((m) => {
    const ws = wsRef.current;
    if (ws?.readyState === 1) ws.send(JSON.stringify(m));
  }, []);

  const setPalancas = useCallback((p) => {
    palancasRef.current = { ...palancasRef.current, ...p };
  }, []);

  return {
    estado,
    enLinea,
    aviso,
    calibracion,
    ultimoMedio,
    preferencias,
    // se aplica al toque en pantalla y se guarda en el backend
    setPreferencias: (cambios) => {
      setPreferenciasLocal((p) => ({ ...p, ...cambios }));
      enviar({ t: 'preferencias', valores: cambios });
    },
    foto: () => enviar({ t: 'foto' }),
    grabar: (valor) => enviar({ t: 'grabar', valor }),
    setMantener: (valor) => enviar({ t: 'mantener', valor }),
    calibrarEjes: (paso) => { setCalibracion(null); enviar({ t: 'calibrarEjes', paso }); },
    setGanancias: (g) => enviar({ t: 'ganancias', ...g }),
    aprendidoATrim: () => enviar({ t: 'aprendidoATrim' }),
    setPalancas,
    comando: (nombre) => enviar({ t: 'comando', nombre }),
    setTrim: (trim) => enviar({ t: 'trim', ...trim }),
    ajustarTrim: (eje, delta) => enviar({ t: 'trimDelta', eje, delta }),
    setMarcha: (valor) => enviar({ t: 'marcha', valor }),
    setHeadless: (valor) => enviar({ t: 'headless', valor }),
  };
}
