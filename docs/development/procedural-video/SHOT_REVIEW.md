# Dirigir y revisar planos de anime

Prueba [Por los pelos](pelos.story.json). Dani llega tarde al último tren y tiene una explicación difícil de creer. El guion guarda los diseños de los dos hermanos, el momento de la sorpresa y la pausa antes del chiste. Puedes cambiar la cámara sin volver a grabar una frase.

## Ver y comparar en Video 2D

1. En **Anime dibujado → Del guion al anime**, pega el JSON del ejemplo o escribe un turno por línea con `A:` y `B:`. Pulsa **Ensayar sin generar medios** y después **Dirigir planos**.
2. Elige un plano. La ficha distingue la frase a la que corresponde la imagen de otras voces que se oyen durante el corte. Los botones **Inicio**, **Centro** y **Final** muestran el dibujo en los fotogramas indicados. El bucle del monitor es mudo.
3. Pulsa **Fijar esta versión como A**. Cambia el movimiento o el primer término. Arrastra la división para comparar las dos imágenes con el mismo reloj. **Recuperar la cámara y el decorado de A** restaura esas indicaciones en todo el ensayo. **Cerrar comparación** conserva la versión actual. La referencia A es temporal y se libera cuando cambia el montaje.
4. Usa **Comprobar ojos y boca**. Si aparece un intervalo, púlsalo para ver el primer fotograma afectado. Prueba otro movimiento o **Sin adornos**. **Volver a la cámara original** quita el bloque `director` entero.
5. Descarga el guion para seguir trabajando con las indicaciones. **Descargar ficha** guarda los resultados de la dirección, incluidos los intervalos y las correcciones geométricas. La prueba interactiva de opacidad se hace a petición. Para conservarla en un informe usa `--review` al exportar. **Aplicar montaje a la escena** sustituye el contenido de la escena abierta.

El director vuelve a calcular los márgenes de los ojos, la boca y las cabezas de espaldas en cada fotograma. Ajusta la cámara para todo el plano, da espacio a la mirada en los contraplanos y amplía los fondos cuando faltaría imagen. Una entrada desde fuera de cuadro puede cruzar el borde. El motor procura mantener despejados los rasgos visibles durante la entrada.

La prueba adicional pinta los adornos y los hombros sobre un lienzo transparente a resolución reducida. Avisa si su opacidad media supera el 20 % del rectángulo de un ojo o de la boca. No aplica esa regla a sombras, clima, otras figuras de la escena ni imágenes ya pintadas en el fondo. En una vista del cielo que abarca varias frases, la dirección automática despeja el primer término. Una cámara fija puede enlazar con el siguiente movimiento sin saltar de escala.

Un aviso es una invitación a mirar. El programa desconoce si buscabas una ocultación deliberada.

## Dirigir desde otro equipo

