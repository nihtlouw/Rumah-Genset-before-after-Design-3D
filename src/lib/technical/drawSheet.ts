import type { Design, PdfSettings, ProjectMeta } from '../../types';
import { derive } from '../geometry';
import { aparDoorDistance, checkDesign, gensetClearances, summarizeChecks } from '../checks';
import { MATERIAL_LABEL } from '../../data/defaults';
import {
  drawParagraph,
  drawTable,
  measureText,
  type Painter,
  type TableColumn,
} from './painter';
import {
  formatDocDate,
  getSheetLayout,
  resolveElevationScale,
  resolvePlanScale,
  type Box,
  type ResolvedScale,
  type SheetLayout,
  type SheetMeta,
} from './sheetModel';
import { drawNorthArrow, drawScaleBar, drawTechnicalPlan } from './drawPlan';
import { drawFacadeView, drawSectionView, drawSideView } from './drawElevations';

const INK = '#1a2220';
const MUTED = '#5a6763';
const LINE = '#8f9b95';
const LIGHT = '#f3f5f2';
const LIME = '#4d7c0f';
const STEEL = '#1d6b7c';
const AMBER = '#b45309';
const RED = '#c62828';
const GREEN = '#2e7d32';

export interface SheetContext {
  design: Design;
  meta: ProjectMeta;
  settings: PdfSettings;
  sheet: SheetMeta;
  index: number;
  total: number;
  layout: SheetLayout;
  scale: ResolvedScale;
}

export function createSheetContext(
  design: Design,
  meta: ProjectMeta,
  settings: PdfSettings,
  sheet: SheetMeta,
  index: number,
  total: number,
): SheetContext {
  const layout = getSheetLayout(settings.paperSize, sheet.id);
  let scale: ResolvedScale = { denominator: 100, mmPerCm: 0.1, label: 'NTS' };
  if (sheet.kind === 'plan') {
    scale = resolvePlanScale(design, layout.drawing, settings.scale);
  } else if (sheet.kind === 'elevation') {
    const boxes = layout.subDrawing
      ? sheet.id === 'elevationsLr'
        ? [{ ...layout.drawing, w: layout.drawing.w / 2 - 2 }, layout.subDrawing]
        : [layout.drawing, layout.subDrawing]
      : [layout.drawing];
    scale = resolveElevationScale(design, boxes, settings.scale);
  }
  return { design, meta, settings, sheet, index, total, layout, scale };
}

function companyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => !/^(pt|cv|ud|the)$/i.test(w));
  const source = words.length ? words : ['RG'];
  return source.slice(0, 3).map((w) => w[0]?.toUpperCase() ?? '').join('') || 'RG';
}

function drawFrameAndHeader(p: Painter, ctx: SheetContext) {
  const { layout, sheet, settings, scale, design } = ctx;
  const g = derive(design);
  // Kertas & bingkai ganda
  p.rect(0, 0, layout.paper.w, layout.paper.h, { fill: '#ffffff' });
  p.rect(layout.frame.x - 1.6, layout.frame.y - 1.6, layout.frame.w + 3.2, layout.frame.h + 3.2, { color: LINE, width: 0.18 });
  p.rect(layout.frame.x, layout.frame.y, layout.frame.w, layout.frame.h, { color: INK, width: 0.45 });

  const h = layout.header;
  const chipW = 15 * layout.fontScale;
  p.rect(h.x, h.y + 0.6, chipW, h.h - 1.2, { fill: INK });
  p.text(sheet.code, h.x + chipW / 2, h.y + h.h / 2, {
    size: 2.6 * layout.fontScale,
    bold: true,
    mono: true,
    color: '#ffffff',
    align: 'center',
    baseline: 'middle',
  });
  p.text(sheet.title, h.x + chipW + 2.5, h.y + h.h / 2, {
    size: 3.1 * layout.fontScale,
    bold: true,
    color: INK,
    baseline: 'middle',
    maxWidth: h.w * 0.52,
  });

  const scenario = settings.variant === 'after' ? 'RENCANA (AFTER)' : 'EXISTING (BEFORE)';
  const rightParts = [
    `SKENARIO: ${scenario}`,
    `${g.totalWidth} x ${g.depth} cm`,
    'SATUAN: cm',
    `SKALA: ${scale.label}`,
  ];
  let rx = h.x + h.w - 1;
  for (let i = rightParts.length - 1; i >= 0; i -= 1) {
    const txt = rightParts[i];
    p.text(txt, rx, h.y + h.h / 2, {
      size: 2.15 * layout.fontScale,
      bold: i === rightParts.length - 1,
      mono: true,
      color: i === 0 ? LIME : MUTED,
      align: 'right',
      baseline: 'middle',
    });
    rx -= measureText(txt, { size: 2.15 * layout.fontScale, mono: true }) + 4.5;
  }
  if (scale.adjustedFrom) {
    p.text(`Skala ${scale.adjustedFrom} tidak muat; disesuaikan ke ${scale.label}`, h.x + chipW + 2.5, h.y + h.h - 0.2, {
      size: 1.85,
      bold: true,
      color: AMBER,
      baseline: 'bottom',
    });
  }
  p.line(h.x, h.y + h.h, h.x + h.w, h.y + h.h, { color: INK, width: 0.3 });
}

