import { CINEMATIC_TEMPLATE_IDS } from './cinematicTemplateIds'
import { DARK_FANTASY_IDS } from './darkFantasyIds'
import { CREATIVE_TEMPLATE_IDS } from './creativeTemplateIds'
import { SPEECH_TEMPLATE_IDS } from './speech/templateIds'
import type { Scene3DSpeech, Scene3DSoundtrack } from './speech/types'
import type { Scene3DFaceDecal } from './faceDecal'
import { MEDIA_TEMPLATE_IDS } from './mediaTemplateIds'
import { PIXEL_TEMPLATE_IDS } from './pixel/pixelTemplateIds'
import { ATMOS_TEMPLATE_IDS } from './atmos/registryIds.ts'
import { TECHNIQUE_TEMPLATE_IDS } from './techniqueTemplateIds'
import { ANIME_TEMPLATE_IDS } from './animeTemplateIds'
import { MOTION_LAB_IDS, type MotionLabId } from './motionlab/types'
import { TRANSITION_TEMPLATE_IDS } from './transitionTemplateIds'
import { COMIC_TEMPLATE_IDS } from './comicTemplateIds'
import { SPEED_TEMPLATE_IDS } from './speedTemplateIds'
import { TITLE_TEMPLATE_IDS } from './titleTemplateIds'
import { DIALOGUE_TEMPLATE_IDS } from './dialogueTemplateIds'
import { REACTION_TEMPLATE_IDS } from './reactionTemplateIds'
import { GROUP_TEMPLATE_IDS } from './groupTemplateIds'
import { VERTICAL_TEMPLATE_IDS } from './verticalTemplateIds'
import type { AtmosSetId } from './atmos/registryIds.ts'
import type { AtmosSettings } from './atmos/params.ts'

export type Vec3 = readonly [number, number, number]

export type Scene3DCameraFamily =
  | 'fixed'
  | 'establishment'
  | 'follow'
  | 'orbit'
  | 'reveal'
  | 'encounter'
  | 'pursuit'
  | 'product'
  | 'musical'
  | 'side'
  | 'front'
  | 'chase'
  | 'hood'
  | 'wing'

export type Scene3DSlotId = 'subject_1' | 'subject_2' | 'background' | 'prop'

export const SCENE3D_TEMPLATE_IDS = [
  'topdown-dragon-portals',
  'topdown-cliff-flight',
  ...SPEECH_TEMPLATE_IDS,
  'two-shot',
  'product-orbit',
  'hero-push',
  'over-shoulder',
  'tracking',
  'crane-reveal',
  'establishing',
  'run-loop',
  'neon-run',
  'block-street',
  'space-float',
  'walk-void',
  'dance-orbit',
  'dance-stage',
  'cafe-dance',
  'drive-chase',
  'drive-hood',
  'drive-wing',
  'drive-orbit',
  'drive-tunnel',
  'drive-hero',
  'portrait-arc',
  'duo-diagonal',
  'high-angle',
  'wide-tableau',
  'product-detail',
  'product-pair',
  'product-pedestal',
  'duet-stage',
  'cafe-duet',
  'stage-crane',
  'space-encounter',
  'space-survey',
  'drive-coast-reveal',
  'drive-city-wide',
  'drive-tunnel-wing',
  'siege-ring',
  'spell-duel',
  'victory-circle',
  'coder-room',
  'clone-chase',
  ...CINEMATIC_TEMPLATE_IDS,
  ...DARK_FANTASY_IDS,
  ...CREATIVE_TEMPLATE_IDS,
  ...MEDIA_TEMPLATE_IDS,
  ...PIXEL_TEMPLATE_IDS,
  'reflective-stage',
  'character-materialization',
  'blast-stage',
  'server-inspection',
  'coding-desk',
  'tracking-chase',
  'character-presentation',
  'screen-alert',
  'product-comparison',
  'topic-travelling',
  'heroic-close',
  'sea-deck',
  'lunar-outpost',
  'car-chase',
  'ship-chase',
  'rooftop-run',
  'alley-motorcycle',
  'hangar-standoff',
  'train-roof',
  'desert-convoy',
  'night-rain-pursuit',
  'dock-ambush',
  'bridge-standoff',
  'cockpit-pursuit',
  'helicopter-extract',
  'warehouse-breach',
  'canyon-run',
  'jungle-ambush',
  'snow-compound',
  'casino-heist',
  'bank-vault',
  'skyscraper-ledge',
  'oil-rig',
  'subway-brawl',
  'freeway-overpass',
  'prison-break',
  'arctic-chase',
  'clock-tower',
  'mansion-infil',
  'cargo-hold',
  'jungle-river',
  'red-carpet',
  'volcano-ridge',
  'hangar-talk',
  'sea-talk',
  'voxel-talk',
  ...ATMOS_TEMPLATE_IDS,
  ...TECHNIQUE_TEMPLATE_IDS,
  ...ANIME_TEMPLATE_IDS,
  ...MOTION_LAB_IDS,
  ...TRANSITION_TEMPLATE_IDS,
  ...COMIC_TEMPLATE_IDS,
  ...SPEED_TEMPLATE_IDS,
  ...TITLE_TEMPLATE_IDS,
  ...DIALOGUE_TEMPLATE_IDS,
  ...REACTION_TEMPLATE_IDS,
  ...GROUP_TEMPLATE_IDS,
  ...VERTICAL_TEMPLATE_IDS,
] as const

