# Anime dibujado en Video 2D

Un proyecto puede contener solo instrucciones de dibujo, actuación y cámara. El editor y el exportador calculan los fotogramas a partir del mismo documento. Los diálogos son archivos de audio del workspace. Si no hay sonido, basta el JSON.

¿Tienes solo una idea o frases para doblar? La [guía del director de anime](ANIME_DIRECTOR.md) enseña a montar un corto en español con dos voces, cambios de lugar, objetos y efectos. Incluye dos ejemplos que se pueden ensayar sin modelos y las órdenes para dirigirlos con un LLM local, el Wizard o MCP.

## Dar profundidad al dibujo

En `scenes.cels.compose` puedes situar por delante del reparto `cel-chime` (campanilla y tira de papel), `cel-wisteria` (glicinia), `cel-reeds` (juncos) o `cel-straps` (asideros de tren). Conservan su anclaje y animan sus partes con el viento o el vaivén. Son capas que se dibujan en cada fotograma y pueden editarse por separado.

En `scenes.anime.direct`, `"director":{"scenery":"auto"}` elige según el lugar, la posición de las caras y la cámara. `"scenery":"none"` deja libre el primer término. La [guía de dirección y revisión](SHOT_REVIEW.md) explica el encuadre y la comprobación de visibilidad.

## Probarlo en el editor

1. Abre Video 2D y despliega **Anime dibujado** bajo el escenario. **Ensayar «Andén cero» · 8 s** abre una escena muda con dos personajes. Si ya hay contenido, el editor pide confirmar el reemplazo. Para conservar la escena usa **Añadir personaje, fondo o efecto**.
2. Elige un personaje. En el monitor, alterna **Ver plano** y **Detalle de cara** para ajustar una mirada o una sílaba sin cambiar la cámara del plano. Puedes avanzar de fotograma en fotograma o reproducir desde el cursor. En escenas con imágenes o vídeo usa el escenario principal para el plano completo. Mueve el cursor, escoge un gesto, una expresión y el punto al que mira. Prueba a mirar hacia un lado antes de levantar el brazo. Cada botón de tiempo vuelve a un gesto para corregirlo o borrarlo. Con 24 fps y **Fotogramas por pose** en 2 hay doce dibujos corporales por segundo. La boca y la cámara siguen los 24 fotogramas.
3. En **Pelo, vestuario y colores** guarda un diseño `.cel.json`. Selecciona otro actor y pulsa **Aplicar diseño**. Se conservan posición, orientación, ritmo, gestos y pistas. El archivo lleva los cinco colores, peinado, vestuario y gafas. Puedes copiar su objeto `cel` en la orden de composición.
4. Adjunta una toma de voz. En **Sincronización labial** selecciona la pista y pulsa **Analizar fonemas** o **Usar volumen**. La segunda opción estima la apertura por energía. El inspector sigue la frase del personaje seleccionado. Elige otra pista para fijarla mientras avanzas y pulsa **Seguir la voz en el cursor** para volver al modo automático. Para corregir una sílaba, busca su intervalo y cambia la boca en el cursor. Una pista genérica vinculada como diálogo pasa a ser voz en la mezcla.
5. En **Planificar cámara y cortes** elige el encuadre, el sujeto y **Fijar plano**. Repite en los puntos de corte. El plano de dos pide un segundo sujeto. Las miniaturas de escenas dibujadas permiten comprobar la composición. Pulsa **Crear cámara editable** antes de cerrar el panel. La toma anterior queda oculta. Al mover al actor después del cálculo, vuelve a crear la cámara para actualizar el seguimiento.
6. Guarda la escena. Para conservar el dibujo a doses, exporta a 24 fps con obturador a 0°. Los efectos de sonido bajan por defecto durante la voz. `audioMix.duckDb` en el documento permite elegir la reducción de los fondos entre 0 y 30 dB. Cero la desactiva.

### Montar un diálogo con pistas existentes

En **Audio** adjunta una grabación por frase. En **Anime dibujado → Montar un diálogo**, escoge dos diseños de la escena o el catálogo. Las flechas deciden el orden de las frases. Asigna un intérprete A o B a cada una. **En su sitio** mantiene el tiempo y tipo de una pista que no pertenece a la conversación. La música y los efectos mantienen sus tiempos y niveles.

