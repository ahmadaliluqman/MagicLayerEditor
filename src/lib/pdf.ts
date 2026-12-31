import { jsPDF } from 'jspdf'
import type { DocPage } from './types'

export async function exportPagesToPdf(
  fileName: string,
  pages: DocPage[],
  renderPage: (pageIndex: number) => Promise<string>,
) {
  if (!pages.length) return
  let pdf: jsPDF | null = null

  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i]
    const wPt = Math.max(72, Math.round(pg.width * 0.75))
    const hPt = Math.max(72, Math.round(pg.height * 0.75))
    const orientation = wPt >= hPt ? 'landscape' : 'portrait'
    if (!pdf) {
      pdf = new jsPDF({ orientation, unit: 'pt', format: [wPt, hPt], compress: true })
    } else {
      pdf.addPage([wPt, hPt], orientation)
    }
    const imgData = await renderPage(i)
    pdf.addImage(imgData, 'JPEG', 0, 0, wPt, hPt, undefined, 'FAST')
  }

  pdf?.save(`${fileName}.pdf`)
}
