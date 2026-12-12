# Escenas procedurales, imágenes y modelos 3D

Para averiguar por qué se ha vuelto a generar una imagen, empieza por **quién la solicita y qué cambió en su entrada**. El editor de recetas y el motor de producción tienen dos formatos de entrada. Comparten motores y catálogos. Cada uno decide por separado qué trabajos necesita.

| Quiero… | Empiezo por… | Compruebo con… |
| --- | --- | --- |
| Probar dos planos sin arrancar el estudio | [Ejemplo del editor](examples/procedural-scene.json) | [Pruebas del editor con cola simulada](../../ui/tests/sceneRecipeAssets.test.mjs) |
| Saber cuántas imágenes, mallas y animaciones va a pedir una producción | [Ejemplo de production.run](examples/procedural-production.json) con `input.dry_run` | [Prueba del contrato de vista previa](../../tests/test_production_dry_run.py) |
| Entender por qué un objeto vuelve a pagar una etapa | [Plan y recuperación de modelos](../../app/services/production_assets/models.py) | [Reutilización e interrupciones](../../tests/test_production_model_reuse.py) |
| Añadir un tipo de decorado o cambiar una fachada | [Registro de decorados](../../app/services/production_assets/sets.py) | [Decorados y composición](../../tests/test_production_sets.py) |
| Montar una habitación sin generar imágenes | [Materiales de moldes](../../app/services/set_skins.py) o [habitaciones métricas](../../app/services/production_room_box.py) | [Materiales](../../tests/test_set_skins.py) y [cámaras de Series](../../tests/test_room_integration.py) |
| Encontrar el archivo de una función | [Mapa](../ARCHITECTURE_MAP.md) y búsqueda por ruta | [Pruebas de las herramientas](../../tests/test_dev_tools.py) |

## Prueba rápida

Durante la edición, busca el módulo afectado con `python scripts/dev/architecture_map.py --find room_paint` y ejecuta la prueba que reproduce el cambio. Para comprobar solo la puerta basta con `python -m pytest -q tests/test_room_box.py -k changes_only_the_door`.

Cuando toques varias etapas a la vez, desde la raíz y con las dependencias de la aplicación y de `ui`, ejecuta la batería de escenas.

```bash
python scripts/dev/gates.py --procedural
```

Comprueba las dos rutas con colas simuladas, directorios temporales y recursos sintéticos. No arranca Studio ni instala dependencias. Los informes detallados quedan en `.dev-gates/procedural-python.log` y `.dev-gates/procedural-ui.log`. Si falta Node o `tsx`, el comando lo indica y conserva el resultado de Python.

Para ubicar un módulo o repetir solo una parte del recorrido, usa estos comandos.

```bash
python scripts/dev/architecture_map.py --find production_assets
python scripts/dev/architecture_map.py --find sceneRecipe
python scripts/dev/architecture_map.py --find room_patterns_views.json

python -m pytest -q -p no:cacheprovider tests/test_production_dry_run.py -k documented_production
python -m pytest -q -p no:cacheprovider tests/test_production_model_reuse.py tests/test_production_sets.py tests/test_set_skins.py tests/test_room_integration.py

cd ui
node_modules/.bin/tsx --tsconfig tsconfig.app.json --import ./tests/setupI18n.ts --test tests/sceneRecipe.test.mjs tests/sceneRecipeAssets.test.mjs tests/sceneRecipePolicyPanel.test.tsx
```

La búsqueda acepta parte de una ruta y enseña hasta tres pruebas relacionadas. Incluye los importadores directos del editor. Para una revisión más amplia consulta [el flujo de desarrollo](../DEV_WORKFLOW.md). El marcador de medios externos de las pruebas de aceptación solo se activa con `--anthem-fixture=DIR`. Para el trabajo ordinario basta el conjunto sintético.

## Qué sucede en producción

```text
production.run
  ├─ production_spec.prepare_plan                 entradas, estilo y calidad
  ├─ production_dry_run + production_quality_gate comprobaciones y usos por plano
  └─ production_models.make_models               ejecución por etapas
       ├─ producción de imágenes en lote
       │    ├─ referencia aislada → malla → rig y clips → modelo para los planos
       │    └─ piezas del decorado → composición → fondo para los planos
       ├─ GLB propio → preparación → rig opcional
       └─ materiales procedurales → composición sin generador de imágenes
```