El escenario **Vagón** coloca a la pareja en asientos enfrentados. Los planos compartidos la muestran de perfil y los planos individuales en tres cuartos. La ventanilla deja ver las capas que hay debajo. Prueba a cambiar la iluminación y a acercar la cámara al faro. Puedes mover los cortes y los gestos por separado después de aplicar el montaje.

**Ensayar con fonemas** mide los archivos y analiza las voces que aún no tienen marcas. **Ensayar por volumen** usa la apertura por energía para esas mismas voces. Ambos conservan las sílabas ya corregidas. Revisa las miniaturas y la duración antes de pulsar **Aplicar montaje a la escena**. Ese paso vuelve a dibujar el escenario, los dos personajes, sus gestos y la cámara. Cambia los tiempos de las voces elegidas. Puedes deshacerlo. Para conservar una puesta en escena que ya has dirigido, utiliza **Proponer cortes desde el diálogo** en el planificador de cámara.

## Desde terminal

Usa el entorno Python de HocusPocus con las dependencias de desarrollo y Node. El compilador usa `tsx` de `ui/node_modules`. Para las previsualizaciones y el MP4 necesitas la interfaz compilada, Chromium de Playwright y FFmpeg con ffprobe. El motor de dibujo funciona en CPU. Si la interfaz aún no está compilada, ejecuta `npm ci` y `npm run build` dentro de `ui`. Si falta Chromium, ejecuta `npx playwright install chromium` allí. En Windows usa `app\env\Scripts\python.exe` como intérprete.

Desde la raíz, prueba el [ejemplo completo de Noa y Teo](rooftop.direction.json). La carrera incluye fondo móvil, salto, aterrizaje, plano y contraplano, y un encuadre compartido. El [ensayo del tren](carriage.direction.json) incluye asientos, cambios de vista, un contraplano y el faro. Los dos funcionan sin audio.

```sh
app/env/bin/python scripts/compose_cels.py docs/development/procedural-video/rooftop.direction.json --out prueba-azotea --sheet --mp4 --quality final
app/env/bin/python scripts/compose_cels.py docs/development/procedural-video/carriage.direction.json --out prueba-vagon --sheet --mp4 --quality final
```

Elige una carpeta nueva. Esas órdenes producen `clip.maestro-scene.json`, `sheet.png` y `movie.mp4`. La hoja muestra el centro de cada plano hasta ocho planos. Para más cortes o un documento ya compilado toma ocho muestras repartidas. Con solo `--out` se compone el proyecto. El comando acepta un sobre completo como el del ejemplo, su objeto `input` o una escena guardada solo con capas `cel` y `camera`. Copia las pistas desde la carpeta del JSON o desde `--audio-dir`. La carpeta de salida contiene un proyecto que se puede trasladar a otro workspace con los WAV.

### Ver y compartir sin generar un vídeo

```sh
app/env/bin/python scripts/compose_cels.py docs/development/procedural-video/rooftop.direction.json --out mis-capitulos --html --episode docs/development/procedural-video/carriage.direction.json
```

Abre `mis-capitulos/player.html` en el navegador. El archivo funciona sin conexión. Elige un capítulo, salta a un plano o usa las flechas para comprobar un apoyo del pie. En **Explorar las capas y la actuación** desmarca **Cámara** y vuelve a activarla para estudiar el encuadre. El panel indica la vista, el gesto, la expresión y la boca de cada actor activo.

