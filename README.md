# Race Planner

Planificador de carreras a partir de un recorrido GPX y un tiempo objetivo.
Calcula distancia, desnivel, sectores, ritmos en movimiento y pasos acumulados,
incluyendo las paradas en avituallamientos. Funciona en el navegador, sin cuentas,
backend, claves de API ni dependencia de un modelo de IA.

**El resultado distribuye tu objetivo; no predice si eres capaz de conseguirlo.**

## Arranque

Requisitos: Node.js 22.16 o superior y npm. Versiones recomendadas: Node 22 LTS
y un navegador actualizado basado en Chromium, Firefox o Safari.

```sh
npm ci
npm run dev
```

Abre la URL que imprime Vite, normalmente <http://localhost:3000>.
Si el puerto esta ocupado, Vite selecciona otro y lo muestra en la terminal.

## Uso

1. Importa o arrastra un archivo `.gpx`, o selecciona uno de los 16 recorridos incluidos.
2. Configura unidades, tiempo final y paradas. La fecha es opcional.
   La app elige automaticamente sectores redondos (500 m, 1 km, 2 km, 5 km,
   10 km o mas), con un maximo de 30 parciales. El ultimo puede ser mas corto.
3. En **Course**, revisa el perfil, el mapa y el analisis del recorrido.
4. En **Splits**, consulta, ordena o simplifica la tabla; exportala a CSV o PNG.
5. En **Strategy**, revisa ritmo, reparto de pendientes, variacion y tiempo ganado/perdido.
6. En **Race simulation**, el corredor avanza continuamente sobre los puntos del GPX.
   Puedes reproducir, pausar, reiniciar, buscar un instante o cambiar la velocidad
   (1x es tiempo real; 60x reproduce un minuto de carrera por segundo).
   Muestra elevacion, pendiente, ritmo local, media en movimiento, tiempo y distancia
   restante. Respeta las paradas en su ubicacion real. No es seguimiento GPS en vivo.
7. Usa **Edit plan** para recalcular sin importar de nuevo el GPX.
8. Exporta **Plan file** para conservar el GPX original y los ajustes en un JSON portable.
   Puedes recuperarlo con **Open plan**.

El ultimo plan se guarda en este navegador. **Resume last plan** lo vuelve a
calcular con el motor actual. **Forget saved plan** borra la copia del navegador;
**New race** inicia otro recorrido sin borrar esa copia. Si el almacenamiento
esta lleno o deshabilitado, la app avisa y puedes exportar el JSON.
El guardado local no sustituye una copia de seguridad.
Al abrir planes antiguos, la longitud de sector se vuelve a elegir automaticamente
segun la distancia, sin cambiar el objetivo ni las paradas.

## Que Calcula

- Distancia horizontal geodesica mediante Haversine, despues de filtrar posiciones
  a menos de 1 m del ultimo punto conservado.
- Altitudes suavizadas con una ventana de tres puntos, sin modificar los originales.
- Ascenso y descenso acumulados sobre esas altitudes; no sobre un modelo de terreno externo.
- Sectores con limites interpolados: no se pierden distancia ni desnivel al partirlos.
- Coste relativo del terreno integrado entre puntos consecutivos. Una subida y una
  bajada dentro del mismo sector no desaparecen por tener pendiente media cero.
- Reparto normalizado del tiempo disponible en movimiento, mas cada parada una sola vez.
  El ultimo paso acumulado coincide con el objetivo final.
- Ritmo en movimiento separado del ritmo total, que incluye paradas.
- Distribucion de pendientes ponderada por distancia, no por cantidad de puntos GPS.

El modelo usa una curva de coste de carrera basada en Minetti y una estrategia
heuristica de esfuerzo. **No mide VO2max, agotamiento, tecnicidad, estado del suelo,
nutricion ni riesgo medico.** La capa *Effort progress* es la fraccion acumulada
de esfuerzo estimado, no una medicion fisiologica de fatiga.

