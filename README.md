# Reformas

Aplicación web personal para diseñar reformas de viviendas: se importa el plano, se calca en 2D (o se detectan solos sus muros, puertas y ventanas), se reestructura (muros, puertas y ventanas), se ven las estancias con su superficie, se comparan versiones (obras y m²), se amuebla con un catálogo de muebles, se guardan versiones y se ve todo en 3D.

Es una web estática (se publica en GitHub Pages) y no usa servidor ni IA: todo se hace en el navegador y los proyectos se guardan en una carpeta de tu disco o en el propio navegador.

## Uso

1. Al abrirla por primera vez, elige dónde guardar los proyectos:
   - **En una carpeta de tu disco** (Chrome o Edge en un ordenador). Recomendado: si la carpeta está en OneDrive, tienes copia de seguridad y los proyectos en cualquier equipo.
   - **En este navegador** (cualquier navegador). Los proyectos se pierden si se borran los datos de navegación.
2. Crea un proyecto, por ejemplo «Reforma Mayor, 1 2ºB».
3. En **Fondo**, importa el plano (imagen, PDF o DXF) y **fija la escala**: haz clic en los dos extremos de una medida que conozcas y escribe cuánto mide. Un DXF ya trae la escala: al importarlo eliges las unidades (si el fichero no las dice, se deducen por el tamaño) y las capas que se ven y las que tienen muros; las de cotas, textos, muebles y tramas salen apagadas. Los DWG hay que guardarlos antes como DXF (desde el programa de CAD o con un conversor gratuito como ODA File Converter).
4. Con la escala fijada, **Detectar muros, puertas y ventanas** busca en el plano de fondo los muros (con su grosor: exterior desde 20 cm, tabique por debajo), las puertas (por el arco de la hoja), las ventanas (por las líneas de la carpintería) y los pasos. Si el plano es un PDF de CAD o un DXF, usa sus líneas, que son más precisas que la imagen. Lo encontrado se ve en azul sobre el fondo: un clic en un muro, una puerta o una ventana lo quita o lo vuelve a poner, y los ajustes (grosor mínimo y máximo, umbral de oscuro en imágenes) vuelven a buscar. **Pasar al plano** lo añade a lo dibujado o lo sustituye, en un solo paso que se deshace con Ctrl+Z. No usa IA: busca bandas oscuras de grosor de muro, pares de líneas paralelas y arcos.
   - De una imagen solo salen muros horizontales y verticales; los inclinados se dibujan a mano.
   - En planos de líneas sin rellenar, una línea de mueble o de cota pegada a un muro puede salir como muro: se quita con un clic.
5. Dibuja o corrige los muros con la herramienta **Muro** (clic en cada esquina; puedes escribir la longitud en cm y pulsar Intro) y coloca **puertas** y **ventanas** sobre los muros. Puertas: abatible, **doble** (dos hojas abatibles que abren hacia el mismo lado), corredera, corredera empotrada y paso sin puerta. La doble sale **exterior** (acristalada, 215 cm de alto) si el muro da a la calle o a una terraza o balcón, y de **interior** (hojas de madera) en los demás; se cambia en **Selección**.
6. Edita: arrastra un muro para moverlo (los muros unidos se estiran), arrastra un nudo para moverlo o unirlo a otro, doble clic en un muro para partirlo, y cambia medidas en el panel **Selección**.
7. Las **estancias** aparecen solas cuando los muros cierran un recinto. Haz clic dentro de una para darle nombre y uso (los colores de zona del artefacto), o doble clic para escribir el nombre. Su superficie útil se mide por dentro de los muros. Arriba a la derecha del plano se ven las dos superficies de la vivienda (un clic abre **Superficies**):
   - **Útil**: lo de dentro de las estancias, descontando todos los muros, tabiques y pilares (también los muros sueltos o exentos dentro de una estancia).
   - **Construida**: la útil más lo que ocupan los muros, los de fuera hasta su cara exterior y cada tabique una sola vez.
   - Las estancias de uso **Exterior** (terrazas, balcones) no cuentan en ninguna de las dos y se muestran aparte. Para dividir una estancia sin muro (salón y cocina abiertos), dibuja un muro de tipo **Separación**.