[production_spec.py](../../app/services/production_spec.py) reúne el esquema de entrada, la preparación común y la validación para ejecución. [music_production.py](../../app/services/music_production.py) mantiene los puntos de entrada y los nombres públicos. [production_assets/report.py](../../app/services/production_assets/report.py) calcula el desglose. [production_template_fit.py](../../app/services/production_template_fit.py) recorre las asignaciones de modelos a papeles de plantilla, grupos y planos de relleno. La validación también usa ese recorrido.

El [ejemplo completo](examples/procedural-production.json) es el argumento de la operación `production.run`. Mantén `input.dry_run` en `true` para inspeccionarlo. El primer plano usa `product-orbit` y el segundo `dance-stage`. Los dos comparten un trompo y el mismo despacho. En `result.procedural_assets` se obtiene lo siguiente.

| Campo | Resultado | Por qué |
| --- | --- | --- |
| `first_pass.images` | 2 | Una vista aislada del trompo a 1024 × 1024 y la pared del fondo a 1536 × 768 |
| `first_pass.meshes` | 1 | La malla de TRELLIS.2 sirve en los dos planos |
| `first_pass.rigs` | 1 | Se prepara el perfil `prop` con el clip `spin` |
| `sets.study.images` | `{"wall_back":"1536x768"}` | La madera del suelo y la vista nocturna de la ventana se calculan en la escena |
| `models.toy.uses` | `first` y `turn`, ambos en `subject_1` | Se puede seguir el recurso hasta la plantilla que lo usa |

**Cómo leer la estimación.** Cuenta las primeras solicitudes de los modelos y decorados declarados partiendo de cero, incluso los que aún no tienen un plano asignado. Una entrada con `uses: []` merece revisión antes de generar. Se excluyen cachés, reintentos, saneado de costuras, rig alternativo, música, retratos del reparto y render final. El recuento no determina segundos ni coste económico. La disponibilidad real de motores, memoria y cola se comprueba al ejecutar. `image_model: "auto"` deja la elección a la máquina. `room_default` usa la política de [set_defaults.json](../../app/shared/set_defaults.json).

Si `blocking` indica una entrada inválida, corrige el campo y repite la vista previa. `allow_thin` permite ciertas excepciones de ritmo. Los errores estructurales y de archivos siguen bloqueando. `procedural_assets.blocked` evita mostrar números engañosos cuando falta una entrada. Una vista previa parcial puede omitir campos que sí se exigen al ejecutar una producción completa.

El nuevo bloque muestra identificadores de usuario, usos y parámetros, sin copiar rutas ni textos de generación. **El informe completo puede contener datos privados.** Por compatibilidad, `sets.*.prompt_sent` conserva el texto que recibiría el generador y otros mensajes pueden incluir nombres o rutas. Usa ejemplos inventados para comunicar incidencias.

### Qué vuelve a ejecutarse

| Cambio sobre una producción guardada | Trabajo esperado |
| --- | --- |
| Altura de un modelo | Solo se actualiza la escala al componer la escena |
| Tempo de la canción | Se vuelven a animar las mallas con clips afectados |
| Perfil o lista de clips | Se reutiliza la malla si su preparación sigue siendo válida. Pasar a humanoide puede exigir otra pose |
| Solo `model_id` local | Se conserva la imagen de referencia si todavía existe. Se solicita otra malla y, si procede, el rig |
| Archivo de referencia o GLB sustituido bajo el mismo nombre | Cuando el archivo está disponible localmente se compara su contenido con SHA-256 |
| Una fachada, una pared o una pieza de parallax | Solo se piden las piezas cuya petición efectiva cambió. Un cambio de orden que altere la semilla también cuenta |
| Escala de repetición de una baldosa o velocidad de una ventana | Se reaplica el material. La textura ya corregida sigue siendo válida |
| Fallo tras crear la malla, antes del rig | La reanudación continúa con la malla. El registro de clips marca el final de la etapa |
| Fallo explícito de generación de malla | El reintento puede pedir un dibujo nuevo. Un fallo de rig conserva la malla |

Si el registro de intentos está dañado, la comprobación indica el campo y se detiene antes de enviar trabajo. Una ruta a una imagen en el campo que debería contener el GLB obliga a recuperar la malla a partir de la referencia válida.

