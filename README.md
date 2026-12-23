# Reformas

Aplicación web personal para diseñar reformas de viviendas: se importa el plano, se calca en 2D (o se detectan solos sus muros, puertas y ventanas), se reestructura (muros, puertas y ventanas), se ven las estancias con su superficie, se comparan versiones (obras y m²), se amuebla con un catálogo de muebles, se guardan versiones y se ve todo en 3D.

Es una web estática (se publica en GitHub Pages) y no usa servidor ni IA: todo se hace en el navegador y los proyectos se guardan en una carpeta de tu disco o en el propio navegador.

## Uso

1. Al abrirla por primera vez, elige dónde guardar los proyectos:
   - **En una carpeta de tu disco** (Chrome o Edge en un ordenador). Recomendado: si la carpeta está en OneDrive, tienes copia de seguridad y los proyectos en cualquier equipo.
   - **En este navegador** (cualquier navegador). Los proyectos se pierden si se borran los datos de navegación.
2. Crea un proyecto, por ejemplo «Reforma Mayor, 1 2ºB». Vacío, el plano ofrece las dos formas de empezar: **Importar plano** (para calcarlo) o **Dibujar muros** desde cero.
3. En **Fondo**, importa el plano (imagen, PDF o DXF) y **fija la escala**: haz clic en los dos extremos de una medida que conozcas y escribe cuánto mide. Un DXF ya trae la escala: al importarlo eliges las unidades (si el fichero no las dice, se deducen por el tamaño) y las capas que se ven y las que tienen muros; las de cotas, textos, muebles y tramas salen apagadas. Los DWG hay que guardarlos antes como DXF (desde el programa de CAD o con un conversor gratuito como ODA File Converter).
4. Con la escala fijada, **Detectar muros, puertas y ventanas** busca en el plano de fondo los muros (con su grosor: exterior desde 20 cm, tabique por debajo), las puertas (por el arco de la hoja), las ventanas (por las líneas de la carpintería) y los pasos. Si el plano es un PDF de CAD o un DXF, usa sus líneas, que son más precisas que la imagen. Lo encontrado se ve en azul sobre el fondo: un clic en un muro, una puerta o una ventana lo quita o lo vuelve a poner, y los ajustes (grosor mínimo y máximo, umbral de oscuro en imágenes) vuelven a buscar. **Pasar al plano** lo añade a lo dibujado o lo sustituye, en un solo paso que se deshace con Ctrl+Z. No usa IA: busca bandas oscuras de grosor de muro, pares de líneas paralelas y arcos. En un DXF, las capas de pilares (con «pilar», «column» o «soporte» en el nombre) no forman muros: cada contorno cerrado y pequeño (rectángulo o círculo) pasa al plano como pilar.
   - De una imagen solo salen muros horizontales y verticales; los inclinados se dibujan a mano.
   - En planos de líneas sin rellenar, una línea de mueble o de cota pegada a un muro puede salir como muro: se quita con un clic.
5. Dibuja o corrige los muros con la herramienta **Muro** (clic en cada esquina; puedes escribir la longitud en cm y pulsar Intro) y coloca **puertas** y **ventanas** sobre los muros. Puertas: abatible, **doble** (dos hojas abatibles que abren hacia el mismo lado), corredera, corredera empotrada y paso sin puerta. La doble sale **exterior** (acristalada, 215 cm de alto) si el muro da a la calle o a una terraza o balcón, y de **interior** (hojas de madera) en los demás; se cambia en **Selección**. Ventanas y balconeras: en **Selección**, la **apertura** (abatible, oscilobatiente o corredera), las **hojas** (de 1 a 4; la corredera, al menos 2; sin elegirlas, una si mide menos de 90 cm y dos si no) y la **persiana**. La persiana va montada en la ventana: el cajón arriba, dentro del hueco (le quita alto al cristal), y por fuera las guías y las lamas. Se pone **abierta**, **entreabierta** (a media altura) o **cerrada**, y de un color. Las hojas abren hacia dentro y la persiana queda por fuera; el interior se saca de las estancias y **Dar la vuelta** lo cambia. En el plano se dibujan el giro de cada hoja a trazos (la oscilobatiente, con una uve), los carriles de la corredera, los montantes y la persiana por fuera (entera si está cerrada, a trazos si está entreabierta, de puntos si está recogida). En 3D, el marco, las hojas con su vidrio y manilla, y la persiana a la altura elegida.
   - En **Selección**, cada puerta se pone **abierta** (de serie, como se dibuja: a 90° las abatibles y recogida la corredera), **entreabierta** o **cerrada**, en el plano y en 3D (el arco de apertura se sigue dibujando entero). En el paseo, una puerta cerrada no deja pasar.
   - Y su aspecto: **diseño** de la hoja (lisa, rayas verticales, rayas horizontales, clásica de plafones, vidriera, franja de cristal, granero con cruces en Z o industrial con cuadrícula de cristal), **color** (blanco, marfil, grises, negro, roble, nogal, verde salvia, azul noche o cualquier otro) y **manilla** (con roseta, con placa, pomo, tirador largo o uñero) con su acabado (acero inoxidable, negro mate, latón o cromo). Lo que no elijas en la puerta sale de **Superficies › General**. En 3D llevan tapajuntas del color de la puerta y la manilla en las dos caras; el color, con **Acabados**. Las correderas cambian las manillas y los pomos por un uñero, y la empotrada lleva siempre uñero. La doble exterior acristalada no toma lo de General.
