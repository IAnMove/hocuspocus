# Video 2D por MCP

Un agente puede montar una escena Video 2D sin leer el código de la UI. Los ids
salen de los catálogos compartidos en `app/shared/`. Cada llamada va versionada:
`{version: 1, input: {...}}`.

El recorrido es: catálogo, inspeccionar el asset, compilar, rótulo, letra,
editar, validar, vista previa, guardar, exportar y montar. Nada de esto genera
medios en GPU. Los assets tienen que ser ya URLs durables del workspace
(`/api/v1/file/...`, `/api/v1/uploads/...`) o de ejemplos (`/examples/...`).

## 1. Catálogo — `scenes.catalog`

Descubre ids. No guarda. `kind` es uno de: `templates`, `text`, `finish`,
`fonts`, `atmospheres`, `motion`, `effects`, `graphics`, `lyric_looks`, `cels`.

- `templates` → `app/shared/scene_templates.json`
- `cels` → `app/shared/scene_cels.json` (actores articulados, fondos, efectos y una escena de ensayo)
- `text` → `app/shared/text_templates.json`
- `finish` → `app/shared/finish_presets.json`
- `fonts` → `app/shared/fonts.json`
- `atmospheres` → `app/shared/atmospheres.json`
- `motion` → `app/shared/motion_presets.json` (movimientos y cámaras)
- `effects` → `app/shared/scene_effects.json` (efectos de pantalla)
- `graphics` → `app/shared/scene_graphics.json` (gráficos con id y parámetros, sin código)
- `lyric_looks` → `app/shared/lyric_looks.json` (estilos de letra de `production.run`)

Los rótulos, movimientos, acabados y estilos de letra traen `titleEs`, `titleEn`,
`lineEs` y `lineEn` (`app/shared/video2d_lines.json`): qué hace cada uno. Un
rótulo con `covers: true` (`title-card`, `trailer-slam`) tapa todo el plano.

`q` busca por palabras, en español o en inglés: «plano general», «persecución
espacial», «rótulo con el nombre», «cámara en mano». Perdona mayúsculas,
tildes, plurales y palabras vacías, y usa los sinónimos de Video 3D. Devuelve
lo mejor primero, con `score`. `unknown_words` son las palabras que ninguna
ficha conoce. Sin `kind`, `q` devuelve los recuentos y las mejores fichas de
todos los tipos en `matches`. Un `id` que está en dos tipos (`rain` es
atmósfera y efecto) devuelve las dos fichas en `matches`.

Las plantillas de escena son 41 fichas. Cada fila trae su texto ES/EN,
`reviewStatus` y los rasgos medidos sobre la ficha compilada
(`app/shared/video2d_template_traits.json`): `moves` (qué hace la cámara y qué
hace el reparto: `push`, `drift`, `bounce`, `orbit`, `spin`…), `moving`,
`holdShare` y `still`, `subjects`, `props`, `travel`, `format`, `uses`
(`music`, `dance`, `transition`, `dialogue`…), `background` y `duration`. Una
ficha con `still: true` trae `warnings: ["template_still"]`: más de medio plano
quieto. Filtra con `use`, `move`, `format` y `subjects` (al menos ese número de
sujetos), como en la biblioteca 3D. `aliases` lista los ids fusionados en la
ficha y su preset de controles; un `id` fusionado (`music-stage`) devuelve su
ficha y `alias`. Un `id` retirado (`trailer-teaser`, `lyric-vertical`) devuelve
`retired: true` y `use_instead`. Las fichas `cinema-*` traen `twins`: la
plantilla narrativa que cubre ese plano.

Para elegir una ficha musical para un plano, `scenes.templates.suggest` recibe
la frase del guionista (`line`), cuántas personas salen (`speakers`), `mood`,
`beat` (un uso) y `format`, y devuelve hasta `limit` fichas `music-*` con
`reason`, `slots` y `controls`. No compila ni guarda.

```json
{
  "version": 1,
  "input": {
    "line": "la cantante rebota al ritmo en el escenario",
    "speakers": 1
  }
}
```

```json
{
  "version": 1,
  "input": {
    "kind": "templates"
  }
}
```

Repite la llamada con `"kind": "text"` antes de elegir un rótulo y con
`"kind": "finish"` antes de `set_finish`. La respuesta es el JSON del catálogo:
objetos con `id`. Copia esos ids; no los inventes.

### Dirigir un anime a partir de unas frases

En el perfil Series, llama a `scenes.anime.direct` con este argumento para
ensayar un corto completo en español. La operación es de solo lectura.

