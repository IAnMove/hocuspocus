/** Stop a server export when the browser loses the WebGL context.

A lost context paints nothing and raises nothing: the canvas reads back empty and every later frame is black.
The server looks for the marker below in the renderer's error and renders again with lighter settings.
*/

/** Kept in step with `CONTEXT_LOST_MARKER` in `app/services/world3d_render_attempts.py`. */
export const CONTEXT_LOST_MARKER = 'HOCUS_WEBGL_CONTEXT_LOST'

type LosableContext = { isContextLost?: () => boolean }
type PaintedCanvas = { getContext: (kind: 'webgl2') => unknown }

/** Asking a canvas for the context it already has returns that same context. */
export function contextIsLost(canvas: PaintedCanvas | null | undefined): boolean {
  const context = canvas?.getContext('webgl2') as LosableContext | null | undefined
  return Boolean(context?.isContextLost?.())
}

export function assertLiveContext(canvas: PaintedCanvas | null | undefined, seconds: number): void {
  if (contextIsLost(canvas)) {
    throw new Error(`${CONTEXT_LOST_MARKER}: the browser lost its graphics context at ${seconds.toFixed(3)} s`)
  }
}