function drawTitleBlock(p: Painter, ctx: SheetContext) {
  const { layout, meta, sheet, index, total, scale, design, settings } = ctx;
  const tb = layout.titleBlock;
  const k = layout.fontScale;
  const summary = summarizeChecks(checkDesign(design));
  const needsFix = summary.errors > 0;

  p.rect(tb.x, tb.y, tb.w, tb.h, { fill: '#ffffff', color: INK, width: 0.45 });

  const w1 = Math.round(tb.w * 0.27);
  const w2 = Math.round(tb.w * 0.33);
  const w3 = Math.round(tb.w * 0.24);
  const w4 = tb.w - w1 - w2 - w3;
  const x1 = tb.x;
  const x2 = x1 + w1;
  const x3 = x2 + w2;
  const x4 = x3 + w3;

  [x2, x3, x4].forEach((x) => p.line(x, tb.y, x, tb.y + tb.h, { color: INK, width: 0.35 }));

  // --- Zona 1: Perusahaan & Proyek ---
  const logoSize = Math.min(tb.h * 0.42, 14 * k);
  const lx = x1 + 2;
  const ly = tb.y + 2;
  p.rect(lx, ly, logoSize, logoSize, { fill: INK });
  p.text(companyInitials(meta.company), lx + logoSize / 2, ly + logoSize / 2, {
    size: Math.min(4.2 * k, logoSize * 0.32),
    bold: true,
    color: '#d9f99d',
    align: 'center',
    baseline: 'middle',
    maxWidth: logoSize - 1,
  });
  p.text(meta.company || 'Nama Perusahaan', lx + logoSize + 2, ly + 2.2 * k, {
    size: 3.0 * k,
    bold: true,
    color: INK,
    baseline: 'top',
    maxWidth: w1 - logoSize - 6,
  });
  p.text('DOKUMEN TATA LETAK TEKNIK', lx + logoSize + 2, ly + 6.2 * k, {
    size: 1.9 * k,
    bold: true,
    color: MUTED,
    baseline: 'top',
    maxWidth: w1 - logoSize - 6,
  });
  const split1 = tb.y + logoSize + 3.5;
  p.line(x1, split1, x2, split1, { color: LINE, width: 0.2 });
  p.text('PROYEK', x1 + 2, split1 + 1.6, { size: 1.8 * k, bold: true, color: MUTED, baseline: 'top' });
  p.text(meta.projectName || '-', x1 + 2, split1 + 4.0 * k, {
    size: 2.55 * k,
    bold: true,
    color: INK,
    baseline: 'top',
    maxWidth: w1 - 4,
  });
  p.text(`Lokasi: ${meta.location || '-'}   ·   Tgl: ${formatDocDate(meta.date)}`, x1 + 2, tb.y + tb.h - 1.6, {
    size: 2.0 * k,
    color: MUTED,
    baseline: 'bottom',
    maxWidth: w1 - 4,
  });

  // --- Zona 2: Judul Gambar & Riwayat Revisi ---
  const revH = Math.round(tb.h * 0.38);
  const titleH = tb.h - revH;
  p.text('JUDUL GAMBAR', x2 + 2, tb.y + 1.6, { size: 1.8 * k, bold: true, color: MUTED, baseline: 'top' });
  drawParagraph(p, sheet.title, x2 + 2, tb.y + 4.2 * k, w2 - 4, {
    size: 3.0 * k,
    bold: true,
    color: INK,
    lineHeight: 3.5 * k,
    maxLines: 2,
  });
  p.text(
    `${settings.variant === 'after' ? 'Usulan / Rencana (AFTER)' : 'Kondisi Existing (BEFORE)'} · Luas lantai ${derive(design).floorArea.toFixed(2)} m2`,
    x2 + 2,
    tb.y + titleH - 1.4,
    { size: 2.0 * k, color: MUTED, baseline: 'bottom', maxWidth: w2 - 4 },
  );
  const revY = tb.y + titleH;
  p.line(x2, revY, x3, revY, { color: INK, width: 0.25 });
  const cRev = 9 * k;
  const cDate = 22 * k;
  p.rect(x2, revY, w2, revH / 2, { fill: LIGHT });
  p.text('REV', x2 + 1.5, revY + revH / 4, { size: 1.8 * k, bold: true, baseline: 'middle', color: MUTED });
  p.text('TANGGAL', x2 + cRev + 1.5, revY + revH / 4, { size: 1.8 * k, bold: true, baseline: 'middle', color: MUTED });
  p.text('URAIAN REVISI', x2 + cRev + cDate + 1.5, revY + revH / 4, { size: 1.8 * k, bold: true, baseline: 'middle', color: MUTED });
  p.line(x2, revY + revH / 2, x3, revY + revH / 2, { color: LINE, width: 0.18 });
  p.text(meta.revision || '00', x2 + 1.5, revY + revH * 0.75, { size: 2.0 * k, bold: true, mono: true, baseline: 'middle', color: INK });
  p.text(formatDocDate(meta.date), x2 + cRev + 1.5, revY + revH * 0.75, { size: 2.0 * k, mono: true, baseline: 'middle', color: INK });
  p.text(needsFix ? 'Draf - terdapat error desain' : 'Penerbitan tata letak & K3', x2 + cRev + cDate + 1.5, revY + revH * 0.75, {
    size: 2.0 * k,
    baseline: 'middle',
    color: needsFix ? RED : INK,
    maxWidth: w2 - cRev - cDate - 3,
  });

  // --- Zona 3: Pengesahan ---
  const signHeaderH = 4.6 * k;
  const signNameH = 5.2 * k;
  const colW = w3 / 3;
  p.rect(x3, tb.y, w3, signHeaderH, { fill: LIGHT });
  p.line(x3, tb.y + signHeaderH, x4, tb.y + signHeaderH, { color: LINE, width: 0.2 });
  p.line(x3, tb.y + tb.h - signNameH, x4, tb.y + tb.h - signNameH, { color: LINE, width: 0.2 });
  const signers = [
    { role: 'DISUSUN', name: meta.preparedBy },
    { role: 'DIPERIKSA', name: meta.checkedBy },
    { role: 'DISETUJUI', name: meta.approvedBy },
  ];
  signers.forEach((sg, i) => {
    const sx = x3 + i * colW;
    if (i > 0) p.line(sx, tb.y, sx, tb.y + tb.h, { color: LINE, width: 0.2 });
    p.text(sg.role, sx + colW / 2, tb.y + signHeaderH / 2, {
      size: 1.85 * k,
      bold: true,
      align: 'center',
      baseline: 'middle',
      color: INK,
    });
    p.text('Paraf:', sx + 1.5, tb.y + tb.h - signNameH - 1.4, {
      size: 1.7 * k,
      color: '#a0aaa4',
      baseline: 'bottom',
    });
    p.text(sg.name.trim() || '(....................)', sx + colW / 2, tb.y + tb.h - signNameH / 2, {
      size: 2.0 * k,
      bold: !!sg.name.trim(),
      align: 'center',
      baseline: 'middle',
      color: sg.name.trim() ? INK : MUTED,
      maxWidth: colW - 2,
    });
  });

  // --- Zona 4: Nomor Dokumen, Skala, Status ---
  const docH = Math.round(tb.h * 0.36);
  const gridH = Math.round(tb.h * 0.22);
  p.text('NOMOR DOKUMEN', x4 + 1.8, tb.y + 1.5, { size: 1.75 * k, bold: true, color: MUTED, baseline: 'top' });
  p.text(`${meta.documentNo || 'DOC'}-${sheet.code}`, x4 + 1.8, tb.y + docH - 1.4, {
    size: 2.7 * k,
    bold: true,
    mono: true,
    color: INK,
    baseline: 'bottom',
    maxWidth: w4 - 3.6,
  });
  p.line(x4, tb.y + docH, x4 + w4, tb.y + docH, { color: LINE, width: 0.2 });

  const miniRows: [string, string, string, string][] = [
    ['SKALA', scale.label, 'KERTAS', settings.paperSize],
    ['REVISI', meta.revision || '00', 'LEMBAR', `${index} / ${total}`],
  ];
  miniRows.forEach((row, ri) => {
    const ry = tb.y + docH + ri * gridH;
    if (ri > 0) p.line(x4, ry, x4 + w4, ry, { color: LINE, width: 0.18 });
    const half = w4 / 2;
    p.line(x4 + half, ry, x4 + half, ry + gridH, { color: LINE, width: 0.18 });
    p.text(row[0], x4 + 1.5, ry + 1.1, { size: 1.6 * k, color: MUTED, baseline: 'top' });
    p.text(row[1], x4 + 1.5, ry + gridH - 0.9, { size: 2.2 * k, bold: true, mono: true, color: INK, baseline: 'bottom', maxWidth: half - 3 });
    p.text(row[2], x4 + half + 1.5, ry + 1.1, { size: 1.6 * k, color: MUTED, baseline: 'top' });
    p.text(row[3], x4 + half + 1.5, ry + gridH - 0.9, { size: 2.2 * k, bold: true, mono: true, color: INK, baseline: 'bottom', maxWidth: half - 3 });
  });

  const statusY = tb.y + docH + gridH * 2;
  const statusH = tb.y + tb.h - statusY;
  p.line(x4, statusY, x4 + w4, statusY, { color: LINE, width: 0.2 });
  const statusText = needsFix ? 'PERLU PERBAIKAN' : meta.status.toUpperCase();
  const statusFill = needsFix ? '#ffebee' : meta.status === 'Disetujui Lapangan' ? '#dcfce7' : meta.status === 'Review Internal' ? '#e0f2f7' : '#fef3c7';
  const statusColor = needsFix ? RED : meta.status === 'Disetujui Lapangan' ? GREEN : meta.status === 'Review Internal' ? STEEL : AMBER;
  p.rect(x4, statusY, w4, statusH, { fill: statusFill });
  p.text(statusText, x4 + w4 / 2, statusY + statusH / 2, {
    size: 2.0 * k,
    bold: true,
    color: statusColor,
    align: 'center',
    baseline: 'middle',
    maxWidth: w4 - 2,
  });
}