6. Edita: arrastra un muro para moverlo (los muros unidos se estiran), arrastra un nudo para moverlo o unirlo a otro, doble clic en un muro para partirlo, y cambia medidas en el panel **Selección**.
   - **Bloquear** (en **Selección**, o Ctrl+Mayús+L) deja fijo un muro, tabique o separación, o una ventana: no se mueve al arrastrarlo (avisa), sus medidas no se cambian y Supr no lo borra. Sus nudos tampoco se mueven ni se borran, y una ventana bloqueada no deja mover su muro. Lleva un candado al pasar por encima o seleccionado. Con varios seleccionados, se bloquean o desbloquean todos a la vez.
   - **Girar la vista**: los botones de girar (abajo a la derecha del plano) giran el plano en pantalla 90° a la izquierda o a la derecha (también `<` y `>`), y Mayús + rueda lo gira poco a poco (5° por paso). El plano no cambia (no es una obra, no se deshace): solo se ve girado, y los textos, las cotas y los candados siguen derechos. Se sigue trabajando igual (clic, arrastre, recuadro de selección). Con la vista girada, junto a ellos sale una brújula con los grados, cuya flecha señala el «arriba» del plano; un clic la vuelve a poner derecha. Con un muro en diagonal seleccionado, **Alinear la vista** gira lo justo para verlo recto. El giro se guarda con el proyecto, la vista 3D (General y Cenital) se orienta igual y al exportar la hoja sale girada como en pantalla (se puede quitar).
   - Lo que acaba en un muro bloqueado se sigue moviendo: al arrastrar un tabique que llega a una fachada bloqueada, su punta se desliza por ella (el tabique conserva su dirección) y se para antes de una ventana o del final de la fachada. Si acaba en la punta de un muro bloqueado, no se arrastra, y su longitud cambia por el otro extremo. Partido, un muro bloqueado sigue bloqueado en sus dos mitades.
7. Las **estancias** aparecen solas cuando los muros cierran un recinto. Haz clic dentro de una para darle nombre y uso (los colores de zona del artefacto), o doble clic para escribir el nombre. Su superficie útil se mide por dentro de los muros. Arriba a la derecha del plano se ven las dos superficies de la vivienda (un clic abre **Superficies**):
   - **Útil**: lo de dentro de las estancias, descontando todos los muros, tabiques y pilares (también los muros sueltos o exentos dentro de una estancia, y lo que asoman los pilares, bajantes y patinillos de **Estructura**).
   - **Construida**: la útil más lo que ocupan los muros, los de fuera hasta su cara exterior y cada tabique una sola vez.
   - Las estancias de uso **Exterior** (terrazas, balcones) no cuentan en ninguna de las dos y se muestran aparte. Para dividir una estancia sin muro (salón y cocina abiertos), dibuja un muro de tipo **Separación**.