La identidad de la imagen incluye encuadre, texto, referencia, tamaño, semilla, modelo y pasos efectivos. Consulta [pictures.py](../../app/services/production_assets/pictures.py) antes de cambiar una decisión de encuadre. Las claves de imagen, malla y rig se guardan por separado. Un GLB local se referencia con una ruta relativa del espacio de trabajo, por ejemplo `pack/toy.glb`. Las URL antiguas que solo apuntan a una subida externa al directorio de trabajo pueden depender de la validación de Studio.

### Elegir el tipo de modelo

- En `spec.models`, `prompt` describe el objeto, `from` selecciona una referencia existente y `glb` evita dibujar y crear una malla. Un personaje que viene del reparto usa por defecto una pose humana. La descripción de un humanoide sin referencia se conserva al pedir la pose en T.
- Con `model_id` se solicita un **motor de malla local** del [catálogo 3D](../../app/shared/local_models_3d.json). Incluye variantes de Hunyuan3D, TRELLIS.2 y Pixal3D. Si omites el campo, se conserva el proveedor activo, que puede ser remoto. `image_model` e `image_steps` seleccionan por separado la imagen de entrada.
- `rig` admite `none`, `humanoid`, `prop`, `vehicle`, `quadruped`, `flying` y `serpentine` en producción. Consulta [los perfiles y clips procedurales](../../app/shared/rig_profiles.json) y [la selección del catálogo de rig](../../app/services/rigging/catalog.py). El catálogo de herramientas también contempla perfiles que no se ofrecen en este formato.
- Se aceptan hasta 40 modelos por producción, de los que hasta 12 requieren crear una malla. Hay un máximo de 12 decorados. La validez de una opción en el catálogo no implica que sus pesos estén instalados.

## Escenarios y superficies

Hay seis salidas. Separa las decisiones de aspecto de las peticiones que sí requieren generación.

| Entrada en `spec.sets` | Qué se prepara | Dónde cambiarlo |
| --- | --- | --- |
| `prompt` y `staging` | Fondo pintado. `floor` deja suelo libre, `backdrop` pide una vista lejana y `none` respeta el texto | [pictures.py](../../app/services/production_assets/pictures.py) |
| `kind: "diorama"` | Cada fachada, el cielo y, según el material, el suelo | [production_diorama.py](../../app/services/production_diorama.py) |
| `kind: "parallax"` | Capas de profundidad y suelo | [production_parallax.py](../../app/services/production_parallax.py) |
| `kind: "room"` con `mold` | Paredes, aberturas, objetos anclados, marcas y cámaras | [production_rooms.py](../../app/services/production_rooms.py) |
| `kind: "room"` con medidas o placa | Habitación métrica, texturas y recortes | [production_room_box.py](../../app/services/production_room_box.py) |
| `kind: "splat"` | Archivo local `.ply` o `.spz` aportado | [production_splat.py](../../app/services/production_splat.py) |

En una habitación con molde se pueden combinar materiales. El [catálogo compartido](../../app/shared/room_patterns_views.json) define nombres y escalas. Una vista solo tiene sentido en una ventana declarada por el molde.

```json
{
  "kind": "room",
  "mold": "despacho",
  "skin": {
    "floor": {"pattern": "wood", "color": "#896548", "tile_m": 0.9},
    "window_view": {"view": "road_dawn", "speed_mps": 8},
    "wall_back": {"color": "#e6ddd1"}
  }
}
```

Esta combinación solicita cero imágenes. Sustituye la última entrada por `{"image":"Plain pale panels"}` para pedir solo la pared. Una textura con texto puede necesitar pases adicionales de reparación de bordes. Si la unión todavía se nota se usa una imagen ajustada una sola vez y aparece el aviso `seam_fallback`.

En una habitación métrica, `engine` conserva por defecto el valor `ai`. Para construir las superficies localmente usa una entrada como esta.

```json
{
  "kind": "room", "engine": "procedural", "prompt": "plain studio",
  "size": {"w": 4, "d": 5}, "floor": "oak boards", "walls": "white plaster"
}
```

Con este motor cada objeto de `props` necesita su recorte. Una habitación con placa usa los metadatos de los archivos ya resueltos, por ejemplo `plate.back` con `file`, `w` y `h`. El modo `ai` también reutiliza recortes aportados.

En Series, [series_sets.py](../../app/services/series_sets.py) valida primero los archivos y las aprobaciones. `series.location.set3d` admite `{"image":"location"}` para una imagen de localización aprobada. Espera al estado `completed` en `series.location.set3d.status`. Durante una sustitución se conserva la última versión utilizable. Las cámaras se compilan antes de guardar sus plantillas y la publicación solo cambia la localización si el intento sigue vigente. Si falla, la toma aprobada anterior sigue disponible.

