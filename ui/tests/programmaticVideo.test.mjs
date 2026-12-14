import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { reconcileProgrammaticVideoRequest, requestedProgrammaticPolicy } from '../src/features/agent/programmaticVideo.ts'

const dom = new JSDOM('<!doctype html><html><body /></html>', { url: 'http://localhost/' })
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  localStorage: dom.window.localStorage,
  Event: dom.window.Event,
  CustomEvent: dom.window.CustomEvent,
})
window.matchMedia = () => ({ matches: false })

const blankTurn = { reply: 'La propuesta del modelo.', actions: [] }

test('programmatic generation policy is conservative in Spanish and English', () => {
  const cases = [
    ['Monta un vídeo 3D sólo con mis assets.', 'provided_only'],
    ['Build a programmatic Video3D scene; you may generate images for missing backgrounds.', 'no_video_generation'],
    ['Monta un Video3D sólo con mis assets; puedes generar imágenes si falta algo.', 'provided_only'],
    ['Construye una escena Video3D con tus recursos, sin vídeo generativo.', 'provided_only'],
    ['Monta Video3D. No puedes generar imágenes.', 'provided_only'],
    ['Monta Video3D. No permito generar imágenes. Puedes generar música.', 'provided_only'],
    ['Make a compositor scene. Do not allow generating images.', 'provided_only'],
    ['Monta Video3D con el diálogo literal «puedes generar imágenes».', 'provided_only'],
    ['Build Video3D with lyrics "you may generate images".', 'provided_only'],
    ["Monta Video3D con el diálogo literal 'puedes generar imágenes'.", 'provided_only'],
    ['Create a video using only my existing assets. You may generate images.', 'provided_only'],
  ]
  for (const [request, expected] of cases) assert.equal(requestedProgrammaticPolicy(request), expected, request)
})

test('reconciliation preserves literal intent and quoted dialogue while replacing generic generation', async () => {
  const requests = [
    'Crea un vídeo 3D programático con mis recursos y conserva literalmente «No mires atrás» en español.',
    'Crea un vídeo 3D sin vídeo generativo y conserva literalmente «No mires atrás».',
    'Build a programmatic Video3D scene using my assets and preserve the literal dialogue "Stay with me" in English.',
  ]
  const { reconcileAgentTurnWithRequest } = await import('../src/features/agent/agentActions.ts')
  for (const request of requests) {
    const turn = await reconcileAgentTurnWithRequest(request, {
      reply: 'Voy a preparar un vídeo generativo.',
      actions: [
        { type: 'prepare_video', prompt: 'A generic generated clip.' },
        { type: 'start_generation', confirm: true },
      ],
    })
    assert.deepEqual(turn.actions.map(action => action.type), ['prepare_programmatic_video'])
    assert.equal(turn.actions[0].intent, request)
    assert.equal(turn.actions[0].generationPolicy, 'provided_only')
    assert.match(turn.actions[0].intent, /(?:No mires atrás|Stay with me)/)
    assert.equal(turn.actions.some(action => action.type === 'prepare_video'), false)
    assert.equal(turn.actions.some(action => action.type === 'start_generation'), false)
  }
})

test('reconciliation answers explanatory questions without actions', () => {
  const questions = [
    '¿Cómo funciona Video3D sin vídeo generativo?',
    'How does the programmatic Video3D compositor work?',
    'I want to know how the Video3D compositor works',
    'Quiero saber cómo crear un vídeo en el compositor.',
    'Explain how to create a Video3D scene.',
    'No quiero crear nada en Video3D.',
  ]
  for (const request of questions) {
    const result = reconcileProgrammaticVideoRequest(request, blankTurn)
    assert.ok(result)
    assert.deepEqual(result.actions, [])
    assert.match(result.reply, /Video3D/i)
  }
})

