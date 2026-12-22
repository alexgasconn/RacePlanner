# Technical Guide

## Objetivo Y Contrato

Race Planner transforma un GPX continuo y un tiempo objetivo en una distribucion
de ritmos por sectores. Es una aplicacion estatica y determinista salvo por la
prevision meteorologica opcional. No necesita backend ni secretos.

Contrato principal: para una ruta valida y un presupuesto de movimiento positivo,
la suma de los tiempos de sector, incluyendo las paradas, coincide con el objetivo.
La plausibilidad deportiva del objetivo no se valida contra datos del atleta.

## Estructura

| Archivo | Responsabilidad |
| --- | --- |
| `App.tsx` | Flujo importar/configurar/analizar, edicion, restauracion y estados recuperables. |
| `types.ts` | Contratos de puntos, sectores, planes, unidades y configuracion. |
| `utils/geoUtils.ts` | GPX, distancia, alturas, interpolacion y reparto temporal. |
| `utils/unitUtils.ts` | Presentacion y conversion de unidades. |
| `utils/terrainUtils.ts` | Clasificacion de pendientes y porcentajes ponderados por distancia. |
| `utils/planStorage.ts` | Validacion de copias JSON, almacenamiento versionado y descargas. |
| `components/FileUpload.tsx` | Importacion, drag-and-drop y biblioteca por manifiesto. |
| `components/TimeSelection.tsx` | Validacion de configuracion y conversion de avituallamientos. |
| `components/Charts.tsx` | Perfil, ritmos, distribucion, variacion y time bank. |
| `components/MapVisualizer.tsx` | Mapa Leaflet, capas, paradas y cursor sincronizado. |
| `components/RouteInsights.tsx` | Resumen del terreno, cumbre y paso por media distancia. |
| `components/SectorList.tsx` | Tabla ordenable y exportacion CSV/PNG. |
| `services/weatherService.ts` | Open-Meteo opcional, con timeout y validacion. |

Se cargan de forma diferida el mapa, los graficos y la tabla. `html2canvas` se
descarga al solicitar un PNG. Leaflet CSS y Tailwind se empaquetan localmente.

## Flujo De Estado

`IDLE -> PARSING -> TIME_SELECTION -> ANALYZING -> COMPLETE`.

Los errores de GPX vuelven a importacion; los errores al generar vuelven al
formulario conservando la ruta. Editar conserva la configuracion anterior.
Un contador de generacion invalida resultados asincronos obsoletos. La prevision
se espera como maximo 5 s y su fallo no invalida el calculo.

Los resultados no se guardan como verdad permanente: la recuperacion vuelve a
parsear el GPX original y recalcula con el motor instalado. Esto evita mezclar
resultados antiguos con formulas nuevas; las futuras versiones pueden producir
un reparto ligeramente diferente para una misma copia.

## 1. Importacion Y Geometria

1. Limite de archivo en interfaz: 20 MB. Limite del parser: 200.000 puntos.
2. `DOMParser` valida XML y raiz `gpx`.
3. Selecciona `trkpt`, o `rtept` si no hay puntos de track; busqueda por nombre
   local con soporte de namespaces.
4. Rechaza mas de un `trkseg` o mas de una ruta `rte`, coordenadas ausentes/no
   finitas/fuera de rango, y puntos sin altura numerica. No rellena alturas con cero.
5. Descarta posiciones a menos de 1 m del ultimo punto aceptado, conservando el
   extremo final. No descarta la mitad de los puntos por superar un contador.
6. Suaviza altura y recalcula distancias acumuladas. Rechaza longitud menor de 1 m.

La distancia es Haversine con radio terrestre de 6.371.000 m:

$$
a = \sin^2(\Delta\varphi/2) + \cos\varphi_1\cos\varphi_2\sin^2(\Delta\lambda/2)
$$

$$
d = 2R\operatorname{atan2}(\sqrt{a},\sqrt{1-a})
$$

El argumento se limita numericamente para evitar raices negativas por redondeo.
No se incorpora longitud vertical al kilometraje ni se hace map matching.

### Altura

Para cada punto interior se usa exclusivamente la entrada original de la ventana:

