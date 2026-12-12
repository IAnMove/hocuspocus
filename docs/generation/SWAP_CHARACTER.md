# Generación · MiniMax H3

## Swap character

**Estado en HocusPocus (revisión: 2026-10-13): documentado; integración nativa
pendiente.** El LoRA de Alissonerdx sustituye el sujeto principal de un vídeo guía
por el personaje de una imagen de referencia, intentando conservar la escena,
la performance y el movimiento. Es una opción experimental de generación con
MiniMax H3 **Ref2VA**.

- **Archivo:** `minimax_h3_character_swap_v1.0_ref2va_r64_gl.safetensors`.
- **Trigger / prefijo del prompt:** `body_swap:`.
- **Entradas:** vídeo guía + imagen del personaje, preferiblemente de cuerpo entero.
- **Salida:** vídeo con la apariencia del personaje sobre la actuación del guía.

### Qué existe ya en HocusPocus

La revisión del código, docs, Studio, catálogos y pipelines no encontró este
archivo, el trigger ni un workflow específico de Character Swap. Sí hay opciones
relacionadas:

| Opción existente | Funcionamiento y diferencia |
| --- | --- |
| **Estudios → Reemplazar personaje** | Usa Viggle-Animate y un fotograma sustituto editado. Se documenta en [Adopción de WanGP 12.72](../development/WANGP_1272_ADOPTION.md#viggle). |
| **Generación directa → Editar → Recast** | Usa SCAIL-2 y mappings entre personas del vídeo y referencias; controles en [RecastControls.tsx](../../ui/src/components/Sidebar/RecastControls.tsx). |
| **H3 Ref2VA** | Ya acepta referencias de imagen, vídeo y audio, pero una referencia de vídeo nativa no equivale a la guía alineada que necesita este LoRA. |

Los grafos del [servicio H3 Legacy](../../app/services/minimax_h3_service.py)
usan `MiniMaxH3ReferenceToVideo` para referencias. Los motores
[H3 local](../../app/models/minimax_h3/minimax_h3_main.py) y
[H3 Advanced](../../app/models/h3_advanced/pipeline.py) tienen controles de vídeo
y edición, pero no se ha encontrado una ruta específica equivalente a
`MiniMaxH3AddGuide` para este swap en Ref2VA. El soporte general de LoRAs no
demuestra compatibilidad con este acondicionamiento ni con estos pesos.

Esta guía permite probar el workflow externo y reutilizar el resultado en
HocusPocus. No hay todavía un botón **Swap character** que lo ejecute en Studio,
ni un endpoint HTTP/MCP específico; no se ha validado una generación local con
este LoRA.

### Enlaces del autor

- [LoRA: ficha y archivo](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/loras/minimax_h3_character_swap_v1.0_ref2va_r64_gl.safetensors) · [descarga directa de los pesos](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/resolve/main/loras/minimax_h3_character_swap_v1.0_ref2va_r64_gl.safetensors).
- [Workflow ComfyUI](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/workflows/minimax_h3_character_swap_workflow.json) · [descarga directa del JSON](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/resolve/main/workflows/minimax_h3_character_swap_workflow.json).
- [Documentación y ejemplos de Character Swap](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/docs/character-swap.md).
- [Space de linoyts](https://huggingface.co/spaces/linoyts/minimax-h3-character-swap): demo externa; su configuración puede diferir del workflow.
- [Post original de Alissonerdx](https://x.com/Alissonerdx/status/2109749038773833731), publicado el 12 de octubre de 2026.
- [Head Swap: documentación](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/docs/head-swap.md) · [pesos](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/resolve/main/loras/minimax_h3_head_swap_v1.0_r32.safetensors).
- [Licencia específica de los pesos Character Swap](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/LICENSE_CHARACTER_SWAP.md).

### Cómo probarlo con MiniMax H3

1. En una instalación de **ComfyUI con soporte H3 Ref2VA**, importar el JSON del
   autor y resolver los modelos y nodos requeridos por el grafo. Descargar el
   LoRA principal en `ComfyUI/models/loras/` y seleccionarlo en el cargador
   **Character Swap (Guide Latent)**; adaptar las rutas `Downloads/` del ejemplo
   a la ubicación real de los archivos.
2. Conectar el **vídeo original como guía alineada**, mediante
   `MiniMaxH3AddGuide` con `frame_idx = 0`. El workflow también ofrece
   `BFS Shot H3 Conditioning` en modo `aligned guide (Add Guide)`. No sustituir
   esta entrada por una referencia nativa de vídeo.
3. Conectar la **imagen del personaje al canal nativo de referencia de imagen**
   de H3, como `<Picture 1>`. Identificar claramente el sujeto que debe cambiar
   si el vídeo tiene varias personas.
4. Comenzar el prompt con `body_swap:` y describir el aspecto que debe conservar
   la referencia y la actuación que debe aportar la guía. Los campos de H3
   siguen el [contrato de prompting](../minimax-h3-prompting.md).
5. Alinear resolución, relación de aspecto, FPS y fotogramas de salida con la
   guía. H3 usa longitudes `17n + 5` (5, 22, 39, 56, 73, 90, 107, 124…). Empezar
   con un plano corto y continuo. El planner BFS es opcional: puede utilizarse
   un cargador de vídeo nativo conectado a `Add Guide`.
6. Revisar identidad, manos, ropa, expresiones y continuidad antes de ampliar
   la prueba. Importar el MP4 aprobado en HocusPocus para montarlo en
   [Video Editor](../video-editor/HOWUSEIT.md) o reutilizarlo en una producción.

Ejemplo propio de intención del prompt para un personaje ilustrado; no sustituye
el prompt completo del workflow:

```text
body_swap:
subject_definitions: <Subject 1> is the illustrated explorer from <Picture 1>, wearing a yellow coat and round glasses.
summary: Replace the main performer in the guide with <Subject 1>.
retention_analysis: Keep the guide's staging and action; take the explorer's appearance from <Picture 1>.
detailed_description: The explorer follows the guide's turn and wave. Keep the coat, glasses and drawn style consistent throughout the shot.
overall_soundscape: Ambient room tone.
non_diegetic_music: None.
```

Adaptar también las instrucciones de estilo del workflow: su prompt de ejemplo
pide un resultado fotográfico, por lo que conviene editarlo si se busca conservar
una estética 2D. Es una hipótesis de prueba, no una garantía de fidelidad al dibujo.

### Experimental y combinación con Head Swap

Las notas del [anuncio original](https://x.com/Alissonerdx/status/2109749038773833731)
destacan que el LoRA ya está disponible y puede funcionar sorprendentemente bien
en algunos casos, aunque está lejos de ser perfecto. El autor invita a compartir
resultados y mejores combinaciones de **Turbo LoRA, sampler, scheduler y steps**.

Puede probarse junto con **Head Swap del mismo autor** para mejorar la
**likeness**, es decir, el parecido con el personaje de referencia. La
[guía de Character Swap](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/main/docs/character-swap.md#combining-with-head-swap)
también señala una posible mejora del lip-sync; ambas mejoras dependen del clip
y los settings y necesitan más pruebas. Head Swap tiene su propio trigger,
`head_swap:`; seguir su guía para pruebas independientes y conservar `body_swap:`
como punto de partida del workflow de Character Swap. No se ha validado aquí un
prompt que concatene ambos triggers.

Los detalles no visibles en una referencia parcial pueden inventarse. Los
ángulos difíciles, oclusiones, caras pequeñas, movimientos rápidos y clips
largos pueden producir cambios de identidad o parpadeo. La guía del autor está
orientada principalmente a personas y personajes humanoides.

### Settings de partida y aportaciones de la comunidad

Estos son **valores observados en el JSON del autor**, revisado el 2026-10-13,
no un preset validado en HocusPocus. Referencia reproducible:
[workflow en la revisión `83bf3a9a748319f17b3efc30d9bf10d31286ad06`](https://huggingface.co/Alissonerdx/Minimax-H3-ComfyUI/blob/83bf3a9a748319f17b3efc30d9bf10d31286ad06/workflows/minimax_h3_character_swap_workflow.json).

| Parámetro | Valor observado |
| --- | --- |
| Base | `minimax_h3_ref2va_pruned_int8_convrot.safetensors` |
| Character Swap | Fuerza `1.0` |
| Turbo | `minimax_h3_dmd_ref2va_8step_turbo_pruned.safetensors`, fuerza `1.0` |
| Sampler / scheduler | `euler` / `simple` |
| Steps / CFG | `8` / `1.0` |
| Head Swap opcional | Fuerza preparada `0.5`; nodo en bypass en el JSON revisado |

Los presets Turbo de HocusPocus pertenecen a sus propios motores; no se presupone
que sus LoRAs, formatos o schedules puedan trasladarse a este grafo.

**Registro abierto de mejores settings:** añadir pruebas comparables a esta
tabla cuando la comunidad las comparta. Mantener la misma guía, referencia y
seed al comparar; indicar qué mejora y qué empeora. Por ahora no hay un ajuste
comunitario validado en este proyecto.

| Aporte / evidencia | Turbo y fuerzas de LoRA | Sampler / scheduler / steps | Seed y resolución / FPS / frames | Resultado y límites |
| --- | --- | --- | --- | --- |
| Pendiente de aportaciones reproducibles | — | — | — | Sin prueba local |

Cada aporte debe incluir versión o revisión del workflow y del runtime, modelos,
hardware, prompt, guía y referencia utilizadas, y enlaces a comparativas cuando
se puedan compartir. Marcar si se probó Character Swap solo o con Head Swap.

### Idea: una actuación 3D como guía para un personaje 2D

Es una aplicación plausible para experimentar: **imagen 2D del personaje + vídeo
de un humanoide 3D girando o gesticulando → clip del personaje siguiendo esa
actuación**. El 3D aporta poses, cámara y movimiento; la imagen aporta identidad
y estilo. No hace falta tener previamente una malla 3D fiel del personaje 2D.

1. Preparar un humanoide con proporciones cercanas al dibujo y animarlo en
   **Animate / Vídeo 3D** o en otra herramienta. Exportar un MP4 con fondo simple,
   cámara fija y buena visibilidad del cuerpo; ver la
   [guía del compositor 3D](../3d-video-compositor/HOWUSEIT.md).
2. Probar clips separados: frontal → tres cuartos, perfil, giro posterior,
   saludo y gesto facial. Una órbita de cámara prueba vistas; un cuerpo que
   gira o mueve brazos y cara prueba actuación. Conviene distinguir ambos casos.
3. Aplicar el workflow con la misma imagen 2D y seed, revisar cada clip y, si
   mantiene bien la identidad, extraer fotogramas para un
   [kit de personaje](../character-kits/HOWUSEIT.md) revisado manualmente.

Una sola imagen no determina la espalda, el perfil oculto ni toda la ropa. Las
vistas obtenidas son propuestas generadas; este método no reconstruye geometría,
no produce por sí solo un rig y no garantiza «cualquier posición» coherente. El
H3 turntable de Character Creator ya explora vistas desde una imagen; el swap
sería una alternativa para dirigir explícitamente una actuación. Esta combinación
3D → personaje 2D queda como experimento pendiente de validación.

### Propuesta de integración en Studio

Añadir en generación una opción **Swap character — MiniMax H3 (experimental)**
con dos entradas explícitas, **vídeo guía alineado** e **imagen del personaje**,
fuerza del LoRA y Head Swap opcional. Un primer camino sería adaptar el grafo
del servicio ComfyUI H3 Legacy para incluir `Add Guide` y los cargadores de LoRA;
eso requiere comprobar nodos disponibles, formatos de pesos y consumo de memoria.
La alternativa es implementar el acondicionamiento equivalente en el motor
Ref2VA local, con validación de alineación espacial y temporal.

Conservar la cola, cancelación y biblioteca existentes; registrar los modelos,
trigger y settings en los metadatos para poder reproducir y comparar tomas.
Validar primero un clip corto con y sin Head Swap, y después la guía 3D. Esta
propuesta no cambia los pipelines Viggle/SCAIL ni declara el LoRA compatible con
los motores actuales sin esas pruebas.
