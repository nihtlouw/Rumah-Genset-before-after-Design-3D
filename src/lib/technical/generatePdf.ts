import { jsPDF } from 'jspdf';
import type { Design, PdfSettings, ProjectMeta } from '../../types';
import { JsPdfPainter } from './painter';
import { createSheetContext, drawTechnicalSheet, type SheetContext } from './drawSheet';
import { buildPdfFilename, getEnabledSheets, getSheetLayout } from './sheetModel';

export interface PdfBuildResult {
  doc: jsPDF;
  contexts: SheetContext[];
  filename: string;
  adjustedScales: { code: string; from: string; to: string }[];
}

export function buildTechnicalPdf(design: Design, meta: ProjectMeta, settings: PdfSettings): PdfBuildResult {
  const sheets = getEnabledSheets(settings);
  if (!sheets.length) {
    throw new Error('Pilih minimal satu lembar gambar untuk diekspor.');
  }

  const firstLayout = getSheetLayout(settings.paperSize, sheets[0].id);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [firstLayout.paper.w, firstLayout.paper.h],
    compress: true,
  });

  const variantLabel = settings.variant === 'after' ? 'Rencana (After)' : 'Existing (Before)';
  doc.setProperties({
    title: `${meta.projectName} — Tata Letak Teknik ${variantLabel} Rev ${meta.revision}`,
    subject: `Dokumen tata letak genset, APAR, dan pemeriksaan desain (${meta.documentNo})`,
    author: meta.preparedBy ? `${meta.preparedBy} · ${meta.company}` : meta.company,
    keywords: 'rumah genset, tata letak genset, APAR, K3, denah, gambar teknik',
    creator: 'Rumah Genset Studio',
  });

  const contexts: SheetContext[] = [];
  sheets.forEach((sheet, i) => {
    const ctx = createSheetContext(design, meta, settings, sheet, i + 1, sheets.length);
    if (i > 0) {
      doc.addPage([ctx.layout.paper.w, ctx.layout.paper.h], 'landscape');
    }
    const painter = new JsPdfPainter(doc, ctx.layout.paper.w, ctx.layout.paper.h, settings.monochrome);
    drawTechnicalSheet(painter, ctx);
    contexts.push(ctx);
  });

  const adjustedScales = contexts
    .filter((ctx) => ctx.scale.adjustedFrom)
    .map((ctx) => ({
      code: ctx.sheet.code,
      from: ctx.scale.adjustedFrom!,
      to: ctx.scale.label,
    }));

  return {
    doc,
    contexts,
    filename: buildPdfFilename(meta.documentNo, settings.variant, meta.revision),
    adjustedScales,
  };
}

export function downloadTechnicalPdf(design: Design, meta: ProjectMeta, settings: PdfSettings): PdfBuildResult {
  const result = buildTechnicalPdf(design, meta, settings);
  const blob = result.doc.output('blob');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  return result;
}