function drawStatusStamp(p: Painter, ctx: SheetContext, box: Box) {
  const { meta, design } = ctx;
  const { errors, warns } = summarizeChecks(checkDesign(design));
  const isDraft = meta.status !== 'Disetujui Lapangan';
  if (!isDraft && errors === 0 && warns === 0) return;
  const label =
    errors > 0
      ? `PERLU PERBAIKAN · ${errors} ERROR`
      : warns > 0
        ? `TINJAU ${warns} PERHATIAN SEBELUM PELAKSANAAN`
        : 'DRAF · VERIFIKASI LAPANGAN DIPERLUKAN';
  const color = errors > 0 ? RED : AMBER;
  const fill = errors > 0 ? '#fff5f5' : '#fffbeb';
  const w = Math.min(box.w - 6, measureText(label, { size: 2.1, bold: true }) + 6);
  const x = box.x + box.w - w - 2;
  const y = box.y + 2;
  p.rect(x, y, w, 5.6, { fill, color, width: 0.3, rx: 0.6 });
  p.text(label, x + w / 2, y + 2.8, { size: 2.1, bold: true, color, align: 'center', baseline: 'middle' });
}

function drawLegend(p: Painter, x: number, y: number, w: number, mode: 'floorplan' | 'genset' | 'apar', k: number, clearance = 100): number {
  p.text('LEGENDA', x, y, { size: 2.2 * k, bold: true, color: INK, baseline: 'top' });
  let cy = y + 3.8 * k;
  const rowH = 4.0 * k;
  const items: { label: string; draw: (sx: number, sy: number) => void }[] = [
    {
      label: 'Dinding existing / terpotong',
      draw: (sx, sy) => p.rect(sx, sy - 0.8, 5, 1.6, { fill: INK }),
    },
    {
      label: 'Pekerjaan / perluasan baru',
      draw: (sx, sy) => p.rect(sx, sy - 0.8, 5, 1.6, { fill: AMBER }),
    },
    {
      label: 'Pondasi beton genset',
      draw: (sx, sy) => p.rect(sx, sy - 1.2, 5, 2.4, { fill: '#eef0ec', color: MUTED, width: 0.2, dash: [0.8, 0.5] }),
    },
  ];
  if (mode === 'genset') {
    items.push({
      label: `Zona servis (target ${clearance} cm)`,
      draw: (sx, sy) => p.rect(sx, sy - 1.2, 5, 2.4, { fill: '#e3f2f6', color: STEEL, width: 0.25, dash: [1.0, 0.6] }),
    });
  }
  if (mode === 'apar' || mode === 'floorplan') {
    items.push({
      label: 'Titik APAR terpasang',
      draw: (sx, sy) => {
        p.circle(sx + 2.5, sy, 1.4, { fill: RED });
        p.text('A', sx + 2.5, sy + 0.05, { size: 1.7, bold: true, color: '#ffffff', align: 'center', baseline: 'middle' });
      },
    });
  }
  if (mode === 'apar') {
    items.push({
      label: 'Jalur akses / evakuasi ke pintu',
      draw: (sx, sy) => p.line(sx, sy, sx + 5, sy, { color: GREEN, width: 0.5, dash: [1.2, 0.7] }),
    });
  }
  items.forEach((item) => {
    item.draw(x + 0.5, cy + rowH / 2);
    p.text(item.label, x + 7, cy + rowH / 2, { size: 2.05 * k, color: INK, baseline: 'middle', maxWidth: w - 7.5 });
    cy += rowH;
  });
  return cy - y;
}

