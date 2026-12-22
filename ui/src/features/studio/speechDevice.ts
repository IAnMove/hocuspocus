interface SpeechForm {
  generationMode: string
  audioSubMode: string
  params: { speech_device?: 'cpu' }
}

/** The device belongs to speech: a choice left in the shared form never travels with a picture, a video, music or a sound effect. */
export function speechDeviceFor(state: SpeechForm): 'cpu' | undefined {
  return state.generationMode === 'audio' && state.audioSubMode === 'speech' ? state.params.speech_device : undefined
}