- Para empaquetar el HTML basta con Node, `npm ci` en `ui` y el entorno de Python. El archivo lleva el dibujante de HocusPocus, los datos de las escenas y, cuando hay sonido, la mezcla AAC. FFmpeg y ffprobe se usan para la mezcla. Los efectos de pantalla con síntesis de sonido también necesitan Chromium de Playwright durante el empaquetado. El receptor solo necesita un navegador que admita Canvas 2D y AAC si hay audio.
- Con `--episode capítulo.json` puedes añadir capítulos al reproductor. Repite la opción en orden. Cada uno busca sus pistas junto a su JSON, salvo que indiques una carpeta común con `--audio-dir`. La copia editable de la carpeta de salida, la hoja y el MP4 corresponden a la primera escena.
- Añade `--captions` para incluir el texto de las pistas de voz enlazadas como subtítulos opcionales. Se toma de `audioTracks[].prompt`, los tiempos se calculan con las marcas de boca. Revisa antes de compartir los nombres, textos y datos de las capas. Las pistas originales siguen en la carpeta editable. Solo necesitas compartir `player.html` para reproducir.
- La imagen se calcula en directo. En **Explorar las capas y la actuación** puedes elegir el límite del lado mayor de la imagen. Se inicia a 1280 px como máximo. Selecciona 1920 para ver un dibujo Full HD, o baja a 960 o 640 si se saltan fotogramas. El reproductor sigue el reloj del sonido y respeta el tamaño original de las escenas pequeñas.
- Las tipografías de HocusPocus usadas en títulos y letras viajan en el archivo. Las familias genéricas `sans` y `mono` dependen del equipo. Usa `--mp4 --quality final` para fijar resolución, tipografía y cada fotograma. El HTML incorpora código del programa e incluye su licencia en **Créditos y licencia del reproductor**.

### Una frase con voz propia

Para probar una frase propia, guarda el siguiente objeto como `dialogo.json`, junto a una grabación `luz.wav` del texto citado, de menos de cinco segundos. Sustituye archivo y texto por los tuyos. Ejecuta `app/env/bin/python scripts/compose_cels.py dialogo.json --out prueba-luz --sheet --mp4`.

```json
{
  "duration": 6,
  "layers": [
    {"preset":"cel-sky","cel":{"palette":"night"}},
    {"preset":"cel-harbor"},
    {"preset":"cel-station"},
    {"preset":"cel-pilot","id":"lia","cel":{"beats":[
      {"time":0,"action":"listen","lookX":0.8},
      {"time":1.1,"action":"point","lookY":-0.7,"expression":"surprised","transition":0.25},
      {"time":3.4,"action":"heart","expression":"happy"}
    ]}},
    {"preset":"cel-petals","cel":{"intensity":0.35}}
  ],
  "shots":[{"move":"wide","start":0},{"move":"push","target":"lia","start":1}],
  "lines":[{"actor":"lia","filename":"luz.wav","startTime":0.65,"text":"¿Ves esa luz? Ha vuelto.","language":"es"}]
}
```

## Con las voces basta para un primer montaje

En `direction:"dialogue"`, pon las grabaciones en el orden de la conversación. Puedes omitir tiempos, gestos y planos. Por ejemplo, guarda esto como `lectura.json` junto a los dos WAV y ejecuta `app/env/bin/python scripts/compose_cels.py lectura.json --out lectura --sheet --mp4`.

```json
{
  "direction": "dialogue",
  "overShoulder": true,
  "layers": [
    {"preset":"cel-sky","cel":{"palette":"night"}},
    {"preset":"cel-harbor","cel":{"palette":"night"}},
    {"preset":"cel-station","cel":{"palette":"night"}},
    {"preset":"cel-pilot","id":"lia"},
    {"preset":"cel-courier","id":"nico"}
  ],
  "lines": [
    {"actor":"nico","filename":"pregunta.wav","text":"¿Has visto la luz?","language":"es"},
    {"actor":"lia","filename":"respuesta.wav","text":"¡Es la señal de casa!","language":"es"}
  ]
}
```

El motor mide el audio, deja una pausa entre intervenciones y ajusta la duración a la última voz. Calcula la dirección de la mirada según la posición de cada actor. Usa la puntuación y la posición de las vocales para proponer gestos, reacciones y cortes. Son reglas de puesta en escena, sin análisis del significado dramático. Cuando alguien entra o sale durante un plano compartido, el montaje automático deja sitio con un plano general. Si quien escucha se marcha, el contraplano puede conservar la cara de quien habla sin dibujar el hombro del oyente. Revisa el resultado, sobre todo cuando dos voces se pisan o una habla fuera de campo.