8. En **Superficies**, arriba, **General**: el suelo (con su color), el color del techo y el aspecto de las puertas (diseño, color y manilla) para toda la vivienda. Vale para todas las estancias, salvo las de uso **Exterior**, y para todas las puertas; en cada estancia (sus **Acabados**) y en cada puerta (en **Selección**) se puede cambiar, y lo no cambiado dice «Como en General». Debajo tienes la útil, la construida y lo que ocupan los muros, el reparto por uso y **Comparar versiones** (m² útiles por uso, construida y metros de muro derribado y nuevo).
9. Con **Obras** (O) se ve qué muro se derriba (amarillo) y cuál es nuevo (rojo) respecto a la **versión de referencia**: la que eliges en **Versiones** con **Comparar con** (si no eliges ninguna, la primera, que suele ser el estado actual). Sin versiones guardadas, **Obras** dice que hay que guardar una.
10. Con **3D** (arriba, o las teclas 2 y 3) ves el plano en tres dimensiones, como en el artefacto: arrastra para girar, rueda para acercar y botón derecho para desplazar. Puedes ver el borrador o cualquier versión, bajar los muros a 120 cm (**Muros bajos**), ver las obras, pasar a la vista **Cenital** y guardar lo que se ve en PNG con **Exportar ▾ › Imagen 3D** (desde el plano, abre la vista 3D y la guarda). Un clic en un suelo selecciona la estancia.
    - Con **Acabados**, los muebles se ven con sus materiales (madera, tela, lacados, piedra, acero, cromo, cerámica y cristal; los metales y los espejos reflejan) y con su detalle: patas, cojines redondeados, colchón con nórdico y almohadas, puertas y cajones con sus holguras y tiradores, zócalos y encimeras, horno y placa, grifos, libros en las estanterías, botes en la despensa, menaje en las estanterías de cocina y brasas con llamas en las chimeneas. Sin **Acabados**, la maqueta blanca del artefacto, con las mismas piezas y su contorno.
    - **Visita** (junto a General y Cenital) hace una visita virtual: la cámara, a la altura de los ojos, entra por la puerta de entrada (la marcada como «Puerta de entrada a la vivienda» o, si no hay, una puerta que dé afuera) y va de estancia en estancia por las puertas, los pasos y las separaciones, con techo y los muros enteros. En cada una se para cerca de la puerta, en el sitio y mirando hacia donde más se ve de ella (sin ponerse encima de un mueble ni de cara a un armario o a la hoja de una puerta), y gira a un lado y al otro. La barra de abajo dice en qué estancia está; tiene una marca por estancia para saltar a ella, anterior y siguiente (← →), pausa (espacio), velocidad y **Salir** (Esc). **Grabar vídeo** la graba entera desde la entrada, con el nombre de cada estancia, y la descarga en MP4 (o WebM, según el navegador). Si alguna estancia no tiene puerta dibujada, la barra lo dice. **Pasear desde aquí** deja la visita y sigue en el paseo libre desde donde iba.
    - **Paseo** es un paseo libre en primera persona, a la altura de los ojos y con techo. Empieza en la estancia seleccionada o, si no hay, donde se para la visita al entrar.
      - Se anda con W A S D o las flechas (← → giran; con Mayús, más rápido) y se mira arrastrando. Con Ctrl pulsada, ← → van de lado y ↑ ↓ suben o bajan la mirada sin moverse, como quien se queda quieto y mira al techo o al suelo. En una pantalla táctil, con el mando de abajo a la izquierda y arrastrando el dedo.
      - Un doble clic (o doble toque) en el suelo lleva allí; en un mueble o una pared, hasta él.
      - Los muros solo se cruzan por sus puertas, pasos y balconeras (las separaciones no paran), y no se atraviesan las hojas de las puertas (ni una puerta cerrada) ni los muebles de suelo (sí las alfombras).
      - La barra dice en qué estancia estás y tiene **Ir a** para saltar a otra; arriba a la derecha, un plano pequeño marca dónde estás y hacia dónde miras, y un clic en él lleva a ese sitio. **Salir** (Esc), General o Cenital vuelven a la vista de fuera.