function drawPlanSidebar(p: Painter, ctx: SheetContext, mode: 'floorplan' | 'genset' | 'apar') {
  const { design, layout, scale } = ctx;
  const box = layout.sidebar!;
  const g = derive(design);
  const k = layout.fontScale;
  const x = box.x + 1.5;
  const w = box.w - 3;
  let y = box.y + 2;

  // Pembatas vertikal antara area gambar & sidebar
  p.line(layout.drawing.x + layout.drawing.w, layout.body.y, layout.drawing.x + layout.drawing.w, layout.body.y + layout.body.h, {
    color: LINE,
    width: 0.25,
  });

  // Ringkasan + utara
  const northR = 4.2 * k;
  drawNorthArrow(p, x + w - northR - 1, y + northR + 2.2, northR);
  const infoW = w - northR * 2 - 5;
  p.text('RINGKASAN TAPAK', x, y, { size: 2.2 * k, bold: true, color: MUTED, baseline: 'top' });
  p.text(`${g.totalWidth} x ${g.depth} cm`, x, y + 3.2 * k, { size: 3.2 * k, bold: true, mono: true, color: INK, baseline: 'top', maxWidth: infoW });
  p.text(`Luas lantai: ${g.floorArea.toFixed(2)} m2`, x, y + 7.6 * k, { size: 2.1 * k, color: INK, baseline: 'top', maxWidth: infoW });
  p.text(`Tinggi dinding / puncak: ${g.wallH} / ${g.ridgeH} cm`, x, y + 10.8 * k, { size: 1.95 * k, color: MUTED, baseline: 'top', maxWidth: infoW });
  y += 16.5 * k;
  p.line(x, y, x + w, y, { color: LINE, width: 0.2 });
  y += 2.5 * k;

  if (mode === 'genset') {
    const target = design.serviceClearance ?? 100;
    p.text('JADWAL GENSET & JARAK BEBAS', x, y, { size: 2.3 * k, bold: true, color: INK, baseline: 'top' });
    y += 3.6 * k;
    const widths = [0.14, 0.26, 0.2, 0.2, 0.2].map((f) => f * w);
    const cols: TableColumn[] = [
      { header: 'Tag', width: widths[0], mono: true },
      { header: 'P x L x T', width: widths[1], mono: true },
      { header: 'X ; Z', width: widths[2], mono: true },
      { header: 'Ki / Ka', width: widths[3], align: 'center', mono: true },
      { header: 'Bl / Dp', width: widths[4], align: 'center', mono: true },
    ];
    const rows = design.gensets.map((gs, i) => {
      const cl = gensetClearances(design, gs, g);
      return [
        `GS-${String(i + 1).padStart(2, '0')}`,
        `${gs.w}x${gs.d}x${gs.h}`,
        `${Math.round(gs.x)};${Math.round(gs.z)}`,
        `${cl.left}/${cl.right}`,
        `${cl.back}/${cl.front}`,
      ];
    });
    y += drawTable(p, x, y, cols, rows.length ? rows : [['-', 'Tidak ada', '-', '-', '-']], {
      size: 1.95 * k,
      rowHeight: 4.8 * k,
      cellColors: (r, c, val) => {
        if (c >= 3 && rows[r]) {
          const nums = val.split('/').map(Number);
          return nums.some((v) => v < target) ? AMBER : GREEN;
        }
        return INK;
      },
    });
    y += 2 * k;
    design.gensets.forEach((gs, i) => {
      const cl = gensetClearances(design, gs, g);
      const ok = cl.min >= target;
      const line = `GS-${String(i + 1).padStart(2, '0')} (${gs.label}): pondasi ${gs.foundationH} cm · min. jarak ${cl.min} cm (${ok ? `>= target ${target}` : `< target ${target}`} cm)`;
      y += drawParagraph(p, line, x, y, w, { size: 1.95 * k, color: ok ? INK : AMBER, lineHeight: 2.7 * k }) + 0.8 * k;
    });
    y += 1.5 * k;
    p.line(x, y, x + w, y, { color: LINE, width: 0.2 });
    y += 2.2 * k;
    y += drawLegend(p, x, y, w, 'genset', k, target);
    y += 2 * k;
    drawParagraph(
      p,
      'Catatan: X diukur dari dinding kiri terluar, Z dari dinding belakang (ke tepi kiri-belakang unit). Jarak Ki/Ka/Bl/Dp memperhitungkan dinding, tiang, dan unit bersebelahan. Wajib dicocokkan dengan manual pabrikan & jalur knalpot.',
      x,
      y,
      w,
      { size: 1.9 * k, color: MUTED, lineHeight: 2.6 * k },
    );
  } else if (mode === 'apar') {
    p.text('JADWAL APAR', x, y, { size: 2.3 * k, bold: true, color: INK, baseline: 'top' });
    y += 3.6 * k;
    const widths = [0.17, 0.22, 0.09, 0.2, 0.13, 0.19].map((f) => f * w);
    const cols: TableColumn[] = [
      { header: 'Tag', width: widths[0], mono: true },
      { header: 'Media', width: widths[1] },
      { header: 'Kg', width: widths[2], align: 'center', mono: true },
      { header: 'X ; Z', width: widths[3], mono: true },
      { header: 'T.psg', width: widths[4], align: 'center', mono: true },
      { header: 'Jrk Pintu', width: widths[5], align: 'right', mono: true },
    ];
    const apars = design.apars ?? [];
    const rows = apars.map((ap) => [
      ap.label,
      ap.media === 'CO2' ? 'CO2' : 'ABC Pwd',
      `${ap.capacityKg}`,
      `${Math.round(ap.x)};${Math.round(ap.z)}`,
      `${ap.mountHeight}`,
      `${aparDoorDistance(design, ap, g)}`,
    ]);
    y += drawTable(p, x, y, cols, rows.length ? rows : [['-', 'Belum ada', '-', '-', '-', '-']], {
      size: 1.9 * k,
      rowHeight: 4.8 * k,
      cellColors: (_r, c) => (c === 0 ? RED : INK),
    });
    y += 2.5 * k;
    y += drawLegend(p, x, y, w, 'apar', k);
    y += 2 * k;
    p.line(x, y, x + w, y, { color: LINE, width: 0.2 });
    y += 2 * k;
    p.text('CATATAN K3 / PROTEKSI KEBAKARAN', x, y, { size: 2.15 * k, bold: true, color: INK, baseline: 'top' });
    y += 3.4 * k;
    const notes = [
      'Jenis media, kapasitas, dan jumlah APAR wajib diverifikasi tim K3/HSE sesuai klasifikasi risiko & peraturan yang berlaku.',
      'Pasang bracket pada dinding/kolom kokoh, tinggi pegangan 90-125 cm, lengkapi signage APAR yang mudah terlihat.',
      'Jalur menuju APAR & pintu keluar bebas hambatan; hindari posisi di belakang bukaan pintu atau dekat knalpot/panas.',
      'Lakukan inspeksi berkala tekanan, segel, dan masa berlaku isi tabung.',
    ];
    const availH = box.y + box.h - 18 * k - y;
    let used = 0;
    notes.forEach((note, i) => {
      if (used > availH) return;
      p.text(`${i + 1}.`, x, y, { size: 1.85 * k, bold: true, color: RED, baseline: 'top' });
      const h = drawParagraph(p, note, x + 3.8, y, w - 3.8, { size: 1.85 * k, color: INK, lineHeight: 2.45 * k });
      y += h + 0.9 * k;
      used += h + 0.9 * k;
    });
  } else {
    p.text('DATA BANGUNAN', x, y, { size: 2.3 * k, bold: true, color: INK, baseline: 'top' });
    y += 3.6 * k;
    const cols: TableColumn[] = [
      { header: 'Parameter', width: w * 0.52 },
      { header: 'Nilai', width: w * 0.48, align: 'right', mono: true },
    ];
    const rows = [
      ['Lebar total', `${g.totalWidth} cm`],
      ['Bangunan utama', `${design.width} cm`],
      ['Perluasan kiri', g.ext > 0 ? `${g.ext} cm` : '-'],
      ['Luas lantai', `${g.floorArea.toFixed(2)} m2`],
      ['Luas atap (±)', `${g.roofArea.toFixed(2)} m2`],
      ['Pintu (L x T)', `${design.door.width}x${design.door.height}`],
      ['Jumlah tiang / genset', `${design.columns.length} / ${design.gensets.length}`],
    ];
    y += drawTable(p, x, y, cols, rows, { size: 1.95 * k, rowHeight: 4.4 * k });
    y += 2.5 * k;
    y += drawLegend(p, x, y, w, 'floorplan', k);
    y += 2.5 * k;
    drawParagraph(
      p,
      `Material dinding utama: ${MATERIAL_LABEL[design.wallMaterial]}.${g.ext > 0 ? ` Perluasan: ${MATERIAL_LABEL[design.extension.material]}, atap datar ±${Math.round(g.canopy?.y ?? 0)} cm.` : ''} Arah utara (U*) masih asumsi dan wajib diverifikasi di lapangan.`,
      x,
      y,
      w,
      { size: 1.95 * k, color: MUTED, lineHeight: 2.65 * k },
    );
  }

  // Bar skala selalu di kanan bawah sidebar
  const barY = box.y + box.h - 10.5 * k;
  p.line(x, barY - 5.2 * k, x + w, barY - 5.2 * k, { color: LINE, width: 0.2 });
  drawScaleBar(p, x, barY, scale, scale.denominator <= 50 ? 5 : 4);
}

