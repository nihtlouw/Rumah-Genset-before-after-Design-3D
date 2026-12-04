import { useMemo } from 'react';
import type { Design, PdfSettings, ProjectMeta, SheetId } from '../../types';
import { SvgPainter } from '../../lib/technical/painter';
import { createSheetContext, drawTechnicalSheet } from '../../lib/technical/drawSheet';
import { SHEET_CATALOG } from '../../lib/technical/sheetModel';

export function TechnicalSheetSvg({
  design,
  meta,
  settings,
  sheetId,
  index,
  total,
  className,
}: {
  design: Design;
  meta: ProjectMeta;
  settings: PdfSettings;
  sheetId: SheetId;
  index: number;
  total: number;
  className?: string;
}) {
  const sheet = SHEET_CATALOG.find((s) => s.id === sheetId) ?? SHEET_CATALOG[0];
  const ctx = useMemo(
    () => createSheetContext(design, meta, settings, sheet, index, total),
    [design, meta, settings, sheet, index, total],
  );

  const content = useMemo(() => {
    const painter = new SvgPainter(ctx.layout.paper.w, ctx.layout.paper.h, settings.monochrome);
    drawTechnicalSheet(painter, ctx);
    return painter.render();
  }, [ctx, settings.monochrome]);

  return (
    <svg
      viewBox={`0 0 ${ctx.layout.paper.w} ${ctx.layout.paper.h}`}
      className={className}
      role="img"
      aria-label={`Pratinjau ${sheet.code} — ${sheet.title}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      {content}
    </svg>
  );
}
