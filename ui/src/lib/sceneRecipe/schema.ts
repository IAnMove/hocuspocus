/** Structured output contract for the scene planner. */
import { SCENE_FX_SCHEMA } from '../../features/sceneFx/types'
import celSchema from '../../../../app/shared/cel_schema.json' with { type: 'json' }
import { CHARACTER_MOUTH_STATES, MOUTH_MAPPING_SCHEMA } from '../characterMouthStates'
import { CUTOUT_LIP_SYNC_SCHEMA } from '../cutoutPhonetic'
import { KINETIC_TEXT_SCHEMA, TEXT_TEMPLATES } from '../kineticText'
import { FINISH_PRESETS } from '../scene2d/finish'
import { SCENE_GENERATION_POLICIES } from '../sceneGenerationPolicy'
import { NARRATIVE_SCENE_TEMPLATES } from '../sceneNarrative'
import { RECIPE_ASSETS_SCHEMA, RECIPE_RIG_ANIMATIONS } from './inputs'
import { CONTROL_OPTIONS, GRADE_OPTIONS } from './shots'
import { ATMOSPHERE, RECIPE_CAMERA_PRESETS, RECIPE_MOTION_PRESETS } from './presets'

const recipePointSchema = {
  type: 'object',
  properties: {
    x: { type: 'number', minimum: -150, maximum: 250 },
    y: { type: 'number', minimum: -150, maximum: 250 },
    scale: { type: 'number', minimum: 0.01, maximum: 20 },
    opacity: { type: 'number', minimum: 0, maximum: 1 },
    rotation: { type: 'number', minimum: -1080, maximum: 1080 },
  },
  required: ['x', 'y', 'scale'],
  additionalProperties: false,
} as const

const recipeKeyframeSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 200 },
    time: { type: 'number', minimum: 0, maximum: 3600 },
    ...recipePointSchema.properties,
    curve: { enum: ['linear', 'ease', 'dramatic', 'bounce', 'hold'] },
  },
  required: ['time', 'x', 'y', 'scale'],
  additionalProperties: false,
} as const

const recipeEffectsSchema = {
  type: 'object',
  properties: {
    blur: { type: 'number', minimum: 0, maximum: 50 },
    brightness: { type: 'number', minimum: 0, maximum: 3 },
    contrast: { type: 'number', minimum: 0, maximum: 3 },
    saturation: { type: 'number', minimum: 0, maximum: 3 },
    hue: { type: 'number', minimum: -360, maximum: 360 },
    glow: { type: 'number', minimum: 0, maximum: 20 },
    shadow: { type: 'number', minimum: 0, maximum: 20 },
    blendMode: { enum: ['normal', 'multiply', 'screen', 'overlay', 'lighten', 'darken'] },
    mask: { enum: ['none', 'rounded', 'ellipse'] },
    maskRadius: { type: 'number', minimum: 0, maximum: 50 },
  },
  additionalProperties: false,
} as const

const recipeLayerSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 80 },
    name: { type: 'string', maxLength: 120 },
    type: { enum: ['camera', 'image', 'video', 'model3d', 'overlay', 'effect', 'cel'] },
    cel: celSchema,
    focus: {
      type: 'object', additionalProperties: false, required: ['x', 'y'],
      properties: { x: { type: 'number', minimum: 0, maximum: 100 }, y: { type: 'number', minimum: 0, maximum: 100 } },
    },
    parallaxZoom: { type: 'boolean' },
    asset: { type: 'string', maxLength: 120 },
    source: { type: 'string', maxLength: 1000 },
    fill: { type: 'boolean' },
    visible: { type: 'boolean' },
    locked: { type: 'boolean' },
    parallax: { type: 'number', minimum: 0, maximum: 2 },
    z: { type: 'number', minimum: -10000, maximum: 10000 },
    seamlessHorizontal: { type: 'boolean' },
    faceBinding: {
      type: 'object',
      properties: {
        poseLayerId: { type: 'string', minLength: 1, maxLength: 80 },
        role: { enum: ['mouth', 'blink', 'eyes'] },
        state: { enum: [...CHARACTER_MOUTH_STATES, 'blink', 'open'] },
        mouthMapping: MOUTH_MAPPING_SCHEMA,
      },
      required: ['poseLayerId', 'role'],
      additionalProperties: false,
    },
    relationship: {
      type: 'object',
      properties: {
        type: { enum: ['parent', 'follow', 'lookAt'] },
        targetLayerId: { type: 'string', minLength: 1, maxLength: 80 },
        offsetX: { type: 'number', minimum: -500, maximum: 500 },
        offsetY: { type: 'number', minimum: -500, maximum: 500 },
        strength: { type: 'number', minimum: 0, maximum: 1 },
        rotationOffset: { type: 'number', minimum: -360, maximum: 360 },
      },
      required: ['type', 'targetLayerId'],
      additionalProperties: false,
    },
    strip: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean' },
        count: { type: 'integer', minimum: 1, maximum: 12 },
        spacing: { type: 'number', minimum: 2, maximum: 200 },
        direction: { enum: ['up', 'down', 'left', 'right'] },
        speed: { type: 'number', minimum: 0, maximum: 300 },
        phase: { type: 'number', minimum: -1000, maximum: 1000 },
        seamOccluder: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean' },
            kind: { enum: ['pole', 'lamp', 'tree', 'column'] },
            scale: { type: 'number', minimum: .45, maximum: 1.8 },
            opacity: { type: 'number', minimum: .2, maximum: 1 },
          },
          required: ['enabled', 'kind'],
          additionalProperties: false,
        },
      },
      required: ['enabled', 'count', 'spacing', 'direction', 'speed'],
      additionalProperties: false,
    },
    effects: recipeEffectsSchema,
    motion: { enum: Object.keys(RECIPE_MOTION_PRESETS) },
    cameraPreset: { enum: Object.keys(RECIPE_CAMERA_PRESETS) },
    atmosphere: { enum: ATMOSPHERE },
    clip: { enum: RECIPE_RIG_ANIMATIONS },
    clipSpeed: { type: 'number', minimum: 0.05, maximum: 8 },
    clipLoop: { type: 'boolean' },
    transform: {
      type: 'object',
      properties: {
        ...recipePointSchema.properties,
        rotationX: { type: 'number', minimum: 1, maximum: 179 },
        rotationY: { type: 'number', minimum: -1080, maximum: 1080 },
      },
      additionalProperties: false,
    },
    animation: {
      type: 'object',
      properties: {
        start: recipePointSchema,
        end: recipePointSchema,
        duration: { type: 'number', minimum: 0.1, maximum: 60 },
        curve: { enum: ['linear', 'ease', 'dramatic', 'bounce', 'hold'] },
        spin: { type: 'boolean' },
        rotationSpeed: { type: 'number', minimum: -720, maximum: 720 },
        keyframes: { type: 'array', minItems: 2, maxItems: 64, items: recipeKeyframeSchema },
        events: {
          type: 'array', maxItems: 64, items: {
            type: 'object', properties: {
              id: { type: 'string', minLength: 1, maxLength: 200 },
              time: { type: 'number', minimum: 0, maximum: 3600 },
              name: { type: 'string', minLength: 1, maxLength: 100 },
              payload: { type: 'string', maxLength: 2000 },
            }, required: ['time', 'name'], additionalProperties: false,
          },
        },
        offset: { type: 'number', minimum: 0, maximum: 3600 },
        speed: { type: 'number', minimum: .1, maximum: 8 },
        loop: { type: 'boolean' },
        trimStart: { type: 'number', minimum: 0, maximum: 3600 },
        trimEnd: { type: 'number', minimum: .01, maximum: 3600 },
        clipOffset: { type: 'number', minimum: 0, maximum: 3600 },
        clipReverse: { type: 'boolean' },
        clipLoop: { type: 'boolean' },
        clipTrimStart: { type: 'number', minimum: 0, maximum: 3600 },
        clipTrimEnd: { type: 'number', minimum: .01, maximum: 3600 },
      },
      additionalProperties: false,
    },
  },
  required: ['id', 'type'],
  additionalProperties: false,
} as const

