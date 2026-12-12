# Auditoría de animación y montaje asistido

## Conclusión

El principal riesgo para la continuidad era elegir una plantilla por el tema del diálogo sin comprobar quién cabe en el plano, qué dibujo puede hablar y qué versión se usará. Ahora el agente puede verificar esos datos antes de generar voces o exportar. La composición final sigue necesitando revisión visual.

## Qué puede utilizar el agente

| Recurso | Cómo identificarlo | Qué comprobar al montar |
|---|---|---|
| Personaje 2D | `characters.list` o `series.guide` con la serie | `animation.cutout` enumera las poses. Revisar aprobación, orientación, dimensiones y transparencia cuando consten. |
| Estilo y boca | `style`, `animation.stylePreset` y `animation.flatRig` | El kit admite `cutout`, `children-illustration` y `anime-2d`. Tanto `paper-cutout` como `graphic-novel` se guardan como `cutout`. La técnica registrada puede ser `paper`, `ink` o `warp`. Si falta el historial, el estilo de creación queda sin determinar. |
| Recorte que habla en una escena 3D | `scene3d.cast` enlaza cada `characterId` con un `objectId` y una pose | Comprobar `mouths`, `missingSounds`, `mouthAnchor` y `blink` para esa pose. Un oyente necesita imagen si ocupa un hueco vacío. Una voz en off puede quedar sin objeto. |
| Modelo 3D | `animation.model3d` y `scenes.assets.inspect` sobre el archivo | La configuración facial, el esqueleto y los clips son datos independientes. Los perfiles de rig son humanoide, cuadrúpedo, volador, serpentino, objeto y vehículo. Usar los clips compatibles con el perfil. |
| Vídeo importado o generado | Tipo de plano `video` o `generated` | Revisar el metraje, el sonido y el corte. Estas tomas no pasan por la animación de bocas de los recortes de Series. |

El catálogo revisado tiene **48 plantillas 2D**. El recomendador musical cubre 27. Para las 15 de cine y 6 espaciales, buscar también en `scenes.catalog`. Los dos huecos del recomendador musical son un límite de esas plantillas. El reparto 2D de Series admite hasta ocho entradas.

En 3D hay **823 plantillas y 30 escenarios**. De las 853 fichas, 642 se diseñaron para modelos, 131 para recortes y 80 carecen de un tipo de actor asignado. El medio original sirve de filtro. Series puede adaptar un hueco de modelo para que hable un recorte. Solo cinco fichas integradas ofrecen al menos tres posiciones de persona libres según los identificadores del catálogo. Los fondos, los objetos genéricos y los actores ya incluidos no cuentan como huecos libres.

## Fallos corregidos y cómo comprobarlos

| Riesgo observado | Comprobación disponible |
|---|---|
| Una plantilla de dos sujetos se ofrecía para cuatro personas. | Separar `speakers` de `cast_size`. Revisar `castSlots` en orden, primero los protagonistas. Con un tamaño explícito, una búsqueda sin capacidad suficiente devuelve una lista vacía y una explicación. |
| El agente perdía los motivos de selección y las palabras sin coincidencia. | El asistente muestra motivos, huecos, avisos y términos desconocidos. Si se aplica una composición de diálogo a un grupo con una sola voz, lo indica. |
| El indicador `rigged` podía corresponder a dibujos pendientes o a otra pose. | Usar los datos por pose. Se excluyen parches de otra imagen y se avisa de bocas incompletas, anclaje por defecto, pose pendiente o fondo opaco conocido. |
| Una vocal fonética podía activar una boca cerrada. | La señal `viseme: "A"` abre la boca. El código Rhubarb `value: "A"` corresponde a labios juntos. Se prueban también E y F. |
| Una voz podía ir a otra copia del personaje y un oyente podía desaparecer. | `castIndex` debe señalar al personaje que pronuncia la línea 2D. Cambiarlo invalida la toma anterior. En 3D se acepta un índice antiguo válido con un aviso y se guarda el hablante por nombre. Las habitaciones de dos plazas requieren dividir el plano o usar una escena de grupo si hay más personajes. Se comprueban identidades duplicadas y se rellenan los huecos pendientes de los oyentes respetando modelos ya colocados. |
| Una revisión nueva del personaje podía cambiar el rostro de un episodio anterior. | Comparar `kitRevision` con `kitPins` del episodio. La escena usa la revisión seleccionada y rechaza una revisión ausente. |
| Al reexportar un modelo se podía reproducir otro movimiento. | Para archivos locales se verifican índice y nombre, también en secuencias. Ante nombres repetidos se exige la pareja exacta. La producción comprueba los movimientos solicitados antes de generar el modelo. |
| En las letras animadas se superponían palabras de distinto ancho. | El pintor 2D alinea la línea completa, respeta el ancho máximo y coloca el resaltado de karaoke desde el borde izquierdo de cada palabra. Se compararon los mismos fotogramas antes y después. |

## Ejemplo de decisión

Para una conversación con una persona hablando y dos escuchando, enviar esta entrada a `world3d.templates.suggest` en el espacio de trabajo correspondiente.