- Un `startTime` explícito fija la entrada de esa frase. Con `cues` precalculados, el final de la última marca determina la duración si no añades `duration` a la línea. Incluye la pausa final si el audio es más largo. La duración total, si la indicas, debe cubrir todas las tomas.
- Especifica `cel.beats` en un personaje para conservar tu propia actuación, incluso una lista vacía. Una lista `shots` explícita sustituye el montaje automático.
- `overShoulder:true` añade el hombro de quien escucha en algunos contraplanos. En planos escritos a mano, indica `target` y `partner` en un `medium`, `close`, `push` o `pull`. El motor evita dibujar dos veces a un personaje que siga en cuadro. El hombro queda como dibujo independiente, sin voz, con visibilidad por fotogramas clave. Si cambias el diseño, la cámara o los tiempos, vuelve a compilar o corrige esa copia.
- En el editor, **Proponer cortes desde el diálogo** calcula un borrador de cámara a partir de las voces enlazadas. Las actuaciones ya editadas se conservan. **Crear cámara editable** aplica los cortes.
- En **Cierre de párpados**, 0 deja el parpadeo natural y 1 mantiene los ojos cerrados. Los valores intermedios permiten entrecerrarlos. En `cel.beats`, el valor se conserva hasta que lo cambies. Por ejemplo, `[{"time":1,"eyelids":1},{"time":3,"eyelids":0}]` cierra los ojos y vuelve a abrirlos con la transición de cada pose. En `scenes.anime.direct` basta con añadir `"eyelids":1` a la frase de quien habla. La apertura se calcula con el final de la toma.
- Cada gesto admite `view:"front"` (tres cuartos), `view:"profile"` (perfil con mandíbula articulada) o `view:"back"` (espaldas). La vista cambia en el instante marcado, incluso si la pose se sostiene varios fotogramas. La voz continúa. Puedes hacer que un personaje mire el mar de espaldas y cortar a su cara cuando responde.

## Ask the Wizard y MCP

Un encargo para el Wizard podría ser «Prepara un anime procedural de seis segundos en Video 2D, sin generar imágenes ni vídeo. Cielo al amanecer, azotea, Noa corre en el sitio con el fondo en movimiento durante dos segundos. Corta al detenerse. Acércate a su sonrisa y pon pétalos delante. Déjalo abierto para editar». Si hay voz, añade el nombre exacto de la pista del workspace, texto, personaje y segundo de entrada.

Para un diálogo deja los WAV en el workspace activo y usa sus nombres reales. Por ejemplo, «Monta un diálogo en Anime dibujado con Lía y Nico sentados en un vagón de noche. Primero Nico en pregunta.wav dice “¿Has visto la luz?”. Luego Lía en respuesta.wav dice “¡Es la señal de casa!”. Las dos frases están en español. Usa un plano de perfil para los dos, luego contraplanos con el hombro del oyente. Mide las voces y deja los cortes editables». Con `direction:"dialogue"` el motor mide las tomas y decide el ritmo.

El Wizard usa `prepare_programmatic_video` con `scene_command` y la operación `scenes.cels.compose`, ligada al workspace activo. Abre una toma editable. Guardar y exportar son decisiones aparte. Por MCP usa [la guía de Video 2D](../../agents/VIDEO2D_MCP_GUIDE.md). El comando de terminal consume el mismo formato y toma el audio de una carpeta local.

## Dirección para agentes