$$
h'_i = 0.2h_{i-1}+0.6h_i+0.2h_{i+1}
$$

Se clonan los puntos antes de asignar alturas; no existe dependencia accidental
del orden del bucle. Los extremos no se suavizan.
El ascenso es la suma de diferencias positivas y el descenso, de las negativas
en valor absoluto. El minimo admite altitudes bajo el nivel del mar.

Este filtro depende de la densidad de muestreo. No corrige errores de un modelo
digital de elevacion, deriva barometrica, GPS desplazado ni saltos geograficos
dentro de un segmento. Las alturas muy ruidosas pueden inflar el desnivel.

## 2. Sectores

La interfaz no permite elegir longitud. `selectSectorSize` selecciona la menor
longitud de la serie 500 m, 1 km, 2 km, 5 km, 10 km, 20 km, 50 km, etc.
que produce como maximo 30 sectores. Es independiente de las unidades de
presentacion. Se recalcula tambien al restaurar copias antiguas.

`generateSectors(points, sectorSize)` recibe metros. Rechaza tamanos no finitos
o no positivos; una entrada de menos de dos puntos produce una lista vacia.

Cada sector cubre desde un multiplo de su longitud hasta el siguiente o el final.
Los limites se interpolan linealmente en distancia acumulada, coordenadas y altura.
La tolerancia de coincidencia es de `1e-8 m`, no 10 cm.
Cada sector contiene sus extremos y los puntos interiores, por lo que conservar
la suma de ascenso/descenso es comprobable incluso al atravesar una subida.

La pendiente media se define como diferencia de altura entre extremos dividida
por distancia horizontal. Sirve para la etiqueta y el color del sector en mapa
y tabla, pero **no** es la pendiente usada para calcular todo su coste.

## 3. Modelo De Ritmo

### Coste Local

Para cada par de puntos se calcula la pendiente fraccionaria, limitada al intervalo
de -0.45 a 0.45. Se aplica el polinomio de coste de carrera de Minetti:

$$
C(g) = 155.4g^5-30.4g^4-43.3g^3+46.3g^2+19.5g+3.6
$$

El multiplicador relativo es `clamp(C(g) / 3.6, 0.5, 6)` y el esfuerzo del sector:

$$
E_s=\sum_j d_j\operatorname{clamp}(C(g_j)/3.6,0.5,6)
$$