```json
{"workspace":"studio","speakers":1,"cast_size":3,"limit":1}
```

En el catálogo integrado se obtiene `dialogue-triangle`. Usar los identificadores devueltos en el guion de Series. El siguiente fragmento supone que existen la escena y los personajes.

```json
{
  "scene": "reunion",
  "kind": "3d",
  "scene3d": {
    "template": "dialogue-triangle",
    "cast": [
      {"characterId": "ana", "objectId": "subject_1"},
      {"characterId": "leo", "objectId": "subject_2"},
      {"characterId": "sol", "objectId": "person_3"}
    ]
  },
  "lines": [{"who": "ana", "es": "¿Seguimos?"}]
}
```

1. Consultar las poses, las voces por idioma y las versiones. Inspeccionar los archivos por su nombre exacto. En imágenes, `alpha` indica canal y `hasTransparency` indica transparencia medida. Descartar recortes totalmente invisibles. En modelos, revisar `animationReadable` y `clips`.
2. Ejecutar `series.episode.from_script` con `check: true` y revisar los avisos por plano. Si la localización limita el espacio a dos actores, dividir la acción entre plano y contraplano o elegir una composición de grupo.
3. Comprobar el principio, el centro y el final de la toma. Revisar el fondo pendiente, los pies, las miradas, el tamaño de las caras y si un giro de cámara oculta al hablante. Ver y escuchar la toma con sus recursos finales antes de aprobarla.

## El Director antes del render

Para varios planos, usar `world3d.templates.plan` con `cast_size` y, si importa el medio original, `authored_for` en cada plano. Revisar los `castSlots` de la primera opción y de cada alternativa. Una habitación recurrente tampoco puede saltarse estos filtros. Si faltan posiciones, separar el grupo en dos planos o mantener una voz fuera de campo.

En 2D, `series.shot.direct` calcula cuatro encuadres sin modificar el proyecto. La consulta es opcional. El render de ejemplo de Luz de Guardia lee los fotogramas de cámara. Studio no aplica automáticamente esa cámara ni los gestos. El reparto se da de fondo a primer término. Las coordenadas de pantalla y el tamaño van en porcentajes. La cara es un rectángulo relativo a la imagen. Los tiempos se miden en segundos.

```json
{"workspace":"luz-de-guardia","duration":3,"mood":"wonder","cast":[
  {"id":"nilo","file":"nilo.png","x":32,"feet":96,"height":80,"face":[31,19,73,46],"facing":"right"},
  {"id":"pipa","file":"pipa.png","x":68,"feet":78,"height":70,"face":[22,23,63,53],"facing":"left","gait":"glide"}],
 "lines":[{"who":"pipa","start":0.4,"end":2.4}],"restage":true}
```

Aplicar `positions`, interpolar `camera.keys` y programar las reacciones de `gestures`. Cada posición de cámara compara las siluetas y la zona de cara con el marco y con los personajes que pasan delante. Sin archivo usa una silueta aproximada. Con `restage` compara también una distribución uniforme cuando hay problemas y nadie tiene un recorrido. Respeta las trayectorias existentes. Los contactos explícitos del mismo pie permiten avisar de desplazamientos durante su apoyo. Sin estos datos el aviso se limita al riesgo de deslizar un recorte inmóvil.

## Alcance de las pruebas

Se comprobaron las 853 fichas y 200 combinaciones de voces, personas visibles y filtro de medio. Todas las sugerencias con tamaño explícito ofrecieron suficientes posiciones. Las pruebas recorren el guion, la asignación del reparto, los visemas, los clips y la creación de escenas temporales de tres y cuatro personajes. Las previsualizaciones con marcadores comprueban la colocación y el movimiento de cámara. En la interfaz, `labs.character_kit.animation` resume las poses aprobadas y las que cubren todos los sonidos del kit activo.

Se probaron la edición y exportación 2D con letras y efectos y la exportación de 12 fotogramas de un GLB en movimiento a 24 fps. Las pruebas de navegador cubren bocas, diálogo 3D, guardado de personajes, revisión de plantillas y edición de planos.

La inspección de modelos lee metadatos de hasta 64 MiB y muestra los primeros 128 clips con su índice. No evalúa la deformación de la malla. La medición de transparencia con canal alfa se limita a 16.777.216 píxeles. Un valor ausente queda sin verificar.

El capítulo de prueba [Luz de guardia](../../scripts/examples/luz_de_guardia/README.md) combina un decorado 3D y tres personajes 2D. El Director evaluó 16 planos con reparto y se conservó deliberadamente un primer plano de Nilo que corta el cuerpo. Los planos generales del faro y el inserto de los destellos tienen su propia cámara. La estimación de visibilidad usa muestras, una pose por personaje y las cajas indicadas por el autor. No detecta caras, pies ni fonemas en el vídeo terminado. Los gestos, giros, efectos y recorridos añadidos por el animador requieren revisar el resultado final.

La [guía de recursos procedurales](PROCEDURAL_ASSETS.md) describe la separación entre plan, generación, archivos y composición. Para repetir un montaje con cambios, empezar con `production.run` y `dry_run` y comprobar qué etapas se reutilizarán.