Para llevar el ensayo a otro equipo, crea un reproductor con las opciones de dirección activas. Con el [entorno de Video 2D](ANIME_DIRECTOR.md#desde-terminal), ejecuta desde la raíz del proyecto.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/pelos.story.json \
  --edit-camera --out prueba
```

Copia solo `prueba/render/player.html` para ensayar en el navegador. El archivo incluye el dibujo, las imágenes y la pista de audio si las hay. Se puede abrir sin conexión. Comparte únicamente actuaciones y textos que quieras entregar a quien reciba el reproductor. El ejemplo de arriba es un ensayo mudo.

1. Selecciona un plano y pulsa **Repetir plano**. La cámara y el dibujo usan el reloj del audio cuando hay una grabación. El contador visible empieza en 1. Para buscar un fotograma numerado desde 0 en el informe, súmale 1.
2. Cambia la cámara y pulsa **Ver original**. La comparación conserva el instante de reproducción. **Deshacer plano** recupera su indicación inicial. El ajuste **Auto** permite que el nuevo ritmo decida el movimiento. Las indicaciones manuales se mantienen al cambiar el ritmo.
3. El ritmo y el primer término corresponden a todo el corto. La dirección vuelve a calcular las trayectorias, los márgenes y la continuidad. Puede dejar libre el primer término para proteger una cara o el cielo. Para medir también la opacidad de los adornos, usa la comprobación de Studio o el informe de exportación.
4. **Descargar camera.json** guarda solo las indicaciones y la huella del montaje. **Abrir notas** recupera el archivo. Al cerrar el reproductor se pierden los ajustes que no hayas descargado. Puedes intercambiar este mismo archivo con **Abrir camera.json** y **Descargar camera.json** en Studio, dentro de **Dirigir planos**.

Para reproducir el ensayo anterior con esas notas, guarda el archivo descargado como `camera.json` y ejecuta el siguiente comando.

```sh
app/env/bin/python scripts/direct_anime.py prueba/recorded.json \
  --media-dir prueba/media --camera-file camera.json --edit-camera --out ensayo-editado
```

Para cambiar la dirección de un corto que ya tiene MP4, conserva la carpeta de producción completa. En este ejemplo `episodio` contiene ese montaje y las notas se descargaron de su reproductor.

```sh
app/env/bin/python scripts/direct_anime.py --recut episodio --camera-file camera.json \
  --out otra-camara --edit-camera --mp4 --quality final --review
```

`--edit-camera` implica `--html` y activa la dirección. El reproductor habitual de `--html` sigue siendo de consulta. `--camera-file` sustituye todas las indicaciones y requiere el mismo montaje. No lo combines con otra indicación de cámara ni con generación de medios. Si has cambiado las voces o el texto, vuelve a ensayar y descarga las indicaciones del nuevo montaje. El archivo `director.json` contiene la ficha de revisión completa y tiene un formato distinto.

### Conservar la cámara al doblar un ensayo

Si apruebas los movimientos del ensayo antes de grabar las voces, guarda `camera.json` desde ese reproductor. Con Qwen3-TTS y el reconocedor ya instalados, ejecuta lo siguiente desde la raíz del proyecto. Ajusta las dos rutas de modelos si los has separado.

```sh
app/env/bin/python scripts/direct_anime.py prueba/recorded.json \
  --media-dir prueba/media --rehearsal-camera camera.json \
  --voices cpu --voice-dir app/ckpts --check-voices app/ckpts --strict-voices --retakes 2 \
  --edit-camera --mp4 --quality final --review --out doblado
```

El `recorded.json` del ensayo contiene el guion y las indicaciones que se usaron para dibujar. En un ensayo sin voces la lista de tomas está vacía. La orden comprueba primero la huella de ese montaje. Si el guion cambió o las notas pertenecen a otro episodio, se detiene antes de sintetizar. Las ilustraciones que ya existen se conservan. Puedes usar `--voices cached --reuse CARPETA` en lugar de la línea que empieza por `--voices cpu` para recuperar solo tomas verificadas.

Con las voces listas se vuelven a calcular las bocas, las pausas y los cortes. Cada plano debe conservar su posición en la secuencia, réplica principal, actores, lugar y ángulo. El archivo `doblado/camera-transfer.json` muestra las dos huellas, la duración de cada montaje en fotogramas y el cambio de inicio de los planos dirigidos. Por ejemplo, si el personaje tarda más en contestar, el acercamiento arranca al comenzar su plano nuevo.

Si cambia la puesta en escena, el comando conserva `doblado/recorded.json` y `doblado/media/` para que puedas revisar las tomas sin repetirlas. Ensaya otra vez con `--media-dir doblado/media` y `--edit-camera`. En el nuevo reproductor guarda unas notas nuevas. Las notas del ensayo siguen vinculadas a la versión que aprobaste.

## Cambiar una decisión por terminal

Usa el entorno y las [dependencias de Video 2D](ANIME_DIRECTOR.md#desde-terminal). Cada salida debe tener un nombre nuevo. El primer ejemplo ensaya con dibujo y subtítulos, sin cargar modelos.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/pelos.story.json \
  --director calm --on-words "Sardina" hold --sheet --html --out ensayo
```

Abre `ensayo/render/player.html`. `--on-words` encuentra **una frase** y dirige su plano completo. No calcula el instante de una sílaba. Si las palabras se repiten en varios turnos, usa `--motion 8 hold`. Se puede dar una indicación por plano. Una indicación manual nueva sustituye la que estuviera guardada para esa misma frase.

| Opción | Qué elige |
| --- | --- |
| `--director auto` | Dirección según el gesto, la escucha y el encuadre. `calm` reduce la amplitud, `dramatic` la acentúa y `still` fija la cámara salvo indicaciones concretas. |
| `--scenery auto` | Campanilla en la azotea, glicinia en el andén, asideros en el tren y juncos junto al agua. Elige `chime`, `wisteria`, `straps`, `reeds` o `none` para decidirlo tú. |
| `--motion N MOVIMIENTO` | `hold` mantiene la cámara, `push` se acerca, `pull` se aleja y `left` o `right` viajan en horizontal. Un plano de detalle conserva su propia lente y solo admite `hold`. |
| `--camera-at MARCA` | Pide al modelo una indicación para esa réplica. Repite la opción para escoger más. Se resuelve al terminar el guion. Admite el número de la frase, `first`, `reveal` o `last`. |
| `--camera-brief TEXTO` | El modelo de texto local propone hasta cinco indicaciones sobre las frases disponibles. El programa respeta las ya asignadas y rechaza índices, movimientos o campos ajenos al contrato. |

Con `--motion` también puedes usar `first` para la primera réplica, `last` para la última y `reveal` para la marcada por `story.moment.line`. Las marcas se refieren al diálogo aunque haya planos mudos antes y después. Para `--camera-at` hace falta `--camera-brief`. Elige hasta cinco frases distintas, sin indicaciones de cámara ya fijadas y con plano editable. Si además activas `--focus-review`, el modelo solo considera las seleccionadas con un aviso y puede dejar el montaje tal como está. Prueba [la continuación del faro](ANIME_DIRECTOR.md#conservar-el-remate-de-un-capítulo).

Para producir un MP4, puedes aprovechar voces e ilustraciones anteriores. Si usas un `recorded.json`, señala la carpeta de los archivos con `--media-dir` cuando estén en otra ruta. Con el guion de ejemplo, esta orden graba voces en CPU si ya tienes los [pesos de Qwen3-TTS](ANIME_DIRECTOR.md) y añade música original.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/pelos.story.json \
  --voices cpu --voice-dir app/ckpts --score rail \
  --mp4 --quality final --html --review --out episodio
```

## Iluminar a los personajes con la escena

En [Luz del faro](faro.story.json), Vera y Leo vuelven a casa por el muelle. Cuando Leo dice «Espera. Mira hacia allí», el brazo empieza a moverse tras la pausa. El plano de las luciérnagas se queda quieto. Al despedirse, la cámara se acerca.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/faro.story.json \
  --edit-camera --sheet --out faro
```

Abre `faro/render/player.html` y mira los planos 6 a 9. Para comparar, cambia `"reflectedLight": true` a `false` en una copia del guion y repite la orden con otra salida. En Video 2D activa **Reflejar la luz en los personajes** al escribir el diálogo por líneas. Si pegas JSON, la opción va en la raíz del guion. En MCP y en el Wizard usa `input.reflectedLight`.

El motor calcula la luz de las luciérnagas (`fireflies`), la estela del cometa (`comet`), la aurora (`aurora`) o la señal del faro (`signal`) con la posición de cada efecto en ese fotograma. Solo cambia el dibujo de los personajes. Las imágenes de fondo que ya traen luces pintadas no producen ese reflejo. Los proyectos anteriores siguen con la opción desactivada.

Para conservar las voces de una producción y añadir el reflejo, usa `recorded.json` con `--reflected-light` y la misma partitura. El cambio modifica el dibujo y requiere un nuevo ensayo. `--recut` y `--camera-file` conservan el dibujo original.

```sh
app/env/bin/python scripts/direct_anime.py episodio/recorded.json \
  --reflected-light --score glass --edit-camera --out con-luz
```

El guion del faro ya trae dos movimientos elegidos. Para pedirle a un modelo que haga su propia propuesta, quita `director.overrides` de una copia y añade `--llm URL --model MODELO --camera-limit 2` y esta indicación a la primera orden.

```sh
--camera-brief "En la exclamación «¡Son luciérnagas!» mantén la cámara quieta (hold). Al decir «Ya estamos en casa, abuela» acércate (push). Solo esas dos frases."
```

Con Qwen3 de 4B, las citas y los nombres de movimiento ayudaron a elegir las frases 5 y 8. En pruebas con indicaciones más abiertas el modelo eligió otras frases. Comprueba `camera/decisions.json`. Si quieres fijar la cámara exactamente, usa `--on-words "luciérnagas" hold --on-words "Ya estamos en casa" push`.

## Dirigir el gesto desde la voz

Prueba la cuarta frase de [Por los pelos](pelos.story.json). Dani dice «No es un perro. Mira arriba». Si señala antes de la pausa, adelanta la sorpresa. En Video 2D selecciona su plano, pulsa **Esperar a la pausa** y comprueba el dibujo del inicio del gesto. Pulsa de nuevo para volver a la interpretación anterior. La aplicación conserva los archivos de voz y el encuadre elegido. Si existen indicaciones por número de plano, comprueba los cortes antes de vincularlas al nuevo ensayo.

Puedes dar la misma indicación sin modelo. Si ya tienes la salida `episodio` del ejemplo anterior, usa las grabaciones. Para ensayar en silencio, cambia el argumento por la ruta del guion y omite `--media-dir`.

```sh
app/env/bin/python scripts/direct_anime.py episodio/recorded.json --media-dir episodio/media \
  --after-pause "Mira arriba" --score rail --edit-camera --out prueba-gesto
```

`--after-pause` busca la frase completa a partir de palabras que solo aparezcan en un turno. Se puede repetir. En JSON equivale a añadir `"afterPause":true` a la réplica. El gesto puede ser el que ya tenga la frase o el que elijas con `gesture`. Para probarlo en el reproductor, pulsa **Gesto tras la pausa** o **Gesto estimado** en el plano correspondiente.

| `gestureCue.source` | Cómo se decide el instante |
| --- | --- |
| `voice` | Con una toma, se busca la pausa interna más larga entre signos de habla de la boca. Se piden al menos 200 ms de pausa, 240 ms antes y 460 ms después, sin contar el silencio exterior. |
| `estimate` | Sin toma, se estima el punto de reanudación a partir de la puntuación que separa dos partes de la frase. Al grabar se comprueba de nuevo. |
| `noPause` | La toma o el texto no dan una señal clara. Se respeta el gesto habitual. No se inventa un instante. |

En `director.shots`, `gestureCue.frame` cuenta desde el inicio del episodio y empieza en 0. Marca el comienzo del movimiento de la mano. Los ojos se anticipan cuatro fotogramas y quien escucha empieza a reaccionar cuatro después si está presente. El brazo tarda varios dibujos en llegar a su pose final. El método reconoce silencios. No identifica qué palabra exacta está sonando.

### Encargarle la actuación al modelo

Con el [servidor local y su identificador](ANIME_DIRECTOR.md#pedir-diálogo-a-un-modelo-pequeño) puedes describir el cambio sin indicar el número de la frase ni escribir sus palabras. Para que decida también la pose, elimina el campo `gesture` de la cuarta frase en una copia de `recorded.json` y usa esa copia como entrada.

```sh
app/env/bin/python scripts/direct_anime.py episodio/recorded.json --media-dir episodio/media \
  --llm "$BASE" --model "$MODELO" --acting-brief 'Dani debe corregir el malentendido del perro. Que espere a terminar la primera parte de la frase antes de señalar al cielo. Da una sola indicación, sin cambiar las palabras.' \
  --edit-camera --score rail --out actuacion
```

Pide un cambio por vez, en hasta 800 caracteres. Si empiezas por el nombre del personaje tal como figura en el reparto, solo se podrán modificar sus intervenciones. Para dejar abierta la elección, empieza describiendo la acción. El modelo recibe los nombres, las frases, la intención, el plano, las marcas fijas y el tipo de pausa disponible. Solo puede indicar un gesto, una mirada y si espera en una única réplica. Si ninguna encaja, puede dejar la lista vacía. Las marcas explícitas del guion tienen prioridad. El motor calcula el instante y comprueba que las peticiones de voz e imagen sigan intactas. Revisa la decisión en `acting/decisions.json` y la actuación en `render/player.html`. Si falla la validación dos veces, quedan las tomas y el guion en `recorded.json` para repetir sin grabar.

Se puede pedir `--camera-brief` en la misma orden. La cámara recibe la nueva actuación. Para cambiar el gesto usa un guion sin `director.revision` ni indicaciones por número de plano. Reserva `--recut` y `--camera-file` para volver a montar una interpretación ya aprobada. Las indicaciones por línea pueden mantenerse.

## Dar una segunda pasada con el MP4 anterior

`--recut` lee una producción de `direct_anime.py` con `recorded.json`, `production.json`, `clip.maestro-scene.json`, el MP4 y los medios. Admite los archivos de render en `render/` o junto al guion. Vuelve a medir la película. Comprueba el reloj, las frases, las pistas, los cortes y, si ya había director, la revisión del montaje. Copia las grabaciones, la música y las ilustraciones. El proyecto original permanece intacto. Usa una carpeta de salida externa.

```sh
app/env/bin/python scripts/direct_anime.py --recut episodio \
  --on-words "Sardina" push --scenery none --mp4 --review --out sin-glicinia
```

Para involucrar a Qwen o DeepSeek, indica el nombre real del modelo servido en tu equipo. Con `--focus-review` solo se envían las frases editables de planos con alguna señal de revisión. Si no queda ninguna, se omite la llamada. Esta selección limita las propuestas del modelo. El resto de los planos sigue la configuración del director. Cuando abres una producción antigua sin `director`, este calcula una dirección para todo el montaje.

```sh
app/env/bin/python scripts/direct_anime.py --recut episodio \
  --llm http://127.0.0.1:8080/v1 --model NOMBRE_LOCAL \
  --camera-brief "Revisa los cortes dudosos. Deja respirar las pausas. Si hay una revelación, usa pull para abrir el encuadre. Explica cada cambio en español." \
  --focus-review --mp4 --quality final --review --out segunda-lectura
```

El escritor de cámara recibe las réplicas de los planos seleccionados, el papel A o B y, cuando proceda, el efecto que se presenta, la marca de última frase y las medidas resumidas del montaje. Se añade el nombre del personaje si ya aparece en tu indicación. Las palabras de los personajes se tratan como diálogo. El proceso de cámara no envía fotografías, vídeos, nombres de archivo ni comandos de generación al escritor. El pensamiento de algunos modelos puede agotar el límite de respuesta. Prueba `--thinking off` si tu servidor admite ese ajuste.

* `director.json` contiene la ficha de planos. `recorded.json` conserva las notas aplicadas y los nombres de los medios.
* Con `--camera-limit 2` puedes aceptar como máximo dos indicaciones del modelo en esa pasada. El límite va de 1 a 5 y requiere `--camera-brief`. Si el modelo propone más, recibe un intento de corrección. Ninguna propuesta parcial se aplica si vuelve a exceder el límite. Las notas manuales quedan fuera de ese cómputo.
* `camera/decisions.json` guarda las propuestas aceptadas y sus motivos. `camera/writer.json` recoge los intentos y el uso de tokens que informa el servidor cuando hay llamadas.
* `before-review.json` contiene las observaciones del MP4 anterior. `camera-comparison.json` pone las medidas anteriores al lado de las nuevas, que quedan vacías si no se ha pedido `--review`.
* `review/index.html` muestra inicio, centro y final de cada plano del MP4. `review/report.json` conserva el informe para el agente. `entry` en la comparación puede ser `opening`, `exact`, `near` a un fotograma, `unconfirmed` o `continuous` cuando el director ha enlazado dos frases sobre la misma vista. `continuous` describe una decisión de la cámara. `detection.localPeaks` recoge saltos aislados de luminancia como pista adicional independiente del detector principal. Un corte sutil puede pasar inadvertido. La detección visual no mueve los cortes de la cámara.

Para cambiar el texto, las voces, la música o las pinturas, usa el guion como entrada de una producción nueva. Si una revisión deja de coincidir al cambiar de entorno, comprueba los medios y el alineador de fonemas. No copies una huella antigua sobre el montaje nuevo.

## Revisar un vídeo local sin dirigirlo

```sh
app/env/bin/python scripts/review_video.py episodio --out ficha --language es --check-faces
app/env/bin/python scripts/review_video.py pelicula.mp4 --out estimacion --language es
```

Usa un archivo MP4, MOV, M4V, WebM o MKV de hasta 15 minutos, 36 000 fotogramas y 16 megapíxeles por imagen. FFmpeg y ffprobe son necesarios. La selección automática usa Recast cuando las dependencias de análisis de la aplicación están disponibles y conserva también la medición de FFmpeg. Puedes elegir `--detector ffmpeg` o `--detector recast`. `--no-strips` evita los JPEG y permite revisar más de 180 planos. `--include-text` incorpora el diálogo existente al informe. Por defecto se omite.

Con un vídeo suelto, los cortes son estimados. Se señalan cambios visuales, posibles destellos e imágenes casi uniformes o inmóviles. No se adivinan las identidades, el diálogo ni los movimientos de cámara. `--check-faces` requiere una producción con la ficha del director, las dependencias de `ui` y Chromium. Esta parte mide el dibujo de las capas originales. El detector de cortes inspecciona el MP4.

Para automatizar la preparación de la escena, sigue la [guía de MCP](../../agents/VIDEO2D_MCP_GUIDE.md#dirigir-un-anime-a-partir-de-unas-frases). El análisis de un archivo de vídeo local y `--recut` son funciones de terminal.