8. En **Superficies** tienes la útil, la construida y lo que ocupan los muros, el reparto por uso y **Comparar versiones** (m² útiles por uso, construida y metros de muro derribado y nuevo).
9. Con **Obras** (O) se ve qué muro se derriba (amarillo) y cuál es nuevo (rojo) respecto a una versión, por ejemplo la del estado actual.
10. Con **3D** (arriba, o las teclas 2 y 3) ves el plano en tres dimensiones, como en el artefacto: arrastra para girar, rueda para acercar y botón derecho para desplazar. Puedes ver el borrador o cualquier versión, bajar los muros a 120 cm (**Muros bajos**), ver las obras, pasar a la vista **Cenital** y **Guardar imagen** en PNG. Un clic en un suelo selecciona la estancia.
    - Con **Acabados**, los muebles se ven con sus materiales (madera, tela, lacados, piedra, acero, cromo, cerámica y cristal; los metales y los espejos reflejan) y con su detalle: patas, cojines redondeados, colchón con nórdico y almohadas, puertas y cajones con sus holguras y tiradores, zócalos y encimeras, horno y placa, grifos, libros en las estanterías, botes en la despensa y brasas con llamas en las chimeneas. Sin **Acabados**, la maqueta blanca del artefacto, con las mismas piezas y su contorno.
    - **Visita** (junto a General y Cenital) hace una visita virtual: la cámara, a la altura de los ojos, entra por la puerta de entrada (la marcada como «Puerta de entrada a la vivienda» o, si no hay, una puerta que dé afuera) y va de estancia en estancia por las puertas, los pasos y las separaciones, con techo y los muros enteros. En cada una se para cerca de la puerta, en el sitio y mirando hacia donde más se ve de ella (sin ponerse encima de un mueble ni de cara a un armario o a la hoja de una puerta), y gira a un lado y al otro. La barra de abajo dice en qué estancia está; tiene una marca por estancia para saltar a ella, anterior y siguiente (← →), pausa (espacio), velocidad y **Salir** (Esc). **Grabar vídeo** la graba entera desde la entrada, con el nombre de cada estancia, y la descarga en MP4 (o WebM, según el navegador). Si alguna estancia no tiene puerta dibujada, la barra lo dice. **Pasear desde aquí** deja la visita y sigue en el paseo libre desde donde iba.
    - **Paseo** es un paseo libre en primera persona, a la altura de los ojos y con techo. Empieza en la estancia seleccionada o, si no hay, donde se para la visita al entrar.
      - Se anda con W A S D o las flechas (← → giran; con Mayús, más rápido) y se mira arrastrando. En una pantalla táctil, con el mando de abajo a la izquierda y arrastrando el dedo.
      - Un doble clic (o doble toque) en el suelo lleva allí; en un mueble o una pared, hasta él.
      - Los muros solo se cruzan por sus puertas, pasos y balconeras (las separaciones no paran), y no se atraviesan las hojas abiertas ni los muebles de suelo (sí las alfombras).
      - La barra dice en qué estancia estás y tiene **Ir a** para saltar a otra; arriba a la derecha, un plano pequeño marca dónde estás y hacia dónde miras, y un clic en él lleva a ese sitio. **Salir** (Esc), General o Cenital vuelven a la vista de fuera.