Las formulas, constantes, invariantes y decisiones estan en [TECHNICAL_GUIDE.md](TECHNICAL_GUIDE.md).

## Archivos Admitidos

GPX con un recorrido continuo, al menos dos puntos utilizables y altitud numerica
en cada punto. Acepta puntos `trkpt` y, si no hay track, `rtept`, con namespaces.
Limites: 20 MB por GPX y 200.000 puntos de entrada.

Se rechazan XML rotos, coordenadas invalidas, altitudes ausentes y GPX con multiples
segmentos/rutas, para no inventar conexiones o desniveles. Exporta un unico
recorrido continuo desde tu editor GPS cuando sea necesario.

La distancia puede diferir de la oficial por precision GPS, muestreo y filtrado.
El desnivel depende mucho de la fuente de alturas y de su ruido. Comprueba los
datos con la organizacion y no uses esta app como herramienta de navegacion o seguridad.

## Red Y Privacidad

El GPX y los calculos se procesan localmente. No hay analitica ni envio del
archivo a un servicio de IA. La copia local y el JSON exportado contienen el
recorrido completo: tratarlos como informacion de ubicacion personal.

Servicios externos usados:

| Servicio | Datos y comportamiento |
| --- | --- |
| OpenStreetMap | El mapa solicita teselas de la zona visible; el proveedor recibe IP y zona consultada. |
| Open-Meteo | Solo al indicar fecha: coordenadas de salida y fecha. Timeout de 5 s; si falla, el plan sigue disponible. |
| Google Fonts | Descarga opcional de IBM Plex; hay fuentes de reserva locales. |

La prevision solo se solicita desde hoy hasta 15 dias despues, segun el calendario
del navegador. Fechas lejanas/pasadas o errores del proveedor se muestran como
prevision no disponible. El tiempo meteorologico no modifica los ritmos.
La app no es una PWA ni garantiza funcionamiento offline: los calculos no usan
red, pero cargar la app, las teselas, las fuentes y la prevision puede necesitarla.

## Verificacion

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

- TypeScript en modo estricto; el build comprueba tipos antes de generar archivos.
- Pruebas unitarias e integracion con los 16 GPX incluidos.
- Playwright en escritorio y movil: configuracion, validacion, mapa, graficos,
  cambio de unidades, exportaciones CSV/JSON y restauracion del plan.
- Capturas y trazas de fallos bajo `test-results/`, excluidas de Git.
- GitHub Actions ejecuta estas comprobaciones en cada push y pull request.

## Publicacion

```sh
npm ci
npm run build
npm run preview
```

Publica **todo** el contenido de `dist/` en un hosting estatico con HTTPS.
`base: './'` permite servirlo bajo una subcarpeta; no se necesita configurar rutas
de servidor porque no hay navegacion por URLs internas. No abras `dist/index.html`
directamente mediante `file://`: sirve los archivos por HTTP.

Conserva `dist/data/` y su manifiesto `index.json` para la biblioteca de recorridos.
Al actualizar, sustituye el HTML y los assets juntos; evita que una cache conserve
HTML viejo que apunte a chunks eliminados. No subas archivos `.env` ni claves.

## Mantenimiento

No se puede garantizar que un navegador o proveedor externo funcione para siempre.
La base para mantener esta app es el lockfile, las pruebas y una superficie pequena:
React, TypeScript, Vite, Recharts y Leaflet; estilos compilados, sin Tailwind por CDN.

Antes de actualizar dependencias: `npm ci`, las comprobaciones anteriores y
revision visual de las capturas. Revisa periodicamente `npm audit`, las politicas
de [teselas de OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)
y las condiciones de [Open-Meteo](https://open-meteo.com/en/terms).
Las teselas publicas de OSM no tienen SLA y no son un servicio de descarga masiva;
para trafico elevado utiliza un proveedor apropiado.