11. Con **Mueble** (M) se abre el catálogo (salón, comedor, dormitorio, cocina, baño, trabajo, plantas, decoración, espejos, iluminación, habitantes y piezas a medida). Elige uno y haz clic en el plano: se pega a la pared más cercana con la trasera contra ella, se encaja en las esquinas y se pone al lado de los muebles que ya están en esa pared (Mayús, sin imán). Arrástralo para moverlo, gíralo con el círculo de delante o con G, y cambia ancho, fondo, alto y altura desde el suelo en **Selección**. Los muebles colgados (de 100 cm para arriba) van en discontinuo y sin relleno, sin tapar lo de debajo. Lo más bajo se dibuja debajo: el asiento de una silla metida bajo la mesa queda tapado por el tablero (un clic en esa parte sigue eligiendo la silla, para poder sacarla aunque esté metida del todo). Los muebles de esquina (bajo y alto de cocina, y la estantería de despensa en L) se reflejan solos según el rincón en que caigan; **Reflejar** los cambia a mano. En Cocina también hay despensa (columna, extraíble y estanterías) y **estanterías de cocina**, vacías o con menaje (platos de pie y apilados, cuencos, tazas, tarros de cristal con pasta, arroz o lentejas, ollas, tabla de cortar, vasos y hierbas aromáticas): una balda volada y una estantería de pared con costados de varilla negra, que se cuelgan a la altura de los muebles altos, y una de pie con postes de metal; en Baño, lavabo de doble seno y el plato de ducha con la **mampara** que elijas en **Selección** (fija de un panel, corredera de dos hojas, con puerta abatible, en esquina con frontal y lateral, cortina o sin mampara) y sus perfiles cromados, negro mate o dorados; en el plano, el cristal va relleno, lo que se corre o se abre va en discontinuo y la puerta abatible dibuja lo que barre; y en Salón, chimeneas: de obra, empotrada de cristal, estufa de leña, suspendida central y dos de doble cara. También en Salón (y en Dormitorio), la **televisión de pared**, sin mueble: se cuelga con el centro de la pantalla a 110 cm y en **Selección** se elige su tamaño en pulgadas (43″ a 85″; el centro se queda a la misma altura), y el panel dice las pulgadas si cambias las medidas a mano. Las de doble cara se centran en el muro o en la separación entre salón y cocina (no se apoyan en una cara), se ven por los dos lados, en 3D abren su hueco en el muro y no salen en los avisos de muebles dentro de un muro. **Guardar en mis muebles** guarda un mueble con tus medidas para usarlo en cualquier proyecto.
    - **Complementos**, en color en 3D. **Plantas**: monstera, olivo, cactus, sansevieria, kentia, bambú en jardinera, jardinera con flores, planta colgante y maceta pequeña. **Decoración**: cuadros de varios tamaños (pequeño, mediano abstracto, grande de paisaje, tríptico, composición de cinco marcos y lámina botánica), relojes de pared (pequeño y grande) y de pie, estante con libros, pila de libros, jarrón con ramas, frutero, acuario, puf, alfombra redonda, cortinas, perchero y globo terráqueo. **Espejos**, cuadrados, redondos y de otros formatos. Para el recibidor: redondo con marco de latón, sol con rayos de latón, de arco, de ventana con seis cuarterones, cuadrado grande con marco de madera, ovalado clásico con marco dorado, composición de tres redondos, de cuerpo entero y de pie. Para el baño (salen también en **Baño**): con luz (rectangular o redondo, con la tira de luz encendida), cuadrado con marco negro, ovalado, cápsula, dos redondos para el lavabo de doble seno (uno encima de cada seno), armario con puertas de espejo y con aplique de luz. **Iluminación**, con la luz encendida. De techo: **ojos de buey** empotrados (redondo de Ø 7 a Ø 20, cuadrado, orientable y cardán doble o triple), foco de superficie, plafón, lámparas colgantes (de campana, de globo de cristal, de ratán, triple en barra para la mesa o la isla y araña de brazos), carril de focos y ventilador con luz. De pared: aplique y aplique de brazo para leer junto a la cama. De pie (recta, de arco y de trípode) y de mesa (lámpara y flexo).
    - Lo del techo se pega al techo, o al falso techo de la estancia en que cae, y cuelga lo que diga **Cuelga** en **Selección** (la altura desde el suelo se calcula sola). No se pega a las paredes: se alinea con las luces que ya hay en el techo (Mayús, sin alinear). En los que tienen varios tamaños, **Tamaño** los cambia sin despegarlos del techo. En el plano llevan un círculo con un aspa y van en discontinuo.
    - Los de pared (cuadros, espejos, relojes, estante) se cuelgan a su altura y el imán los pega a la pared como a cualquier mueble. Con los muebles de esa pared que están a otra altura no se ponen al lado: se centran encima o se alinean con su borde (un cuadro sobre el sofá o la cama, un espejo sobre el lavabo, y también un mueble alto de cocina sobre los bajos).
    - Los pequeños (maceta pequeña, lámpara de mesa, libros, jarrón, frutero, acuario y globo) se posan encima del mueble sobre el que se sueltan o al que se arrastran: en el tablero de una mesa, en el colchón de una cama, en el asiento de un sofá o en la repisa de una chimenea de obra. No se posan encima de otros complementos.
    - **Habitantes**: personas (hombre, mujer, niño y niña) y mascotas (perro y gato), para ver la casa vivida y a escala. Salen de pie; en **Selección** se elige quién es, la postura (de pie, sentado o tumbado), el color del pelo y de la piel, la ropa (pijama, deportiva, casual o elegante) y el color de cada prenda (camiseta, jersey, chaqueta o vestido, y pantalón o mallas); en las mascotas, el pelaje.
      - Sentados, se ponen en la plaza más cercana del sofá, el sillón, la silla (también las de las mesas de comedor), la silla de oficina o el taburete, de cara al frente y con las rodillas en el borde del asiento (un niño en el sofá, más adelante y con los pies colgando). Tumbados, en la cama (en una almohada, con la cabeza levantada) o a lo largo del sofá o de la chaise longue. Si no hay dónde, en el suelo: sentados con las piernas estiradas o tumbados. Las mascotas se suben al sofá o a la cama donde se sueltan. Mayús, sin encajarlos.
      - En planta se ven desde arriba, de sus colores, encima de los muebles. No cuentan en los avisos de muebles (pueden estar en el paso de una puerta o sentados en un sofá), no tapan la vista en la visita virtual y en el paseo no se atraviesan.
    - **Grupos**: para tratar una composición (la cama con las mesillas y la alfombra, el comedor con sus sillas y quien está sentado, el baño…) como un conjunto. Selecciona los muebles (Mayús+clic o un recuadro) y pulsa **Agrupar** (Ctrl+G); **Desagrupar** (Ctrl+Mayús+G) los deja sueltos donde están.
      - Un clic en cualquiera de sus elementos (o un recuadro que coja alguno) selecciona el grupo entero, con un recuadro de trazos. Se arrastra entero, con imán a las paredes y a los muebles de al lado como un mueble (Mayús, sin imán); el círculo de delante lo gira alrededor de su centro de 15 en 15° (Mayús, de grado en grado) y G de 90 en 90°.
      - En **Selección**: nombre del grupo, **Giro** (el grupo toma el del mueble más grande al agruparlo), **Girar 90°**, **Reflejar** (de izquierda a derecha: el baño o la cama con su mesilla al otro lado), **Duplicar** (la copia es otro grupo), **Desagrupar**, **Eliminar el grupo** y la lista de sus elementos.
      - Doble clic o Ctrl+clic en un elemento (o un clic en la lista) lo selecciona solo, para moverlo o cambiarlo sin sacarlo del grupo; su panel dice de qué grupo es, con **Seleccionar el grupo** y **Sacar del grupo**. Agrupar varios grupos los junta en uno, y un grupo que se queda con un solo elemento deja de serlo.
