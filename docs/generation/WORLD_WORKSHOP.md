# Taller de mundos 3D

En **Estudios → Vídeo 3D → Añadir → Taller de mundos 3D**, monta una toma con
personajes de Skell y objetos de LowPoly64. Basta con tener una de las dos
herramientas en el ordenador que sirve HocusPocus. El navegador de otro equipo
no necesita Godot ni Node.js.

- **Montar un plano** prepara el paisaje, el reparto, la cámara y la luz. Conserva el
  tamaño y la duración del editor dentro de los límites del taller. Puedes deshacer
  el montaje en un paso. Hay otra copia en las escenas de trabajo del espacio.
- **Añadir personaje** y **Añadir objeto** colocan un GLB en el centro del plano actual.
  Selecciona el nuevo elemento para moverlo, girarlo o cambiar su tamaño.
- **Dibujar objeto** crea algo que no está en el catálogo. Describe lo que quieres y pulsa
  **Escribir el dibujo**. El modelo de texto configurado escribe unas líneas que puedes
  editar. Pulsa **Añadir al plano** para construirlas. Si se rechazan, **Corregir el dibujo**
  le devuelve el motivo. **Copiar instrucciones para otro chat** sirve para usar cualquier
  otro modelo y pegar su respuesta. El resultado es un modelo quieto. Necesita LowPoly64 0.10.
