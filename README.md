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
11. Con **Mueble** (M) se abre el catálogo (salón, comedor, dormitorio, cocina, baño, trabajo y piezas a medida). Elige uno y haz clic en el plano: se pega a la pared más cercana con la trasera contra ella, se encaja en las esquinas y se pone al lado de los muebles que ya están en esa pared (Mayús, sin imán). Arrástralo para moverlo, gíralo con el círculo de delante o con G, y cambia ancho, fondo, alto y altura desde el suelo en **Selección**. Los muebles colgados (de 100 cm para arriba) van en discontinuo. **Guardar en mis muebles** guarda un mueble con tus medidas para usarlo en cualquier proyecto.
12. El borrador se guarda solo. Cuando quieras conservar un estado, pulsa **Guardar versión** (Ctrl+S). Puedes abrir cualquier versión y seguir trabajando a partir de ella.

### Atajos

| Tecla | Acción |
|---|---|
| V · T · P · N · M · R · H | Seleccionar · Muro · Puerta · Ventana · Mueble · Medir · Mano |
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

## Cómo se guardan los proyectos

Cada proyecto es una carpeta, y junto a ellas está el catálogo de muebles propios:

```
mis-muebles.json       los muebles guardados con «Guardar en mis muebles», para todos los proyectos
Reforma Mayor, 1 2ºB/
  proyecto.json        datos del proyecto y posición y escala del plano de fondo
  borrador.json        el plano en el que estás trabajando, con los nombres de las estancias y los muebles (se guarda solo)
  plano.png            el plano importado (o .jpg, .webp…; de un PDF o un DXF, su dibujo en PNG)
  plano-trazos.json    las líneas del PDF o del DXF, en píxeles del plano, para detectar los muros con ellas
  versiones/
    v001.json          cada versión guardada, con su nombre, nota, fecha y el plano completo
```

Las medidas están en centímetros. Los JSON se pueden leer y copiar a mano. Las estancias no se guardan como polígonos: se calculan a partir de los muros, y en el plano solo se guarda una etiqueta por estancia (posición, nombre y uso). Cada mueble se guarda con su tipo del catálogo, posición del centro, giro, medidas y altura desde el suelo; su dibujo en 2D y sus piezas en 3D salen del catálogo.

## Desarrollo

Requisitos: Node 24.

```bash
npm install
npm run dev        # servidor de desarrollo
npm test           # pruebas del modelo (Vitest)
npm run build      # compilación en dist/
npm run e2e        # prueba de extremo a extremo con Edge (necesita npm run build antes)
```

`npm run e2e -- ruta/al/plano.png` hace la prueba importando ese plano; deja capturas en `e2e/out/`. Con `E2E_CHANNEL=chrome` usa Chrome en lugar de Edge.

### Estructura

| Carpeta | Contenido |
|---|---|
| `src/model` | Modelo del plano y operaciones puras: muros, nudos, huecos, partir, unir, mover, escalar; estancias (`rooms.ts`), obras entre dos planos (`diff.ts`) y muebles con su imán (`furniture.ts`) |
| `src/storage` | Guardado: carpeta del disco o IndexedDB, proyectos, borrador y versiones |
| `src/state` | Estado del editor (Zustand): deshacer y rehacer, selección, vista, guardado automático |
| `src/editor` | Lienzo SVG, imán, capas de dibujo, paneles |
| `src/three` | Vista 3D: del plano a piezas (`model3d.ts`, sin Three.js), escena con Three.js y visor |
| `src/furniture` | Catálogo de muebles: medidas, símbolo en planta y piezas en 3D de cada uno |
| `src/import` | Importación del plano: imagen, PDF con pdf.js (y sus líneas, `pdfVector.ts`) y DXF (`dxf.ts`) |
| `src/import/detect` | Detección sin IA de muros, puertas y ventanas: en la imagen (`raster.ts`), en las líneas (`vector.ts`), montaje de muros y huecos (`assemble.ts`) y paso al plano (`apply.ts`) |
| `src/ui` | Pantallas de proyectos y de elección de guardado, diálogos |
| `tests` | Pruebas unitarias del modelo |
| `e2e` | Prueba de extremo a extremo con Playwright y el navegador instalado |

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
- [ ] **Fase 6 · Extras**: mediciones y presupuesto, comprobaciones, instalaciones, acabados, exportar, aplicación instalable.

### Pendiente de la fase 1

- Exportar e importar un proyecto como fichero (para pasarlo entre el navegador y una carpeta).
- La carpeta de un proyecto no se renombra al cambiarle el nombre.