export type Scene3DTemplateId = (typeof SCENE3D_TEMPLATE_IDS)[number]

export type Scene3DClipRef = {
  index: number
  name: string
}

export type Scene3DClipPlayback = {
  speed?: number
  start?: number
  loop?: boolean
}

export type Scene3DMotion = {
  to: Vec3
  via?: Vec3
  /** Waypoints between the start and `to`, walked on a centripetal Catmull-Rom curve. */
  points?: Vec3[]
  faceTravel?: boolean
  /** Radians added to the travel heading when `faceTravel` is on: the model's nose is not its +Z (PI / 2 for a nose at -X). */
  headingOffset?: number
  turnTo?: number
  easing?: 'linear' | 'smooth'
  /** Scene seconds the move starts and ends: before `start` the object sits at its slot position, after `end` it stays at `to`.
   * Absent: `start` is 0 and `end` is the end of the scene, so a document without them moves over the whole shot. */
  start?: number
  end?: number
  /** A baked humanoid walk of this path with planted feet; while it matches, the clip moves the model. */
  walk?: import('./walkPath').Scene3DMotionWalk
}

export type Scene3DSlotMedia = 'model3d' | 'image' | 'screen' | 'splat'

export type Scene3DLoop = {
  cylinder: boolean
  speed: number
}

export type Scene3DDressing = 'none' | 'street' | 'space' | 'treadmill' | 'cafe' | 'drive-city' | 'drive-coast' | 'drive-tunnel' | 'citadel' | 'workshop' | 'chase-street' | 'retro-lab' | 'observatory' | 'broadcast-plaza' | 'open-sea' | 'lunar' | 'rooftop' | 'hangar' | 'desert' | 'train' | 'space-lane' | 'jungle' | 'snow' | 'casino' | 'pixel-lake' | 'pixel-peaks' | 'pixel-gallery' | 'pixel-city' | 'pixel-desert' | 'pixel-coast' | 'pixel-forest' | 'pixel-viaduct' | 'pixel-volcano' | 'pixel-drivein' | 'pixel-garden' | 'pixel-reef' | 'pixel-valley' | 'pixel-fair' | 'pixel-village' | 'pixel-falls' | 'pixel-orbit' | 'pixel-tulips' | 'pixel-alley' | 'pixel-castle' | 'pixel-beach' | 'pixel-lanterns' | 'pixel-window' | 'pixel-express' | 'pixel-daycycle' | 'pixel-eclipse' | 'pixel-seasons' | 'pixel-cathedral' | 'pixel-koi' | 'pixel-caravan' | 'pixel-synthwave' | 'pixel-monsoon' | 'pixel-marsh' | 'pixel-launch' | 'pixel-grotto' | 'pixel-starry' | 'pixel-dawnmist' | 'pixel-motel' | 'pixel-tidal' | 'pixel-mirage' | 'pixel-meadow' | 'pixel-fjord' | 'pixel-clockwork' | 'pixel-orrery' | 'pixel-rainbow' | 'pixel-risingcity' | 'pixel-abyss' | 'pixel-blizzard' | 'pixel-lantern' | 'pixel-empire' | 'pixel-startrails' | 'pixel-wheat' | 'pixel-pool' | 'pixel-piazza' | AtmosSetId | MotionLabId

export type Scene3DSourceRef = {
  workspaceId: string
  filename: string
  url: string
  assetId?: string
}