test('scene-command showcase keeps the shared command and still drops guessed Studio generation', async () => {
  const request = 'Monta una escena Video3D con el showcase de anime, sin vídeo generativo.'
  const sceneCommand = { version: 1, operation: 'scenes.effects.showcase', input: { dimension: '2d', collection: 'anime', sound: true } }
  const { reconcileAgentTurnWithRequest } = await import('../src/features/agent/agentActions.ts')
  const turn = await reconcileAgentTurnWithRequest(request, {
    reply: 'Voy a generar el vídeo y abrir el compositor.',
    actions: [
      { type: 'prepare_video', prompt: 'Anime effects video.' },
      { type: 'start_generation', confirm: true },
      { type: 'prepare_programmatic_video', intent: request, generationPolicy: 'provided_only', outputNames: [], sceneCommand },
    ],
  })
  assert.deepEqual(turn.actions.map(action => action.type), ['prepare_programmatic_video'])
  assert.deepEqual(turn.actions[0].sceneCommand, sceneCommand)
  assert.equal(turn.actions[0].intent, request)
  assert.equal(turn.actions.some(action => action.type === 'prepare_video' || action.type === 'start_generation'), false)
})

test('existing-only English inventory beats both Studio and proposed music generation', () => {
  for (const actions of [
    [{ type: 'prepare_video', prompt: 'invented' }, { type: 'start_generation', confirm: true }],
    [{ type: 'create_rhythmic_3d_video', audioOutputName: '', musicPrompt: 'invented', confirm: true }],
  ]) {
    const turn = reconcileProgrammaticVideoRequest('Create a video using only my existing assets.', { reply: 'Generate.', actions })
    assert.equal(turn.actions.length, 1)
    assert.equal(turn.actions[0].type, 'prepare_programmatic_video')
    assert.equal(turn.actions[0].generationPolicy, 'provided_only')
  }
})

test('negated Video3D and ordinary video requests are not intercepted', () => {
  assert.equal(
    reconcileProgrammaticVideoRequest('No quiero Video3D, usa MiniMax para el vídeo.', blankTurn),
    null,
  )
  assert.equal(
    reconcileProgrammaticVideoRequest('Crea un vídeo cinematográfico de una nave.', blankTurn),
    null,
  )
})

test('registered programmatic capability parses an object and never accepts model-granted policy', async () => {
  const { getCapability, parseRegisteredCapability } = await import('../src/features/agent/capabilityRegistry.ts')
  const capability = getCapability('prepare_programmatic_video')
  assert.ok(capability)
  assert.equal(capability.name, 'prepare_programmatic_video')
  const action = parseRegisteredCapability('prepare_programmatic_video', {
    type: 'prepare_programmatic_video',
    intent: 'Monta Video3D con mis assets.',
    generation_policy: 'no_video_generation',
    output_names: ['subject.svg', 'subject.svg', 'background.svg'],
  })
  assert.deepEqual(action, {
    type: 'prepare_programmatic_video',
    intent: 'Monta Video3D con mis assets.',
    generationPolicy: 'provided_only',
    outputNames: ['subject.svg', 'background.svg'],
  })
  assert.equal(parseRegisteredCapability('prepare_programmatic_video', {
    type: 'prepare_programmatic_video', intent: '', output_names: [],
  }), null)
  const showcase = { version: 1, operation: 'scenes.effects.showcase', input: { dimension: '2d', sound: true } }
  assert.deepEqual(parseRegisteredCapability('prepare_programmatic_video', {
    type: 'prepare_programmatic_video',
    intent: 'Monta el showcase de efectos en Video3D.',
    scene_command: showcase,
  }), {
    type: 'prepare_programmatic_video',
    intent: 'Monta el showcase de efectos en Video3D.',
    generationPolicy: 'provided_only',
    outputNames: [],
    sceneCommand: showcase,
  })
})