Referencia: Minetti et al., *Energy cost of walking and running at extreme uphill
and downhill slopes*, Journal of Applied Physiology 93 (2002), 1039-1046,
[DOI 10.1152/japplphysiol.01177.2001](https://doi.org/10.1152/japplphysiol.01177.2001).

La normalizacion y los limites son decisiones del planificador, no garantias del
estudio. El modelo no cambia automaticamente de carrera a marcha en pendientes
extremas, ni incluye superficie, exposicion, calor o aclimatacion.

### Estrategia Heuristica

Se utiliza el progreso al final de cada sector para un factor de rendimiento:

| Progreso de distancia | Factor base |
| --- | --- |
| Menos del 10% | 0.96 |
| Del 10% a menos del 30% | 1.00 |
| Del 30% a menos del 85% | 1.02 |
| Resto | 1.01 |

El progreso de esfuerzo es el esfuerzo acumulado dividido por el total. Por
encima del 80%, el factor adicional decae linealmente hasta 0.95.
El producto se suaviza con pesos 0.2/0.6/0.2; el penultimo usa 0.7 del anterior y
0.3 del propio, y el ultimo copia el factor bruto anterior si existe.

Son ajustes moderados de reparto, **no un modelo validado de glucogeno o fatiga**.
Cambiar la longitud de sector puede alterar ligeramente esta estrategia porque
se evalua por sector. El terreno se integra localmente en ambos casos.

### Reparto Y Paradas

Las paradas se reciben en las unidades seleccionadas, se convierten a metros y
se asignan al sector cuyo intervalo es `(inicio, fin]`. Una parada en el origen
pertenece al primer sector; una parada en meta, al ultimo. Duplicados de posicion
se suman. No se admiten tiempos negativos ni paradas fuera de ruta.

Se rechaza un objetivo que no deje tiempo positivo para moverse:

$$
T_{mov}=T_{objetivo}-\sum_a T_a > 0
$$

Con factor suavizado de rendimiento `F_s`, el reparto es:

$$
w_s=E_s/F_s,\qquad t_{mov,s}=T_{mov}\frac{w_s}{\sum_k w_k}
$$

El tiempo total del sector suma sus paradas. El ultimo sector absorbe solamente
el residuo de coma flotante para cerrar exactamente el objetivo. No se descartan
sectores de menos de 1 m y no se aplican recortes de ritmo despues de normalizar.

`targetPaceSeconds` se expresa siempre en segundos/km en movimiento;
`targetDurationSeconds` y `accumulatedTimeSeconds` incluyen paradas.
`stopDurationSeconds` permite distinguirlos explicitamente.

## 4. Unidades Y Visualizacion

Internamente: metros, segundos y pendiente en porcentaje, excepto el contrato de
`AidStation.distanceFromStart`, que usa km o millas segun `units`.
Constantes compartidas: `KM_TO_MILES = 0.621371`, `METERS_TO_FEET = 3.28084`.
Al cambiar unidades se convierten las paradas existentes, no solo sus etiquetas.
El redondeo se realiza al presentar, no antes de interpolar o repartir tiempos.

- Perfil: limita la serie visual a aproximadamente 1.500 puntos; el motor conserva
  los puntos de analisis. El suavizado visual adicional no recalcula ritmos.
- Colores del perfil: pendiente entre puntos de la serie visual; el mapa y la
  tabla indican pendiente media del sector. Pueden diferir justificadamente.
- Distribucion: siete clases de pendiente, ponderadas por distancia; incluye
  rutas completamente llanas y el ultimo tramo parcial.
- Variacion de ritmo: segundos/km o segundos/milla respecto a la media en movimiento.
- Time bank: tiempo lineal segun media total menos tiempo acumulado planificado;
  positivo significa adelanto y debe cerrar a cero en meta.
- Cumbre: punto de altura maxima, no comienzo del sector que lo contiene.
- Media carrera: movimiento proporcional dentro del sector cortado y paradas
  asignadas a su mitad real. No interpola el perfil de esfuerzo dentro del sector.
- *Gentle terrain*: distancia con pendiente local absoluta menor del 4%; no estima
  transitabilidad. *Steepness*: distancia de subida local por encima del 8%.
- *Crux* y *Grind*: basados en sectores; su ubicacion/resolucion depende del split.

Las animaciones de dibujo de lineas se desactivan para evitar estados parciales.
Leaflet se limpia al desmontar; un `ResizeObserver` ajusta el mapa sin temporizadores
persistentes. Cambiar capa no reinicia voluntariamente el encuadre.

### Simulacion Continua

`simulationUtils` proyecta coordenadas sobre el espacio SVG ajustando sus
extensiones reales y manteniendo la proporcion geografica. El trazado y el
corredor usan la misma transformacion.

La linea temporal conserva el presupuesto en movimiento de cada sector,
pero lo reparte entre pares consecutivos de puntos segun su coste local de
terreno. Inserta las paradas en su distancia real, interpolando puntos cuando
es necesario. La posicion y la altura se interpolan dentro de cada intervalo;
no se salta entre extremos de sectores. El ritmo actual procede del intervalo
local y la media en movimiento excluye las paradas transcurridas.

`requestAnimationFrame` calcula el avance desde el tiempo monotono real
multiplicado por la velocidad elegida. No depende del numero de fotogramas
renderizados. Cambiar de velocidad conserva la posicion y ocultar la pestana
pausa la reproduccion para evitar saltos al volver. Al desmontar se cancela
el fotograma pendiente. Es una proyeccion del plan, no telemetria GPS.

## 5. Persistencia Y Exportaciones

Clave local: `raceplanner.last-plan.v1`. La estructura portable es:

```json
{
  "version": 1,
  "name": "route.gpx",
  "gpx": "<gpx>...</gpx>",
  "config": {
    "totalSeconds": 3600,
    "sectorSize": 500,
    "units": "metric",
    "date": "",
    "aidStations": []
  }
}
```

Se valida version, tipos y rangos basicos al leer; la geometria y el presupuesto
se validan otra vez al recalcular. Por compatibilidad se admite el campo historico
`sectorSize` de al menos 100 m, pero se sustituye por la longitud automatica al
construir el plan y se guarda el nuevo valor.
Cambios incompatibles requieren migracion explicita o un nuevo numero de version.
Los errores de cuota o politicas de almacenamiento se capturan.

El JSON contiene el GPX original y ajustes, no resultados meteorologicos ni
objetos Leaflet. El CSV detallado identifica unidades y segundos de parada.
La tabla exporta el orden que el usuario esta viendo. Las URLs de Blob se liberan
despues de iniciar la descarga. El PNG representa la tabla; las restricciones de
canvas/memoria del navegador pueden limitar exportaciones excepcionalmente largas.

## 6. Servicios Externos

Open-Meteo se consulta solo para fechas entre hoy y hoy + 15 dias de calendario
del navegador. Se usan `URLSearchParams`, `timezone=auto` y timeout de 5 s.
Se comprueba HTTP, fecha y campos numericos; valores nulos no son cero valido.
El fallo devuelve `undefined`, se informa en pantalla y no cambia los ritmos.
Los valores meteorologicos se muestran en C y km/h incluso con distancias imperiales.

Las teselas publicas de OpenStreetMap no requieren clave, pero estan sujetas a
politica de uso y disponibilidad externa. No precargar ni descargar mapas masivamente.
Los calculos siguen funcionando sin teselas; no se implementa cache offline.

La biblioteca usa exclusivamente `public/data/index.json` y archivos del mismo
directorio. `import.meta.env.BASE_URL` evita rutas absolutas y variables Node
inexistentes en el navegador. No se interpretan listados HTML de directorios.

## 7. Desarrollo, Pruebas Y Despliegue

```sh
npm ci
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
```

El lockfile es parte del proyecto. CI usa Node 22, instala con `npm ci`, comprueba
tipos, ejecuta pruebas, genera produccion, audita y ejecuta Chromium en dos tamanos.
En CI Linux, Playwright instala sus dependencias con `--with-deps`.

Pruebas del motor: XML invalido, namespaces, multiples segmentos, distancias,
desnivel conservado, sectores interpolados y diminutos, paradas en salida/meta,
presupuestos imposibles, unidades y todos los GPX de ejemplo.
Persistencia y servicios: esquemas invalidos, almacenamiento bloqueado, round-trip,
pendientes por distancia, ritmos y previsiones incompletas/fuera de ventana.
Navegador: importacion, errores recuperables, edicion, km/millas, tablas, mapa,
graficos, CSV/JSON, recarga y recuperacion en 1440x1000 y 390x844.

Las pruebas de navegador usan teselas reales; una indisponibilidad de OSM puede
hacer fallar esa comprobacion de integracion. No validan exactitud deportiva,
Safari real, accesibilidad completa con lector de pantalla ni todos los limites
de memoria del PNG. Las capturas son artefactos de revision, no snapshots pixel-perfect.

Publicar la carpeta `dist/` completa mediante HTTPS. Los assets llevan hash y la
base relativa admite subcarpetas. No hay servidor de aplicacion, base de datos ni
variables secretas que configurar. Para cambiar proveedor cartografico, editar
la URL y atribucion en `MapVisualizer.tsx`, revisar politicas y repetir pruebas.

## Criterios Para Cambios Futuros

1. Mantener distancia y desnivel al partir sectores.
2. Mantener tiempo objetivo y contar cada parada exactamente una vez.
3. Conservar distancias fisicas al cambiar unidades.
4. Separar tiempos en movimiento y totales en todas las vistas/exportaciones.
5. No transformar errores externos en un bloqueo del plan.
6. No enviar el GPX a servicios remotos sin cambiar el contrato de privacidad.
7. Documentar ajustes del modelo y migrar copias si cambia su estructura.
8. Repetir pruebas numericas y revisar capturas antes de actualizar dependencias.

Ninguna dependencia ni proveedor ofrece mantenimiento perpetuo: revisar avisos de
seguridad y compatibilidad periodicamente es parte del mantenimiento minimo.