export type Scene3DSlot = {
  billboard?: boolean
  setItem?: { heightM: number; prop?: string; at?: { mark?: string; anchor?: string; position?: Vec3 } }
  rhythm?: import('./rhythm').Scene3DSlotRhythm
  character?: { id: string; name: string; kitRef?: import('../../lib/characterVoice').CharacterKitRef;
    libraryRevision?: number; voice?: import('../../lib/characterVoice').CharacterVoice
    voicesByLanguage?: import('../../lib/characterVoice').CharacterVoicesByLanguage }
  id: string
  slot: Scene3DSlotId
  position: Vec3
  rotationY: number
  /** Optional tilt. Absent on older scenes, which stay a yaw around Y. */
  rotationX?: number
  rotationZ?: number
  scale: number
  sourceUrl: string
  sourceRef?: Scene3DSourceRef
  speech?: Scene3DSpeech
  media: Scene3DSlotMedia
  screen?: import('./mediaScreen').MediaScreen
  surface?: 'wall' | 'floor' | 'environment' | 'cutout'
  imageLook?: import('./imageLook').ImageLook
  appearance?: { start: number; duration: number; color: string }
  textureRepeat?: number
  /** Its texture slides this many uv units per second: a set's layers and ground passing a running cast. */
  drift?: number
  /** Its clip plays on the spot: the root's travel across the floor is dropped (a runner on a scrolling set). */
  inPlace?: boolean
  performance?: 'typing' | 'idle'
  /** Where a foam puppet looks: `camera`, `front` or the id of another object. Without it, at whoever is talking. */
  gaze?: string
  grounded?: boolean
  clip: Scene3DClipRef | null
  clipPlayback?: Scene3DClipPlayback
  /** A sequence of clips with crossfades. When present it drives the model; `clip` and `clipPlayback` are ignored. */
  clips?: import('./clipCues').Scene3DClipCue[]
  /** This prop is carried in another slot's whole hand. Absent means the slot stays where it was placed. */
  hold?: import('./handHold').Scene3DHold
  motion?: Scene3DMotion
  /** `false` exempts this object from the agent's collision warnings (a ghost, a spirit). Absent: it collides. */
  collide?: false
  loop?: Scene3DLoop
  /** Floor of a Gaussian-splat set, in metres. The invisible plane the cast stands on. */
  splat?: { floorY: number }
  /** A 2D Character Kit painted on the head. The slot stays a model. */
  faceDecal?: Scene3DFaceDecal
  /** Seated on another object (`world3d.scene.patch` rest). The server resolves it into position, turn and a held clip and
   *  re-solves it on every patch; the renderer reads only those plain fields. */
  rest?: Scene3DRest
  /** Placed next to another object by their boxes (`world3d.scene.patch` beside), re-solved on every patch. */
  beside?: { object: string; side?: number | string; gap?: number; offset?: number; facing?: string | number }
  /** A plain piece the server made in the workspace (`world3d.scene.patch` furniture). */
  furniture?: { kind: string; height?: number; seat?: number; width?: number; depth?: number; color?: string; floors?: number; lit?: number | number[][] }
}

export type Scene3DRest = { pose: 'sit'; on: string; at?: string; surface?: { part: string | number } | { point: Vec3 }; facing?: number | string; hands?: boolean }

export type Scene3DCamera = {
  family: Scene3DCameraFamily
  eye: Vec3
  look: Vec3
  fov: number
  orbitRadius?: number
  orbitHeight?: number
  orbitTurns?: number
  targetOffset?: Vec3
  eyeOffset?: Vec3
  framing?: Scene3DFraming
  /** Authored cameras are landscape; portrait shots store the adapted camera. */
  frameFormat?: 'landscape' | 'portrait'
  /** Camera shake windows in scene seconds, added after the pose is computed. */
  shake?: import('./cameraShake').Scene3DCameraShake[]
  /** Lens shift: the fraction of the frame's height the horizon sits above the middle (a plate room's camera). Absent: none. */
  lensShift?: number
}

export type Scene3DFraming = {
  targetSlot: string
  anchor: 'head' | 'center' | 'feet'
  from: Vec3
  to: Vec3
  lookFrom?: Vec3
  lookTo?: Vec3
  orbitTurns?: number
  rollFrom?: number
  rollTo?: number
  /** Lens size at the start and end of the move. Omitted values keep `camera.fov`. */
  fovFrom?: number
  fovTo?: number
  relativeToFacing?: boolean
  /** Fractions of the shot (0–1) that hold the move; omitted values use the whole shot. */
  moveStart?: number
  moveEnd?: number
  /** `smooth` (default) eases in and out; `snap` leaves at full speed, like a crash zoom. */
  ease?: 'smooth' | 'snap'
  /** Extra yaw in degrees. Zero at both ends of the move and largest in the middle, so the endpoints stay put. */
  yawArc?: number
  /** `rest` (default) frames the point measured when the model mounted and follows only where the slot places it;
   * `pose` re-reads the head bone or the live bounding box every frame. */
  track?: 'rest' | 'pose'
  /** `world`: from, to, lookFrom and lookTo are scene metres. Omitted, they are offsets from the anchor of `targetSlot`
   * multiplied by its scale (1.7 m of model height). */
  space?: 'world'
}

