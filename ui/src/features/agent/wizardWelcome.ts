import i18n from '../../i18n'

/**
 * The built-in greeting in every language, to recognize it in a saved chat. Only the
 * active language is loaded at start, so the texts are here and a test compares them
 * with the locales.
 */
export const SAVED_GREETINGS: ReadonlySet<string> = new Set([
  'Greetings, creator. I am the HocusPocus wizard: I can check the queue, explain the studio, take you to the right section, and prepare or start a video when you ask. Tell me what you would like to conjure. 🪄',
  'Saludos, creador. Soy el mago de HocusPocus: puedo consultar la cola, explicarte el estudio, llevarte a la sección adecuada y preparar o lanzar un vídeo cuando me lo pidas. Dime qué quieres conjurar. 🪄',
])

export function wizardWelcomeText(): string {
  return i18n.t('welcome', { ns: 'wizard' })
}

/** Presentation only: preserve conversation IDs, cards and authored messages. */
export function localizeWizardWelcome<T extends { role: string; text: string; language?: string }>(message: T): T {
  if (message.role !== 'assistant' || !SAVED_GREETINGS.has(message.text)) return message
  return { ...message, text: wizardWelcomeText(), language: i18n.resolvedLanguage || i18n.language }
}
