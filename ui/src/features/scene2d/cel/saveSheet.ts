import JSZip from 'jszip'
import { sceneFileName, serializeSceneFile } from '../../../lib/sceneFile'
import { paintPose, sheetIndex, sheetScene, TILE, type SheetPlan, type Take } from '../../../lib/scene2d/cel/actingSheet'
import { designFile } from '../../../lib/scene2d/cel/design'

function png(take: Take, samples: number[], columns: number, size = 1): Promise<Blob> {
  const canvas = document.createElement('canvas')
  const width = TILE.width * size, height = TILE.height * size
  canvas.width = width * columns
  canvas.height = height * Math.ceil(samples.length / columns)
  const c = canvas.getContext('2d')
  if (!c) throw new Error('Canvas unavailable.')
  samples.forEach((time, i) => paintPose(c, take, time, i % columns * width, Math.floor(i / columns) * height, height))
  return new Promise((resolve, reject) => canvas.toBlob(blob => {
    canvas.width = canvas.height = 1
    if (blob) resolve(blob)
    else reject(new Error('Cannot encode the pose.'))
  }, 'image/png'))
}

function label(take: Take, plan: SheetPlan) {
  const name = sceneFileName(take.layer.name).replace(/\.maestro-scene\.json$/, '').replace(/^\.+/, '').slice(0, 44)
  return (name || 'actor') + '-f' + plan.first
}

// Give two takes starting on the same frame distinct asset filenames after a redraw.
async function imageId(blob: Blob) {
  let hash = 2166136261
  for (const byte of new Uint8Array(await blob.arrayBuffer())) hash = Math.imul(hash ^ byte, 16777619)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export async function makeTakeFile(take: Take, plan: SheetPlan, workspace: string, instructions: string, pack: boolean) {
  const base = label(take, plan)
  if (!pack) return { filename: base + '-pose.png', blob: await png(take, [plan.samples[0]], 1, 2) }
  const sheet = await png(take, plan.samples, plan.columns)
  const stem = base + '-' + await imageId(sheet)
  const zip = new JSZip()
  const image = stem + '-sheet.png'
  zip.file(image, sheet)
  zip.file(stem + '-pose.png', await png(take, [plan.samples[0]], 1))
  zip.file(stem + '.cel.json', designFile(take.actor))
  zip.file('atlas.json', JSON.stringify(sheetIndex(take, plan, image), null, 2))
  zip.file(stem + '.maestro-scene.json', serializeSceneFile(sheetScene(take, plan, workspace, stem)))
  zip.file('README.txt', ['HocusPocus · Video 2D', workspace, '', instructions].join('\n'))
  return { filename: stem + '.zip', blob: await zip.generateAsync({ type: 'blob' }) }
}