- **Marioneta** añade un muñeco de espuma y pelo que respira, mueve los brazos, mira y
  habla. Elige uno de los que trae LowPoly64, o **Describir una nueva** para que el modelo
  de texto escriba su ficha. Se explica en [Marionetas](#marionetas).
- **Acabado** cambia cómo se pinta un objeto de LowPoly64. **Ilustrado (PS2+)** es el más
  equilibrado para dibujos. **Metal y brillo (PS3)** luce con luz de entorno. Un objeto del
  catálogo conserva su aspecto con **Original**.
- **Plano general** encuadra los objetos y ambos extremos de los recorridos.
  **Centrar en el reparto** deja que se recorte el fondo. **Acercamiento suave**
  entra en la escena. **Seguir al protagonista** y **Primer plano** siguen al
  primer personaje. El último acerca la cámara a la cara.
- Al elegir **Andar** o **Correr** al montar el plano, el editor propone recorridos
  separados para los dos intérpretes. Al añadir un solo modelo se carga su ciclo
  en el sitio. Marca el destino con los controles de movimiento del editor.

Pulsa **Reproducir**, revisa el resultado y usa **Guardar** o **Exportar MP4**.
Los modelos, las texturas y el movimiento quedan en archivos del espacio. Si
desconectas las herramientas, conservas lo creado. El montaje es geometría 3D
editable y se puede rodar desde otros ángulos sin generar fotogramas con IA.

## Marionetas

El modelo guardado es un GLB normal con la forma de espuma, más la ficha de la marioneta.
Vídeo 3D cose con esa ficha la tela, el pelo y la boca y mueve el muñeco. Otros programas
solo ven la forma lisa. Funciona igual en el editor y al exportar, y no necesita LowPoly64
instalado una vez creado el modelo.

- **Voz:** en **Voz y sincronía labial** elige el audio. La boca se abre con la voz. No hay
  que colocar labios ni cara. Los agentes usan `world3d.scene.talk` sin `kit_id`.
- **Mirada:** **Mira a** elige la cámara, el frente u otro objeto. Sin elegir, mira a quien
  esté hablando. En `world3d.scene.patch` es el campo `gaze`.
- **Encuadre:** no tiene piernas y no camina. Enséñala de cintura para arriba o detrás de
  una mesa o un muro.
- **Coste:** el pelo es lo más caro de dibujar. Sin tarjeta gráfica, un fotograma con dos
  marionetas a 960 × 540 tardó entre uno y tres segundos.

### Qué personaje usar

| Necesitas | Usa | Habla | Camina |
| --- | --- | --- | --- |
| Diálogo cercano con mucho carácter | Marioneta | Sí, con cualquier audio | No |
| Un actor de cuerpo entero | Skell, o tus personajes 3D de [Character Creator](../character-kits/HOWUSEIT.md) | Con un Character Kit o labios colocados | Sí |
| Un objeto o un figurante que no existe en el catálogo | Dibujar objeto | No | No |

## Conectar los programas una vez

Hazlo en el servidor con el entorno Python de HocusPocus activo, desde la raíz de la
instalación. Usa proyectos locales de confianza. El taller ejecuta su código para
leer el catálogo y construir los modelos. Las rutas de programas solo se configuran
en este equipo. Estas versiones se han probado en Linux.

| Herramienta | Versión probada | Preparación |
| --- | --- | --- |
| LowPoly64 | `7f57e58` con Node.js 24. Con `94cdd5d` (0.10.0) funciona todo salvo las marionetas. Con `791ab2c` faltan además el dibujo y los acabados | Dentro de su carpeta, ejecuta `npm ci --ignore-scripts`. Deben existir `object-api.js` y Three.js. |
| skell_characters | `b897e1a` con Godot 4.7.2 | Abre el proyecto en Godot una vez para importar sus recursos. También puedes usar `godot --headless --editor --path /ruta/skell_characters --import --quit`. |

Los proyectos y los ejecutables se instalan por separado. Conviene usar copias si
estás desarrollando los originales. Omite las opciones de la herramienta que no
uses. Si los motores están en el PATH del servidor, puedes omitir sus rutas.

```sh
python scripts/world_workshop.py configure --lowpoly64 /ruta/LowPoly64 --node /ruta/node
python scripts/world_workshop.py configure --skell /ruta/skell_characters --godot /ruta/godot
python scripts/world_workshop.py check
```

`configure` prueba el catálogo antes de guardar en `~/.config/hocuspocus/world_workshop.json`,
conservando los otros ajustes. `HOCUS_WORLD_WORKSHOP_CONFIG` permite elegir otro archivo.
Tienen prioridad las variables del proceso `HOCUS_LOWPOLY64_DIR`, `HOCUS_SKELL_CHARACTERS_DIR`,
`HOCUS_NODE_BIN` y `HOCUS_GODOT_BIN`. Usa rutas absolutas. Pulsa **Volver a consultar
herramientas locales** en el taller. Reinicia HocusPocus si cambiaste variables de
entorno o actualizaste el motor con el programa abierto.

| Motivo en el catálogo | Qué hacer |
| --- | --- |
| `configure` o `project` | Comprueba la carpeta raíz del proyecto y la configuración del usuario que arranca el servidor. |
| `npm_ci` o `godot_import` | Instala dependencias o importa los recursos según la tabla anterior. |
| `node` o `godot` | Indica la ruta del ejecutable con `configure`. |
| `engine` | Ejecuta `check --source skell` o `check --source lowpoly64` y contrasta las versiones. |

## Pedírselo al Mago o a un agente

> En el espacio de trabajo actual consulta el catálogo del taller 3D. Si están disponibles,
> monta una toma de cinco segundos en un huerto al atardecer. Luz saluda, Pipo baila y
> un molino gira detrás. Mantén visibles los pies. Enséñame un fotograma al principio y
> otro al final. Guarda la escena editable si no hay problemas.

En **Ask to the Wizard**, la acción es `world3d_templates`. La primera llamada es
`{"type":"world3d_templates","operation":"world3d.workshop.catalog","input":{}}`.
Espera la respuesta antes de elegir identificadores. En MCP usa el nombre de la operación
directamente en `/api/v1/mcp/series` o `/api/v1/mcp`. El sobre de lectura lleva
`{"version":1,"input":{"workspace":"default"}}`. Para escribir, añade `intent_id`
al mismo nivel que `version`. Si se pierde la respuesta, repite el mismo contenido con
el mismo identificador o consulta `world3d.receipt`. Usa un identificador nuevo al cambiar el plano.

| Operación | Uso | Resultado que se debe comprobar |
| --- | --- | --- |
| `world3d.workshop.catalog` | Opcionalmente filtra por `source`. Con `guide` (`object`, `actor`, `set` o `puppet`) devuelve solo las instrucciones para escribir el dibujo o la ficha. | `providers`, `available`, `presets[].id`, `actions`, `moods`, `styles`, `shapes`, `components`, `puppets`, `settings`, `lights` y `framings` según el proveedor. |
| `world3d.workshop.make` | Un solo modelo. Usa los campos de un elemento sin `id`, `position`, `to` ni `yaw`. | `model.file`, `slot` y `binding`. Para adjuntarlo a una toma, da un `object_id` libre a la copia de `binding` y úsala en `world3d.scene.patch`. |
| `world3d.workshop.compose` | Crea una toma nueva con `items`. | `scene.sceneId`, `scene.revision`, `scene.document`, `scene.pending`, `models`, `warnings` y `scene.warnings`. |
| `world3d.scene.patch` | Cambia encuadre, movimientos, sonido o efectos con `scene_id` y `base_revision`. | Conserva la nueva revisión. Un conflicto 409 exige leer el estado actual. |
| `world3d.scene.preview` | Solicita `still:true` con entre uno y tres tiempos en segundos y la revisión esperada. | Revisa la imagen del renderizador y la posición del reparto. |
| `world3d.scene.publish` | Guarda una versión con `scene_id` y `name`. | `scene.file` identifica el documento editable. La exportación a vídeo se hace aparte. |

Para llamar por HTTP usa `POST /api/v1/world3d/templates/commands` con JSON y añade
`operation` al sobre MCP. En ambos casos los datos útiles están en `result`.
La [autenticación LAN](../development/LAN_AUTH.md) y el acceso a MCP son independientes.

## Desde la terminal

El cliente lee el puerto de `app/settings/server-endpoint.json`. Para otra instalación
añade `--url` con la dirección de Studio. Usa la terminal local del servidor si has
activado la autenticación para otros equipos. En estos ejemplos de Bash se usa `jq`.

```sh
python scripts/world_workshop.py catalog --workspace default
```

Comprueba que los identificadores existen. Guarda el siguiente contenido como `molino.json`.

```json
{
  "setting": "meadow", "light": "day", "framing": "push",
  "duration": 5, "width": 1280, "height": 720, "seed": 7,
  "items": [
    {"id":"luz", "source":"skell", "preset":"anime_luz", "action":"wave", "mood":"contento", "position":[-0.84,0,1.7]},
    {"id":"pipo", "source":"skell", "preset":"fieltro_pipo", "height":1.39, "action":"dance", "position":[0.74,0,1.68]},
    {"id":"molino", "source":"lowpoly64", "preset":"windmill", "height":5.1, "position":[2.45,0,-3.85], "yaw":-20},
    {"id":"furgo", "source":"lowpoly64", "preset":"camper", "height":2.48, "position":[-3.14,0,-2.62], "yaw":28}
  ]
}
```

```sh
python scripts/world_workshop.py compose --workspace default --intent molino-01 --input molino.json > toma.json
jq '.result | {warnings, escena: (.scene | {sceneId, revision, pending, warnings})}' toma.json
jq '.result.scene | {scene_id:.sceneId, expected_revision:.revision, still:true, times:[0.5,4.5]}' toma.json |
  python scripts/world_workshop.py preview --workspace default --input - > ensayo.json
```

Tras revisar los fotogramas, guarda la toma.

```sh
jq '.result.scene | {scene_id:.sceneId, name:"El molino"}' toma.json |
  python scripts/world_workshop.py publish --workspace default --intent molino-guardar-01 --input -
```

Para construir un objeto por descripción, pide al LLM que transforme la petición en
una receta declarativa de LowPoly64. El taller acepta `design.parts` y `design.program`
en el lenguaje de objetos de esa herramienta. Por ejemplo, este cartel lleva las letras
dentro de la textura del GLB.

```sh
echo '{"source":"lowpoly64","design":{"name":"Hola","program":"sign=box(2,1.15,.22) | paint(#37334f) | print(sign,HOLA)"}}' |
  python scripts/world_workshop.py make --workspace default --intent cartel-01 --input -
```

Para algo que no existe en el catálogo, un agente pide primero `world3d.workshop.catalog`
con `{"guide":"object"}`. Con ese texto escribe un JSON con `name`, `palette` y `draw`, y lo
envía como `design`. `finish` acepta `psx`, `ps2`, `ps2plus` y `ps3`. `subject` indica si es
un objeto, un personaje en una pose o un decorado. Un rechazo nombra la pieza y la corrección.

```sh
echo '{"source":"lowpoly64","finish":"ps2plus","design":{"name":"Vaso","draw":["vaso #176A73 Y 0,0,0,32,28 0,10,0,38,34 0,30,0,22,18 0,41,0,36,32","tapa #995449 box 0,42,0 35,2,31"]}}' |
  python scripts/world_workshop.py make --workspace default --intent vaso-01 --input -
```

## Llevar un plano a otro equipo

En **Vídeo 3D**, pulsa **Transferir proyecto** junto a **Guardar**. También está en
el apartado **Avanzado** del inspector. La pantalla ofrece dos opciones.

- **Exportar paquete** guarda el plano que tienes abierto con sus modelos, cámaras,
  imágenes, audios y la miniatura del fotograma actual si se puede leer. Puedes
  cerrar el programa y abrir el ZIP en otra instalación de HocusPocus.
- **Importar paquete** comprueba el ZIP antes de añadir los planos al espacio
  elegido. Una vez importado, cierra la ventana y pulsa **Abrir** para escoger un
  plano. El plano que estabas editando se conserva hasta que elijas reemplazarlo.

Los modelos exportados ya contienen la acción. Para verlos y montar el plano en
otro equipo basta HocusPocus. Para crear otras acciones del mismo personaje habrá
que conectar Skell allí. Los HDRI y las tablas de color del espacio de trabajo se
incluyen. Los recursos de la biblioteca instalada y los ajustes de color integrados
conservan sus referencias y deben estar disponibles en el destino.

### Transferir varios planos desde un agente o la terminal

El servidor expone los mismos comandos HTTP tanto en Pinokio como en el modo
ligero. El ZIP admite hasta 32 planos, 256 MB comprimidos, 512 MB descomprimidos y
128 MB por archivo. Para exportar varios planos utiliza los nombres devueltos en
`scene.file` por `world3d.scene.publish`. La interfaz exporta el plano abierto.

| Petición | Contenido | Resultado |
| --- | --- | --- |
| `GET /api/v1/scene-packages/format` | Sin cuerpo | Formato, versión y límites. |
| `POST /api/v1/scene-packages/export` | JSON con `workspace` y `names` en orden de montaje o `documents`. Admite `title` y `previews` opcionales. | ZIP portable. |
| `POST /api/v1/scene-packages/preflight` | Bytes del ZIP como `application/zip` | `can_import`, `issues`, `documents`, `assets` y `unknown_fields`. |
| `POST /api/v1/scene-packages/import?workspace=destino` | Los mismos bytes del ZIP | `scenes`, `assets_created` y `assets_reused`. |

Usa la URL real de tu instancia en `HOCUS_URL`. El ejemplo supone que tienes dos
respuestas de publicación guardadas y que el espacio `destino` ya existe. Si la
instancia pide autenticación, incluye su cabecera habitual en cada petición.
Comprueba el informe antes de importar. Una segunda importación crea otros planos.

```sh
jq -s '{workspace:"default", title:"El molino", names:map(.result.scene.file)}' plano1.json plano2.json |
  curl -fsS -H 'Content-Type: application/json' --data-binary @- \
    "$HOCUS_URL/api/v1/scene-packages/export" -o molino.scene-package.zip

curl -fsS -H 'Content-Type: application/zip' --data-binary @molino.scene-package.zip \
  "$HOCUS_URL/api/v1/scene-packages/preflight" -o informe.json

jq -e '.can_import and (.documents | length == 2)' informe.json &&
  curl -fsS -H 'Content-Type: application/zip' --data-binary @molino.scene-package.zip \
    "$HOCUS_URL/api/v1/scene-packages/import?workspace=destino"
```

## Reglas para repetir un rodaje

- Los identificadores empiezan por una letra ASCII y admiten letras ASCII, números,
  guion y guion bajo, hasta 64 caracteres. Reserva `landscape` para el decorado.
- `position` y `to` usan metros en el orden X, Y, Z. Y sube y +Z mira al frente.
  `yaw` son grados. `height` en cada objeto son metros y en la escena son píxeles.
  Si omites la posición, el taller ordena los objetos detrás de los actores.
- `setting` admite `meadow`, `alpine`, `orchard`, `studio`, `cafe`, `observatory` y
  `city`. `seed` reproduce la distribución del paisaje exterior. `light` puede ser
  `day`, `golden` o `twilight`. Para mantener continuidad entre planos, conserva
  los mismos identificadores, recetas, posiciones, semilla y alturas.
- `framing` admite `wide`, `cast`, `push`, `follow` y `portrait`. Con los dos últimos
  puedes indicar `focus` con el `id` de un elemento. El formato vertical se elige con
  `width` y `height`, independientemente del tipo de plano.
- Skell acepta un `preset` o una `recipe` con un `pintor` disponible. Puedes ajustar
  `semilla`, `piezas`, `colores` y `rasgos` sobre el ejemplo. Cada GLB contiene una sola
  acción. `still` deja el personaje quieto. Para desplazarse usa `walk` o `run` y un
  destino, por ejemplo `{"id":"luz","source":"skell","preset":"anime_luz","position":[-2,0,1],"to":[2,0,1]}`.
  Si falta la acción al dar un destino, se elige `walk`. Revisa `pace_limited` o
  `sliding_actor` al ajustar la distancia y la duración. Los gestos se muestrean como
  poses y conservan la forma del personaje. El GLB no trae un esqueleto editable ni
  sincronización labial automática. Si la malla cambia de topología, prueba `still`.
- LowPoly64 anima las articulaciones que tenga la receta con `motion` y permite
  desactivarlas con `still`. No todos los objetos tienen articulaciones.
- El taller acepta entre 1 y 16 elementos, de 0,5 a 120 segundos, lados pares entre
  128 y 4096 píxeles y hasta 96 MiB de modelos únicos. Cada receta admite 24 KiB y
  12 niveles. Un modelo idéntico dentro de una toma se construye una vez.
- Se ejecutan adaptadores de CPU locales con un límite de 35 s por llamada. El visor y
  la exportación siguen usando el renderizador habitual de HocusPocus. Conserva en el
  mismo espacio el documento y los GLB a los que hace referencia.