export type Scene3DLight = {
  kind: 'directional'
  direction: Vec3
  intensity: number
  color: string
}

/** Whole-frame render presets. `n64`: low resolution, flat shading and close fog. `toon`: cel shading and ink outlines on model slots. */
export const SCENE3D_RENDER_LOOKS = ['n64', 'toon'] as const
export type Scene3DRenderLook = (typeof SCENE3D_RENDER_LOOKS)[number]

/** Settings of the `toon` render look; missing values use `DEFAULT_TOON` (`toonLook.ts`). */
export type Scene3DToon = {
  /** Light bands of the cel shading, 2 to 4. */
  steps?: number
  /** Ink line width in pixels of a 1080-pixel-high frame, 0 to 8; 0 draws no line. */
  outline?: number
  /** Ink colour, `#rrggbb`. */
  ink?: string
  /** `classic` bands of one hue, or `anime`: tinted shadows, no smooth ambient gradient and a thin rim of light. */
  shade?: 'classic' | 'anime'
}

export type Scene3DDocument = {
  room?: import('./roomSet').RoomSet
  /** Metric box room painted by the CPU preview. Absent on every document that is not a box room. */
  roomBox?: import('./roomBoxRaster').RoomBoxPaint
  /** Native procedural sets: shared by editor, MCP, Wizard and both export paths. */
  motionLab?: import('./motionlab/types').MotionLabSettings
  rhythm?: import('./rhythm').Scene3DRhythm
  renderLook?: Scene3DRenderLook
  /** Used while `renderLook` is `toon`; kept when another look is chosen. */
  toon?: Scene3DToon
  soundtrack?: Scene3DSoundtrack[]
  production?: { kind: 'song' | 'dialogue' | 'episode' | 'trailer'; title: string; sourceId?: string; workspace: string }
  version: 1
  units: 'meters'
  up: 'y'
  width: number
  height: number
  fps: 24 | 30 | 60
  duration: number
  /** Stable review number, baked into exported frames when present. */
  clipNumber?: number
  sfx?: import('../sceneFx/types').SceneFx[]
  /** Palette-cycled lighting and the pixel-art look over the whole frame. */
  pixelWorld?: import('./pixel/pixelWorld').PixelWorld
  /** Spatial effects in world meters. Screen overlays stay on `sfx`. */
  worldSfx?: import('../sceneFx/world').WorldSfx[]
  /** A flat colour and screen effects painted behind every 3D object (over an environment plate when there is one). */
  screenBackdrop?: import('./screenBackdrop').ScreenBackdrop
  texts?: import('../../lib/kineticText').KineticText[]
  lyrics?: import('../../lib/kineticText').SceneLyrics
  /** Timeline rate; exported duration is duration / playbackSpeed. */
  playbackSpeed?: number
  /** Stop-motion hold: the picture changes every 2, 3 or 4 frames. Absent, export time is unchanged. */
  motionStep?: 2 | 3 | 4
  /** Deterministic shake of one hold, in pixels, from 0 to 2. */
  stopMotionJitter?: number
  templateId: Scene3DTemplateId
  camera: Scene3DCamera
  light: Scene3DLight
  environment?: { reflectiveFloor: boolean; platform: boolean; bloom: number; floorStyle?: 'tiles' | 'mirror' | 'none' | 'backdrop' | 'road' | import('./groundStyles').GroundStyle; road?: import('./endlessRoad').EndlessRoadSettings; floorColor?: string; floorSourceHeight?: number
    /** A ground style's slide under a cast that runs on the spot, and the seed of its painted tile and scattered pieces. */
    groundScroll?: import('./groundStyles').GroundScroll; groundSeed?: number }
  dressing?: Scene3DDressing
  atmos?: AtmosSettings
  /** Light from the environment (reflections, soft fill). New scenes get a generated room. */
  lighting?: import('./look').Scene3DLighting
  /** Tone mapping, exposure and an optional LUT. Absent: the renderer's previous behaviour. */
  look?: import('./look').Scene3DLook
  workshopScreen?: 'code' | 'error' | 'success'
  slots: Scene3DSlot[]
}

/** A foot landing inside a clip, in clip seconds, written by the humanoid rig as
 * `animations[i].extras.hocuspocus_contacts`. */
export type Scene3DFootContact = {
  t: number
  foot: 'left' | 'right'
  strength: number
}

export type Scene3DClipCatalogEntry = {
  index: number
  name: string
  durationSeconds: number | null
  /** Foot landings, when the GLB records them. */
  contacts?: Scene3DFootContact[]
}

export type Scene3DClipError = {
  code: 'clip_missing' | 'clip_name_mismatch'
  message: string
}