12. **Acabados**: al seleccionar una estancia, en **Selección** eliges el suelo (tarima, laminado, vinílico, porcelánico, gres, microcemento, terrazo o moqueta, con su color), la pintura de las paredes, el alicatado (hasta 120 cm, 210 cm o hasta el techo), el **color del techo** (los de la pintura, gris antracita o madera; se ve desde dentro, en la visita y el paseo) y el **falso techo** con su altura libre (la etiqueta de la estancia la dice; las paredes se pintan y alicatan hasta él, y en la visita y el paseo el techo está a esa altura). Lo que no elijas sale de **General** (el suelo dice «Como en General» y el techo, «El de General»). Debajo salen los m² de suelo, pintura de paredes y de techo, alicatado y falso techo (sin puertas ni ventanas) y los metros de rodapié. En 3D se ven con la casilla **Acabados**.
13. Con **Instalación** (I) pones enchufes, tomas de cocina, interruptores, conmutadores, puntos de luz, apliques, tomas de TV y de datos, termostatos y tomas de agua fría, caliente y desagüe. Eliges el tipo y la altura arriba y haces clic: los de pared se pegan a la cara del muro más cercano, del lado del cursor, y miran a la estancia; los de techo y suelo van donde haces clic. Arrástralos para moverlos y cambia el tipo o la altura en **Selección**. En 3D se ven como placas en la pared.
14. Con **Estructura** (S) dibujas lo que no se toca en la reforma: **pilares** (cuadrados o redondos), **vigas y descuelgues** (ancho y canto), **bajantes** (de fecales o pluviales, vistas o forradas con placa de yeso) y **patinillos o shunts**. Eliges el tipo y sus medidas arriba y haces clic: el pilar se centra en el cruce de muros más cercano; si no, todo se arrima a la cara del muro y, junto a otro muro, se mete en el rincón (Mayús, sin imán; G gira). La viga va de un clic a otro. Arrástralos para moverlos y cambia medidas, giro o tipo en **Selección**.
    - En planta, los pilares en macizo (con un aspa clara, para verlos aunque estén metidos en un muro), los patinillos rayados con su aspa, las bajantes con su sigla (BF, BP) y las vigas a trazos, con su ancho y canto.
    - Pilares, bajantes y patinillos restan de la superficie útil lo que asoman en cada estancia; las vigas no (están en el techo).
    - En 3D, los pilares van de suelo a techo, las vigas cuelgan del techo su canto (se ven en la visita y el paseo) y no se atraviesan al pasear. Con **Obras**, un pilar quitado respecto a la versión sale como derribo.
    - **Bloquear** (en **Selección**, o Ctrl+Mayús+L) deja fijo un elemento: no se mueve al arrastrarlo, G no lo gira, sus medidas no se cambian y Supr no lo borra (avisa). Lleva un candado al pasar por encima o seleccionado. Una viga bloqueada deja coger los muebles que tiene debajo. Con varios seleccionados, se bloquean o desbloquean todos a la vez. La importación automática que sustituye el plano respeta los pilares bloqueados, y también los muros bloqueados (o con una ventana bloqueada) con sus huecos: lo detectado encima de ellos no se pone.
