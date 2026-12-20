/** Renders a demo poster so the Magic Layers engine can be tried without an upload. */
export async function createSamplePoster(): Promise<string> {
  await Promise.all([
    document.fonts.load('800 120px "Montserrat"').catch(() => null),
    document.fonts.load('500 40px "Montserrat"').catch(() => null),
    document.fonts.load('400 40px "Playfair Display"').catch(() => null),
  ])
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, '#0f172a')
  g.addColorStop(1, '#1e1b4b')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  // sun
  const sun = ctx.createRadialGradient(540, 640, 40, 540, 640, 260)
  sun.addColorStop(0, '#fdba74')
  sun.addColorStop(1, '#f97316')
  ctx.fillStyle = sun
  ctx.beginPath()
  ctx.arc(540, 640, 250, 0, Math.PI * 2)
  ctx.fill()

  // mountains
  ctx.fillStyle = '#0b1120'
  ctx.beginPath()
  ctx.moveTo(180, 900)
  ctx.lineTo(420, 600)
  ctx.lineTo(560, 760)
  ctx.lineTo(700, 560)
  ctx.lineTo(900, 900)
  ctx.closePath()
  ctx.fill()

  // logo mark
  ctx.fillStyle = '#a78bfa'
  ctx.beginPath()
  ctx.arc(130, 120, 34, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.beginPath()
  ctx.arc(142, 108, 16, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e2e8f0'
  ctx.font = '700 34px "Montserrat"'
  ctx.textBaseline = 'middle'
  ctx.fillText('NOVA', 182, 122)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#f8fafc'
  ctx.font = '800 128px "Montserrat"'
  ctx.fillText('SUMMER', W / 2, 300)
  ctx.fillStyle = '#fb923c'
  ctx.fillText('FESTIVAL', W / 2, 430)

  ctx.fillStyle = '#cbd5e1'
  ctx.font = 'italic 400 44px "Playfair Display"'
  ctx.fillText('Music, art and long evenings', W / 2, 1010)

  // button
  ctx.fillStyle = '#f97316'
  ctx.beginPath()
  ctx.roundRect(350, 1090, 380, 96, 48)
  ctx.fill()
  ctx.fillStyle = '#0f172a'
  ctx.font = '700 40px "Montserrat"'
  ctx.fillText('GET TICKETS', W / 2, 1152)

  ctx.fillStyle = '#94a3b8'
  ctx.font = '500 30px "Montserrat"'
  ctx.fillText('AUGUST 14 - 16  ·  SANTA MONICA', W / 2, 1270)
  return c.toDataURL('image/png')
}
