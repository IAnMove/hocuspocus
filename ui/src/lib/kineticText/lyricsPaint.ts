import { TEXT_FONT_STACK } from './fonts'
import type { LyricLine, LyricWord, SceneLyrics } from './lyrics'

const activeLine = (lines: readonly LyricLine[], seconds: number) =>
  lines.findIndex(line => seconds >= line.start && seconds < line.end)

function drawWord(ctx: CanvasRenderingContext2D, word: string, x: number, y: number, color: string) {
  ctx.fillStyle = color
  ctx.fillText(word, x, y)
}

function wordPaint(word: LyricWord, seconds: number, mode: SceneLyrics['mode']) {
  if (mode === 'word-pop' && seconds < word.start) return null
  const age = seconds - word.start
  const span = Math.max(0.02, word.end - word.start)
  const inside = seconds >= word.start && seconds < word.end
  const pop = mode === 'word-pop' && age < 0.18 ? 1 + (1 - age / 0.18) * 0.25 : 1
  const dy = mode === 'bounce' && inside ? Math.sin(age * 10) * 0.18 : 0
  const clip = mode === 'karaoke' && inside ? (seconds - word.start) / span : seconds >= word.end ? 1 : 0
  return { pop, dy, clip, active: inside || seconds >= word.end }
}

export function paintSceneLyrics(ctx: CanvasRenderingContext2D, width: number, height: number, seconds: number, lyrics?: SceneLyrics, envelope = 0) {
  if (!lyrics) return
  const index = activeLine(lyrics.lines, seconds)
  if (index < 0) return
  const shown = lyrics.style.visibleLines === 2 ? lyrics.lines.slice(index, index + 2) : [lyrics.lines[index]]
  const pulse = 1 + (lyrics.style.beatPulse ?? 0) * envelope
  const size = height * lyrics.style.size / 100 * pulse
  ctx.save()
  ctx.font = `${lyrics.style.weight ?? 700} ${size}px ${TEXT_FONT_STACK[lyrics.style.font]}`
  // Align the line once. Each word and its karaoke mask start at the same left edge.
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  if (lyrics.style.stroke) { ctx.strokeStyle = lyrics.style.stroke.color; ctx.lineWidth = size * lyrics.style.stroke.width }
  if (lyrics.style.shadow) {
    ctx.shadowColor = lyrics.style.shadow.color
    ctx.shadowBlur = size * lyrics.style.shadow.blur
    ctx.shadowOffsetX = size * lyrics.style.shadow.x
    ctx.shadowOffsetY = size * lyrics.style.shadow.y
  }
  shown.forEach((line, row) => {
    const text = lyrics.style.uppercase ? line.words.map(word => word.text.toUpperCase()) : line.words.map(word => word.text)
    const y = height * lyrics.style.y / 100 + row * size * 1.25
    const gap = ctx.measureText(' ').width
    const paints = line.words.map(word => wordPaint(word, seconds, lyrics.mode))
    // Reserve each word's resting width, including words that have not appeared yet.
    const widths = text.map(label => ctx.measureText(label).width)
    const lineWidth = widths.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, widths.length - 1)
    const limit = width * lyrics.style.maxWidth / 100
    const fit = Math.min(1, limit / Math.max(1, lineWidth))
    const align = lyrics.style.align === 'right' ? 1 : lyrics.style.align === 'center' ? .5 : 0
    const anchor = width * lyrics.style.x / 100
    const minX = anchor - limit * align
    let cursor = anchor - lineWidth * fit * align
    const fade = lyrics.mode === 'line-fade' ? Math.min(1, (seconds - line.start) / 0.25, (line.end - seconds) / 0.25) : 1
    ctx.globalAlpha = Math.max(0, fade)
    paints.forEach((paint, wordIndex) => {
      const left = cursor
      cursor += (widths[wordIndex] + gap) * fit
      if (!paint) return
      ctx.save()
      const wordWidth = widths[wordIndex] * fit
      const extra = Math.max(0, Math.min(wordWidth * (paint.pop - 1), gap * fit, limit - wordWidth))
      const x = extra ? Math.max(minX, Math.min(left - extra / 2, minX + limit - wordWidth - extra)) : left
      const scale = fit * (1 + extra / Math.max(1, wordWidth))
      ctx.translate(x, y + paint.dy * size * fit)
      ctx.scale(scale, scale)
      const color = paint.active && lyrics.mode !== 'karaoke' ? lyrics.style.activeColor : lyrics.style.color
      if (lyrics.style.stroke) ctx.strokeText(text[wordIndex], 0, 0)
      if (lyrics.mode === 'karaoke') {
        ctx.fillStyle = lyrics.style.color
        ctx.fillText(text[wordIndex], 0, 0)
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, -size, widths[wordIndex] * paint.clip, size * 2)
        ctx.clip()
        ctx.fillStyle = lyrics.style.activeColor
        ctx.fillText(text[wordIndex], 0, 0)
        ctx.restore()
      } else drawWord(ctx, text[wordIndex], 0, 0, color)
      ctx.restore()
    })
  })
  ctx.restore()
}