- `scenes.catalog` con `kind:"cels"` descubre el catálogo. `anime-sky` y `anime-august` son guiones para `scenes.anime.direct`. `cel-platform` es una escena de ensayo completa. La capa de suelo de estación se llama `cel-station`. Usa ids únicos al repetir un preset. El orden de `layers` va del fondo al primer término. `x` e `y` son porcentajes del cuadro. Ajusta la profundidad con `parallax`.
- `showFrom` y `hideAt` controlan la visibilidad. El intervalo empieza en `showFrom` y excluye `hideAt`. Los gestos se escriben en tiempo local de la capa, sin restar `showFrom`. Las capas ambientales inician su ciclo al aparecer salvo que declares `shift`.
- Los actores son `cel-pilot`, `cel-courier`, `cel-runner` y `cel-scholar`. Conserva los rasgos entre planos. Usa `facing` con `left` o `right`. `lookX` y `lookY` van de −1 a 1, con Y positivo hacia abajo. Cada gesto hereda lo que no cambia. `transition` mide segundos. `expression` acepta `neutral`, `happy`, `worried`, `angry`, `surprised` o `sleepy`.
- `action` admite `rest`, `nod`, `listen`, `heart`, `point`, `reach`, `wave`, `brace`, `walk`, `run` y `jump`. Caminar y correr desplazan el cuerpo hasta otro gesto. `inPlace:true` permite mover el fondo en su lugar. Reserva 1,32 s para un salto completo. La anticipación dura 0,25 s, el vuelo 0,75 s y la amortiguación 0,32 s. El motor dibuja la trayectoria. No dupliques el desplazamiento con otra animación.
- Para sentar a dos actores, usa `cel.seated:true` en ambos y orienta al de la izquierda hacia la derecha y viceversa. Si omites posición y escala, el editor los alinea con los asientos, incluso en vertical. Con esta opción descansan los pies y se suspende el desplazamiento del personaje. Para el exterior pon cielo y bahía detrás de `cel-carriage`. Entre ambos puedes añadir un `cel-lighthouse`, cuya luz se centra en el pivote de la capa. Su señal repite tres pulsos cortos y uno largo cada `period` segundos.
- Los fondos y efectos son `cel-sky`, `cel-harbor`, `cel-station`, `cel-roof`, `cel-terrace`, `cel-lighthouse`, `cel-pier`, `cel-carriage`, `cel-train`, `cel-radio`, `cel-comet`, `cel-aurora`, `cel-rain`, `cel-snow`, `cel-petals`, `cel-light`, `cel-signal`, `cel-fireflies`, `cel-whale`, `cel-shadow`, `cel-echo`, `cel-brush`, `cel-speed` y `cel-rays`. Las paletas son `dawn`, `dusk` y `night`. Usa `seed` entero para repetir una toma y `reducedMotion:true` para suprimir el movimiento continuo de esa capa. Los cortes de cámara se controlan por separado.
- `shots` empieza en 0. Deja al menos dos fotogramas por plano. `wide` cubre el cuadro. `medium`, `close`, `push`, `pull`, `pan`, `accent` y `follow` reciben `target`. `two` recibe además `partner`. Son ids de capas visibles. La cámara genera fotogramas clave normales con cortes en fotogramas completos.
- `lines` usa una grabación por frase. Sin `cues` el servidor necesita `workspace` y un archivo de hasta 90 s y 32 MB. `engine:"auto"` prefiere el alineador fonético instalado y, si falta, usa Rhubarb e informa de `phoneme_not_installed`. Si tampoco está disponible, utiliza el análisis por volumen del editor o proporciona intervalos. Para reutilizar `audio.mouth_cues` pasa `result.mouthCues` como `cues` y `result.recognizer` como `driver`. Se admiten intervalos con `value` de Rhubarb o `viseme` entre `rest M A E I O U F L`. Mide los intervalos desde el inicio del archivo. `startTime` desplaza la frase completa. Silenciar, retirar o sustituir el archivo desactiva esa boca hasta volver a vincularlo.

## Reutilizar el reparto entre capítulos

- Guarda una vez los diseños del reparto. Para el plano siguiente conserva los colores y el vestuario, elige la vista adecuada y cambia solo los gestos y la mirada. Puedes invertir la orientación horizontal del actor con `facing`.
- Agrupa las líneas consecutivas de un mismo lugar en una composición. Si cambias solo el plano usa `shots`. Para cambiar de decorado en mitad de la toma combina `hideAt` y `showFrom`. Si vuelves a la misma localización usa la misma paleta y semilla.
- Revisa primero una hoja de planos. Comprueba en el monitor el contacto de los pies, el instante de los cortes y las sílabas largas. Reserva el MP4 para el montaje que elijas. Entrega juntos el JSON, los audios y sus nombres originales.
- Una grabación corregida necesita marcas nuevas. Para congelar una interpretación guarda la escena completa, que incluye los intervalos de boca. Una orden de dirección sin `cues` vuelve a analizar las voces y puede variar si cambias de reconocedor.

### Guardar un gesto como recurso transparente

