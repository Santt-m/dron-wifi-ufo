# Dron Y3 "RC UFO": todo lo que sabemos

Última actualización: 2026-12-12.

**Aviso:** no existe una hoja de datos oficial del Y3. "Y3" es un nombre genérico que usan muchos
vendedores para drones distintos (Y3, Y3 Max, M3…), con datos que se contradicen. Por eso cada dato
lleva su origen:

- ✅ **medido**: lo comprobamos nosotros con este dron.
- 🌐 **publicado**: sale de publicaciones de vendedores o aficionados, sin verificar.
- ❓ **a medir**: falta medirlo (ver [Qué medir](#qué-medir)).

---

## 1. Lo que medimos nosotros ✅

### Red

| Dato | Valor |
|---|---|
| Wifi del dron | `WIFI-UFO-38145f`, abierta, 2,4 GHz |
| IP del dron | `192.168.1.1` (la compu recibe una IP por DHCP) |
| Puertos abiertos | UDP 7099 (control), TCP/RTSP 7070 (video), TCP 5007 (no sabemos para qué) |
| Señal a ~1-3 m | alrededor de −40 dBm |

### Video

| Dato | Valor |
|---|---|
| URL | `rtsp://192.168.1.1:7070/webcam` (con ffmpeg hay que usar `-rtsp_transport udp`) |
| Formato | MJPEG 240×320 (vertical), ~9 cuadros/s |
| Cámara que se ve | la de **abajo** (mira al piso) |
| Cambiar de cámara | `06 01` / `06 02`: no tuvo efecto visible (otros dicen que "anda mal") |

### Protocolo de control (UDP 7099)

| Mensaje | Bytes | Notas |
|---|---|---|
| Latido | `01 01` | cada 1 s |
| Control | `03 66 RR PP TT YY FF XX 99` | 0x80 = centro (1…255); `XX` = RR^PP^TT^YY^FF; lo mandamos a 25 Hz |
| Parar | `08 01` | al iniciar/terminar |
| Respuesta del dron | `53 01 00 00 00` | 20 veces por segundo, **siempre igual** |

Bits de `FF`: `0x01` despegar · `0x02` aterrizar · `0x04` emergencia (corta motores) · `0x08` flip ·
`0x10` sin cabeza (headless) · `0x80` calibrar giroscopio.

- La respuesta del dron **no incluye** inclinación, altura ni batería. Solo sirve para saber que está conectado.
- La calibración del giroscopio funciona: las luces parpadean.

### Vuelo

| Dato | Valor |
|---|---|
| Trim que lo deja más quieto | roll −10, pitch entre −12 y −15 (cambia con cada calibración y con la carga de la batería) |
| Pitch negativo | hacia atrás |
| Altura | mantiene la altura solo: con el acelerador al centro flota (tiene barómetro u otro sensor) |
| Con batería baja | se prende, da wifi y video, pero **no despega** |
| Se traba | después de muchos comandos seguidos dejó de despegar hasta que se apagó y prendió |
| Luces | parpadean siempre (no indican batería) |

---

## 2. Lo que publican otros 🌐

### Especificaciones de vendedores (Y3 / Y3 Max: varían mucho)

| Dato | Lo que dicen | Confianza |
|---|---|---|
| Motores | con escobillas (brushed, "coreless"); algunos "Y3 Max" dicen brushless | media: en los baratos casi siempre son brushed |
| Batería | 1S (3,7 V) LiPo; un listado dice 150 mAh; otros modelos parecidos 200 mAh | baja |
| Tiempo de vuelo | "6-8 min" (el más creíble); otros dicen 12 o 25 min (marketing) | baja |
| Carga | ~50 min | baja |
| Peso | un listado dice 0,4 kg, seguro es **con caja**: un dron así pesa unos 40-90 g | muy baja |
| Alcance | ~50 m con control remoto; con wifi suele ser menos (20-30 m) | baja |
| Cámaras | 1 o 2 (adelante y abajo); "4K" es marketing, la nuestra da 240×320 | — |

### Protocolo y hardware (ingeniería inversa de aficionados)

El proyecto "Hack a drone" (E88 Pro) usa **exactamente el mismo protocolo** que el nuestro: mismos
puertos, mismo paquete `03 66 …`, mismos flags, `01 01` como latido y `08 01` al iniciar. Sacaron el
protocolo descompilando la app "RC UFO" (`com.cooingdv.rcfpv`), del mismo fabricante. Lo que suma:

- El dron tiene **dos placas**: una con el control de vuelo (giroscopio, receptor del control remoto) y
  otra con el **wifi y la cámara**, que le pasa los comandos a la primera **por serie (UART)**.
  → En el futuro podríamos leer o inyectar comandos directo por ese cable.
- Dos cámaras; cambiar entre ellas "anda mal" y hay que pausar el video antes de cambiar.
- El proyecto **turbodrone** (GitHub, marshallrichards) soporta varios drones baratos de esta familia.

---

## 3. Cálculos para una batería más grande

### Reglas que no se discuten

1. **Solo 1S (una celda, 3,7 V nominal, 4,2 V cargada).** Los motores con escobillas y la placa
   son de 1S: una 2S (7,4 V) **quema motores o la placa**.
2. La batería nueva tiene que dar la **corriente** que piden los 4 motores. Un dron así consume
   unos 3-6 A en vuelo (a medir). Corriente máxima = mAh × C: por ejemplo, 500 mAh × 20C = 10 A, alcanza.
3. **Mismo conector y polaridad**, o soldar uno nuevo. Al revés, se quema la placa al instante.
4. Para que vuele bien hace falta un **empuje de al menos 2 veces el peso** (empuje/peso ≥ 2).
   Con menos de 1,5 vuela "pesado": tarda en subir, no se recupera, y con viento no puede.

### Fórmulas

Con `W` = peso del dron con su batería (g), `C` = mAh de la batería original, `t` = minutos de vuelo
con esa batería:

- **Corriente media en vuelo:** `I ≈ C × 60 / t` (en mA).
  Ejemplo: 200 mAh en 6 min → `I ≈ 2000 mA = 2 A`.
- **Potencia para flotar** según el peso: crece aproximadamente con `peso^1,5`.
- **Tiempo con una batería nueva** de `C2` mAh que pesa `ΔW` g más:

  ```
  t2 ≈ t × (C2 / C) × (W / (W + ΔW))^1,5
  ```

  Ejemplo (números inventados para mostrar el cálculo): el dron pesa 70 g con una batería de 200 mAh
  y vuela 6 min. Si le pongo una de 400 mAh que pesa 6 g más:
  `t2 ≈ 6 × 2 × (70/76)^1,5 ≈ 6 × 2 × 0,884 ≈ 10,6 min`, siempre que los motores puedan con 76 g.
- **¿Puede con el peso?** `empuje total / (W + ΔW) ≥ 2`. El empuje total sale de la
  [prueba de carga](#prueba-de-carga).

### Tamaños de motor típicos (para identificar el nuestro)

| Motor | Medidas | Hélice | Empuje aprox. por motor (1S) |
|---|---|---|---|
| 615 / 716 | 6-7 mm × 15-16 mm | 45-55 mm | 15-25 g |
| 720 | 7 × 20 mm | 55-65 mm | 25-35 g |
| 8520 | 8,5 × 20 mm | 65-75 mm | ~45 g (medido por un aficionado) |

Los empujes son orientativos: varían mucho con la hélice y la batería. Hay que medir el nuestro.

---

## 4. Qué medir

Con esto se completa la tabla y se puede calcular la batería en serio:

| # | Qué | Cómo | Resultado |
|---|---|---|---|
| 1 | **Peso del dron con batería** | balanza de cocina (de 1 g) | ❓ |
| 2 | **Peso de la batería sola** | balanza | ❓ |
| 3 | **Etiqueta de la batería** | mAh, voltaje (3,7 V), "C" si dice, tipo de conector (foto) | ❓ |
| 4 | **Motores** | diámetro × largo con regla o calibre (ej. 7×16 mm) | ❓ |
| 5 | **Hélices** | diámetro de punta a punta | ❓ |
| 6 | **Tiempo de vuelo real** | la app ya lo cronometra (header: vuelo / total) hasta que no despega más | ❓ |
| 7 | **Empuje máximo** | prueba de carga (abajo) | ❓ |
| 8 | **Distancia entre motores** | en diagonal, de eje a eje (para un marco futuro) | ❓ |

### Prueba de carga

Para saber cuánto peso extra levanta:

1. Pegar con cinta, **en el centro y abajo**, una bolsita con monedas, clips o arandelas, pesada en la balanza.
2. Despegar a baja altura y ver si sube y se sostiene.
3. Ir sumando de a 5 g hasta que **no despegue** o apenas se levante.
4. Empuje máximo ≈ peso del dron + la carga máxima con la que todavía despega.
   La carga útil "cómoda", con la que vuela bien, es más o menos la mitad de esa carga máxima.

Hacerla con la batería **llena** y en un lugar despejado. La app con "mantener posición" ayuda a que no
se vaya contra la pared.

---

## 5. Fuentes

- Proyecto "Hack a drone" (protocolo E88 / app RC UFO): https://cie.uoc.ac.in/projects/hack_a_drone/
- Escrito de seguridad sobre el RTSP en el puerto 7070: https://infosecwriteups.com/lets-see-how-easy-it-is-to-hack-someone-s-drone-camera-and-get-live-video-access-19fbdab34f3f
- turbodrone (drones baratos con wifi): https://github.com/marshallrichards/turbodrone
- Listados del Y3: https://thedroneflight.com/products/y3-mini-drone-ufo-toys-quadcopter-with-lights-rc-plane-remote-control-helicopter-aircraft-dron-drones-toys-for-boys-gifts ·
  https://rcdrone.top/products/y3-mini-ufo-quadcopter
- Listados del Y3 Max (1S, 150 mAh, cámaras): https://www.alibaba.com/product-detail/XLin-Y3-Max-2-4G-Mini_11000016294504.html ·
  https://www.indiamart.com/proddetail/y3-m3-max-drone-with-4k-camera-wifi-drone-for-adults-with-120-wide-angle-camera-long-flight-time-2854496260412.html
- Empuje de un motor 8520: https://www.aerovisiondrones.com/?p=2026
- App WiFi UFO (iOS): https://apps.apple.com/us/app/id977558457
