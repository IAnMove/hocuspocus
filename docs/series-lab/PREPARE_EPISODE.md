# Preparar un episodio en Series Lab

Prueba primero un plano corto. Así puedes revisar el encuadre, el reparto y el diálogo antes de dedicar tiempo a un capítulo entero.

## Desde el estudio

1. Abre un episodio en **Series Lab → Planos** y pulsa **Preparar episodio**. Espera a que se guarden las ediciones pendientes. El diagnóstico no graba voces ni genera vídeo.
2. Mira el número de planos listos y los avisos de cada personaje. Comprueba la pose, la boca y la voz del idioma de destino. Una voz en off necesita audio, pero no ocupa un sitio en el decorado.
3. Despliega un plano y compara encuadres con figuras de referencia. Elige solo los que quieras cambiar. Si ya hay una habitación construida, se ofrecen sus cámaras compatibles. Si el personaje está solo, se descartan los contraplanos vacíos.
4. Pulsa **Guardar selección**. Se habilitan los métodos de producción necesarios y se mantiene la composición 2D. Puedes usar **Deshacer cambios** mientras la serie siga en esa revisión. Una edición desde otra ventana obliga a comprobarla de nuevo.
5. Corrige las referencias que falten y pulsa **Volver a comprobar**. Prueba un plano listo, revisa su toma y decide si quieres continuar con los demás. Guardar un encuadre no aprueba ninguna toma.

Las propuestas respetan las tarjetas, los planos diseñados a mano, las tomas existentes y el trabajo en curso. Los planos sencillos de las plantillas 2D pueden recibir una opción 3D. Una silueta de referencia solo muestra dónde irá el personaje. Si usas un recorte, revisa que incluya el cuerpo que quieres ver. Las caras generadas para colocarse sobre un modelo se señalan si falta el cuerpo en 3D. Para conservar un modelo al hablar, vincula su cara a la misma ficha que usa el plano.

## Pregunta al mago

Abre el episodio, guarda los cambios y prueba este encargo.

> Revisa el episodio actual. Dime qué planos están listos, qué necesita cada personaje y qué cámara propones para el plano 4. Espera a que elija antes de cambiar nada.

Tras ver las opciones, puedes pedirle que guarde un encuadre concreto. El Mago usa `prepare_series_episode` para leer y `stage_series_episode` con `confirm: true`, los identificadores de la serie y del episodio, la revisión y las elecciones para guardar. Una nueva consulta confirma qué ha quedado listo.

## Con un cliente MCP

Conecta el cliente a `/api/v1/mcp/series` o `/api/v1/mcp`. Sustituye los identificadores de ejemplo por los de tu proyecto. Llama a `series.episode.prepare` con este argumento.

```json
{"version":1,"input":{"workspace":"ensayo","series_id":"serie-explainer","episode_id":"episodio-1","locale":"es","mixed":true}}
```

`mixed` permite ofrecer alternativas a los planos sencillos 2D. Si lo omites, las sugerencias se limitan a planos 3D sin preparar. `locale` controla el idioma del informe. Para revisar un doblaje, indica además su `language`.

Cada entrada de `shots` contiene un identificador de plano. Usa únicamente opciones de su propio `choices`. Si has elegido `stage-plato_tv/close_1` para `s04` y el informe tiene `revision: 1`, llama a `series.episode.stage` así.

```json
{"version":1,"intent_id":"ensayo-ep1-plano4-v1","input":{"workspace":"ensayo","series_id":"serie-explainer","episode_id":"episodio-1","locale":"es","mixed":true,"base_revision":1,"choices":{"s04":"stage-plato_tv/close_1"}}}
```

Reutiliza el mismo `intent_id` solo para reintentar la misma solicitud. Vuelve a preparar el episodio. Si `s04` aparece en `readyShotIds` y la revisión es 2, puedes probarlo con `series.episode.render_native`.

```json
{"version":1,"intent_id":"ensayo-ep1-toma4-v2","input":{"workspace":"ensayo","series_id":"serie-explainer","episode_id":"episodio-1","base_revision":2,"shot_ids":["s04"],"only_changed":true,"approve":false}}
```

Si la lista está vacía, corrige los avisos antes de lanzar el trabajo. Una revisión antigua o una selección que ha dejado de estar disponible devuelve un conflicto. Vuelve a leer y confirmar la selección. Los planos listos aún pueden fallar, por ejemplo si el motor de voz está ocupado o falta un archivo.

## Desde la terminal

Para una instancia local, define `HOCUS_URL` con la dirección que muestra tu instalación, sin la barra final. Este ejemplo con `curl` y `jq` solo consulta.

```bash
episodio="${HOCUS_URL:?Define HOCUS_URL}/api/v1/series/serie-explainer/episodes/episodio-1"
informe=$(curl -fsS "$episodio/preparation?workspace=ensayo&mixed=true&locale=es")
printf '%s\n' "$informe" | jq '{revision,counts,readyShotIds,shots:[.shots[]|{id,issues,opciones:[.choices[]?.id]}]}'
```

Después de revisar la lista, este segundo paso guarda un solo plano. Comprueba la opción antes de enviarla. El servidor recalcula la propuesta y valida la revisión antes de escribir.

```bash
seleccion=$(printf '%s\n' "$informe" | jq -ce --arg plano s04 --arg opcion stage-plato_tv/close_1 '
  select(any(.shots[] | select(.id==$plano) | .choices[]?; .id==$opcion)) |
  {workspace:"ensayo",mixed:true,locale:"es",baseRevision:.revision,choices:{($plano):$opcion}}') &&
curl -fsS -H 'Content-Type: application/json' --data "$seleccion" "$episodio/preparation"
```

Consulta de nuevo el informe tras guardar. Para otras operaciones y para seguir los trabajos de render, consulta la [referencia de Series Lab](IMPLEMENTATION.md).
