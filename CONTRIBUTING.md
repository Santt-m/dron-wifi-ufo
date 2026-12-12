# Contribuir

Gracias por querer sumar. Se aceptan issues y pull requests en español o en inglés.

## Para empezar

```bash
npm install
npm run dev:sim   # backend + simulador + interfaz en http://localhost:5173
```

Con el simulador se prueba casi todo sin dron: comandos, teclado, video (una textura que se desliza con
`DERIVA=x,y`), fotos y videos, y "mantener posición".

## Qué es más útil

- **Probar con otros drones** de la familia WIFI-UFO / RC UFO / E88 / E99 y contar en un issue qué anda y qué no:
  modelo, nombre del wifi, si el video y los comandos funcionan, y capturas de los paquetes si es posible.
- **Datos del hardware**: peso, batería, motores (ver la tabla "Qué medir" en [docs/dron-y3.md](docs/dron-y3.md)).
- **Probar en Windows y macOS**: hoy se probó solo en Linux.
- Mejoras de la interfaz y de "mantener posición".

## Cómo está organizado

Ver la sección "Cómo está hecho" del [README](README.md). Reglas generales:

- **Backend en Node puro**: `node:http` y `ws`, sin frameworks. El video pasa por `ffmpeg`.
- **La seguridad va en el backend** (`server/dron.js`): si la interfaz deja de mandar datos, el dron flota con
  todo al centro. No hay que sacar ese comportamiento.
- **Tauri es solo la ventana**: toda la lógica está en Node.
- Nombres y comentarios en español.

## Antes de mandar un PR

- `npm run build` tiene que compilar sin errores.
- Probalo con `npm run dev:sim`.
- Si cambiás algo del vuelo, contá en el PR si lo probaste con un dron real y cómo.
- **Con el dron real**: vuelos cortos y bajos, lejos de personas, con el STOP a mano.

## Versiones

Las versiones se publican con un tag `vX.Y.Z`: GitHub Actions (`.github/workflows/release.yml`) compila los
instaladores de Linux, Windows y macOS (con Node y ffmpeg adentro) y deja un release borrador. Ver
"Publicar una versión" en el [README](README.md).
