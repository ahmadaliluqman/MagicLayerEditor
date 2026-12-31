import type { MotionSceneSpec } from './types'

export function drawMotionFrame(ctx: CanvasRenderingContext2D, spec: MotionSceneSpec, w: number, h: number, tSec: number) {
  const grad = ctx.createLinearGradient(0, 0, w, h)
  grad.addColorStop(0, spec.bgFrom || '#0f172a')
  grad.addColorStop(1, spec.bgTo || '#312e81')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, w, h)

  const dur = Math.max(2, spec.durationSec || 4)
  const phase = (tSec / dur) * Math.PI * 2

  for (const item of spec.items) {
    const spd = Math.max(0.5, item.speed || 1)
    let px = (item.x / 100) * w
    let py = (item.y / 100) * h
    let sc = 1

    if (item.anim === 'float') {
      py += Math.sin(phase * spd + item.x) * (h * 0.045)
    } else if (item.anim === 'orbit') {
      px += Math.cos(phase * spd) * (w * 0.06)
      py += Math.sin(phase * spd) * (h * 0.06)
    } else if (item.anim === 'pulse') {
      sc = 1 + Math.sin(phase * spd * 2) * 0.14
    } else if (item.anim === 'slide') {
      px = ((item.x + ((tSec * spd * 18) % 120) - 10) / 100) * w
    }

    const sz = Math.max(12, (item.size / 100) * Math.min(w, h) * sc)
    ctx.save()
    ctx.translate(px, py)
    ctx.fillStyle = item.color || '#ffffff'

    if (item.kind === 'circle') {
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.arc(0, 0, sz / 2, 0, Math.PI * 2)
      ctx.fill()
    } else if (item.kind === 'rect') {
      ctx.rotate(Math.sin(phase * 0.5) * 0.18)
      ctx.beginPath()
      ctx.roundRect(-sz / 2, -sz / 2, sz, sz, sz * 0.2)
      ctx.fill()
    } else if (item.kind === 'star') {
      ctx.rotate(phase * spd * 0.4)
      ctx.beginPath()
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? sz * 0.5 : sz * 0.22
        const a = -Math.PI / 2 + (i * Math.PI) / 5
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      ctx.closePath()
      ctx.fill()
    } else if (item.kind === 'wave') {
      ctx.strokeStyle = item.color || '#38bdf8'
      ctx.lineWidth = Math.max(4, sz * 0.08)
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let x = -w * 0.35; x <= w * 0.35; x += 12) {
        const wy = Math.sin(x * 0.025 + phase * spd) * (sz * 0.22)
        if (x === -w * 0.35) ctx.moveTo(x, wy)
        else ctx.lineTo(x, wy)
      }
      ctx.stroke()
    } else if (item.kind === 'text' && item.text) {
      ctx.font = `800 ${Math.max(18, Math.round(sz * 0.5))}px "Outfit", sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(item.text, 0, 0)
    }

    ctx.restore()
  }
}

export function renderMotionPoster(spec: MotionSceneSpec, w = 720, h = 480): string {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  drawMotionFrame(ctx, spec, w, h, 0.8)
  return c.toDataURL('image/png')
}

export async function recordMotionClip(spec: MotionSceneSpec, w = 720, h = 480): Promise<string | null> {
  if (typeof MediaRecorder === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  if (!c.captureStream) return null

  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : MediaRecorder.isTypeSupported('video/webm')
      ? 'video/webm'
      : ''
  if (!mime) return null

  const stream = c.captureStream(24)
  const rec = new MediaRecorder(stream, { mimeType: mime })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data)
  }

  const durMs = Math.min(5000, Math.max(2500, (spec.durationSec || 3) * 1000))
  return new Promise((resolve) => {
    let raf = 0
    const t0 = performance.now()
    rec.onstop = () => {
      cancelAnimationFrame(raf)
      const blob = new Blob(chunks, { type: mime })
      resolve(URL.createObjectURL(blob))
    }
    rec.start()
    const step = (now: number) => {
      const elapsed = now - t0
      drawMotionFrame(ctx, spec, w, h, elapsed / 1000)
      if (elapsed < durMs) raf = requestAnimationFrame(step)
      else if (rec.state === 'recording') rec.stop()
    }
    raf = requestAnimationFrame(step)
  })
}