15. **Presupuesto** (en la barra de herramientas, o en **Superficies**) abre las mediciones sacadas del plano, por capítulos: derribos y muros nuevos en m² respecto a la versión de referencia (o sin ellos, con **Sin derribos ni muros nuevos**), puertas por tipo y ventanas por medida, apertura, hojas y persiana, suelos por tipo, rodapié, falso techo, forrado de bajantes, alicatado, pintura de paredes y techos, puntos de instalación, ojos de buey y montaje de lámparas de techo, focos y apliques. Pones el precio de cada partida (se guarda para todos los proyectos), corriges una medición si hace falta (**Medido** vuelve a la del plano), añades partidas a mano y el IVA. **Exportar CSV** (o **Exportar ▾ › Presupuesto**, sin abrirlo) lo abre en Excel.
16. **Avisos** (A) marca en el plano lo que suele dar problemas y lo lista; un clic en un aviso lo selecciona. Son orientativos, con valores que se cambian en **Ajustes** (la normativa de cada comunidad y ayuntamiento manda): puertas y pasillos estrechos, dormitorios, salones, cocinas y baños pequeños (se reconocen por el nombre o, sin él, por el uso), estancias vivideras sin ventana al exterior o con poca luz, muebles que tapan el barrido de una puerta o se meten en un muro, y la estructura: pilares, bajantes o patinillos en el paso de una puerta, vigas que bajan más que el dintel de una puerta o una ventana, muebles que se meten en un pilar o chocan con una viga (los altos y los colgados), y pilares, vigas, bajantes o patinillos de la versión de referencia que se quitan o se mueven.
17. **Exportar ▾** (arriba) reúne todo lo que sale de la aplicación: el **plano a escala**, la **imagen 3D**, el **presupuesto** en CSV y el **proyecto entero** en .zip. **Plano a escala** (Ctrl+P) prepara una hoja A4 o A3 a escala (1:50, 1:100… o la mayor que quepa) con cajetín: proyecto, plano o versión, fecha, escala, superficies y escala gráfica. Eliges qué se ve (cotas, estancias, muebles, instalaciones y obras, respecto a la versión de referencia) y, con la vista girada, si sale girado como en pantalla. **Imprimir o guardar en PDF** abre el diálogo de impresión (para el PDF, «Guardar como PDF»; imprime al 100 % para que la escala sea exacta) y **Descargar PNG** la guarda como imagen.
18. El borrador se guarda solo. Cuando quieras conservar un estado, pulsa **Guardar versión** (Ctrl+S). Puedes abrir cualquier versión y seguir trabajando a partir de ella.
    - Para no crear otra, **Guardar en la vN…** (en **Versiones**, o el enlace del diálogo de Ctrl+S) guarda los cambios del borrador en la versión de la que parte: sustituye su plano y conserva su número.
    - **Editar…** cambia el nombre y la nota de una versión y, si se marca **Guardar en ella el plano del borrador**, también su plano (si el borrador parte de otra, lo avisa).
    - **Comparar con** elige la **versión de referencia**, marcada en la lista: con ella se comparan las obras, el presupuesto, la hoja a escala, **Comparar versiones** y los avisos de estructura. Se puede cambiar también desde la leyenda de las obras, el presupuesto y **Comparar versiones**, y se guarda con el proyecto.
    - **Eliminar…** la borra del proyecto después de confirmarlo. El borrador no cambia; las versiones que partían de ella pasan a partir de la anterior y, si era la de referencia, pasa a serlo la primera que quede. Los números no se reutilizan salvo el de la última.

### Atajos

Están todos en la ventana **Atajos de teclado**, que se abre con la tecla «?» o con el botón «?» de arriba.