```json
{"version":1,"input":{"story":"anime-sky","full":true}}
```

Para otro ejemplo sin ilustraciones usa `anime-august`. Para editar el guion,
pide a `scenes.catalog` el `kind:"cels"` y el `id` del ejemplo. Copia
`result.entry.script` en `input`, conserva `full:true` y sustituye los textos.
Un guion propio puede ser tan breve como este.

```json
{"version":1,"input":{"full":true,"set":"roof","story":{"title":"El mensaje","prop":"radio","lines":[{"who":"A","text":"¿Lo oyes?","beat":"ask","shot":"detail"},{"who":"B","text":"Nos está llamando.","beat":"wonder","look":"sky"}]}}}
```

Para coordinar el gesto, la pausa, el efecto y la reacción con una frase,
añade a `story` un `"moment":{"kind":"radio","line":1}`. Las frases empiezan
en 1. También puedes usar `aurora`, `comet`, `whale`, `signal` o `fireflies`.
Deja un hueco libre entre los ocho efectos. Conserva los planos que quieras
fijar y usa `shot:"auto"` para que el motor elija los demás.

Si un personaje explica primero y señala después, prueba **una** réplica con
`afterPause`. Mantén las poses que ya hubiera fijado el usuario. En
`video2d_templates` elige la operación `scenes.anime.direct` y pasa como entrada
el siguiente ensayo.

```json
{"version":1,"input":{"director":{},"story":{"title":"Desde el andén","lines":[{"who":"A","text":"¿Es un perro?"},{"who":"B","text":"No es un perro. Mira arriba.","gesture":"point","look":"sky","afterPause":true}]}}}
```

