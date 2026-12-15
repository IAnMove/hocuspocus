# Del guion al anime con Video 2D

Puedes ensayar el corto entero antes de cargar un modelo. El guion contiene lo que se dice y, si quieres, instrucciones de actuación. HocusPocus dibuja a los actores, planifica los cortes y coloca la cámara. Cuando llegan las voces, recalcula las bocas, las pausas y los efectos sobre las grabaciones. No se genera vídeo con un modelo.

Hay dos guiones de partida. En **La primera de agosto** dos hermanos se encuentran en el andén, viajan en tren y llegan al mar. Son quince intervenciones en tres escenarios dibujados. En **El mar de arriba** dos amigos oyen una ballena en su radio. Puedes sustituir el mirador y el primer plano de la radio por dos pinturas. La sombra, la ballena y las ondas siguen siendo capas editables.

| Para empezar con… | Usa |
| --- | --- |
| Diálogo ya escrito | Video 2D, el Wizard, `scenes.anime.direct` o un archivo con `story` |
| Una idea en pocas palabras | El comando de terminal con `--idea` y un servidor de texto local |
| Una escaleta con giros y frases imprescindibles | Un archivo con `outline` y el mismo servidor |
| Dos lecturas de la cámara sobre las mismas voces | [Dirigir planos y comparar A y B](SHOT_REVIEW.md) |
| Volver a dirigir un episodio después de revisar el MP4 | [Segunda pasada con `--recut`](SHOT_REVIEW.md#dar-una-segunda-pasada-con-el-mp4-anterior) |
| Un guion técnico con cortes y tiempos exactos | [Composición de capas con scenes.cels.compose](DRAWN_ANIME.md) |

## En Video 2D

1. Despliega **Anime dibujado → Del guion al anime → Guiones de ejemplo**. Elige un guion o escribe algo así en el campo de diálogo.

   ```text
   A: ¿Has dejado la radio encendida?
   B: Le quité las pilas en agosto.
   A: Entonces, ¿quién nos está llamando?
   ```

2. Para texto sencillo, abre **Reparto, ambiente e ilustraciones**. Elige diseño y voz para cada papel, lugar, hora, clima y semilla. Deja en blanco las dos descripciones para trabajar solo con dibujos. Si pegas JSON, mandan los ajustes de ese guion y se utiliza el espacio de trabajo abierto.
3. Pulsa **Ensayar sin generar medios**. Revisa las miniaturas, los turnos y el plano final. En el ensayo mudo hay subtítulos y la boca se estima a partir de las palabras. Puedes descargar el guion para otra sesión.
4. Si necesitas medios, abre **Preparar con Qwen → Ver las solicitudes**. Marca voces, ilustraciones o ambas y pulsa **Generar la selección en Studio**. El servidor guardará los medios en tu espacio de trabajo. Cancelar detiene la espera y pide cancelar los trabajos propios en curso. Los archivos terminados se conservan.
5. Con las grabaciones listas, abre **Escuchar las tomas**. Elige una frase y pulsa **Comprobar el texto con Whisper**. Escucha los nombres y los silencios, incluso si hay pocas diferencias de palabras. **Grabar otra toma con Qwen** cambia solo la frase elegida y vuelve a calcular el montaje. Puedes **Recuperar la anterior**.
6. Aplica la propuesta cuando estés conforme. Sustituye la escena completa, incluidas las pistas y los textos. Puedes deshacerlo. Guarda la escena y exporta a 24 fps con obturador a 0° para conservar el dibujo a doses.

Para decidir plano por plano, pulsa **Dirigir planos** en el ensayo. Fija una versión A, cambia el movimiento de una frase y mueve el separador. **Comprobar ojos y boca** mide si un adorno o un hombro invade la cara. La [ficha de planos](SHOT_REVIEW.md) explica los controles y permite repetir la comparación desde terminal.

## Qué pedir al Wizard

> Prepara una escena de anime original con dos hermanos en el andén al amanecer. Ella trae una maleta vacía. Él ha guardado un billete durante un año. Seis frases coloquiales de menos de diez palabras en español. Que él tarde un poco en responder. Enseña el billete al final. Primero quiero ver un ensayo mudo en Video 2D.

> Revisa el guion sin abrir el editor. Usa `video2d_templates` con `scenes.anime.direct` y `director: {}`. Dime en qué plano empieza la respuesta del hermano y si su voz se adelanta al corte. Deja la cámara quieta para esa frase. Cuando te pida abrirlo, conserva las mismas frases y las notas de cámara.

Para recuperar el texto desde el editor, abre **Del guion al anime → Cargar el último guion del Wizard** en el mismo espacio de trabajo y la misma sesión. El Wizard prepara la escena mediante `prepare_programmatic_video` con una `scene_command`. La generación y el guardado son decisiones separadas.

## Desde terminal

Usa la raíz de HocusPocus y el Python de la aplicación. Los ejemplos de terminal usan Bash. En Windows sustituye `app/env/bin/python` por `app\env\Scripts\python.exe`. Para compilar las capas necesitas Node y las dependencias de desarrollo de `ui`. Si faltan, ejecuta `npm ci` allí. Para la hoja de planos y el vídeo, compila la interfaz con `npm run build` después de actualizar el motor e instala Chromium con `npx playwright install chromium` en esa misma carpeta. El audio y el MP4 requieren FFmpeg y ffprobe en el PATH.

### Probar sin modelos

```sh
app/env/bin/python scripts/direct_anime.py --example anime-sky --out prueba-cielo --sheet --html
app/env/bin/python scripts/direct_anime.py --example anime-august --out prueba-agosto --score august --html --mp4 --quality final
```

Abre `prueba-cielo/render/player.html`. Es un archivo autónomo con dibujo en vivo, pistas activables y controles de cámara. Cada ejecución pide un directorio de salida **nuevo**, incluso si la anterior falló. Cambia el valor de `--out` al repetir. Si solo quieres los documentos, omite `--sheet`, `--html` y `--mp4`.

### Ensayar una indicación de cámara

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/pelos.story.json \
  --director calm --on-words "Sardina" push --sheet --edit-camera --out por-los-pelos
```

Abre `por-los-pelos/render/player.html`, selecciona el plano de la última frase y cambia la cámara. Puedes [guardar esas notas y recuperarlas en Studio o por terminal](SHOT_REVIEW.md#dirigir-desde-otro-equipo).

[El guion](pelos.story.json) incluye una entrada en carrera, un plano de espaldas y una aparición en el cielo. Para pedir las indicaciones a un modelo pequeño usa [`--camera-brief` con el servidor local](SHOT_REVIEW.md#dar-una-segunda-pasada-con-el-mp4-anterior).

Para que Dani espere al segundo tramo de su frase antes de señalar, añade `--after-pause "Mira arriba"`. También puedes [pedir al modelo que elija el momento y el gesto](SHOT_REVIEW.md#encargarle-la-actuación-al-modelo) con `--acting-brief`. La toma de voz se conserva.

### Pedir diálogo a un modelo pequeño

El escritor acepta un servidor **local** con `chat/completions`. Arranca o selecciona en tu aplicación habitual un modelo con plantilla de chat. Indica el puerto y el identificador que publica el servidor. No necesitas usar el mismo equipo de cómputo para texto y para imagen. Termina primero el guion y deja la GPU disponible antes de solicitar pinturas.

```sh
BASE=http://127.0.0.1:8080/v1
curl -fsS "$BASE/models"
MODELO='sustituye-por-el-id-local'
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/billete.idea.json \
  --llm "$BASE" --model "$MODELO" --out billete-01 --html
```

Prueba también una idea breve con `--idea "Dos hermanas en un andén. La pequeña ha crecido. La mayor sigue teniendo once años. Ocho frases y un remate tierno."` en lugar de la ruta. El modelo escribe el diálogo y después propone fondo, detalle, emoción e inserto. Si escribes un turno por línea con `A:` o `B:` seguido de espacio, se verifica el orden de los personajes.

El cliente admite HTTP en `127.0.0.1`, `localhost` o `[::1]`, con base vacía o `/v1`. Rechaza redirecciones y no usa proxies. Si el servidor pide una clave, proporciónala mediante la variable de entorno `HOCUS_ANIME_LLM_KEY`. No la incluyas en el guion.

- Probamos [Qwen3-4B-Instruct-2507](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507) y [DeepSeek-R1-0528-Qwen3-8B](https://huggingface.co/deepseek-ai/DeepSeek-R1-0528-Qwen3-8B) cuantizados en CPU, con [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) y un contexto de 8192 tokens. Son ejemplos de escritor. Las voces y las pinturas usan otros modelos.
- Por defecto se solicita un objeto JSON. Si el servidor no acepta `response_format`, prueba `--response plain`. La salida tiene que seguir siendo JSON. Ante una respuesta mal formada hay un segundo intento con el error de formato.
- Con modelos de razonamiento, si se trunca la respuesta, reduce el presupuesto de razonamiento en el servidor o usa `--thinking off` si la plantilla admite `enable_thinking`. Con `auto` se respeta la plantilla. Cada respuesta tiene un límite de 4096 tokens.
- Para 4B, dale un lugar, una relación, un objeto concreto, qué sabe cada personaje y el giro final. Escucha si los dos dicen lo mismo, si se llaman por su propio nombre y si la imagen revela el final demasiado pronto.

### De un párrafo al corto

En [el cumpleaños de Lía](aurora.idea.json), el encargo incluye el desenlace sin dictar las réplicas. El modo `--storyboard` pide tres decisiones por separado. El modelo elige lugar, hora, entrada y sorpresa, después escribe la conversación y por último marca emociones, fondo y la frase en que se revela la sorpresa. Se comprueba cada respuesta antes de pasar a la siguiente. Empieza por dos personajes y un escenario. Si quieres que el orden sea obligatorio, escribe una intención por línea con `A:` o `B:` en el encargo.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/aurora.idea.json \
  --storyboard --llm "$BASE" --model "$MODELO" --out aurora-01 --sheet --html
```

Para producir el corto de una vez con las voces locales, añade a esa misma orden `--voices cpu --voice-dir app/ckpts --check-voices app/ckpts --retakes 2 --score glass --mp4 --quality final`. Sin pinturas, el fondo y la aurora se dibujan por código. Guarda `setting.json`, `dialogue.json`, `story.json` y `writer.json` para revisar qué decidió el escritor y cuánto consumió. Si ya te gusta la historia, parte de `aurora-01/story.json` en la próxima ejecución para mantenerla.

En Video 2D también puedes pegar las frases, elegir **Sorpresa visual** y señalar en qué frase se descubre. En el Wizard o por MCP añade `"moment":{"kind":"aurora","line":5}` dentro de `story`. Sirven también `comet`, `whale`, `signal`, `radio` y `fireflies`. El motor reserva uno de los ocho efectos, prepara la mirada y la pausa, muestra el suceso y vuelve a la reacción. Respeta las indicaciones explícitas y los límites entre lugares. Para la aurora elige `coast` y `light:"night"` para ver el reflejo en el mar.

Para separar la indicación del texto hablado, con `--storyboard` puedes empezar el turno con una acotación entre corchetes. Por ejemplo, `A: [con cariño] Pregunta si la abuela seguirá despierta.` La indicación llega solo al modelo que decide las emociones. Si quieres fijar una emoción concreta, usa su nombre en minúsculas, como en `B: [quiet] Le pide que mire hacia allí.` Se admiten `quiet`, `ask`, `wonder`, `fear`, `anger`, `joy`, `sad` y `resolve`. El resto de indicaciones son sugerencias para el modelo. Para fijar la postura o el texto exacto, usa los campos del guion.

Con turnos escritos como `A:` y `B:`, `--storyboard` comprueba si el diálogo generado recita una acotación de ese mismo turno. Por ejemplo, si el encargo incluye «Sonríe y saluda a la abuela» y esa oración se cuela completa en la grabación prevista, el modelo vuelve a escribir solo esa intervención antes de doblar. La corrección conserva las palabras de `--must-say`. Las llamadas figuran en `writer.json` como `voice-01`, `voice-02` y así sucesivamente.

Es una comprobación acotada a ciertas acciones en castellano e inglés copiadas literalmente en una oración de cuatro palabras o más. No detecta cualquier acotación ni juzga la calidad literaria. Revisa `dialogue.json` en el ensayo. Los guiones terminados que pases directamente no se reescriben.

Escribe `En orden A B A B B A, con humor y cariño.` en tu párrafo para fijar seis turnos, o empieza cada línea de la idea con `A:` o `B:`. En inglés también puedes usar `Turn order: B A A B.`. El orden explícito se verifica antes de doblar. Si el escritor devuelve los dos nombres del reparto como entradas extra al principio, se retiran solo si coinciden exactamente y quedan todos los turnos pedidos. Un orden incorrecto pasa por una corrección. Comprueba las palabras y la intención de cada frase en `dialogue.json` antes de producir una versión larga.

Con `--storyboard`, el taller guarda `draft.json` cuando ya ha comprobado el diálogo, los turnos y las palabras obligatorias. Si falla la dirección, puedes editar ese archivo o ensayar con `app/env/bin/python scripts/direct_anime.py aurora-01/draft.json --out ensayo-01 --html` sin volver a llamar al escritor. El borrador usa la dirección automática. En una continuación conserva el reparto, el último escenario y el título anterior como provisional. Si la dirección termina bien, usa `story.json` para conservar también sus indicaciones.

### Escribir otro capítulo con los mismos personajes

Con `--storyboard`, usa `--continue-from` seguido del `story.json` anterior y añade una idea nueva. Este ejemplo parte del ensayo del cumpleaños y sigue en el muelle.

```sh
app/env/bin/python scripts/direct_anime.py \
  --continue-from aurora-01/story.json --storyboard \
  --idea "En orden B A B A. Nico pregunta si guarda el recibo del regalo. Lía se ríe. Él pregunta qué ha dicho. Ella pide otro cumpleaños mañana." \
  --must-say 4 "mañana" --llm "$BASE" --model "$MODELO" \
  --out aurora-03 --sheet --html
```

El escritor recibe el encargo nuevo, los nombres, el tipo de escenario y hasta las tres últimas réplicas como contexto. Escribe el diálogo y después decide el título, las emociones y el momento visual. Para dirigirlo ve las frases aprobadas y el encargo nuevo. Describe qué está pasando en pantalla y en qué tono acaban hablando. HocusPocus conserva el diseño, la selección de voz, el idioma, la semilla, el formato, el espacio de trabajo y la última localización, incluidos el fondo, la iluminación y el tiempo. Entra directamente en el primer plano del nuevo guion. Los archivos, las grabaciones anteriores y las indicaciones del pintor se quedan fuera del mensaje al escritor.

Si guardaste las pinturas, añade `--reuse aurora-01 --art cached` para usarlas sin generar imágenes. La ruta de `--reuse` debe contener `media/` con las tomas y sus recibos. `--continue-from` recupera los ajustes del fondo, no sus archivos. Un fondo dibujado por código seguirá dibujado por código. No se repiten la entrada del personaje ni los efectos anteriores. Si quieres retomar un efecto en pleno movimiento, ajusta `elapsed` en el guion nuevo como se indica más abajo.

La entrada nueva admite el texto de `--idea` o un JSON con solo `idea`. Para cambiar de lugar o de reparto, parte de una nueva escaleta. Una continuación usa solo el último lugar del capítulo anterior. Si aparece una radio y el plano de detalle anterior describía una radio, se puede reutilizar esa pintura. En otro caso el motor dibuja la radio.

### Fijar lo que se ve

Con `--storyboard`, añade `--reveal 4 fireflies` para que las luciérnagas aparezcan al llegar a la cuarta frase. Funciona también con `--continue-from`. Se puede mostrar algo que los personajes nunca nombran. El escritor sigue a cargo del diálogo y la interpretación. Si quieres que lo nombren, añade `--must-say 4 "luciérnagas"`. La primera réplica es la 1.

Escoge un solo efecto entre `aurora`, `comet`, `whale`, `radio`, `fireflies` y `signal`. Si recuerdan algo de ayer que no debe verse, `--reveal 3 none` pide una reacción en la tercera frase y descarta el efecto. La indicación se conserva en `draft.json` y `story.json`. En una escaleta o en un guion para MCP, usa `"moment":{"kind":"fireflies","line":4}` en la historia, o `"shot":"reaction"` en una frase sin añadir un momento.

### Conservar el remate de un capítulo

En la continuación de [Luz del faro](faro.story.json), Vera y Leo ven una señal. El encargo de [El código de la abuela](codigo.idea.json) pide al modelo que escriba cinco réplicas y conserva la sexta palabra por palabra.

```text
A: [ask] Quiere saber si la abuela nos ha oído.
B: [quiet] Pide a su hermana que mire al faro.
A: [wonder] Se sorprende al ver que la luz parpadea.
B: [quiet] Reconoce el código secreto de la abuela.
A: [ask] Quiere saber qué dice el mensaje.
B: [resolve] «Abróchate la chaqueta.»
```

Con `--storyboard`, encierra **toda** una intervención después de `A:` o `B:` entre «…», “…” o comillas rectas dobles. Los corchetes opcionales van antes. El modelo recibe las intenciones y el texto literal por separado. La aplicación conserva lo que hay dentro de las comillas al preparar el diálogo, dirigirlo y solicitar la voz. Si todas las intervenciones son literales, omite la llamada de escritura del diálogo. Todavía puede pedir puesta en escena, emociones y cámara. Una cita suelta dentro de una indicación deja el resto de la frase al escritor. `--must-say` exige unas palabras dentro de la réplica y no puede contradecir un texto literal.

Con tu servidor local en marcha, ajusta su dirección e identificador y ensaya el capítulo.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/codigo.idea.json \
  --continue-from docs/development/procedural-video/faro.story.json --storyboard \
  --llm http://127.0.0.1:8080/v1 --model NOMBRE_LOCAL \
  --must-say 1 "nos" --must-say 4 "de la abuela" --reveal 3 signal \
  --reflected-light --director calm --camera-at reveal --camera-at last \
  --camera-brief "Deja quieta la imagen mientras parpadea el faro. Acércate a Leo al traducir el mensaje de la abuela." \
  --edit-camera --score glass --out codigo
```

Abre `codigo/render/player.html` y revisa `codigo/camera/decisions.json`. La aparición de la señal corresponde a la tercera frase y el remate, a la sexta. `--camera-at` pide al modelo una decisión por cada una de esas frases y descarta las propuestas que se salen de la selección. Los movimientos aún dependen del modelo. Si ya tienes claro el movimiento, sustituye las opciones `--camera-at` y `--camera-brief` por `--motion reveal hold --motion last push`. Elige otra carpeta de salida para el nuevo ensayo.

Si prefieres producir con voces desde la primera orden, añade `--voices cpu --voice-dir app/ckpts --check-voices app/ckpts --strict-voices --retakes 2 --mp4 --quality final --review` con los modelos locales ya instalados. Revisa `voice-review.json` antes de dar el doblaje por terminado. En Studio y por MCP, usa las réplicas terminadas en `story.lines[].text`, las emociones en `beat` y las decisiones de cámara en `director.overrides` por número de frase.

Para aprobar la cámara antes de doblar, descarga las notas desde el ensayo y sigue [Conservar la cámara al doblar un ensayo](SHOT_REVIEW.md#conservar-la-cámara-al-doblar-un-ensayo). Usa el archivo `codigo/recorded.json` con `--media-dir codigo/media`. Así grabas el diálogo que acabas de leer sin volver a pedirle al modelo que lo escriba.

### Continuar con el mismo reparto

En [Un regalo de bolsillo](bolsillo.idea.json), Vera y Leo ven una estrella fugaz. El modelo escribe cuatro frases y las dos últimas ya están decididas. Abre el JSON para cambiar las intenciones. Este ejemplo parte del capítulo anterior y fija dos movimientos sin delegarlos al guionista.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/bolsillo.idea.json \
  --continue-from codigo/recorded.json --storyboard \
  --llm http://127.0.0.1:8080/v1 --model NOMBRE_LOCAL \
  --must-say 1 "llevas" --must-say 3 "estrella" --must-say 4 "abuela" \
  --reveal 3 comet --director calm --reflected-light \
  --motion reveal hold --motion last push --edit-camera --score glass --out bolsillo
```

Al delegar el movimiento con `--camera-at`, el modelo decide la dirección según tu indicación. Puede interpretar el encargo de otra forma. Comprueba `camera/decisions.json` antes de grabar. Para mantener la cámara fija al aparecer la estrella y acercarla al final, usa las dos opciones `--motion` tal como aparecen en la orden.

### Conservar una pista o un remate

Si una palabra es importante para entender lo que ocurre, indica en qué frase debe oírse. La numeración empieza en 1. Para que las posiciones sean estables, enumera los turnos con `A:` y `B:` en el encargo.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/aurora.idea.json \
  --storyboard --llm "$BASE" --model "$MODELO" --out aurora-02 \
  --must-say 4 'mira al cielo' --must-say 8 'la caja' --html
```

El escritor recibe las palabras junto con la idea. Si faltan en una réplica, se pide una corrección de esa línea antes de dirigir la escena. El control admite una expresión por frase, de hasta 56 caracteres. Compara palabras completas y conserva las tildes. Ignora mayúsculas y diferencias de espaciado. Si la corrección falla dos veces, el proceso termina antes de generar voces o pinturas. En una escaleta usa `include` en la intervención correspondiente.

También puedes usar otro modelo para pulir un guion existente. Por ejemplo, después de dirigirlo con DeepSeek, apunta `BASE` y `MODELO` al 4B local y pídele que cambie solo la frase 8. Para una revisión de voz, el número de `--must-say` tiene que corresponder a la frase de `--revise`.

```sh
app/env/bin/python scripts/direct_anime.py aurora-02/story.json --out aurora-03 \
  --llm "$BASE" --model "$MODELO" --revise voice-08 --must-say 8 'tiré la caja' \
  --note 'Contesta que no. Es una broma muy corta, termina con las palabras obligatorias. Una sola frase.' --html
```

Comprueba que el resultado sigue teniendo sentido. Una frase puede contener las palabras exactas y aun así revelar demasiado pronto la sorpresa. Al pedir una revisión se exige una toma distinta. Si ya tienes la que quieres, utiliza el archivo guardado.

### Mantener la historia y encargar las réplicas

Una [idea de seis turnos](billete.idea.json) deja al escritor bastante libertad. La [escaleta del viaje de agosto](agosto.outline.json) y la [escaleta de la ballena](cielo.outline.json) fijan las intervenciones y las decisiones de cámara. En `outline.lines[].text` escribe **la intención**. En `story.lines[].text` escribe **lo que se oye**. Cada turno de la escaleta puede llevar una frase obligatoria `include` de hasta 56 caracteres. Con `--polish` esos turnos se escriben individualmente con contexto. Consume más llamadas.

```sh
app/env/bin/python scripts/direct_anime.py docs/development/procedural-video/agosto.outline.json \
  --llm "$BASE" --model "$MODELO" --polish --out agosto-01 --sheet
app/env/bin/python scripts/direct_anime.py agosto-01/story.json --out agosto-02 \
  --llm "$BASE" --model "$MODELO" --revise voice-04 \
  --note "Álex está feliz. Mete prisa a su hermana con cariño. Ocho palabras como mucho." --html
```

El escritor solo puede cambiar el campo elegido con `--revise`. Para retocar la descripción de una imagen usa `background`, `detail`, `background2` o la clave del lugar correspondiente. Trabaja sobre `story.json` antes de asignar el archivo de esa toma. Cambiar una interpretación sin cambiar las palabras es distinto. Para eso incrementa el número `take` de la línea.

### Doblar en CPU y añadir ilustraciones cuando la GPU quede libre

Estos pasos usan los pesos instalados por HocusPocus. El comando de terminal no descarga modelos. `--voice-dir` y `--art-dir` señalan a la raíz de los checkpoints. Ambos usan `app/ckpts` por defecto. Puedes dar rutas distintas.

```sh
app/env/bin/python scripts/direct_anime.py prueba-cielo/story.json --out voz-cielo \
  --voices cpu --voice-dir app/ckpts --score tide --html --mp4 --quality final

app/env/bin/python scripts/direct_anime.py voz-cielo/story.json --out pintura-cielo \
  --voices cached --reuse voz-cielo --art gpu --art-dir app/ckpts \
  --score tide --html --mp4 --quality final
```

La primera orden graba las nueve voces línea por línea y dibuja todos los fotogramas. La segunda reutiliza esas tomas y pinta dos imágenes para el mismo montaje. Para evaluar el doblaje con un Whisper ya instalado, añade `--check-voices app/ckpts --retakes 2` a la primera orden. El informe `voice-review.json` conserva la transcripción, la tasa de errores de palabras, el ritmo y las alternativas. Si hay marcas de palabra, `beforeWords` y `afterWords` miden en segundos cuánto queda fuera de lo reconocido. `checkTiming` pide revisión cuando uno de esos tramos dura al menos 0,9 segundos y cubre el 28 % de la toma o más. Es útil para descubrir una risa larga antes de una frase bien transcrita. No se recorta la pista a partir de estas estimaciones. Revisa de oído los avisos. Una separación distinta de las mismas sílabas puede levantar un aviso sin merecer otra grabación.

Las tomas que reproducen las mismas palabras y pasan las comprobaciones conservan el orden de grabación. Si varias empatan con el mismo aviso de ritmo, el programa prefiere la más cercana al intervalo admitido. El aviso sigue visible para que puedas escuchar la frase antes de publicar.

Para un diálogo en el que importa cada palabra, usa `--check-voices app/ckpts --strict-voices --retakes 2` junto a `--voices cpu`. La revisión normal puede aceptar una palabra distinta en una frase corta en español. La revisión estricta marca cualquier diferencia tras la normalización. Por ejemplo, si el guion dice «Bajemos ya a desayunar» y el reconocedor oye «Pájamos ya a desayunar», solo se repite esa frase. El límite sigue siendo de dos tomas adicionales. «Vajemos» suena igual y se acepta. Si cambia solo la separación de las sílabas, se conserva el aviso para escuchar. Sin `--retakes` hay informe y no se graba ninguna alternativa.

| Opción | Recurso local |
| --- | --- |
| `--voices cpu` | [Qwen3-TTS CustomVoice](https://github.com/QwenLM/Qwen3-TTS) 1.7B, archivo `qwen3_tts_12hz_1b7_customvoice_quanto_bf16_int8.safetensors` y los componentes de su instalación. Voces de catálogo en español o inglés. |
| `--check-voices RUTA` | Un directorio local de faster-whisper con modelo, configuración y tokenizador, o la raíz de checkpoints con faster-whisper-small instalado. Usa CPU. |
| `--art gpu` | [Qwen Image 2.1 Turbo](https://huggingface.co/Qwen/Qwen-Image-2.1-Turbo) instalado con `qwen_image_2.1_turbo_int8_convrot.safetensors`, `Qwen3-VL-8B-Instruct/qwen3vl_8b_int8_convrot.safetensors` y `vae/qwen_image_2.1_vae_bf16.safetensors`. |
| `--score` | Música instrumental original sintetizada en CPU con `tide`, `august`, `dusk`, `glass` o `rail`. La mezcla reserva 12 dB de atenuación bajo el diálogo. |

La boca sigue el audio. Si has instalado el alineador de fonemas en HocusPocus, se usa en CPU con el texto de cada frase y su idioma. Si solo tienes Rhubarb, se utiliza su reconocimiento fonético. En un equipo sin ninguno de los dos queda una aproximación por volumen. Para conservar exactamente una sincronización que ya te gusta, vuelve a montar el documento guardado con `scripts/compose_cels.py`. Volver a analizar las mismas voces con otro motor puede cambiar la boca.

El trabajador de imágenes de la terminal requiere una sola GPU NVIDIA y `nvidia-smi`. Para arrancar pide al menos 11 500 MiB libres, como máximo un 10 % de actividad y hasta 3000 MiB en otros procesos de cómputo. Son límites conservadores de este comando. No garantizan que el modelo quepa en todas las máquinas. Si aparece otro proceso o aumenta su uso de memoria, el trabajador puede interrumpir el lote. No descarga el LLM. Con la GPU ocupada usa la primera orden o aporta imágenes locales. Studio conserva su propia cola y gestión de recursos.

Para repetir un montaje con recibos verificados, usa `--reuse pintura-cielo --voices cached --art cached`. El comando comprueba las huellas SHA-256 de los archivos. Si falta uno, se detiene antes de inferir. Con `--voices cpu` o `--art gpu` y `--reuse`, solo se generan las solicitudes que faltan. Para pedir una alternativa visual sin reescribir la descripción, añade, por ejemplo, `"artTakes":{"detail":2}` al nivel de `story`.

## Contrato de dirección para MCP y Wizard

Pide `scenes.catalog` con `kind:"cels"` e `id:"anime-sky"` o `"anime-august"`. El guion editable está en `result.entry.script`. Puedes usar directamente el id como valor de `story`. En MCP, perfil Series, la herramienta se llama `scenes.anime.direct` y recibe un objeto con `version` e `input`. En el Wizard pasa al campo `scene_command` el objeto completo del ejemplo. En la terminal puedes guardar el mismo JSON en un archivo de entrada.

```json
{
  "version": 1,
  "operation": "scenes.anime.direct",
  "input": {
    "full": true,
    "workspace": "radio",
    "language": "es",
    "set": "roof",
    "seed": 84,
    "cast": {
      "A": {"name": "Maia", "look": "pilot", "voice": "serena"},
      "B": {"name": "Teo", "look": "scholar", "voice": "ryan"}
    },
    "story": {
      "title": "Sin pilas",
      "light": "dawn",
      "prop": "radio",
      "lines": [
        {"who": "A", "text": "¿Has dejado la radio encendida?", "beat": "ask", "shot": "two"},
        {"who": "B", "text": "Le quité las pilas en agosto.", "beat": "quiet", "shot": "detail", "pause": 0.8},
        {"who": "A", "text": "Entonces, ¿quién nos está llamando?", "beat": "fear", "look": "sky"}
      ],
      "effects": [
        {"kind": "echo", "line": 2, "duration": 2, "period": 2, "x": 45, "y": 66}
      ]
    }
  }
}
```

1. El LLM aporta la historia. Mantén fuera de ella el espacio de trabajo, archivos, reparto, formato y semilla. Cada guion admite de 1 a 20 intervenciones y hasta 180 caracteres por frase. Usa `who` igual a `A` o `B`. Divide un episodio largo por secuencias y conserva el reparto.
2. Elige entre `platform`, `carriage`, `coast` y `roof`. Con `story.changes` puedes cambiar de lugar hasta tres veces, al empezar una frase. Por ejemplo, `[{"line":4,"set":"coast","light":"night","entrance":{"A":"run"}}]`. La numeración comienza en uno y los cambios empiezan en la segunda frase o después. En el vagón los actores permanecen sentados.
3. `beat` admite `quiet`, `ask`, `wonder`, `fear`, `anger`, `joy`, `sad` y `resolve`. Afecta al gesto, la reacción y la indicación de voz. Añade `gesture`, `look` o `pause` en segundos para un momento especial. En una frase, `eyelids` ajusta el cierre de los párpados del hablante entre 0 y 1. Por ejemplo, `{"who":"A","text":"Uno, dos... tres.","eyelids":1,"shot":"profile"}` mantiene los ojos cerrados mientras cuenta. Se abren al acabar la frase. Los labios siguen la grabación. En `shot` puedes dejar `auto` o pedir `wide`, `two`, `close`, `push`, `reaction`, `profile`, `detail`, `back` o `sky`. Un plano de cielo da espacio al vuelo por encima de los actores.
4. Si necesitas pinturas, describe en inglés un espacio vacío en `place` y un único objeto sin texto en `detail`. Para un vagón describe solo lo que se ve por la ventanilla. Un detalle sin imagen se cubre con una reacción o el objeto dibujado de `prop:"radio"`. Al recibir una imagen de detalle, esta sustituye al objeto. Puedes omitir ambas descripciones.
5. Cada efecto se ancla a una frase con `line`, `when` igual a `start` o `end` y un `offset` de −3 a 3 s. Usa `aurora`, `fireflies`, `comet`, `whale`, `shadow`, `echo`, `signal`, `brush`, `speed` o `rays`. Las coordenadas `x` e `y` son porcentajes. `travel` indica el destino con `x`, `y` y `seconds`. `echo` dibuja ondas, sin generar audio.
6. La respuesta breve indica la duración y cuántos medios se proponen. Con `full:true`, revisa `result.document`, `timeline`, `cuts`, `warnings` y `media`. Ensayar no guarda, exporta ni ejecuta modelos. Para generar medios cuando el usuario lo pida usa las órdenes de `media[].command` con el identificador de intención que recibiste. Consulta los trabajos y recibos del servidor. Conserva los archivos del mismo espacio de trabajo.
7. Llama de nuevo con `assets` dentro de `input`. Pasa nombres reales en `background` y `detail`. Para lugares posteriores usa `background2`, `detail2` y así hasta el cuarto. Los nombres de las grabaciones van en `takes`, uno por frase en orden. Los tiempos se miden sobre esas pistas. La sincronización usa el analizador instalado. Si no está disponible, se estima la apertura por energía y se emite un aviso. Sigue la [guía de montaje y entrega por MCP](../../agents/VIDEO2D_MCP_GUIDE.md).

### Dos ballenas en el mismo plano

Añade dos efectos `whale` a una historia con un plano `sky`. Cambia `line` para situar cada entrada y `scale` para que la segunda sea más pequeña. El periodo se mide en segundos y la posición en porcentajes. El cuerpo y la estela pueden cruzar el borde de la capa. Si eliges una máscara elíptica o redondeada en el editor, la máscara conserva su recorte.

```json
{
  "effects": [
    {"kind":"whale","line":2,"scale":0.87,"period":22,"duration":22,"y":44},
    {"kind":"whale","line":4,"scale":0.45,"period":15,"duration":15,"y":63,"color":"#8e83d0"}
  ]
}
```

### Retomar un movimiento en el siguiente capítulo

Si el montaje sigue en el mismo sitio, usa `"opening":"continue"` dentro de `story`. La primera toma ocupa la pantalla desde el fotograma cero. Con `"opening":"auto"` se conserva la presentación habitual. Si hay una entrada a pie o corriendo, se respeta el plano general para que se vea llegar al personaje. Cada lugar de `story.changes` acepta su propio `opening`.

Este ejemplo para la terminal o para el `input` de `scenes.anime.direct` empieza a mitad del vuelo.

```json
{
  "set":"roof",
  "story":{
    "title":"Buen viaje",
    "opening":"continue",
    "lines":[
      {"who":"A","text":"Buen viaje, chicas.","shot":"sky","look":"sky","gesture":"wave"},
      {"who":"B","text":"¡Hasta pronto, pequeña!","shot":"sky","look":"sky"}
    ],
    "effects":[
      {"kind":"whale","line":1,"when":"scene","period":48,"elapsed":31.708333,"scale":0.87,"y":44},
      {"kind":"whale","line":1,"when":"scene","period":33,"elapsed":17.291667,"scale":0.45,"x":49,"y":51,"color":"#8e83d0"}
    ]
  }
}
```

`line` identifica el lugar del guion. `when` ancla el efecto al inicio del lugar (`scene`), al inicio de la frase (`start`) o a su final (`end`). `elapsed` indica cuántos segundos lleva animado el efecto al aparecer. Se ajusta al fotograma más cercano a 24 fps. Si una ballena entra en el fotograma 191 y el siguiente capítulo empieza en el 952, lleva volando 761 fotogramas, unos 31,71 segundos. Para empalmar sin saltos, conserva su periodo, escala, sentido y posición final. Si vuelves a grabar una frase del capítulo anterior, comprueba los tiempos del montaje nuevo.

## Unir capítulos y ajustar la música

Conserva las carpetas de producción de `scripts/direct_anime.py`. Cada una debe incluir `production.json`, `render/movie.mp4`, `render/clip.maestro-scene.json` y los medios que usa la escena. Elige el mismo formato y resolución para todos los capítulos y expórtalos con `--mp4`. Una vez aprobados, puedes reunirlos en el orden que prefieras sin volver a generar tomas ni a dibujar los fotogramas.

```sh
app/env/bin/python scripts/assemble_anime.py capitulo-01 capitulo-02 epilogo \
  --title "El mar de arriba" --language spa --music-db -6 --html --web --out temporada-01
```

Sustituye los nombres por las rutas a tus proyectos y elige una carpeta de salida nueva. Puedes indicar un solo capítulo para hacer otra mezcla. La herramienta comprueba la huella de la escena, el tamaño, los fotogramas y los tiempos. Conserva juntos los archivos de cada exportación. La huella comprueba el documento, no el contenido del MP4 ni el de las pistas de audio.

- `movie.mp4` conserva la imagen H.264 a 24 fps. Incluye capítulos y subtítulos activables. El audio parte de las pistas locales y se codifica una vez para toda la película. Los ensayos mudos conservan su duración. Usa `--language spa` para marcar audio y subtítulos en español. Si omites la opción, el idioma queda sin especificar.
- `--music-db -6` baja 6 dB las pistas de tipo `music`, además de la atenuación durante el diálogo. Se conservan el volumen de la voz, los efectos y las carpetas originales. El ajuste admite entre −36 y 0 dB. Por defecto es 0. Si solo tienes un MP4 sin las voces y música separadas, esta orden no puede remezclarlo.
- `dialogue.vtt` contiene los subtítulos con los tiempos de toda la película. `chapters.json` indica el primer fotograma y la duración de cada capítulo en fotogramas.
- `--web` escribe además `web.mp4` con las mismas pistas de imagen y sonido sin recodificarlas. Para una página web, usa `<video controls src="web.mp4"><track kind="subtitles" srclang="es" label="Español" src="dialogue.vtt"></video>`. Así los navegadores que rechazan los subtítulos internos del MP4 pueden cargar el texto por separado. Ofrece `movie.mp4` para descargarlo con subtítulos.
- `--html` incluye también `player.html` con los mismos capítulos y ajustes de mezcla. Requiere las dependencias de interfaz. El visor dibuja cada capa al reproducirla y se puede guardar sin conexión.

## Archivos que merece la pena guardar

- `story.json` contiene el guion editable. `media.commands.json` recoge las solicitudes propuestas. `writer.json` aparece cuando se invoca al escritor y conserva los contadores de uso que entregue el servidor.
- `recorded.json` enlaza los archivos de `media/`. Para volver a dirigirlo en terminal indica `--media-dir RUTA/media` si los archivos no están junto al JSON. También puedes aportar tus propias grabaciones e ilustraciones del mismo directorio. Se admiten imágenes estáticas PNG, JPEG o WebP de hasta 16 MiB y 16 777 216 píxeles.
- `production.json` conserva decisiones de montaje, avisos y lotes. `dialogue.vtt` lleva los subtítulos. `render/clip.maestro-scene.json` y sus archivos adjuntos congelan la escena. El MP4, la hoja de planos y el visor se llaman `movie.mp4`, `sheet.png` y `player.html` dentro de `render/`.
- Para volver a pintar el montaje exacto, sin recalcular la interpretación, usa `app/env/bin/python scripts/compose_cels.py pintura-cielo/render/clip.maestro-scene.json --out copia-cielo --html --mp4 --quality final`.