| Tecla | Acción |
|---|---|
| V · T · P · N · M · I · S · R · H | Seleccionar · Muro · Puerta · Ventana · Mueble · Instalación · Estructura · Medir · Mano |
| A | Mostrar u ocultar los avisos |
| Ctrl+P | Plano a escala (imprimir, PDF o PNG) |
| Espacio o rueda pulsada | Desplazar el plano |
| Rueda | Acercar o alejar |
| C | Mostrar u ocultar cotas |
| E | Mostrar u ocultar estancias |
| O | Ver las obras respecto a la versión de referencia |
| F | Encajar el plano en la pantalla (en 3D, vista general) |
| < · > | Girar la vista 90° a la izquierda · a la derecha (el plano no cambia) |
| Mayús + rueda | Girar la vista poco a poco |
| 2 · 3 | Vista 2D · vista 3D |
| Mayús | Al dibujar: sin imán. Al seleccionar: añadir a la selección |
| Ctrl+Z · Ctrl+Y | Deshacer · rehacer |
| Ctrl+S | Guardar versión |
| G · Mayús+G | Girar 90° el mueble (o el habitante), el grupo o el pilar seleccionado, o el que se está colocando |
| Ctrl+D | Duplicar los muebles seleccionados |
| Ctrl+G · Ctrl+Mayús+G | Agrupar los muebles seleccionados · desagrupar |
| Ctrl+Mayús+L | Bloquear o desbloquear lo seleccionado (estructura, muros y ventanas) |
| Doble clic o Ctrl+clic | Seleccionar un solo elemento de un grupo |
| Supr | Eliminar la selección (en una estancia, su nombre y uso) |
| Esc | Cancelar lo que se está haciendo |
| Espacio · ← → · Esc | En la visita virtual: pausa, estancia anterior o siguiente, salir |
| W A S D o flechas · Mayús · Esc | En el paseo: andar (← → giran), más rápido, salir |
| Ctrl + ← → · Ctrl + ↑ ↓ | En el paseo: ir de lado · mirar arriba o abajo, sin moverse |
| ? | Atajos de teclado |

### Exportar e importar proyectos

En la lista de proyectos, **Exportar** (en cada proyecto) descarga un `.zip` con el proyecto entero: datos, borrador, versiones, plano de fondo y presupuesto, y además tus muebles propios y tus precios. **Exportar todos** los mete todos en un solo `.zip`. **Importar…** lee uno o varios `.zip` exportados desde Reformas. Con un proyecto abierto, **Exportar ▾ › Proyecto entero (.zip)**.

- Sirve para guardar una copia o para llevar los proyectos a otro sitio: de «En este navegador» a una carpeta, a otro equipo o navegador, o de la versión local a la publicada en GitHub Pages (cada dirección web tiene su propio almacenamiento del navegador).
- Cada proyecto importado va a una carpeta nueva; si ya hay uno con ese nombre, la copia se llama igual con « (2)». Los muebles propios y los precios se añaden a los que ya hay, sin cambiar ninguno.
- El `.zip` es una carpeta de proyectos como la de guardar en el disco (se abre con el Explorador de Windows), e Importar también lee un `.zip` hecho a mano de una carpeta de proyecto.

## Cómo se guardan los proyectos

Cada proyecto es una carpeta, y junto a ellas está el catálogo de muebles propios:

```
mis-muebles.json       los muebles guardados con «Guardar en mis muebles», para todos los proyectos
mis-precios.json       los precios del presupuesto, para todos los proyectos
Reforma Mayor, 1 2ºB/
  proyecto.json        datos del proyecto, posición y escala del plano de fondo, giro de la vista 2D y versión de referencia
  borrador.json        el plano en el que estás trabajando, con los nombres de las estancias y los muebles (se guarda solo)
  plano.png            el plano importado (o .jpg, .webp…; de un PDF o un DXF, su dibujo en PNG)
  plano-trazos.json    las líneas del PDF o del DXF, en píxeles del plano, para detectar los muros con ellas
  presupuesto.json     mediciones corregidas, partidas a mano, IVA y si se miden los derribos y muros nuevos
  versiones/
    v001.json          cada versión guardada, con su nombre, nota, fecha y el plano completo
```

Las medidas están en centímetros. Los JSON se pueden leer y copiar a mano. Las estancias no se guardan como polígonos: se calculan a partir de los muros, y en el plano solo se guarda una etiqueta por estancia (posición, nombre y uso). Cada mueble se guarda con su tipo del catálogo, posición del centro, giro, medidas, altura desde el suelo y las opciones que se hayan cambiado (`options`: la mampara del plato de ducha y sus perfiles); su dibujo en 2D y sus piezas en 3D salen del catálogo. Los acabados (y el falso techo) van en la etiqueta de cada estancia y los generales, en `general` del plano (suelo, color del suelo, color del techo y `door`); cada puerta guarda su `look` (`style`, `color`, `handle`, `handleFinish`, solo lo que cambia) y su `position` si no está abierta; las instalaciones, con su tipo, posición, giro y altura, y la estructura, con su tipo, centro, giro y medidas (en las vigas, también el canto; en las bajantes, el uso y el lado de la caja si están forradas; y `locked` si está bloqueada; los muros y las ventanas también guardan `locked`). Los valores de los avisos se guardan en el navegador.