11. Con **Mueble** (M) se abre el catálogo (salón, comedor, dormitorio, cocina, baño, trabajo, plantas, decoración, espejos, iluminación y piezas a medida). Elige uno y haz clic en el plano: se pega a la pared más cercana con la trasera contra ella, se encaja en las esquinas y se pone al lado de los muebles que ya están en esa pared (Mayús, sin imán). Arrástralo para moverlo, gíralo con el círculo de delante o con G, y cambia ancho, fondo, alto y altura desde el suelo en **Selección**. Los muebles colgados (de 100 cm para arriba) van en discontinuo y sin relleno, sin tapar lo de debajo. Lo más bajo se dibuja debajo: el asiento de una silla metida bajo la mesa queda tapado por el tablero (un clic en esa parte sigue eligiendo la silla, para poder sacarla aunque esté metida del todo). Los muebles de esquina (bajo y alto de cocina, y la estantería de despensa en L) se reflejan solos según el rincón en que caigan; **Reflejar** los cambia a mano. En Cocina también hay despensa (columna, extraíble y estanterías); en Baño, lavabo de doble seno; y en Salón, chimeneas: de obra, empotrada de cristal, estufa de leña, suspendida central y dos de doble cara. Las de doble cara se centran en el muro o en la separación entre salón y cocina (no se apoyan en una cara), se ven por los dos lados, en 3D abren su hueco en el muro y no salen en los avisos de muebles dentro de un muro. **Guardar en mis muebles** guarda un mueble con tus medidas para usarlo en cualquier proyecto.
    - **Complementos**, en color en 3D. **Plantas**: monstera, olivo, cactus, sansevieria, kentia, bambú en jardinera, jardinera con flores, planta colgante y maceta pequeña. **Decoración**: cuadros de varios tamaños (pequeño, mediano abstracto, grande de paisaje, tríptico, composición de cinco marcos y lámina botánica), relojes de pared (pequeño y grande) y de pie, estante con libros, pila de libros, jarrón con ramas, frutero, acuario, puf, alfombra redonda, cortinas, perchero y globo terráqueo. **Espejos**, cuadrados, redondos y de otros formatos. Para el recibidor: redondo con marco de latón, sol con rayos de latón, de arco, de ventana con seis cuarterones, cuadrado grande con marco de madera, ovalado clásico con marco dorado, composición de tres redondos, de cuerpo entero y de pie. Para el baño (salen también en **Baño**): con luz (rectangular o redondo, con la tira de luz encendida), cuadrado con marco negro, ovalado, cápsula, dos redondos para el lavabo de doble seno (uno encima de cada seno), armario con puertas de espejo y con aplique de luz. **Iluminación**: lámparas de pie, de arco, de mesa y de techo, con la pantalla encendida.
    - Los de pared (cuadros, espejos, relojes, estante) se cuelgan a su altura y el imán los pega a la pared como a cualquier mueble. Con los muebles de esa pared que están a otra altura no se ponen al lado: se centran encima o se alinean con su borde (un cuadro sobre el sofá o la cama, un espejo sobre el lavabo, y también un mueble alto de cocina sobre los bajos).
    - Los pequeños (maceta pequeña, lámpara de mesa, libros, jarrón, frutero, acuario y globo) se posan encima del mueble sobre el que se sueltan o al que se arrastran: en el tablero de una mesa, en el colchón de una cama, en el asiento de un sofá o en la repisa de una chimenea de obra. No se posan encima de otros complementos.
12. **Acabados**: al seleccionar una estancia, en **Selección** eliges el suelo (tarima, laminado, vinílico, porcelánico, gres, microcemento, terrazo o moqueta, con su color), la pintura de las paredes y el alicatado (hasta 120 cm, 210 cm o hasta el techo). Debajo salen los m² de suelo, pintura y alicatado (sin puertas ni ventanas) y los metros de rodapié. En 3D se ven con la casilla **Acabados**.
13. Con **Instalación** (I) pones enchufes, tomas de cocina, interruptores, conmutadores, puntos de luz, apliques, tomas de TV y de datos, termostatos y tomas de agua fría, caliente y desagüe. Eliges el tipo y la altura arriba y haces clic: los de pared se pegan a la cara del muro más cercano, del lado del cursor, y miran a la estancia; los de techo y suelo van donde haces clic. Arrástralos para moverlos y cambia el tipo o la altura en **Selección**. En 3D se ven como placas en la pared.
14. **Presupuesto** (en la barra de herramientas, o en **Superficies**) abre las mediciones sacadas del plano, por capítulos: derribos y muros nuevos en m² respecto a una versión (la primera, o la que elijas), puertas por tipo y ventanas por medida, suelos por tipo, rodapié, alicatado, pintura de paredes y techos, y puntos de instalación. Pones el precio de cada partida (se guarda para todos los proyectos), corriges una medición si hace falta (**Medido** vuelve a la del plano), añades partidas a mano y el IVA. **Exportar CSV** lo abre en Excel.
15. **Avisos** (A) marca en el plano lo que suele dar problemas y lo lista; un clic en un aviso lo selecciona. Son comprobaciones orientativas, con valores que se cambian en **Ajustes** (la normativa de cada comunidad y ayuntamiento manda): puertas y pasillos estrechos, dormitorios, salones, cocinas y baños pequeños (se reconocen por el nombre o, sin él, por el uso), estancias vivideras sin ventana al exterior o con poca luz, y muebles que tapan el barrido de una puerta o se meten en un muro.
16. **Exportar** (Ctrl+P) prepara una hoja A4 o A3 a escala (1:50, 1:100… o la mayor que quepa) con cajetín: proyecto, plano o versión, fecha, escala, superficies y escala gráfica. Eliges qué se ve (cotas, estancias, muebles, instalaciones, obras). **Imprimir o guardar en PDF** abre el diálogo de impresión (para el PDF, «Guardar como PDF»; imprime al 100 % para que la escala sea exacta) y **Descargar PNG** la guarda como imagen.
17. El borrador se guarda solo. Cuando quieras conservar un estado, pulsa **Guardar versión** (Ctrl+S). Puedes abrir cualquier versión y seguir trabajando a partir de ella.