Selecciona el actor, coloca el cursor donde empieza el gesto y abre **Reutilizar el movimiento**. La tira enseña hasta cuatro momentos de la selección. **Guardar pose PNG** descarga un dibujo de 1344 × 1920 con fondo transparente.

Para llevar el movimiento a otra escena, elige entre 1 y 24 dibujos y pulsa **Secuencia para Video 2D · ZIP**. En automático se toma un dibujo por fotograma cuando hay marcas de boca. En los demás casos se respeta la exposición del actor. A 24 fps, 24 dibujos cada dos fotogramas cubren dos segundos. Si se alcanza el final del plano, la tira termina en el último fotograma exportable.

1. Descomprime el ZIP y copia los dos PNG al espacio de trabajo que figura en `README.txt`. Si cambias de espacio, actualiza el parámetro `workspace` en las dos referencias de la escena.
2. Abre el archivo `.maestro-scene.json` en Video 2D. La capa contiene una lámina transparente con celdas de 672 × 960 y una pose de referencia para editores antiguos. Recorre la línea de tiempo para comprobar las poses. Puedes mover la capa o cambiar la imagen de la lámina conservando la cuadrícula, la orientación y el ritmo.
3. Usa `.cel.json` para recuperar el diseño. Para otros motores, `atlas.json` indica la celda, el instante, la boca y la expresión de cada dibujo.

La tira aísla al personaje. Conserva la altura del salto y las formas de la boca. El desplazamiento horizontal, la cámara, la grabación, las otras capas y los textos permanecen en la escena original. Para cambiar el diálogo y volver a sincronizarlo, conserva también el proyecto editable.

## Qué se ha tomado de las referencias

| Referencia | Decisión en HocusPocus |
| --- | --- |
| [Qwen-SVG](https://qwen.ai/blog?id=qwen-svg) y [repositorio](https://github.com/QwenLM/Qwen-SVG) | Separar piezas, estilo y tiempo en una descripción editable. Solo se aceptan instrucciones JSON acotadas. El pintor usa sus propios trazos. |
| [GLSL Studies](https://github.com/gokayfem/glsl-studies) | Usar reloj absoluto, semilla y ciclos de luz, viento y partículas. El mismo cálculo sirve para reproducir, saltar a un fotograma y exportar en CPU. |
| [Control de cámara de Sirio Berati](https://github.com/sirioberati/ai-filmmaking-camera-control-seedance-2-5) | Ensayar el encuadre y los cortes sobre los actores antes de exportar. Los fotogramas clave de Video 2D guardan el resultado. |

El [artículo técnico de Qwen-SVG](https://arxiv.org/abs/2612.15631) describe el dibujo y su evolución temporal por separado. Aquí esa separación permite cambiar el vestuario sin alterar el ritmo de las frases, y mover el audio sin volver a dibujar el personaje. Las grabaciones siguen siendo pistas normales para poder mezclarlas o reemplazarlas.

El reloj de los ejemplos de GLSL inspira una regla para los efectos. Para cualquier semilla, un fotograma debe poder calcularse directamente, incluso al buscar hacia atrás. La posición de una casa en la ventanilla y el destello del faro se obtienen del tiempo de la escena. El motor de dibujo en CPU puede producir el mismo plano sin depender de un contexto WebGL.

En el método de Berati, una maqueta permite comprobar el movimiento antes de generar la película. En Video 2D la hoja de planos y el monitor usan los actores y los movimientos del proyecto final. El agente puede corregir directamente un encuadre que deja fuera a quien habla.

Los dibujos son originales de Canvas 2D. No se cargan pesos de Qwen, shaders de terceros, SVG ejecutable ni servicios Seedance. Hay tres vistas articuladas por personaje, con orientación hacia la izquierda o la derecha. Solo se ve la boca en tres cuartos y de perfil. Una órbita continua alrededor del cuerpo o una identidad a partir de una foto requieren más arte o un modelo 3D. Una cámara que sigue a un personaje más allá del fondo puede descubrir el borde. Planifica fondos que cubran el recorrido o usa `inPlace` y un decorado móvil. El ejemplo de las azoteas deja a propósito sus dos centros fuera del cuadro para abrir el hueco del salto.