## Aplicación instalable y sin conexión

Desde Chrome o Edge, el icono de instalar de la barra de direcciones (o el menú → **Instalar Reformas**) la deja como una aplicación más, con su ventana e icono. La primera visita guarda la aplicación en el navegador y después funciona sin conexión (los proyectos ya están en tu equipo). Lo único que no se guarda de entrada es el lector de PDF (pesa 1,7 MB): se guarda la primera vez que importas un PDF y a partir de ahí también funciona sin conexión. Cuando se publica una versión nueva, sale un aviso **Actualizar**: la aplicación guarda lo pendiente y se recarga.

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
| `src/model` | Modelo del plano y operaciones puras: muros, nudos, huecos, partir, unir, mover, escalar; estancias (`rooms.ts`), obras entre dos planos (`diff.ts`), muebles con su imán (`furniture.ts`), grupos de muebles (`groups.ts`), aspecto de los habitantes (`figures.ts`), acabados con sus medidas (`finishes.ts`), aspecto y posición de las puertas (`doors.ts`), apertura, hojas y persiana de las ventanas (`windows.ts`), instalaciones (`fixtures.ts`), estructura (`structure.ts`), bloqueo de lo que no se debe mover (`locks.ts`), mediciones y presupuesto (`budget.ts`), comprobaciones (`checks.ts`), recorrido de la visita virtual (`tour.ts`) y choques del paseo libre (`walk.ts`) |
| `src/storage` | Guardado: carpeta del disco o IndexedDB, proyectos, borrador y versiones; exportar e importar en `.zip` (`transfer.ts`, con el ZIP propio de `zip.ts`, sin librerías) |
| `src/state` | Estado del editor (Zustand): deshacer y rehacer, selección, vista, guardado automático |
| `src/editor` | Lienzo SVG, imán, capas de dibujo (la estructura en `StructureLayer.tsx`), paneles, presupuesto, avisos y hoja para imprimir (`exportSheet.tsx`) |
| `src/three` | Vista 3D: del plano a piezas (`model3d.ts`, sin Three.js; las puertas con su diseño, tapajuntas y manillas en `doors3d.ts`; las ventanas con su marco, hojas y persiana en `windows3d.ts`), escena con Three.js, visor, visita virtual y grabación en vídeo, y paseo libre con su plano pequeño (`minimap.ts`) |
| `src/furniture` | Catálogo de muebles: medidas, símbolo en planta y piezas en 3D de cada uno (`catalog.ts`), las piezas con detalle con que se componen (frentes y tiradores, módulos de cocina, asientos, camas, sanitarios, fuego: `build.ts`), los complementos (`decor.ts`), los habitantes y dónde se sientan o se tumban (`figures.ts`) y las primitivas y acabados con que se dibujan (`parts.ts`) |
| `src/import` | Importación del plano: imagen, PDF con pdf.js (y sus líneas, `pdfVector.ts`) y DXF (`dxf.ts`) |
| `src/import/detect` | Detección sin IA de muros, puertas y ventanas: en la imagen (`raster.ts`), en las líneas (`vector.ts`), montaje de muros y huecos (`assemble.ts`), pilares de las capas de pilares de un DXF (`pillars.ts`) y paso al plano (`apply.ts`) |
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
- [x] **Después**: esquinas, despensa, chimeneas y lavabo doble; visita virtual, complementos y espejos; paseo libre en primera persona y muebles realistas; estructura (pilares, vigas, bajantes, patinillos y falso techo); habitantes (personas y mascotas); editar y borrar versiones; grupos de muebles; bloquear la estructura, los muros y las ventanas; televisión de pared; estanterías de cocina con y sin menaje; color del techo e iluminación (ojos de buey, focos y lámparas); mampara del plato de ducha; puertas abiertas, entreabiertas o cerradas, con diseño, color y manilla; acabados generales; girar la vista 2D; exportar e importar proyectos; ventanas abatibles, oscilobatientes o correderas, de 1 a 4 hojas, con o sin persiana.

### Pendiente de la fase 1

- Exportar e importar un proyecto como fichero (para pasarlo entre el navegador y una carpeta).
- La carpeta de un proyecto no se renombra al cambiarle el nombre.
