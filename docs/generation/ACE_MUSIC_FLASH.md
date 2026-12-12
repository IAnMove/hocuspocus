# ACE Music V1 Flash en HocusPocus

Elige **Studio → Audio → Música → ACE Music V1 Flash** o selecciona ese modelo en
Story Lab. Genera una canción original o un instrumental en WAV estéreo a 48 kHz.
En HocusPocus esta integración acepta texto. Quedan fuera las versiones de canciones,
el audio de referencia y las LoRA. El modelo predeterminado sigue siendo ACE-Step.

## Preparación

1. Usa la instalación completa de HocusPocus con el motor local de generación.
   Instala por separado [la aplicación o CLI oficial](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/INSTALL.md).
   Conserva su entorno y sus pesos fuera del entorno Python de HocusPocus.
2. Abre ACE Music en la misma máquina o ejecuta `acemusic service start`.
   Espera a que `acemusic ps` indique `ready`. La primera ejecución descarga
   los modelos y los precalienta. Si usas rutas propias, añade
   `--models RUTA_MODELOS --out RUTA_CANCIONES` al comando de arranque.
3. Recarga HocusPocus. El catálogo consulta en el equipo local la identidad y el
   estado del servicio. Usa el puerto de `acemusic/service.json` en la configuración
   del usuario o el puerto local 23765. Si sigue sin aparecer, comprueba el perfil
   de ejecución, la visibilidad del modelo y que ambos procesos usen el mismo usuario.

Los cuatro directorios de pesos ocupan alrededor de 13 GB. Reserva espacio adicional
para el entorno, conversiones y canciones. Según la [guía de instalación](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/INSTALL.md),
con 8 GB de VRAM se usa ejecución por etapas (`--staged`) y con 10 GB en NVIDIA
se puede usar INT8 y memoria reducida. La CLI elige un plan según el hardware.
La ruta CPU con los motores C++ y pesos convertidos tarda más y necesita más disco.
Comprueba la [licencia comunitaria de los pesos](https://huggingface.co/ACE-Music/ACE-Music-V1-Flash)
para tu uso previsto.

## Escribir un prompt

- En **Estilo** (`alt_prompt`) describe en inglés el género, tempo, voz, instrumentos,
  ambiente y mezcla. Por ejemplo, *Sunny acoustic pop, 106 BPM. A clear Spanish
  alto over nylon guitar and soft handclaps. Close vocals, bright group chorus.*
- En **Letra** (`prompt`) escribe solo lo que se cantará, en el idioma deseado.
  Usa líneas cortas y etiquetas en inglés en líneas propias. Prueba
  `[Verse 1]`, `[Chorus - Group Vocals]`, `[Bridge]` y `[Outro]`.
  Vuelve a escribir el estribillo donde quieras repetirlo.
- Para un instrumental escribe `[Instrumental]` como única letra y, por ejemplo,
  `Instrumental bossa nova, 96 BPM, nylon guitar, brushes and warm bass` como estilo.
- Estilo y letra comparten 4096 caracteres, incluidos los saltos de línea.
  Studio admite objetivos de 1 a 600 segundos y Story Lab de 20 a 600.
  La música puede terminar antes. El valor inicial es de 15 pasos en Studio.
  Usa una semilla para repetir una toma y cambia de semilla para otra interpretación.

Más consejos en la [guía de prompts del modelo](https://github.com/ACE-Music/ACE-Music-V1-Flash/blob/main/docs/PROMPTING.md).

## Terminal y MCP

Guarda este ejemplo como `cancion.json`. Cambia `workspace` si trabajas en otra
carpeta de salida. Asigna un `intent_id` nuevo a cada toma y conserva el mismo
cuerpo e identificador para reintentar una petición interrumpida.

```json
{
  "version": 2,
  "operation": "generation.music",
  "intent_id": "sol-acustico-toma-1",
  "input": {
    "workspace": "default",
    "params": {
      "model_type": "ace_music_v1_flash",
      "alt_prompt": "Sunny acoustic pop, 106 BPM. A clear Spanish alto over nylon guitar and soft handclaps. Close vocals, bright group chorus.",
      "prompt": "[Verse 1]\nHay un barco de papel,\nva buscando el sol.\n[Chorus - Group Vocals]\nVuela, vuela, corazón,\nque la brisa canta hoy.",
      "lyrics_language": "es",
      "duration_seconds": 25,
      "seed": 42
    }
  }
}
```

Para una instrumental, mantén el estilo en `alt_prompt` y añade
`"_music_instrumental": true` dentro de `input.params`. Puedes omitir `prompt`.
El servidor usa `[Instrumental]` aunque haya quedado una letra en el formulario.

Desde la raíz del proyecto, define `HP` con la URL de HocusPocus que muestra
Pinokio, sin barra final. Este cliente Python envía la orden, espera la tarea y
guarda el recibo y los archivos resultantes en un informe local.

```bash
python pinokio_agent/skills/api/hocuspocus/clients/creation_job.py \
  --base-url "$HP" --command cancion.json --output resultado.json --timeout 7200
```

Para enviar la misma petición con curl o JavaScript usa la API de la cola.

```bash
curl -fsS -H 'Content-Type: application/json' --data-binary @cancion.json \
  "$HP/api/v1/generation/commands"
```

```js
import { readFile } from 'node:fs/promises'
const reply = await fetch(process.env.HP + '/api/v1/generation/commands', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: await readFile('cancion.json', 'utf8')
})
if (!reply.ok) throw new Error(await reply.text())
const { receipt } = await reply.json()
console.log(receipt.result.job_id, receipt.taskIds)
```

En MCP consulta `media.options`, usa `generation.music` con el mismo objeto
y llama a `jobs.wait` con `job_id` del resultado y `timeout_s` de hasta 120.
Si sigue en curso, vuelve a esperar. Por HTTP consulta
`GET /api/v1/tasks/{task_id}?workspace=default` con el primer ID de
`receipt.taskIds` hasta que termine. Lee `task.result_refs` o `task.error`.
La cancelación de HocusPocus detiene únicamente la sesión de esa canción.
El servicio oficial puede conservar su propia copia en su carpeta de salida.

Para usar la CLI oficial fuera de la cola de HocusPocus, guarda la letra
con saltos de línea reales en un fichero UTF-8 y ejecuta

```bash
acemusic run "Sunny acoustic pop, clear Spanish alto, nylon guitar, handclaps, 106 BPM" \
  --lyrics-file letra.txt --duration 25 --seed 42 -o sol.flac
```

## Ask the Wizard

Prueba «Genera con ACE Music V1 Flash una canción de 25 segundos en español
sobre un barco de papel. Pop acústico con guitarra, palmas y una voz cálida a 106 BPM».

En Studio, el asistente usa `prepare_audio` con `audio_sub_mode: "music"`,
`model_type: "ace_music_v1_flash"`, `alt_prompt`, `prompt` y `duration_seconds`.
Añade `music_instrumental: true` para instrumentales y omite `prompt`. Para ejecutar la toma
le sigue `start_generation`. En Story Lab, `configure_story_song` usa
`music_style`, `lyrics`, `lyrics_language` y el mismo `model_type`, seguido de
`generate_story_song` con `confirm: true` cuando se pide generar.
