import { useMemo } from 'react';
import type { Design, PdfSettings, ProjectMeta } from '../../types';
import { getEnabledSheets, getSheetLayout } from '../../lib/technical/sheetModel';
import { TechnicalSheetSvg } from '../pdf/TechnicalSheetSvg';

/**
 * Lembar cetak browser memakai mesin gambar yang sama persis dengan unduhan PDF,
 * sehingga tombol "Cetak" dan "Unduh PDF" selalu menghasilkan lembar identik.
 */
export function PrintPlan({
  design,
  meta,
  settings,
}: {
  design: Design;
  meta: ProjectMeta;
  settings: PdfSettings;
}) {
  const sheets = useMemo(() => getEnabledSheets(settings), [settings]);
  if (!sheets.length) return null;
  const first = getSheetLayout(settings.paperSize, sheets[0].id);

  return (
    <div className="print-document" aria-hidden="true">
      <style>{`@page { size: ${first.paper.w}mm ${first.paper.h}mm; margin: 0; }`}</style>
      {sheets.map((sheet, i) => {
        const layout = getSheetLayout(settings.paperSize, sheet.id);
        return (
          <div
            key={sheet.id}
            className="print-vector-page"
            style={{ width: `${layout.paper.w}mm`, height: `${layout.paper.h}mm` }}
          >
            <TechnicalSheetSvg
              design={design}
              meta={meta}
              settings={settings}
              sheetId={sheet.id}
              index={i + 1}
              total={sheets.length}
              className="block h-full w-full"
            />
          </div>
        );
      })}
    </div>
  );
}
