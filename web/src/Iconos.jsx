// Íconos de trazo (24x24), dibujados a mano para no depender de librerías.
const base = {
  width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};

const crear = (hijos) => function Icono(props) {
  return <svg {...base} {...props}>{hijos}</svg>;
};

export const IcDespegar = crear(<>
  <path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M5 20h14" />
</>);

export const IcAterrizar = crear(<>
  <path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M5 20h14" />
</>);

export const IcEmergencia = crear(<>
  <path d="M8.2 2h7.6L22 8.2v7.6L15.8 22H8.2L2 15.8V8.2z" /><path d="M12 7v6" /><path d="M12 17h.01" />
</>);

export const IcMantener = crear(<>
  <circle cx="12" cy="12" r="3" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /><circle cx="12" cy="12" r="8" />
</>);

export const IcCalibrar = crear(<>
  <path d="M3 17h18" /><path d="M6 17a6 6 0 0 1 12 0" /><path d="M12 11v2" /><path d="M8 21h8" />
</>);

export const IcFlip = crear(<>
  <path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" />
</>);

export const IcVelocidad = crear(<>
  <path d="M12 14l4-4" /><path d="M3.3 19a10 10 0 1 1 17.4 0" /><circle cx="12" cy="14" r="1.5" />
</>);

export const IcTrim = crear(<>
  <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
  <circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" />
</>);

export const IcCamara = crear(<>
  <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
  <circle cx="12" cy="13" r="3.5" />
</>);

export const IcAyuda = crear(<>
  <rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" />
</>);

export const IcJoystick = crear(<>
  <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.5" />
</>);

export const IcCerrar = crear(<path d="M6 6l12 12M18 6 6 18" />);

export const IcGrabar = crear(<>
  <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" fill="currentColor" />
</>);

export const IcParar = crear(<>
  <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
</>);

export const IcGaleria = crear(<>
  <rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" />
</>);

export const IcVista = crear(<>
  <rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" />
</>);

export const IcPlay = crear(<>
  <path d="M8 5v14l11-7z" fill="currentColor" />
</>);

export const IcRotarDer = crear(<>
  <path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" />
</>);

export const IcRotarIzq = crear(<>
  <path d="M4 11a8 8 0 1 1 2.3 5.7" /><path d="M4 4v7h7" />
</>);
