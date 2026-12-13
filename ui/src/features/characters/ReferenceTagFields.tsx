import { useUiTranslation } from '../../i18n'
import { referenceOptions, tagFields, type ReferenceTags } from '../../lib/characterReferenceTags'

export function ReferenceTagFields({ tags = {}, index, onChange }: {
  tags?: ReferenceTags; index: number; onChange: (value: ReferenceTags) => void
}) {
  const { t } = useUiTranslation('characters')
  return (
    <details className="mt-1 text-[11px] text-text-secondary">
      <summary className="cursor-pointer">{t('referenceTags.label', { index })}</summary>
      {tagFields.map(field => (
        <label key={field} className="mt-1 block">
          {t(`referenceTags.${field}`)}
          <select className="block w-full rounded border border-border bg-bg-primary p-1" value={tags[field] ?? ''}
            onChange={event => {
              const next = { ...tags }
              delete next[field]
              onChange(event.target.value ? { ...next, [field]: event.target.value } : next)
            }}>
            <option value="">{t('referenceTags.unspecified')}</option>
            {referenceOptions[field].map(option => <option key={option} value={option}>{t(`referenceTags.${option}`)}</option>)}
          </select>
        </label>
      ))}
    </details>
  )
}