### Habitaciones guardadas y reintentos

[room_paint_plan.py](../../app/services/room_paint_plan.py) calcula las peticiones de cada superficie. [room_paint.py](../../app/services/room_paint.py) comprueba las huellas de los archivos y pide juntas las piezas pendientes. `scene3d.room.paint.status` distingue `painted` y `reused`. Para reintentar después de un fallo, vuelve a llamar a `scene3d.room.paint` con un `intent_id` nuevo. El mismo identificador externo devuelve su recibo original. Si solo falta el GLB, se reconstruye con las superficies disponibles.

[room_store.py](../../app/services/room_store.py) publica juntos el GLB, las texturas y el registro. Si falla la escritura, restaura los archivos previos. Esta recuperación cubre errores de publicación durante la ejecución. Un apagado brusco puede requerir reconstruir el resultado.

Los moldes de Series usan [set_skins.py](../../app/services/set_skins.py). La caché y el bloqueo de construcción son propios de cada espacio de trabajo. Tras un fallo confirmado, otro intento aprovecha los archivos válidos y cambia el identificador de las imágenes pendientes. Si se perdió la respuesta de la cola, conserva el identificador previo para evitar duplicados.

La carpeta local `pinokio_agent/skills/api/hocuspocus/output/` contiene salidas de trabajo y se excluye de Git. Mantén fuera de los commits los medios generados y los datos de clientes.

## Editor de recetas

El [segundo ejemplo](examples/procedural-scene.json) se abre como receta del editor. Usa `assets`, `scene` y `shots`. El nombre `studio.png` es ficticio y se da por resuelto en la prueba. Para una sesión real debe existir en el espacio de trabajo seleccionado. La relación importante entre las dos entradas de la receta es esta.

```json
[
  {"id": "hero", "kind": "model3d", "model_id": "trellis2", "imageAssets": {"front": "design"}},
  {"id": "design", "kind": "image", "prompt": "A green wooden toy"}
]
```

`hero-arrival` y `character-turntable` comparten `hero`. Aunque el modelo se declare primero, se resuelve `design` una vez y luego se construye una malla. Una referencia destinada solo al modelo se prepara cuadrada. Si también se muestra en el plano conserva el formato de la escena.

- [sceneRecipe.ts](../../ui/src/lib/sceneRecipe.ts) es la entrada al formato. [schema.ts](../../ui/src/lib/sceneRecipe/schema.ts) publica el esquema y [inputs.ts](../../ui/src/lib/sceneRecipe/inputs.ts) verifica identificadores, orígenes, perfiles y vistas.
- [shots.ts](../../ui/src/lib/sceneRecipe/shots.ts), [layers.ts](../../ui/src/lib/sceneRecipe/layers.ts) y [compileLayers.ts](../../ui/src/lib/sceneRecipe/compileLayers.ts) preparan composición y movimiento. Si el primer plano especifica capas o una plantilla con `plate`, se puede omitir `scene.layers`. Los controles de cámara se calculan aunque haya capas con nombres reservados.
- [assetPlan.ts](../../ui/src/lib/sceneRecipe/assetPlan.ts) ordena las referencias antes del modelo. `imageAssets` admite `front` y, en motores multivista compatibles, `left`, `right` y `back`. TRELLIS.2 y Pixal3D reciben una sola frontal, sin `preset` ni `prompt` de malla. Un modelo del editor usa `rig_profile` para el rig procedural. Producción usa `rig`.
- [sceneRecipeAssets.ts](../../ui/src/lib/sceneRecipeAssets.ts) ejecuta el plan. [imageGeneration.ts](../../ui/src/lib/imageGeneration.ts) separa envío y seguimiento de imágenes. Repetir una consulta de estado que falló no vuelve a enviar la petición original. El espacio de trabajo y los ajustes se fijan al inicio.
- [RecipePlanningControls.tsx](../../ui/src/features/scene3d/RecipePlanningControls.tsx) presenta la intención y las opciones de generación. [requestPlan.ts](../../ui/src/lib/sceneRecipe/requestPlan.ts) fija el inventario, la política y el espacio para la petición de texto y sus dos posibles reparaciones.
- [SceneRecipePanel.tsx](../../ui/src/components/Sidebar/SceneRecipePanel.tsx) conserva las fuentes ya resueltas cuando falla una etapa. [rigHistory.ts](../../ui/src/lib/sceneRecipe/rigHistory.ts) recuerda la malla original **durante esa sesión del panel y ese espacio**. Los borradores del editor quedan separados por espacio de trabajo mientras el panel permanece abierto. La preparación del asistente se descarta al cambiar de espacio. Al desmontar el panel se pierden los borradores y ese historial. Una fuente `source` ya resuelta tiene prioridad. Para redibujar desde el texto hay que quitar la fuente de las etapas que deban cambiar.
- `provided_only` se reserva para archivos proporcionados. Al cancelar se interrumpen la espera y los envíos siguientes. Los trabajos ya admitidos pueden terminar en el servidor. Si el servidor devuelve `leftover` o `interrupted`, el editor muestra el aviso de recuperación y deja de consultar ese trabajo.

