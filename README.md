# Reformas

Aplicación web personal para diseñar reformas de viviendas: se importa el plano, se calca en 2D, se reestructura (muros, puertas y ventanas), se ven las estancias con su superficie, se comparan versiones (obras y m²), se guardan versiones y se ve todo en 3D. Más adelante: mobiliario.

Es una web estática (se publica en GitHub Pages) y no usa servidor ni IA: todo se hace en el navegador y los proyectos se guardan en una carpeta de tu disco o en el propio navegador.

## Uso

1. Al abrirla por primera vez, elige dónde guardar los proyectos:
   - **En una carpeta de tu disco** (Chrome o Edge en un ordenador). Recomendado: si la carpeta está en OneDrive, tienes copia de seguridad y los proyectos en cualquier equipo.
   - **En este navegador** (cualquier navegador). Los proyectos se pierden si se borran los datos de navegación.
2. Crea un proyecto, por ejemplo «Reforma Mayor, 1 2ºB».
3. En **Fondo**, importa el plano (imagen o PDF) y **fija la escala**: haz clic en los dos extremos de una medida que conozcas y escribe cuánto mide.
4. Dibuja los muros con la herramienta **Muro** (clic en cada esquina; puedes escribir la longitud en cm y pulsar Intro) y coloca **puertas** y **ventanas** sobre los muros.
5. Edita: arrastra un muro para moverlo (los muros unidos se estiran), arrastra un nudo para moverlo o unirlo a otro, doble clic en un muro para partirlo, y cambia medidas en el panel **Selección**.
6. Las **estancias** aparecen solas cuando los muros cierran un recinto. Haz clic dentro de una para darle nombre y uso (los colores de zona del artefacto), o doble clic para escribir el nombre. Su superficie útil se mide por dentro de los muros. Para dividir una estancia sin muro (salón y cocina abiertos), dibuja un muro de tipo **Separación**.
7. En **Superficies** tienes el total útil, el reparto por uso y **Comparar versiones** (m² por uso y metros de muro derribado y nuevo).
8. Con **Obras** (O) se ve qué muro se derriba (amarillo) y cuál es nuevo (rojo) respecto a una versión, por ejemplo la del estado actual.
9. Con **3D** (arriba, o las teclas 2 y 3) ves el plano en tres dimensiones, como en el artefacto: arrastra para girar, rueda para acercar y botón derecho para desplazar. Puedes ver el borrador o cualquier versión, bajar los muros a 120 cm (**Muros bajos**), ver las obras, pasar a la vista **Cenital** y **Guardar imagen** en PNG. Un clic en un suelo selecciona la estancia.
10. El borrador se guarda solo. Cuando quieras conservar un estado, pulsa **Guardar versión** (Ctrl+S). Puedes abrir cualquier versión y seguir trabajando a partir de ella.

### Atajos

| Tecla | Acción |
|---|---|
| V · T · P · N · R · H | Seleccionar · Muro · Puerta · Ventana · Medir · Mano |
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
| Supr | Borrar la selección (en una estancia, quitarle el nombre) |
| Esc | Cancelar lo que se está haciendo |

## Cómo se guardan los proyectos

Cada proyecto es una carpeta:

```
Reforma Mayor, 1 2ºB/
  proyecto.json        datos del proyecto y posición y escala del plano de fondo
  borrador.json        el plano en el que estás trabajando, con los nombres de las estancias (se guarda solo)
  plano.png            el plano importado (o .jpg, .webp…)
  versiones/
    v001.json          cada versión guardada, con su nombre, nota, fecha y el plano completo
```

Las medidas están en centímetros. Los JSON se pueden leer y copiar a mano. Las estancias no se guardan como polígonos: se calculan a partir de los muros, y en el plano solo se guarda una etiqueta por estancia (posición, nombre y uso).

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
| `src/model` | Modelo del plano y operaciones puras: muros, nudos, huecos, partir, unir, mover, escalar; estancias (`rooms.ts`) y obras entre dos planos (`diff.ts`) |
| `src/storage` | Guardado: carpeta del disco o IndexedDB, proyectos, borrador y versiones |
| `src/state` | Estado del editor (Zustand): deshacer y rehacer, selección, vista, guardado automático |
| `src/editor` | Lienzo SVG, imán, capas de dibujo, paneles |
| `src/three` | Vista 3D: del plano a piezas (`model3d.ts`, sin Three.js), escena con Three.js y visor |
| `src/import` | Importación del plano (imagen, o PDF con pdf.js) |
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
- [ ] **Fase 4 · Catálogo de muebles** en 2D y 3D.
- [ ] **Fase 5 · Importación automática**: DXF/DWG, PDF vectorial y detección de muros, puertas y ventanas en imágenes.
- [ ] **Fase 6 · Extras**: mediciones y presupuesto, comprobaciones, instalaciones, acabados, exportar, aplicación instalable.

### Pendiente de la fase 1

- Exportar e importar un proyecto como fichero (para pasarlo entre el navegador y una carpeta).
- La carpeta de un proyecto no se renombra al cambiarle el nombre.
