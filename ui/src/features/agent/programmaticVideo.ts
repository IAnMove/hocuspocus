import type { AgentTurn } from './agentActions'
import type { defineCapability } from './capabilityRegistry'
import type { SceneGenerationPolicy } from '../../lib/sceneGenerationPolicy'
import i18n from '../../i18n'

export interface AgentPrepareProgrammaticVideoAction {
  type: 'prepare_programmatic_video'
  intent: string
  /** Caller authority is derived from the real request, not the model response. */
  generationPolicy: Exclude<SceneGenerationPolicy, 'auto'>
  outputNames: string[]
  sceneCommand?: import('../sceneFx/wizard').ScenePreparationCommand
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const VIDEO_CONTEXT = /\b(video|videos|videoclip|videoclips|escena|escenas|scene|scenes|clip|clips|compositor|video3d|video2d|anime|animacion|animation)\b/
const DRAWN_ANIME = /\b(?:anime dibujado|drawn anime|anime procedural|procedural anime|anime de dialogo|anime con dialogo|anime a partir de un guion|anime from a script|anime dialogue)\b/
const NO_GENERATED_VIDEO = /\b(?:sin (?:generar|generacion de) (?:imagenes ni )?videos?|without generat(?:ing|ion of) (?:any )?(?:images (?:or|and) )?videos?|zero video generation)\b/
const PROGRAMMATIC = /\b(video\s*3d|compositor|procedural|programmatic|programatico|programatica|sin video (?:ia|generativo)|without (?:ai|generative) video|no generative video)\b|\b(?:sin|no uses?|no utilices?|without)\s+(?:generadores? de video|minimax|wan|kling|video generation)\b/
const PROVIDED = /\b(?:solo|solamente|unicamente)\s+(?:con\s+)?(?:(?:mis|los|tus)\s+)?(?:assets|recursos|imagenes|modelos)\b|\b(?:only|just)\s+(?:(?:use|using|with)\s+)?(?:(?:my|the|our)\s+)?(?:(?:existing|provided|supplied|current|available)\s+)?(?:assets|resources|images|models)\b|\b(?:sin generar (?:nada|recursos|assets)|provided.only)\b/
const REQUEST = /\b(?:crea|creame|haz|hazme|monta|montame|comp[oó]n|componme|prepara|generame|genera|quiero|necesito|create|make|compose|prepare|build|i want)\b|^\s*stage\b/
const QUESTION = /^(?:[¿?\s]*)(?:como|que|puedo|podria|can i|how|what)\b|\b(?:quiero|necesito|me gustaria)\s+(?:saber|entender|aprender)\b|\b(?:i want|i would like|i'd like)\s+to\s+(?:know|learn|understand)\b|\b(?:explicame|explain|tell me how|dime como|ensename como)\b/
const NEGATED = /\b(?:no (?:quiero|uses?|utilices?)|don't use|do not use)\s+(?:el\s+)?(?:video\s*[23]d|compositor|programmatic|anime dibujado|drawn anime)\b/
const NEGATION = /\b(?:no|not|never|don't|dont|sin|without|nunca|jamas)\b/
const NEGATED_COMMAND = /^\s*(?:no|not|never|don't|dont|nunca|jamas)\b/
const PERMISSION = /\b(?:puedes|permite|permito|autoriza|autorizo)\s+generar\s+(?:imagenes|modelos|assets|audio|musica)\b|\b(?:allow|you may)\s+(?:generate|generating|generation of)\s+(?:images|models|assets|audio|music)\b/
const ASSET_CREATION = /\b(?:generar|generes|generate|generating|generation)\b[^.!?;\n]{0,35}\b(?:imagenes|modelos|assets|recursos|audio|musica|images|models|music)\b/

function instructionText(request: string) {
  // Dialogue, lyrics and code examples are payload, never generation authority.
  return normalize(request.replace(/```[\s\S]*?```|"[^"]*"|“[^”]*”|«[^»]*»|`[^`]*`|(?<!\w)'[^'\n]+'(?!\w)/g, ''))
}
const clauses = (value: string) => value.split(/[.!?;,\n]+/)

function compositionMode(value: string) {
  if (!VIDEO_CONTEXT.test(value) || NEGATED.test(value)) return
  const animation = /\b(?:anime|animacion|animation)\b/.test(value)
  if (DRAWN_ANIME.test(value) || (animation && (NO_GENERATED_VIDEO.test(value) || /\bvideo\s*2d\b/.test(value)))) return 'drawn'
  if (PROGRAMMATIC.test(value) || PROVIDED.test(value)) return 'compositor'
}

export function requestedProgrammaticPolicy(request: string): AgentPrepareProgrammaticVideoAction['generationPolicy'] {
  const value = instructionText(request)
  const parts = clauses(value)
  if (PROVIDED.test(value) || parts.some(part => NEGATION.test(part) && ASSET_CREATION.test(part))) return 'provided_only'
  // This grants non-video asset creation only when explicitly allowed. Merely
  // mentioning a spaceship or a song never grants a model/audio generation job.
  return parts.some(part => !NEGATION.test(part) && PERMISSION.test(part))
    ? 'no_video_generation' : 'provided_only'
}

/** Run before the legacy generic "generate a video" repair. Never execute a
 * guessed Studio/Director fallback when the user requested the compositor. */
export function reconcileProgrammaticVideoRequest(request: string, turn: AgentTurn): AgentTurn | null {
  const value = instructionText(request)
  const mode = compositionMode(value)
  if (!mode) return null
  if (QUESTION.test(value) || !clauses(value).some(part => !NEGATED_COMMAND.test(part) && REQUEST.test(part))) {
    return { ...turn, reply: mode === 'drawn' ? i18n.t('scene3d:cel.wizardHow') : i18n.t('wizard:replies.programmaticHowTo'), actions: [] }
  }
  const prepared = turn.actions.find(action => action.type === 'prepare_programmatic_video' && action.sceneCommand)
  if (prepared?.type === 'prepare_programmatic_video') {
    // Keep the exact shared command, but never a guessed Studio/Director GPU fallback.
    return {
      ...turn,
      reply: prepared.sceneCommand && ['scenes.cels.compose', 'scenes.anime.direct'].includes(prepared.sceneCommand.operation)
        ? i18n.t('scene3d:cel.wizardOpening') : i18n.t('wizard:replies.programmaticPrepared'),
      actions: [prepared],
    }
  }
  const rhythmic = turn.actions.find(action => action.type === 'create_rhythmic_3d_video')
  const asksForSong = clauses(value).some(part => !NEGATED_COMMAND.test(part) && /\b(?:crea|genera|haz|create|generate|make)\s+(?:una?\s+|a\s+)?(?:cancion|musica|song|music)\b/.test(part))
  if (rhythmic?.type === 'create_rhythmic_3d_video' && (rhythmic.audioOutputName || (asksForSong && !PROVIDED.test(value)))) {
    // Preserve the existing compositor workflow only when its possible music
    // generation was requested, or an exact existing audio source is used.
    return { ...turn, actions: [rhythmic] }
  }
  return {
    ...turn,
    reply: i18n.t('wizard:replies.programmaticPrepared'),
    actions: [{ type: 'prepare_programmatic_video', intent: request, generationPolicy: requestedProgrammaticPolicy(request), outputNames: [] }],
  }
}

const celDirection = 'For a spoken anime, keep the exact words. Send scene_command={"version":1,"operation":"scenes.anime.direct","input":{"story":{"title":"Night","lines":[{"who":"A","text":"¿Sigues ahí?","beat":"ask"},{"who":"B","text":"Aquí estoy.","beat":"quiet"}]}}}. Up to 20 lines. No timings. Use eyelids:1 on a line to close the speaker’s eyes until the end of that take. Optional story.moment={"kind":"aurora","line":2} stages the reveal (aurora/comet/whale/signal/fireflies/radio, first line is 1). Optional story.place (empty set), detail (one object), light night/dusk/dawn and weather still/rain/snow/petals. Use assets.takes in line order only with known workspace filenames. Without takes this opens a silent rehearsal with captions. Prepare only. '
  + 'For light reflected on the cast from fireflies, comet, signal or aurora add input.reflectedLight=true. '
  + 'To delay a gesture until speech resumes, put "afterPause":true on a story line with two clauses. The longest clear internal pause drives the gesture. Without a recording this is estimated. '
  + 'For a directed cut add input.director={"style":"auto","scenery":"auto","overrides":[{"line":2,"motion":"hold"}]}. Lines start at 1. Use hold, left, right, push or pull. Let the compiler time cuts, avoid faces and layer depth. Use video2d_templates scenes.anime.direct first for a read-only review. '
  + 'For Anime dibujado, drawn anime or image-free acting in Video 2D use scene_command={"version":1,"operation":"scenes.cels.compose","input":{"duration":5,"layers":[{"preset":"cel-sky"},{"preset":"cel-harbor"},{"preset":"cel-station"},{"preset":"cel-pilot","id":"lead","cel":{"beats":[{"time":0,"action":"listen"},{"time":2,"action":"wave","expression":"happy"}]}}],"shots":[{"start":0,"move":"wide"},{"start":1.5,"move":"push","target":"lead"}]}}. '
  + 'List real preset ids via video2d_templates scenes.catalog kind cels. Layers back to front. Actors cel-pilot, cel-courier, cel-runner, cel-scholar. Beats in seconds: rest/nod/listen/heart/point/reach/wave/brace/walk/run/jump. Shots: wide/medium/close/push/pull/follow/pan/accent/two (partner id). For existing recordings provide lines[{actor,filename,startTime,text,language}]. With direction:"dialogue" send lines in order and omit startTime, duration, shots and beats for auto timing, gaze, reactions and cuts. overShoulder:true adds reverse angles. Beat view is front, profile or back. For seated dialogue order cel-sky, cel-harbor, cel-lighthouse, cel-carriage, then cel-pilot and cel-courier with cel.seated true on both actors. Omit their positions for automatic seat alignment. Voice files come from the active workspace. Omit cues for local analysis or supply measured cues. No image, video or speech generation.'

export function registerProgrammaticVideoCapability(register: typeof defineCapability) {
  register<AgentPrepareProgrammaticVideoAction>({
    name: 'prepare_programmatic_video', title: 'Prepare programmatic Video 2D or Video3D',
    description: `${celDirection} Open the visible Video3D recipe form without running any generator, planning model, render or export. Existing assets only by default. For the built-in SFX showcase, set scene_command EXACTLY to {"version":1,"operation":"scenes.effects.showcase","input":{"dimension":"2d","sound":true}} (or dimension 3d). For the magic/anime showcase add collection="anime" (14 effects, 42 seconds). For retro consoles/VHS add collection="retro" (10 effects, 30 seconds). The server supplies all catalog timed effects by default; never add effects, duration_seconds or prompts to this input. This opens an editable scene, with no video export. scenes.effects.apply and scenes.speech.prepare require the exact existing document.`,
    useWhen: 'The user asks for Anime dibujado, drawn actors, animation without generating video, or to compose/edit video with Video3D, the compositor, without generative video, or only supplied assets. Prefer this to prepare_video/start_generation or Director. Preserve literal dialogue and lyrics. Never claim a prepared form is a rendered video.',
    parameters: ['intent', 'output_names', 'scene_command'],
    inputSchema: { type: 'object', additionalProperties: false, properties: { type: { const: 'prepare_programmatic_video' }, intent: { type: 'string', minLength: 1, maxLength: 12000 }, scene_command: { type: 'object', description: `${celDirection} Other shared scene commands: version=1, operation=scenes.effects.apply (input document,cues,replace), scenes.effects.showcase (input accepts ONLY dimension="2d" or "3d",sound:boolean,collection="all" or "anime" or "retro",document; document optional to retain an existing scene), or scenes.speech.prepare (input document,slot_id,clip_id,workspace,audio_filename,text,start,end,offset; optional engine="auto"|"phoneme"|"rhubarb",language,isolate_vocals). Auto prefers installed CPU phonemes, otherwise reports Rhubarb fallback, exactly like the editor. text must be the exact fragment transcript. Use speech_analysis_engine only for status or an explicitly requested installation. Supply the exact current document, never invent its objects or resource names.` }, output_names: { type: 'array', maxItems: 32, items: { type: 'string', maxLength: 300 } } }, required: ['type', 'intent'] },
    risk: 'edit', confirmation: 'none', progress: 'wizard:progress.preparingCompositor',
    resolve(raw) {
      if (typeof raw.intent !== 'string' || !raw.intent.trim()) return null
      const names = Array.isArray(raw.output_names) ? raw.output_names : []
      if (names.length > 32 || names.some(name => typeof name !== 'string' || !name.trim() || name.length > 300)) return null
      // The LLM cannot grant generation permission through its own schema.
      return { type: 'prepare_programmatic_video', intent: raw.intent.slice(0, 12000), generationPolicy: 'provided_only', outputNames: [...new Set(names as string[])], ...(raw.scene_command && typeof raw.scene_command === 'object' ? { sceneCommand: raw.scene_command as import('../sceneFx/wizard').ScenePreparationCommand } : {}) }
    },
    validate(action) { return action.intent.trim() && ['provided_only', 'no_video_generation'].includes(action.generationPolicy) ? [] : ['intent and a restricted generation policy are required'] },
    async prepare(action) { return action },
    async execute(action, context) {
      if (action.sceneCommand) {
        const { isScenePreparationCommand, prepareWizardScene } = await import('../sceneFx/wizard')
        if (!isScenePreparationCommand(action.sceneCommand)) throw new Error('Invalid scene command.')
        return prepareWizardScene(action.sceneCommand)
      }
      return context.adapters.video3d.prepareProgrammaticVideo(action)
    },
    correlate(_action, outcome) { return outcome.target }, async track(_action, outcome) { return outcome },
    report: { targetKind: 'video_3d_scene', successState: 'prepared' },
    summarize(_action, outcome) { return outcome.message },
    presentation: { destination: 'video_3d', anchors: ['recipe'], replay: 'atomic' },
  })
}