### Atajos

| Tecla | Acción |
|---|---|
| V · T · P · N · M · I · R · H | Seleccionar · Muro · Puerta · Ventana · Mueble · Instalación · Medir · Mano |
| A | Mostrar u ocultar los avisos (comprobaciones) |
| Ctrl+P | Exportar el plano (imprimir, PDF o PNG) |
| Espacio o rueda pulsada | Desplazar el plano |
| Rueda | Acercar o alejar |
| C | Mostrar u ocultar cotas |
| E | Mostrar u ocultar estancias |
| O | Ver las obras respecto a la primera versión |
| F | Encajar el plano en la pantalla (en 3D, vista general) |
| 2 · 3 | Vista 2D · vista 3D |
| Mayús | Al dibujar: sin imán. Al seleccionar: añadir a la selección |
| Ctrl+Z · Ctrl+Y | Deshacer · rehacer |
| Ctrl+S | Guardar versión |
| G · Mayús+G | Girar 90° el mueble seleccionado o el que se está colocando |
| Ctrl+D | Duplicar los muebles seleccionados |
| Supr | Borrar la selección (en una estancia, quitarle el nombre) |
| Esc | Cancelar lo que se está haciendo |
| Espacio · ← → · Esc | En la visita virtual: pausa, estancia anterior o siguiente, salir |
| W A S D o flechas · Mayús · Esc | En el paseo: andar (← → giran), más rápido, salir |

## Cómo se guardan los proyectos

Cada proyecto es una carpeta, y junto a ellas está el catálogo de muebles propios:

```
mis-muebles.json       los muebles guardados con «Guardar en mis muebles», para todos los proyectos
mis-precios.json       los precios del presupuesto, para todos los proyectos
Reforma Mayor, 1 2ºB/
  proyecto.json        datos del proyecto y posición y escala del plano de fondo
  borrador.json        el plano en el que estás trabajando, con los nombres de las estancias y los muebles (se guarda solo)
  plano.png            el plano importado (o .jpg, .webp…; de un PDF o un DXF, su dibujo en PNG)
  plano-trazos.json    las líneas del PDF o del DXF, en píxeles del plano, para detectar los muros con ellas
  presupuesto.json     mediciones corregidas, partidas a mano, IVA y versión de referencia de las obras
  versiones/
    v001.json          cada versión guardada, con su nombre, nota, fecha y el plano completo
```

Las medidas están en centímetros. Los JSON se pueden leer y copiar a mano. Las estancias no se guardan como polígonos: se calculan a partir de los muros, y en el plano solo se guarda una etiqueta por estancia (posición, nombre y uso). Cada mueble se guarda con su tipo del catálogo, posición del centro, giro, medidas y altura desde el suelo; su dibujo en 2D y sus piezas en 3D salen del catálogo. Los acabados van en la etiqueta de cada estancia y las instalaciones, con su tipo, posición, giro y altura. Los valores de los avisos se guardan en el navegador.

## Aplicación instalable y sin conexión

Desde Chrome o Edge, el icono de instalar de la barra de direcciones (o el menú → **Instalar Reformas**) la deja como una aplicación más, con su ventana e icono. La primera visita guarda la aplicación en el navegador y después funciona sin conexión (los proyectos ya están en tu equipo). Cuando se publica una versión nueva, sale un aviso **Actualizar**: la aplicación guarda lo pendiente y se recarga.

## Desarrollo

Requisitos: Node 24.

```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # pruebas del modelo (Vitest)
npm run build      # compilación en dist/
npm run e2e        # prueba de extremo a extremo con Edge (necesita npm run build antes)
npm run icons      # vuelve a generar los iconos PNG desde public/icon.svg y public/icon-maskable.svg
```

La compilación genera también `dist/sw.js` (el service worker, con la lista de ficheros para usarla sin conexión) con el plugin de `scripts/serviceWorker.mjs`.