## Revisión y siguientes cambios

Se usaron entradas inventadas, colas simuladas y comprobaciones del código. Las cifras siguientes son recuentos de solicitudes de los escenarios de regresión. La calidad artística y la velocidad de inferencia requieren otras pruebas.

| Problema que se reproducía | Efecto tras la corrección | Prueba clave |
| --- | --- | --- |
| Solo cambiaba el tempo y se rehacían cuatro imágenes, tres mallas y dos rigs | Cero imágenes, cero mallas y dos rigs | `test_tempo_reuses_scenery_rigid_models_and_meshes_but_retimes_animated_models` |
| Cambiar una puerta encargaba cuatro imágenes | Una petición para la puerta y tres superficies reutilizadas | [Pintura de habitaciones](../../tests/test_room_box.py) |
| Editar una fachada repintaba cuatro piezas | Una imagen, sin repintar el resto | `test_a_diorama_repaints_only_the_changed_facade_and_recovers_missing_geometry` |
| Una entrada inválida al final podía llegar después del primer envío | Validación de todo el lote antes de admitir trabajos | [set_generation](../../tests/test_set_generation.py) |
| Un fallo al preparar la última cámara dejaba seis plantillas escritas y se perdían aprobaciones | Todos los ángulos se compilan antes de guardarlos y se conserva la versión publicada | `test_a_failed_replacement_preserves_the_previous_room_and_approvals` |
| Cancelar la planificación dejaba la petición activa y podía enviar otra corrección al modelo | Se cancela la espera y se descartan respuestas tardías al cambiar de espacio | [Panel de recetas](../../ui/tests/sceneRecipePolicyPanel.test.tsx) |
| Un identificador de cámara repetido podía bloquear el editor | Se elige un nombre libre y se conservan las capas existentes | [sceneRecipe](../../ui/tests/sceneRecipe.test.mjs) |

### Orden propuesto para continuar

1. **Aislar el envío de trabajos en Studio.** Empezar por [generationSlice.ts](../../ui/src/stores/generationSlice.ts) y [outputRestoreSlice.ts](../../ui/src/features/studio/store/outputRestoreSlice.ts). Extraer primero la transformación de ajustes a petición y la lectura de metadatos a ajustes. Comprobar ida y vuelta con entradas sintéticas de Qwen, H3 y referencias. Dejar la cola y la actualización visual en las funciones actuales hasta que esos contratos estén fijados.
2. **Separar el montaje del vídeo de la planificación del director.** En [director_pipeline.py](../../app/services/director_pipeline.py) partir de `_run_video_generation` y separar la selección de tomas, la preparación de parámetros y el seguimiento de trabajos. Cerrar la primera extracción cuando una interrupción entre dos tomas pueda reproducirse sin servidor y conserve la primera.
3. **Añadir trazabilidad sin contenido.** Para cada etapa registrar solamente tipo, duración, recuento y causa de reutilización o invalidación. Comparar lo previsto con las solicitudes efectivamente admitidas. Evitar texto libre, rutas, imágenes y nombres de cliente en las mediciones.
4. **Mantener una entrada pública por área.** Al mover una nueva responsabilidad, conservar temporalmente los imports anteriores, añadir la prueba que reproduce el problema y actualizar el selector de pruebas. Al dar de alta un decorado, declarar su validación, piezas y composición en `SET_KINDS` y comprobar que el trabajo previsto coincide con el enviado.

Para el desarrollo cotidiano, una prueba de éxito debe tener una compañera de cambio mínimo o de interrupción. Medir qué se volvió a pedir suele detectar regresiones que pasarían desapercibidas comprobando solo que existe un archivo final.
