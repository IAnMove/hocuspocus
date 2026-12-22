import { useUiTranslation } from '../../i18n'
import type { WorkshopCatalog, WorkshopForm } from './worldWorkshop'

type Props = {
  catalog: WorkshopCatalog
  form: WorkshopForm
  onChange: (form: WorkshopForm) => void
}

type Name = Exclude<keyof WorkshopForm, 'mode' | 'idea' | 'drawing'>

function choices(catalog: WorkshopCatalog): Record<Name, string[]> {
  const { skell, lowpoly64 } = catalog.providers
  const actors = skell.presets?.map(a => a.id) ?? []
  return {
    actor: actors, guest: actors, action: skell.actions ?? [], gesture: skell.actions ?? [], mood: skell.moods ?? [],
    prop: lowpoly64.presets?.map(p => p.id) ?? [], movement: lowpoly64.actions ?? [],
    setting: catalog.settings, light: catalog.lights, framing: catalog.framings ?? ['wide', 'cast', 'push'],
    finish: lowpoly64.finishes ?? [], subject: lowpoly64.subjects ?? [],
  }
}

function Selection({ field, options, form, onChange }: Omit<Props, 'catalog'> & { field: Name; options: string[] }) {
  const { t } = useUiTranslation('scene3dEditor')
  const names = ['actor', 'guest', 'prop'].includes(field)
  const label = t(`workshop.fields.${field}`)
  return <label className="block min-w-0 space-y-1">
    <span className="text-xs font-medium text-text-secondary">{label}</span>
    <select aria-label={label} data-testid={`workshop-field-${field}`} value={form[field]}
      className="block min-h-10 w-full rounded-lg border border-border bg-bg-primary px-2 text-sm text-text-primary"
      onChange={event => onChange({ ...form, [field]: event.target.value })}>
      {names && <option value="">{t('workshop.none')}</option>}
      {field === 'finish' && <option value="">{t(form.mode === 'draw' ? 'workshop.finishAuto' : 'workshop.finishPlain')}</option>}
      {options.map(key => <option key={key} value={key}>
        {t(`workshop.options.${key}` as 'workshop.options.walk', { defaultValue: key.replaceAll('_', ' · ') })}
      </option>)}
    </select>
  </label>
}

export function WorldWorkshopFields({ form, catalog, onChange }: Props) {
  const { t } = useUiTranslation('scene3dEditor')
  const values = choices(catalog)
  const world = form.mode === 'world'
  const field = (name: Name) => <Selection form={form} onChange={onChange} field={name} options={values[name]} />
  const row = 'grid min-w-0 grid-cols-1 items-end gap-2 sm:grid-cols-3'
  if (form.mode === 'draw') return <div className={row}>{field('subject')}{field('finish')}</div>
  return <div className="space-y-3">
    {world && <div className={row}>{field('setting')}{field('light')}{field('framing')}</div>}
    {(world || form.mode === 'actor') && values.actor.length > 0 && <div className="space-y-2 rounded-xl border border-border p-3">
      <div className={row}>
        {field('actor')}{form.actor && field('action')}{form.actor && field('mood')}
      </div>
      {world && <div className={row}>{field('guest')}{form.guest && field('gesture')}</div>}
      {world && <p className="text-xs text-text-muted">{t('workshop.paths')}</p>}
    </div>}
    {form.mode !== 'actor' && values.prop.length > 0 && <div className={row}>{field('prop')}{form.prop && field('movement')}{form.prop && values.finish.length > 0 && field('finish')}</div>}
  </div>
}