`npm run e2e -- ruta/al/plano.png` hace la prueba importando ese plano; deja capturas en `e2e/out/`. Con `E2E_CHANNEL=chrome` usa Chrome en lugar de Edge.

### Estructura

| Carpeta | Contenido |
|---|---|
| `src/model` | Modelo del plano y operaciones puras: muros, nudos, huecos, partir, unir, mover, escalar; estancias (`rooms.ts`), obras entre dos planos (`diff.ts`), muebles con su imán (`furniture.ts`), acabados con sus medidas (`finishes.ts`), instalaciones (`fixtures.ts`), mediciones y presupuesto (`budget.ts`), comprobaciones (`checks.ts`), recorrido de la visita virtual (`tour.ts`) y choques del paseo libre (`walk.ts`) |
| `src/storage` | Guardado: carpeta del disco o IndexedDB, proyectos, borrador y versiones |
| `src/state` | Estado del editor (Zustand): deshacer y rehacer, selección, vista, guardado automático |
| `src/editor` | Lienzo SVG, imán, capas de dibujo, paneles, presupuesto, avisos y hoja para imprimir (`exportSheet.tsx`) |
| `src/three` | Vista 3D: del plano a piezas (`model3d.ts`, sin Three.js), escena con Three.js, visor, visita virtual y grabación en vídeo, y paseo libre con su plano pequeño (`minimap.ts`) |
| `src/furniture` | Catálogo de muebles: medidas, símbolo en planta y piezas en 3D de cada uno (`catalog.ts`), las piezas con detalle con que se componen (frentes y tiradores, módulos de cocina, asientos, camas, sanitarios, fuego: `build.ts`), los complementos (`decor.ts`) y las primitivas y acabados con que se dibujan (`parts.ts`) |
| `src/import` | Importación del plano: imagen, PDF con pdf.js (y sus líneas, `pdfVector.ts`) y DXF (`dxf.ts`) |
| `src/import/detect` | Detección sin IA de muros, puertas y ventanas: en la imagen (`raster.ts`), en las líneas (`vector.ts`), montaje de muros y huecos (`assemble.ts`) y paso al plano (`apply.ts`) |
| `src/ui` | Pantallas de proyectos y de elección de guardado, diálogos |
| `tests` | Pruebas unitarias del modelo |
| `e2e` | Prueba de extremo a extremo con Playwright y el navegador instalado |
| `scripts` | Service worker (plantilla y plugin de Vite), iconos |

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub y sube el código a la rama `main`.
2. En el repositorio: **Settings → Pages → Source: GitHub Actions**.
3. Cada `push` a `main` ejecuta `.github/workflows/pages.yml`, que pasa las pruebas, compila y publica. La web queda en `https://<usuario>.github.io/<repositorio>/`.

La web es pública, pero tus proyectos no: se quedan en tu equipo.

## Plan por fases

- [x] **Fase 0 · Base**: proyecto Vite + TypeScript + React, estilo del artefacto, publicación en Pages.
- [x] **Fase 1 · Proyectos, escala y editor 2D**: proyectos en carpeta o navegador, plano de fondo (imagen o PDF), escala, muros, puertas y ventanas, deshacer, cotas, versiones.
- [x] **Fase 2 · Estancias, superficies y obras**: estancias detectadas solas, nombre y uso, m², vista de obras (derribo y nuevo) comparando versiones, tabla de superficies.
- [x] **Fase 3 · Vista 3D** con Three.js, como el artefacto.
- [x] **Fase 4 · Catálogo de muebles** en 2D y 3D: unos 40 muebles por estancia, imán a paredes, esquinas y muebles vecinos, giro, medidas, muebles propios.
- [x] **Fase 5 · Importación automática**: DXF con su escala y capas, líneas del PDF vectorial, detección de muros, puertas y ventanas en imágenes y líneas, y revisión antes de pasarlo al plano. Los DWG se guardan antes como DXF.
- [x] **Fase 6 · Extras**: acabados (suelo, pintura y alicatado, con medidas y en 3D), instalaciones, mediciones y presupuesto, comprobaciones orientativas, exportar a escala (impresión, PDF y PNG) y aplicación instalable sin conexión.

### Pendiente de la fase 1

- Exportar e importar un proyecto como fichero (para pasarlo entre el navegador y una carpeta).
- La carpeta de un proyecto no se renombra al cambiarle el nombre.
