import { useCallback } from 'react'
import { Scene3DDocumentThumb, Scene3DTemplateThumb } from '../scene3d/Scene3DTemplateThumb'
import { loadStageDocument } from '../scene3d/stageShelf'
import { stageRoomSet } from '../scene3d/roomSet'
import { isBuiltinScene3DTemplate, previewTemplateDocument } from '../scene3d/templateCatalog'
import type { Scene3DTemplateId } from '../scene3d/types'

/** Load the stage only on demand and adjust a copy. Stage documents are shared with the Video 3D shelf. */
export default function PreparationThumb({ workspace, id, camera, unusedMarks }: {
  workspace: string; id: string; camera?: string; unusedMarks?: string[]
}) {
  const load = useCallback(async () => {
    const doc = id.startsWith('stage-') ? structuredClone(await loadStageDocument(workspace, id))
      : previewTemplateDocument(id as Scene3DTemplateId)
    const scene = camera && doc.room ? stageRoomSet(doc, { ...doc.room, camera }) : doc
    if (!unusedMarks?.length) return scene
    return { ...scene, slots: scene.slots.filter(slot => slot.sourceUrl || !unusedMarks.includes(slot.id)) }
  }, [workspace, id, camera, unusedMarks])
  if (id.startsWith('stage-') || unusedMarks?.length) {
    return <Scene3DDocumentThumb id={`${id}-${camera || ''}`} load={load} fill />
  }
  return isBuiltinScene3DTemplate(id) ? <Scene3DTemplateThumb id={id as Scene3DTemplateId} fill /> : null
}
