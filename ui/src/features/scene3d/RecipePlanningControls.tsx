/** Scene planning controls. The parent owns the selected files, policy and jobs. */
import type { ReactNode } from 'react'
import { FileJson, Loader2, Sparkles } from 'lucide-react'
import { controlReason } from '../../i18n/controlLabel'
import { useUiTranslation } from '../../i18n'
import type { SceneGenerationPolicy } from '../../lib/sceneGenerationPolicy'

const INTENT_EXAMPLES = [
  {
    key: 'entrance' as const,
    text: 'Create a small armored explorer who walks into a misty forest and stops before a glowing stone door. Vertical, 8 seconds, slow camera push-in.',
  },
  {
    key: 'flyby' as const,
    text: 'A silver saucer rises from behind a snowy ridge, pauses, then crosses left to right. Wide cinematic landscape, 8 seconds, gentle side camera.',
  },
  {
    key: 'turntable' as const,
    text: 'A premium red sneaker rotates slowly at the center on a clean warm studio background. Fixed camera, 6 seconds, product reveal.',
  },
] as const

export type RecipePlanningOptions = {
  mode: 'manual' | 'auto'
  noVideoGeneration: boolean
  intent: string
}

type Props = RecipePlanningOptions & {
  children: ReactNode
  disabledReason?: string
  writing: boolean
  hasSelection: boolean
  wizardPolicy?: SceneGenerationPolicy
  onChange: (changes: Partial<RecipePlanningOptions>) => void
  onReset: () => void
  onPlan: () => void
  onExample: () => void
}

export function RecipePlanningControls({
  mode, noVideoGeneration, intent, disabledReason, writing, hasSelection, wizardPolicy,
  onChange, onReset, onPlan, onExample, children,
}: Props) {
  const { t } = useUiTranslation('scene3d')
  const policyReason = disabledReason || (wizardPolicy ? t('recipe.wizardPolicyLocked', { policy: wizardPolicy }) : undefined)
  const planReason = disabledReason || controlReason(!intent.trim(), 'disabled.writeInstruction')
    || (mode === 'manual' && !hasSelection ? t('recipe.selectAssetFirst') : undefined)
  return (
    <>
      {wizardPolicy && (
        <div role="status" className="space-y-1 rounded border border-amber-300/40 bg-amber-300/[.08] px-2 py-1.5 text-[9px] text-amber-100">
          <p>{t('recipe.wizardPolicyLocked', { policy: wizardPolicy })}</p>
          <button
            type="button"
            disabled={Boolean(disabledReason)}
            title={disabledReason}
            onClick={onReset}
            className="rounded border border-amber-200/40 px-1.5 py-0.5 text-[8px] text-amber-100 hover:bg-amber-300/10 disabled:opacity-40"
          >
            {t('recipe.resetWizardSession')}
          </button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1">
        {(['manual', 'auto'] as const).map(value => (
          <button
            key={value}
            type="button"
            disabled={Boolean(policyReason)}
            title={policyReason}
            onClick={() => onChange({ mode: value })}
            className={`rounded border px-2 py-1 text-[10px] ${
              mode === value ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100' : 'border-border text-text-muted'
            }`}
          >
            {value === 'manual' ? t('recipe.manual') : t('recipe.auto')}
          </button>
        ))}
      </div>
      <p className="text-[8px] text-text-muted">
        {mode === 'manual' ? t('recipe.manualHelp') : t('recipe.autoHelp')}
      </p>
      {mode === 'auto' && (
        <div className="rounded border border-border bg-bg-primary/30 px-2 py-1.5">
          <label className="flex items-start gap-1.5 text-[10px] text-text-secondary">
            <input aria-label={t('recipe.noVideoGeneration')}
              type="checkbox"
              checked={noVideoGeneration}
              disabled={Boolean(policyReason)}
              title={policyReason}
              onChange={event => onChange({ noVideoGeneration: event.currentTarget.checked })}
              className="mt-0.5 accent-cyan-400"
            />
            <span>{t('recipe.noVideoGeneration')}</span>
          </label>
          <p className="mt-1 pl-5 text-[8px] leading-relaxed text-text-muted">{t('recipe.noVideoGenerationHelp')}</p>
        </div>
      )}

      <details className="rounded border border-border bg-bg-primary/45 px-2 py-1.5 text-[9px] text-text-muted">
        <summary className="cursor-pointer font-medium text-text-secondary">{t('recipe.howTitle')}</summary>
        <p className="mt-1 leading-relaxed">{t('recipe.howBody')}</p>
      </details>
      {mode === 'manual' && children}

      <label className="block text-[10px] text-text-muted">
        {t('recipe.describe')}
        <textarea aria-label={t('recipe.describe')}
          rows={3}
          value={intent}
          disabled={Boolean(disabledReason)}
          title={disabledReason}
          onChange={event => onChange({ intent: event.target.value })}
          className="mt-1 w-full resize-y rounded border border-border bg-bg-primary px-2 py-1.5 text-[10px] text-text-primary"
        />
      </label>
      <div className="flex flex-wrap gap-1" aria-label={t('recipe.examplesAria')}>
        {INTENT_EXAMPLES.map(example => (
          <button
            key={example.key}
            type="button"
            disabled={Boolean(disabledReason)}
            title={disabledReason}
            onClick={() => onChange({ intent: example.text })}
            className="rounded border border-border px-1.5 py-1 text-[8px] text-text-muted hover:border-cyan-400/60 hover:text-cyan-100 disabled:opacity-40"
          >
            {t(`recipe.examples.${example.key}`)}
          </button>
        ))}
      </div>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={Boolean(planReason)}
          title={planReason}
          onClick={onPlan}
          className="flex flex-1 items-center justify-center gap-1 rounded border border-border bg-bg-primary py-1.5 text-[10px] disabled:opacity-40"
        >
          {writing ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
          {t('recipe.planScene')}
        </button>
        <button
          type="button"
          disabled={Boolean(disabledReason)}
          title={disabledReason}
          onClick={onExample}
          className="flex items-center justify-center gap-1 rounded border border-border bg-bg-primary px-2 py-1.5 text-[10px] disabled:opacity-40"
        >
          <FileJson size={11} /> {t('recipe.example')}
        </button>
      </div>
    </>
  )
}
