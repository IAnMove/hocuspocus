import { useRef, useState } from 'react'
import { sceneFileName } from '../../../lib/sceneFile'
import { designFile, MAX_DESIGN_BYTES, readDesign, type Design } from '../../../lib/scene2d/cel/design'
import type { Actor } from '../../../lib/scene2d/cel/contract'
import { button, useCelLabel } from './labels'

function save(actor: Actor, name: string) {
  const link = document.createElement('a')
  link.download = sceneFileName(name).replace(/\.maestro-scene\.json$/, '.cel.json')
  link.href = URL.createObjectURL(new Blob([designFile(actor)], { type: 'application/json' }))
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function CelDesign({ actor, name, onApply }: { actor: Actor; name: string; onApply: (look: Design) => void }) {
  const t = useCelLabel(), input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)
  const load = async (file: File) => {
    setFailed(false)
    try {
      if (file.size > MAX_DESIGN_BYTES) throw new Error()
      const look = readDesign(await file.text())
      if (input.current && !input.current.matches(':disabled')) onApply(look)
    } catch { setFailed(true) }
  }
  return <div className="mt-2 space-y-1">
    <div className="flex flex-wrap gap-1">
      <button type="button" className={button} onClick={() => save(actor, name)}>{t('saveDesign')}</button>
      <button type="button" className={button} onClick={() => input.current?.click()}>{t('loadDesign')}</button>
      <input hidden ref={input} type="file" accept=".json,application/json" aria-label={t('loadDesign')} onChange={event => {
        const file = event.target.files?.[0]
        if (file) void load(file)
        event.target.value = ''
      }} />
    </div>
    {failed && <p role="alert" className="text-amber-300">{t('invalidDesign')}</p>}
    <p>{t('designHint')}</p>
  </div>
}