test('the Wizard can pass a tiny script without creating Qwen jobs in the same turn', () => {
  const request = 'Monta un diálogo en Anime dibujado con las voces locales.'
  const sceneCommand = { version: 1, operation: 'scenes.anime.direct', input: {
    story: { title: 'Voces', lines: [{ who: 'A', text: '¿Me oyes?' }, { who: 'B', text: 'Sí.' }] },
  } }
  const action = { type: 'prepare_programmatic_video', intent: request, generationPolicy: 'provided_only', outputNames: [], sceneCommand }
  const next = reconcileProgrammaticVideoRequest(request, { reply: '', actions: [action, { type: 'start_generation' }] })
  assert.deepEqual(next.actions, [action])
})

test('a procedural anime request keeps the directed cels and drops a guessed Studio generation', () => {
  const request = 'Hazme un anime procedural con Noa y Teo, sin generar imágenes ni vídeo.'
  const sceneCommand = { version: 1, operation: 'scenes.cels.compose', input: { layers: [{ preset: 'cel-runner' }, { preset: 'cel-scholar' }] } }
  const action = { type: 'prepare_programmatic_video', intent: request, generationPolicy: 'provided_only', outputNames: [], sceneCommand }
  const next = reconcileProgrammaticVideoRequest(request, { reply: '', actions: [action, { type: 'start_generation' }] })
  assert.deepEqual(next.actions, [action])
})

test('drawn anime and zero-generation dialogue prompts keep the 2D command without a Studio job', async () => {
  const { reconcileAgentTurnWithRequest } = await import('../src/features/agent/agentActions.ts')
  const sceneCommand = { version: 1, operation: 'scenes.cels.compose', input: {
    layers: [{ preset: 'cel-carriage' }, { preset: 'cel-pilot', cel: { seated: true, beats: [{ time: 0, view: 'profile' }] } }],
  } }
  for (const request of [
    'Monta un diálogo en Anime dibujado con las voces locales.',
    'Hazme un anime sin generar imágenes ni vídeo.',
    'Prepara una animación sin generación de vídeo con mi grabación «genera una nave».',
    'Stage a drawn anime dialogue in the carriage.',
    'Make an anime without generating any images or video.',
  ]) {
    const action = { type: 'prepare_programmatic_video', intent: request, generationPolicy: 'provided_only', outputNames: [], sceneCommand }
    const turn = await reconcileAgentTurnWithRequest(request, {
      reply: 'Generating', actions: [{ type: 'prepare_video' }, action, { type: 'start_generation' }],
    })
    assert.deepEqual(turn.actions, [action], request)
    assert.match(turn.reply, /Video 2D/i, request)
  }
  const fallback = reconcileProgrammaticVideoRequest('Hazme un anime sin generar vídeo.', {
    reply: 'Starting', actions: [{ type: 'start_generation' }],
  })
  assert.equal(fallback.actions.length, 1)
  assert.equal(fallback.actions[0].type, 'prepare_programmatic_video')
  assert.equal(fallback.actions[0].generationPolicy, 'provided_only')
})

test('drawn anime help, explicit opt-outs and quoted dialogue do not initiate an edit', async () => {
  const how = reconcileProgrammaticVideoRequest('¿Cómo monto un diálogo en Anime dibujado?', blankTurn)
  assert.deepEqual(how.actions, [])
  assert.match(how.reply, /Video 2D/i)
  for (const request of [
    'No quiero anime dibujado, hazme un vídeo en Studio.',
    'Make an anime trailer with Kling.',
    'Crea un vídeo donde diga «Hazme un anime sin generar imágenes ni vídeo».',
    'Create a cinematic video with the title “Drawn anime”.',
  ]) assert.equal(reconcileProgrammaticVideoRequest(request, blankTurn), null, request)
  const { getCapability } = await import('../src/features/agent/capabilityRegistry.ts')
  const { description } = getCapability('prepare_programmatic_video').inputSchema.properties.scene_command
  assert.match(description, /front.+profile.+back/)
  assert.match(description, /cel-carriage/)
  assert.match(description, /seated/)
})