export const SCENE_RECIPE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    version: { const: 1 },
    name: { type: 'string', minLength: 1, maxLength: 100 },
    generationPolicy: { enum: SCENE_GENERATION_POLICIES },
    record: { type: 'boolean' },
    save: { type: 'boolean' },
    assets: RECIPE_ASSETS_SCHEMA,
    audio: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', minLength: 1, maxLength: 64 },
          kind: { enum: ['speech', 'music', 'sfx', 'audio'] },
          source: { type: 'string', maxLength: 400 },
          prompt: { type: 'string', maxLength: 600 },
          name: { type: 'string', maxLength: 120 },
          model: { type: 'string', maxLength: 160 },
          startTime: { type: 'number', minimum: 0, maximum: 60 },
          volume: { type: 'number', minimum: 0, maximum: 2 },
        },
        required: ['id', 'kind'],
        additionalProperties: false,
      },
    },
    dialogueBeats: {
      type: 'array', maxItems: 48,
      items: {
        type: 'object', additionalProperties: false,
        properties: {
          id: { type: 'string', minLength: 1, maxLength: 120 }, text: { type: 'string', minLength: 1, maxLength: 2000 },
          start: { type: 'number', minimum: 0, maximum: 60 }, end: { type: 'number', minimum: .01, maximum: 60 },
          mouthLayerIds: { type: 'array', minItems: 1, maxItems: 9, items: { type: 'string', minLength: 1, maxLength: 120 } },
          audioTrackId: { type: 'string', minLength: 1, maxLength: 120 }, confidence: { enum: ['known-text', 'aligned-audio', 'energy-fallback'] },
          lipSync: CUTOUT_LIP_SYNC_SCHEMA,
        }, required: ['id', 'text', 'start', 'end', 'mouthLayerIds', 'confidence'],
      },
    },
    shots: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100 },
          duration: { type: 'number', minimum: 0.5, maximum: 60 },
          audioTrackIds: { type: 'array', maxItems: 6, uniqueItems: true, items: { type: 'string', minLength: 1, maxLength: 64 } },
          dialogueBeatIds: { type: 'array', maxItems: 48, uniqueItems: true, items: { type: 'string', minLength: 1, maxLength: 120 } },
          layers: { type: 'array', minItems: 1, maxItems: 24, items: recipeLayerSchema },
          template: { enum: NARRATIVE_SCENE_TEMPLATES.map(template => template.id) },
          slots: {
            type: 'object', additionalProperties: false,
            properties: {
              hero: { type: 'string', minLength: 1, maxLength: 80 }, plate: { type: 'string', minLength: 1, maxLength: 80 },
              prop: { type: 'string', minLength: 1, maxLength: 80 }, foreground: { type: 'string', minLength: 1, maxLength: 80 },
            },
          },
          controls: {
            type: 'object', additionalProperties: false,
            properties: CONTROL_OPTIONS,
          },
        },
        required: ['name', 'duration'],
        anyOf: [{ required: ['layers'] }, { required: ['template'] }],
        additionalProperties: false,
      },
    },
    textTemplates: { type: 'array', maxItems: 9, items: { type: 'object', additionalProperties: false, properties: { id: { enum: TEXT_TEMPLATES.map(template => template.id) }, values: { type: 'object', additionalProperties: { type: 'string' } } }, required: ['id'] } },
    scene: {
      type: 'object',
      properties: {
        sfx: SCENE_FX_SCHEMA,
        audioMix: {
          type: 'object', additionalProperties: false,
          properties: { duckDb: { type: 'number', minimum: 0, maximum: 30 } },
        },
        texts: KINETIC_TEXT_SCHEMA,
        lyrics: { type: 'object', additionalProperties: true },
        width: { type: 'integer', minimum: 256, maximum: 3840 },
        height: { type: 'integer', minimum: 256, maximum: 3840 },
        fps: { enum: [24, 30, 60] },
        duration: { type: 'number', minimum: 0.5, maximum: 60 },
        ...GRADE_OPTIONS,
        finish: { enum: Object.keys(FINISH_PRESETS) },
        layers: { type: 'array', minItems: 1, maxItems: 24, items: recipeLayerSchema },
      },
      required: ['width', 'height', 'fps', 'duration'],
      additionalProperties: false,
    },
  },
  required: ['version', 'name', 'record', 'save', 'assets', 'shots', 'scene'],
  additionalProperties: false,
}