function drawChecksReport(p: Painter, ctx: SheetContext) {
  const { design, layout } = ctx;
  const box = layout.body;
  const k = layout.fontScale;
  const g = derive(design);
  const allChecks = checkDesign(design);
  const { errors, warns } = summarizeChecks(allChecks);
  const okCount = allChecks.filter((c) => c.level === 'ok').length;

  // Kartu metrik atas
  const gap = 3;
  const cardW = (box.w - gap * 3) / 4;
  const cardH = 15 * k;
  const cards = [
    {
      label: 'STATUS PEMERIKSAAN',
      value: errors > 0 ? 'ADA ERROR' : warns > 0 ? 'PERLU TINJAUAN' : 'LOLOS PARAMETER',
      color: errors > 0 ? RED : warns > 0 ? AMBER : GREEN,
      fill: errors > 0 ? '#fff5f5' : warns > 0 ? '#fffbeb' : '#f0fdf4',
    },
    { label: 'ERROR (WAJIB DIPERBAIKI)', value: String(errors), color: errors ? RED : INK, fill: LIGHT },
    { label: 'PERHATIAN / WARNING', value: String(warns), color: warns ? AMBER : INK, fill: LIGHT },
    { label: 'PARAMETER MEMENUHI', value: String(okCount), color: GREEN, fill: LIGHT },
  ];
  cards.forEach((card, i) => {
    const cx = box.x + i * (cardW + gap);
    p.rect(cx, box.y + 1.5, cardW, cardH, { fill: card.fill, color: LINE, width: 0.2, rx: 0.8 });
    p.text(card.label, cx + 2.5, box.y + 3.2, { size: 1.95 * k, bold: true, color: MUTED, baseline: 'top' });
    p.text(card.value, cx + 2.5, box.y + 1.5 + cardH - 2, {
      size: (i === 0 ? 3.0 : 4.8) * k,
      bold: true,
      mono: i > 0,
      color: card.color,
      baseline: 'bottom',
      maxWidth: cardW - 5,
    });
  });

  let y = box.y + cardH + 4.5 * k;
  p.text('HASIL PEMERIKSAAN OTOMATIS (DIURUTKAN BERDASARKAN PRIORITAS)', box.x, y, {
    size: 2.3 * k,
    bold: true,
    color: INK,
    baseline: 'top',
  });
  y += 3.8 * k;

  const rank = { error: 0, warn: 1, ok: 2 } as const;
  const sorted = [...allChecks].sort((a, b) => rank[a.level] - rank[b.level]);
  const maxRows = settingsMaxRows(layout.paper.h > 250);
  const shown = sorted.slice(0, maxRows);
  const cols: TableColumn[] = [
    { header: 'Kode', width: 16 * k, mono: true },
    { header: 'Kategori', width: 21 * k },
    { header: 'Status', width: 21 * k, align: 'center' },
    { header: 'Uraian & Rekomendasi', width: box.w - 58 * k },
  ];
  const statusLabel = { error: 'ERROR', warn: 'PERHATIAN', ok: 'OK' } as const;
  const statusColor = { error: RED, warn: AMBER, ok: GREEN } as const;
  y += drawTable(
    p,
    box.x,
    y,
    cols,
    shown.map((c) => [c.code, c.category, statusLabel[c.level], c.text]),
    {
      size: 2.0 * k,
      rowHeight: 4.8 * k,
      cellColors: (_r, c, val) => {
        if (c === 2) return val === 'ERROR' ? RED : val === 'PERHATIAN' ? AMBER : GREEN;
        if (c === 0) return statusColor[shown[_r].level];
        return INK;
      },
    },
  );
  if (sorted.length > maxRows) {
    p.text(`+ ${sorted.length - maxRows} baris OK lainnya tidak ditampilkan pada ringkasan ini.`, box.x, y + 1.2, {
      size: 1.9 * k,
      italic: true,
      color: MUTED,
      baseline: 'top',
    });
    y += 3.6 * k;
  }
  y += 4 * k;

  // Bagian bawah: rekap kiri & catatan kanan
  const colGap = 6;
  const leftW = box.w * 0.42;
  const rightX = box.x + leftW + colGap;
  const rightW = box.w - leftW - colGap;
  const bottomH = box.y + box.h - y;

  p.text('REKAP KUANTITAS', box.x, y, { size: 2.2 * k, bold: true, color: INK, baseline: 'top' });
  const qRows = [
    ['Footprint bangunan', `${g.totalWidth} x ${g.depth} cm`],
    ['Luas lantai / atap', `${g.floorArea.toFixed(2)} / ${g.roofArea.toFixed(2)} m2`],
    ['Genset / APAR', `${design.gensets.length} unit / ${(design.apars ?? []).length} titik`],
    ['Target ruang servis', `${design.serviceClearance ?? 100} cm`],
    ['Volume pondasi genset', `${g.foundationVolume.toFixed(2)} m3`],
  ];
  const qTableH = drawTable(
    p,
    box.x,
    y + 3.4 * k,
    [
      { header: 'Item', width: leftW * 0.56 },
      { header: 'Nilai', width: leftW * 0.44, align: 'right', mono: true },
    ],
    qRows,
    { size: 1.95 * k, rowHeight: Math.min(4.4 * k, (bottomH - 4 * k) / 6) },
  );

  // Checklist verifikasi lapangan di bawah rekap kuantitas (diisi saat review bersama)
  let vy = y + 3.4 * k + qTableH + 4.5 * k;
  if (vy + 22 * k <= box.y + box.h) {
    p.text('CHECKLIST VERIFIKASI LAPANGAN', box.x, vy, { size: 2.15 * k, bold: true, color: INK, baseline: 'top' });
    vy += 3.8 * k;
    const fieldItems = [
      'Dimensi aktual tapak, as tiang & bukaan diukur ulang',
      'Manual genset dicek: ruang servis, radiator & knalpot',
      'Jenis, kapasitas & titik APAR divalidasi tim K3/HSE',
      'Jalur evakuasi, kabel, panel & ventilasi bebas hambatan',
    ];
    fieldItems.forEach((item) => {
      if (vy + 5 * k > box.y + box.h) return;
      p.rect(box.x + 0.4, vy + 0.4, 2.6 * k, 2.6 * k, { color: INK, width: 0.25 });
      p.text(item, box.x + 4.2 * k, vy + 1.7 * k, { size: 1.95 * k, color: INK, baseline: 'middle', maxWidth: leftW - 17 * k });
      p.text('(.......)', box.x + leftW - 1, vy + 1.7 * k, { size: 1.85 * k, color: MUTED, align: 'right', baseline: 'middle' });
      vy += 5.2 * k;
    });
  }

  p.text('CATATAN DESAIN & VERIFIKASI WAJIB', rightX, y, { size: 2.2 * k, bold: true, color: INK, baseline: 'top' });
  let ny = y + 3.6 * k;
  const notes = design.notes.filter((n) => n.trim()).slice(0, 4);
  notes.forEach((note, i) => {
    if (ny > box.y + box.h - 16 * k) return;
    p.text(`${i + 1}.`, rightX, ny, { size: 1.9 * k, bold: true, color: MUTED, baseline: 'top' });
    ny += drawParagraph(p, note, rightX + 3.8, ny, rightW - 3.8, {
      size: 1.9 * k,
      color: INK,
      lineHeight: 2.45 * k,
      maxLines: 2,
    }) + 0.7 * k;
  });

  const discH = Math.min(13 * k, Math.max(9 * k, box.y + box.h - ny - 1));
  const discY = box.y + box.h - discH;
  p.rect(rightX, discY, rightW, discH, { fill: '#fffbeb', color: AMBER, width: 0.25 });
  drawParagraph(
    p,
    'BATASAN DOKUMEN: Gambar tata letak konsep untuk koordinasi internal perusahaan, bukan gambar kerja konstruksi (IFC) atau perhitungan struktur. Verifikasi ukuran aktual lapangan, spesifikasi & knalpot genset, sistem kelistrikan, ventilasi, serta persetujuan K3/HSE dan engineer berwenang sebelum pelaksanaan.',
    rightX + 2,
    discY + 1.5,
    rightW - 4,
    { size: 1.8 * k, color: INK, lineHeight: 2.35 * k, maxLines: 5 },
  );
}