Busca `gestureCue` en el plano de esa línea. `estimate` es un ensayo por
puntuación. Con las tomas, comprueba si cambió a `voice`. Si devuelve
`noPause`, se mantiene el gesto habitual. No prometas sincronización con una
palabra exacta. Para [delegar la elección del gesto en terminal](../development/procedural-video/SHOT_REVIEW.md#encargarle-la-actuación-al-modelo)
usa `--acting-brief`. En MCP y en el Wizard el agente escoge esos campos directamente.

Revisa los planos de `result.cuts` y las frases de `result.timeline`.
Sin tomas son duraciones aproximadas con subtítulos. `result.media`
contiene propuestas, sin trabajos en cola. Solo si se ha pedido producir,
ejecuta las `command` elegidas con las herramientas de generación disponibles
en el perfil y los permisos del usuario. Mantén el mismo `workspace`.
Para volver a montar, pasa los nombres reales de las grabaciones en
`input.assets.takes`, una por frase y en orden. Las ilustraciones
`assets.background` y `assets.detail` son opcionales. Puedes seguir
con el paso 7 usando `result.document`. La [guía del director](../development/procedural-video/ANIME_DIRECTOR.md)
incluye varias localizaciones, edición de una sola toma y el recorrido del Wizard.

### Revisar y corregir una toma

Para que una luz dibujada siga a los personajes, activa `input.reflectedLight: true` en `scenes.anime.direct` y elige `fireflies`, `comet`, `signal` o `aurora` en `input.story.moment.kind`. En el [guion del faro](../development/procedural-video/faro.story.json), el reflejo aparece cuando Vera descubre las luciérnagas. Conserva la opción al completar las tomas de voz. Comprueba la cara antes y después de la aparición de la luz.

En `scenes.anime.direct`, añade `input.director` para activar la dirección por planos. Una primera llamada compacta basta para decidir qué frase dirigir.

Si recibes un `camera.json` del [reproductor editable](../development/procedural-video/SHOT_REVIEW.md#dirigir-desde-otro-equipo) o de Studio, comprueba que `revision` coincide con la de este montaje. Usa el objeto completo como valor de `input.director`. Contiene solo `style`, `scenery`, `revision` y `overrides`. El resto de `input` se conserva. Si la revisión cambia, pide una ficha nueva y revisa las indicaciones antes de aplicarlas. La ficha de diagnóstico `director.json` sirve para consultar el resultado.

```json
{"version":1,"input":{"story":"anime-sky","director":{"style":"calm","scenery":"auto"}}}
```

Lee `result.director.shots`. Cada `shot` y cada frase se numeran desde 1. `line` es la frase principal. `lines` incluye todas las que se oyen, también cuando una voz cruza un corte. Un intervalo `[startFrame,endFrame)` incluye el primero y deja fuera el último. Los fotogramas se numeran desde 0. La respuesta compacta no copia el diálogo. Si necesitas el texto o la puesta en escena, pide `full:true`.

Para dejar quieta la cámara en la segunda frase, conserva el guion y las indicaciones de los demás planos. Envía el conjunto completo de notas.

```json
{"version":1,"input":{"story":"anime-sky","full":true,"director":{"style":"calm","scenery":"auto","overrides":[{"line":2,"motion":"hold"}]}}}
```

* Elige `hold`, `left`, `right`, `push` o `pull`. Cada plano admite una indicación. Un detalle conserva su propia lente y solo acepta `hold`.
* Para una entrada sin frase usa `{"shot":1,"motion":"left"}` en la lista e incluye como `input.director.revision` el valor íntegro de `result.director.revision`. Si cambia el montaje, pide la nueva lista y comprueba el plano. Usa notas por frase para conservarlas al volver a grabar.
* Revisa `result.director.shots[].review` en la respuesta completa. `issues` recoge intervalos pendientes. `reframed` indica una corrección aplicada. `linked` identifica una cámara que continúa desde la frase anterior.
* En el Wizard, `video2d_templates` acepta `operation: "scenes.anime.direct"` con ese `input` para consultar la lista en el espacio activo. Usa `prepare_programmatic_video` con `scene_command` para abrirla. El análisis del MP4, la comparación de versiones y los comandos de terminal se explican en [Dirigir y revisar planos](../development/procedural-video/SHOT_REVIEW.md).

### Alternativa sin imágenes ni vídeo generados

Para anime dibujado consulta `scenes.catalog` con `kind:"cels"`. Con
`id:"cel-platform"` devuelve `result.entry.document`, una escena completa.
Los ids de capas también llevan el prefijo `cel-`. Pásalos en `layers[].preset` a
`scenes.cels.compose`, ordenados del fondo al primer término. Esta vía
permite saltar directamente al paso 7 con `result.document`. La respuesta
por defecto es un resumen. Usa `full:true` para recibir la escena editable.

```json
{
  "version": 1,
  "input": {
    "full": true,
    "duration": 6,
    "layers": [
      {"preset":"cel-sky","cel":{"palette":"dawn"}},
      {"preset":"cel-roof"},
      {"preset":"cel-runner","id":"noa","x":32,"cel":{"beats":[
        {"time":0,"action":"listen","lookX":0.86},
        {"time":1.1,"action":"wave","expression":"happy"}
      ]}},
      {"preset":"cel-scholar","id":"teo","x":68,"cel":{"beats":[
        {"time":0,"lookX":-0.8},
        {"time":2.4,"action":"nod","expression":"happy"}
      ]}}
    ],
    "shots": [
      {"start":0,"move":"two","target":"noa","partner":"teo"},
      {"start":1,"move":"push","target":"noa"},
      {"start":2.5,"move":"close","target":"teo"},
      {"start":4.5,"move":"wide"}
    ]
  }
}
```

Para hablar, añade `workspace` y `lines` al `input`. Cada línea necesita
`actor` (id de capa) y `filename` (grabación real del workspace).
Con `direction:"dialogue"` puedes omitir los tiempos y enviar las líneas
en orden. Se generan gestos, miradas, reacciones y cortes editables.
`overShoulder:true` añade contraplanos con el oyente de espaldas.
Para una dirección manual especifica `startTime` en cada línea. Cada
gesto admite `view:"front"`, `view:"profile"` o `view:"back"`.
Para una conversación sentados en el tren, usa `cel-sky`, `cel-harbor`,
`cel-lighthouse` y `cel-carriage`, por ese orden. Añade `cel-pilot` y
`cel-courier` con `cel:{"seated":true}` en ambos. El modo de diálogo alterna
perfil en planos compartidos y tres cuartos en los planos individuales.
Los gestos explícitos del usuario tienen prioridad.
Incluye `text` con la frase literal y `language:"es"` para español.
El servidor mide la boca en CPU. Si ya hay intervalos, envía `cues` para
conservarlos. Consulta los avisos y revisa el resultado. La operación
prepara el documento y deja el guardado y la exportación para llamadas
posteriores. La [guía de dirección](../development/procedural-video/DRAWN_ANIME.md)
incluye el catálogo de gestos, el formato de la voz, el Wizard y la terminal.

Si el usuario quiere reproducirlo sin renderizar vídeo, guarda el
`result.document` junto a las pistas y utiliza la [exportación HTML de la terminal](../development/procedural-video/DRAWN_ANIME.md#ver-y-compartir-sin-generar-un-vídeo)
con `--html`. El comando MCP prepara la escena. El empaquetado local crea
`player.html` con los dibujos y la mezcla. Añade `--captions` únicamente
si el texto de los diálogos se puede incluir en el archivo.

## 2. Inspeccionar — `scenes.assets.inspect`

Describe ficheros que ya están en el workspace (tamaño, alfa, duración). No
genera medios. `names` son como máximo 20 nombres de fichero, no rutas.

```json
{
  "version": 1,
  "input": {
    "workspace": "demo-video2d",
    "names": ["plate.png"]
  }
}
```

Si el asset es una URL `/examples/...` ya publicada, puedes saltar esta llamada
y pasar esa URL a compilar.

## 3. Compilar la plantilla — `scenes.template.compile`

No guarda. Devuelve `{document, warnings}`. `templateId` es un id real de
`scene_templates.json`. `assets` asigna cada slot de esa plantilla a un medio
durable. Los slots son `subject_1`, `subject_2`, `background`, `prop_1`,
`prop_2` y `foreground`; los nombres viejos (`hero`, `plate`, `prop`) se
aceptan. `controls` usa solo controles que el catálogo declara para ese id.
`documentary-history` admite como máximo 12 s; si el documento se estira
después, validar avisa `empty_timespan`.

```json
{
  "version": 1,
  "input": {
    "templateId": "cinema-establishing",
    "controls": {
      "duration": 4,
      "intensity": 0.6
    },
    "assets": {
      "subject_1": "/examples/hero.png",
      "background": "/examples/plate.png"
    },
    "width": 1280,
    "height": 720,
    "duration": 4,
    "fps": 30
  }
}
```

El `document` devuelto es la escena editable. Los avisos no impiden seguir, pero
hay que leerlos.

## 4. Rótulo — `scenes.text.template`

No guarda. Devuelve `{texts}`. `templateId` es un id real de
`text_templates.json`. `fields` usa las claves de ese id (`title-card` tiene
`title` y `subtitle`). Editar puede aplicar el mismo id con `add_title`, que
sustituye los cues con el mismo id.

```json
{
  "version": 1,
  "input": {
    "templateId": "title-card",
    "fields": {
      "title": "Musktopia",
      "subtitle": "Un puerto"
    },
    "start": 0.4,
    "duration": 3.2,
    "width": 1280,
    "height": 720
  }
}
```

`title-card` deja el título cerca de y=46 y el subtítulo cerca de y=62. No lo
pegues encima de una letra que siga en y=78. Si la escena no lleva rótulo, omite
esta llamada.

## 5. Letra — `scenes.lyrics.import`

No guarda. Devuelve `{lyrics}`. `format` es `srt`, `lrc`, `plain` o
`timing-bundle`. `text` es el contenido (en `timing-bundle`, el JSON del bundle
serializado como texto). El estilo por defecto usa y=78. Si el rótulo también
vive ahí (por ejemplo el pie de `lower-third-date`), baja o sube `style.y`
antes de validar.

```json
{
  "version": 1,
  "input": {
    "format": "plain",
    "text": "The bird is freed\nKeep the line"
  }
}
```

Si no hay letra que mostrar, omite esta llamada.

## 6. Editar — `scenes.video2d.edit`

No guarda ni renderiza. `operations` es una lista (máximo 32). `set_finish`
copia un id de `finish_presets.json`. `add_title` construye los cues de un id
de `text_templates.json`. `reorder` asigna z 0, 10, 20… en el orden nuevo y
debe ser una permutación de los ids de capa. Las cámaras de `add_layer` salen
de los ids `kind: camera` de `motion_presets.json`. Ponlas en una capa de
cámara: `add_layer` con `type: "camera"` y sin `source`. Esa capa mueve la
vista de todas las capas de imagen y vídeo (los textos y las atmósferas no se
mueven): `camera-pan-right` va a la derecha y el temblor de `camera-handheld`
llega a la imagen. El mismo preset en una capa de imagen mueve esa imagen al
revés y su temblor no se dibuja. Si la cámara se desplaza, amplía la imagen de
fondo (`scale` en su `animation`) para que no se vea su borde.

`update_layer` puede llevar `patch.focus` con `{x, y}` de 0 a 100: es el punto
del marco de la capa que permanece en el ancla mientras cambia `scale`. Sin
`focus`, o con `{50, 50}`, la escala sigue alrededor del centro y las escenas
ya guardadas no se mueven. Un zoom a una esquina no necesita una posición fuera
del rango de `animation` (`x = 50 - (fx - 50) * scale` lo resuelve el pintor).

```json
{
  "version": 1,
  "input": {
    "document": {
      "version": 1,
      "name": "teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "duration": 4,
      "layers": [
        {
          "id": "plate",
          "type": "image",
          "source": "/examples/plate.png"
        }
      ]
    },
    "operations": [
      {
        "op": "set_finish",
        "preset": "warmCinema"
      },
      {
        "op": "add_title",
        "template": "chapter",
        "fields": {
          "kicker": "PART",
          "title": "Harbour"
        },
        "start": 0.4,
        "duration": 3.2
      },
      {
        "op": "reorder",
        "ids": ["plate"]
      }
    ]
  }
}
```

`add_title` con `chapter` coloca el kicker en y=40 y el título en y=50, lejos
de una letra en y=78.

## 7. Validar — `scenes.video2d.validate`

No guarda. Devuelve `{document, errors, warnings}`. Si `errors` no está vacío,
corrige y vuelve a validar. No exportes ni guardes una escena con errores.

Las cajas de texto y de letra usan fuente, tamaño, `maxWidth`, alineación y el
padding de `box`. `align: left` apoya el borde izquierdo en `x` y `align: right`
el derecho. `center`, o la ausencia de `align`, siguen centrados en el ancla.
El ancla puede estar dentro y la caja no: `text_outside_frame` usa esa caja.
Avisos estables:

```json
{
  "warnings": [
    {
      "code": "text_overlap",
      "path": "texts[0]",
      "message": "texts[0] overlaps texts[1]."
    },
    {
      "code": "text_outside_frame",
      "path": "texts[1]",
      "message": "Text box extends outside the frame."
    },
    {
      "code": "lyrics_overlap",
      "path": "lyrics.lines[0]",
      "message": "lyrics.lines[0] overlaps texts[1]."
    },
    {
      "code": "empty_timespan",
      "path": "duration",
      "message": "No visible layer or text from 12s to 20s.",
      "start": 12,
      "end": 20
    },
    {
      "code": "reserved_zone",
      "path": "texts[0]",
      "message": "texts[0] enters reserved zone counter.",
      "zone": "reservedZones[0]"
    },
    {
      "code": "text_low_contrast",
      "path": "texts[0]",
      "message": "texts[0] contrast is 1.00:1, under 3:1.",
      "ratio": 1.0
    }
  ]
}
```

`text_low_contrast` solo aparece si el pintor de la hoja de contactos puede
arrancar y el muestreo de píxeles queda por debajo de 3:1. Si Playwright o
`ui/dist/scene2d-render.html` no están, no se inventa un ratio.
`reservedZones` es una lista opcional `{id, x, y, width, height}` en porcentaje
del frame (por ejemplo un contador arriba a la derecha). `empty_timespan` es un
tramo de más de 2 s sin capa visible (`image`, `video`, `overlay`, `model3d`,
`effect`) y sin textos.

El documento de ejemplo no apila el rótulo sobre la letra: el capítulo queda
en el centro y la letra en y=78.

```json
{
  "version": 1,
  "input": {
    "workspace": "demo-video2d",
    "document": {
      "version": 1,
      "name": "teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "duration": 4,
      "layers": [
        {
          "id": "plate",
          "type": "image",
          "source": "/examples/plate.png"
        },
        {
          "id": "cam",
          "type": "camera"
        }
      ],
      "texts": [
        {
          "id": "kicker",
          "text": "PART",
          "start": 0.4,
          "end": 3.6,
          "preset": "impact",
          "x": 50,
          "y": 40,
          "size": 3,
          "font": "condensed"
        },
        {
          "id": "chapter",
          "text": "Harbour",
          "start": 0.4,
          "end": 3.6,
          "preset": "impact",
          "x": 50,
          "y": 50,
          "size": 8,
          "font": "display"
        }
      ],
      "lyrics": {
        "mode": "karaoke",
        "lines": [
          {
            "id": "line-1",
            "start": 0.2,
            "end": 3.8,
            "words": [
              {
                "text": "Harbour",
                "start": 0.2,
                "end": 3.8
              }
            ]
          }
        ],
        "style": {
          "font": "sans",
          "size": 5,
          "color": "#f4efe6",
          "activeColor": "#ffe08a",
          "x": 50,
          "y": 78,
          "maxWidth": 70,
          "align": "center",
          "visibleLines": 1
        }
      },
      "reservedZones": [
        {
          "id": "counter",
          "x": 78,
          "y": 0,
          "width": 22,
          "height": 12
        }
      ]
    }
  }
}
```

Usa el `document` devuelto por validate en las llamadas siguientes.

## 8. Vista previa — `scenes.video2d.preview`

Pinta hasta 8 instantes y devuelve una hoja de contactos PNG. No guarda la
escena ni escribe un MP4. No usa la GPU: el pintor va por el carril CPU
`scene2d-render`. Cada tiempo está entre 0 y `duration`. `input.workspace` es
opcional y usa la misma cadena que validate y export. Quien no lo envía sigue
igual: la hoja sale de `document` y `times`.

```json
{
  "version": 1,
  "input": {
    "document": {
      "version": 1,
      "name": "teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "duration": 4,
      "layers": [
        {
          "id": "plate",
          "type": "image",
          "source": "/examples/plate.png"
        }
      ]
    },
    "times": [0.4, 2]
  }
}
```

## 9. Guardar — `scenes.document.save`

Crea una revisión inmutable (`*.scene.json`) en el workspace. No exporta. El
resultado trae `name`: ese nombre es el que cita el montaje.

```json
{
  "version": 1,
  "input": {
    "workspace": "demo-video2d",
    "name": "teaser",
    "document": {
      "version": 1,
      "name": "teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "duration": 4,
      "layers": [
        {
          "id": "plate",
          "type": "image",
          "source": "/examples/plate.png"
        },
        {
          "id": "cam",
          "type": "camera"
        }
      ]
    }
  }
}
```

## 10. Exportar — `scenes.video2d.export`

Renderiza el MP4 en la CPU. No es la vista previa. El sobre lleva `intent_id`
además de `version` e `input`. Reutiliza el mismo `intent_id` solo para leer el
recibo con `scenes.video2d.export.receipt` (`input.workspace` e
`input.intent_id`). Ese recibo copia el `status` de la tarea: no se queda en
`queued` cuando el MP4 ya existe. `receipt.artifacts` es entonces
`[{name, url, workspace}]` del archivo publicado. La admisión guardada no
cambia. El MP4 publicado es el `source` del clip; no inventes el nombre del
archivo.

```json
{
  "version": 1,
  "intent_id": "teaser-export-1",
  "input": {
    "workspace": "demo-video2d",
    "document": {
      "version": 1,
      "name": "teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "duration": 4,
      "layers": [
        {
          "id": "plate",
          "type": "image",
          "source": "/examples/plate.png"
        },
        {
          "id": "cam",
          "type": "camera"
        }
      ]
    }
  }
}
```

La exportación headless admite capas `image`, `video`, `overlay`, `effect` y
`camera`. Rechaza `model3d`.

## 11. Montaje — `montages.save`

Coloca el MP4 en una línea de tiempo editable. No renderiza. `clips[].source`
es el archivo que devolvió el recibo de exportación. `origin.scene` es el
`name` que devolvió `scenes.document.save`. Crear el mismo nombre otra vez
responde `409 exists`; para actualizar hay que pasar `file` y
`expected_revision`. `montages.export.status` acepta `input.workspace`
opcional, igual que el resto de comandos de montaje, y sigue funcionando solo
con `job_id`.

```json
{
  "version": 1,
  "input": {
    "workspace": "demo-video2d",
    "montage": {
      "version": 1,
      "name": "Teaser",
      "width": 1280,
      "height": 720,
      "fps": 30,
      "clips": [
        {
          "id": "c1",
          "source": "teaser.mp4",
          "trimStart": 0,
          "trimEnd": 0,
          "origin": {
            "kind": "scene2d",
            "scene": "teaser-0123456789.scene.json"
          }
        }
      ]
    }
  }
}
```

`source` y `scene` del ejemplo son marcadores: sustitúyelos por el MP4 del
recibo y por el `name` real del guardado.

`montages.preview` pinta una sola hoja de contactos de todo el montaje, no de
una escena suelta. `times` elige los segundos; si no viene, `count` (1–8, por
defecto 4) los reparte a lo largo de la duración. Un clip con `origin.scene`
de Video 2D usa el pintor de `scenes.video2d.preview`. Un clip de vídeo usa
un fotograma de ffmpeg. El PNG se guarda en el workspace. La respuesta es
`{file, url, sha256, times}` y no incluye los bytes. Si un instante no se
puede pintar, se omite y aparece en `warnings` con el código
`montage_preview_unpaintable`. No usa GPU ni escribe un MP4.
