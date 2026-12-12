# Luz de guardia · La respuesta

Nilo lleva cien años enviando la misma señal desde su faro. Esta noche, Pipa ve tres destellos bajo el agua.

El capítulo dura 68,875 segundos. Son 20 planos a 1280 × 720 y 24 fps. Para verlo con el índice de planos, abre `Pase.html` junto a los archivos generados. El MP4 contiene sonido estéreo en español y subtítulos opcionales. En el editor de vídeo de HocusPocus, abre `La-respuesta.montage.json` desde el espacio de trabajo que contiene los veinte clips y la mezcla. El montaje permite cambiar los cortes. La actuación de cada personaje está dentro del vídeo de cada plano.

## Dónde intervenir

| Archivo | Qué controla |
|---|---|
| `story.json`, `voices.py` | Cada fila contiene la clave del plano, el tono, el margen de silencio total en segundos y las intervenciones. Las voces locales usan Kokoro. Nilo usa em_alex. Pipa y Luma comparten ef_dora con tiempos y alturas distintos. |
| `art.cjs`, `cast.cjs`, `world.cjs` | Dibujos vectoriales articulados, poses reutilizables, iluminación, agua y cielo. Los kits guardan una base y dos poses por personaje. La actuación se vuelve a dibujar en cada fotograma. |
| `beacon.mjs`, `orbit.py` | Geometría del faro, selección de una plantilla de revelación para modelo, carga del GLB y órbita en el exportador de Video 3D. El pase comparte 156 fotogramas entre tres planos. El recorte de fondo oscuro está calibrado para este decorado. |
| `plan.py`, `Direccion.json` | Puesta en escena de partida y decisiones del Director. Para cada uno de los 16 planos con reparto se comparan cuatro cámaras con las siluetas del kit. La caída al agua y el ascenso final se añaden después. |
| `engine.ts`, `render.cjs`, `render.py` | Evaluación y pintura con las funciones de Video 2D. La pista de amplitud del motor de voz controla el gesto de boca. La sincronía es aproximada. El render conserva cada plano completo con su huella. |
| `score.py`, `assemble.py`, `screening.py` | Partitura y efectos originales, mezcla, subtítulos, montaje editable, película y reproductor. |

## Regeneración local

Se ha probado en Linux, con Node, FFmpeg y ffprobe en el PATH, DejaVu Sans y Serif, el entorno Python de HocusPocus y Chromium de Playwright. Parte de la raíz del repositorio con las dependencias de la aplicación y de la interfaz instaladas. Crea un espacio de trabajo vacío de demostración en HocusPocus. El ejemplo vuelve a escribir sus propios medios y conserva el montaje y los kits si ya existen. Usa una carpeta nueva si cambias la lista de planos o quieres regenerar también la edición.

Guarda los pesos de [Kokoro ONNX v1.0](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) en la carpeta de caché como `kokoro.onnx` (kokoro-v1.0.int8.onnx) y `voices.bin` (voices-v1.0.bin). No se incluyen los pesos en el proyecto. El ejemplo mantiene sus dependencias de voz y lienzo separadas del servidor.

```bash
export CACHE="$HOME/.cache/hocuspocus/luz-de-guardia"
export EP="$PWD/app/outputs/luz-de-guardia"
mkdir -p "$CACHE"
uv venv --python 3.11 "$CACHE/env"
uv pip install --python "$CACHE/env/bin/python" kokoro-onnx==0.4.9 numpy scipy soundfile
npm install --prefix "$CACHE" --no-save @napi-rs/canvas@0.1.80
(cd ui && npm run build && node_modules/.bin/playwright install chromium)
app/env/bin/python scripts/examples/luz_de_guardia/make.py "$EP" "$CACHE" --speech-python "$CACHE/env/bin/python"
```

Si usas otra ruta para el espacio de trabajo o el entorno de la aplicación, cambia las rutas de la llamada. En una segunda ejecución se conservan las frases de voz y los planos que siguen teniendo las mismas entradas. La mezcla y los subtítulos se vuelven a componer. Para comprobar aparte la inteligibilidad, `review.py` usa faster-whisper y las variables `LAB` (carpeta de caché) y `WHISPER_MODEL` (directorio de un modelo local).

Consulta la [auditoría de animación](../../../docs/development/ANIMATION_AUDIT.md) y la [guía de generación incremental](../../../docs/development/PROCEDURAL_ASSETS.md).