function settingsMaxRows(isA3: boolean) {
  return isA3 ? 13 : 8;
}

export function drawTechnicalSheet(p: Painter, ctx: SheetContext) {
  drawFrameAndHeader(p, ctx);
  const { layout, sheet, design, settings, scale } = ctx;

  if (sheet.kind === 'plan') {
    const mode = sheet.id === 'genset' ? 'genset' : sheet.id === 'apar' ? 'apar' : 'floorplan';
    drawTechnicalPlan(p, design, layout.drawing, scale, mode, settings.showDimensions);
    drawPlanSidebar(p, ctx, mode);
    drawStatusStamp(p, ctx, layout.drawing);
  } else if (sheet.id === 'elevationsFb') {
    drawFacadeView(p, design, layout.drawing, scale, 'front');
    p.line(layout.body.x, layout.drawing.y + layout.drawing.h + 2, layout.body.x + layout.body.w, layout.drawing.y + layout.drawing.h + 2, {
      color: LINE,
      width: 0.18,
      dash: [1.2, 0.8],
    });
    if (layout.subDrawing) drawFacadeView(p, design, layout.subDrawing, scale, 'back');
  } else if (sheet.id === 'elevationsLr') {
    const halfW = (layout.drawing.w - 4) / 2;
    drawSideView(p, design, { ...layout.drawing, w: halfW }, scale, 'left');
    drawSideView(p, design, { ...layout.drawing, x: layout.drawing.x + halfW + 4, w: halfW }, scale, 'right');
    p.line(layout.drawing.x + halfW + 2, layout.drawing.y + 2, layout.drawing.x + halfW + 2, layout.drawing.y + layout.drawing.h - 4, {
      color: LINE,
      width: 0.18,
    });
    p.line(layout.body.x, layout.drawing.y + layout.drawing.h + 2, layout.body.x + layout.body.w, layout.drawing.y + layout.drawing.h + 2, {
      color: LINE,
      width: 0.18,
      dash: [1.2, 0.8],
    });
    if (layout.subDrawing) drawSectionView(p, design, layout.subDrawing, scale);
  } else if (sheet.id === 'checks') {
    drawChecksReport(p, ctx);
  }

  drawTitleBlock(p, ctx);
}
