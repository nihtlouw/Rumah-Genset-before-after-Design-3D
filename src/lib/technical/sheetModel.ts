import type { Design, PaperSize, PdfSettings, ScaleOption, SheetId } from '../../types';
import { derive } from '../geometry';

export interface SheetMeta {
  id: SheetId;
  code: string;
  title: string;
  shortTitle: string;
  description: string;
  kind: 'plan' | 'elevation' | 'report';
  recommended?: boolean;
}

export const SHEET_CATALOG: SheetMeta[] = [
  {
    id: 'genset',
    code: 'TL-01',
    title: 'TATA LETAK GENSET & RUANG SERVIS',
    shortTitle: 'Tata Letak Genset',
    description: 'Posisi unit, pondasi, jarak bebas 4 sisi, zona servis, dan jadwal koordinat genset.',
    kind: 'plan',
    recommended: true,
  },
  {
    id: 'apar',
    code: 'K3-01',
    title: 'TATA LETAK APAR & AKSES EVAKUASI',
    shortTitle: 'Tata Letak APAR',
    description: 'Titik APAR, jenis media & kapasitas, jarak ke pintu keluar, jalur akses, dan catatan K3.',
    kind: 'plan',
    recommended: true,
  },
  {
    id: 'floorplan',
    code: 'A-01',
    title: 'DENAH BANGUNAN & DIMENSI UTAMA',
    shortTitle: 'Denah Bangunan',
    description: 'Dimensi tapak, perluasan, as tiang, posisi pintu, dan pagar.',
    kind: 'plan',
  },
  {
    id: 'elevationsFb',
    code: 'A-02',
    title: 'TAMPAK DEPAN & TAMPAK BELAKANG',
    shortTitle: 'Tampak Depan–Belakang',
    description: 'Fasad depan & belakang: atap pelana, atap datar perluasan, bukaan pintu, dan ketinggian.',
    kind: 'elevation',
  },
  {
    id: 'elevationsLr',
    code: 'A-03',
    title: 'TAMPAK SAMPING & POTONGAN A-A',
    shortTitle: 'Tampak Samping & Potongan',
    description: 'Tampak kiri/kanan serta potongan melintang ruang genset dan ruang bebas ke atap.',
    kind: 'elevation',
  },
  {
    id: 'checks',
    code: 'R-01',
    title: 'RINGKASAN PEMERIKSAAN & CATATAN DESAIN',
    shortTitle: 'Pemeriksaan & Catatan',
    description: 'Daftar temuan otomatis (error/perhatian), rekap kuantitas, dan catatan koordinasi lapangan.',
    kind: 'report',
    recommended: true,
  },
];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SheetLayout {
  paper: { w: number; h: number };
  fontScale: number;
  margin: number;
  frame: Box;
  header: Box;
  body: Box;
  drawing: Box;
  subDrawing?: Box;
  sidebar?: Box;
  titleBlock: Box;
}

export function getSheetLayout(paperSize: PaperSize, sheetId: SheetId): SheetLayout {
  const isA3 = paperSize === 'A3';
  const pw = isA3 ? 420 : 297;
  const ph = isA3 ? 297 : 210;
  const m = isA3 ? 10 : 7;
  const titleH = isA3 ? 42 : 33;
  const headerH = isA3 ? 10 : 8;
  const frame: Box = { x: m, y: m, w: pw - m * 2, h: ph - m * 2 };
  const titleBlock: Box = { x: m, y: ph - m - titleH, w: frame.w, h: titleH };
  const header: Box = { x: m, y: m, w: frame.w, h: headerH };
  const body: Box = { x: m, y: m + headerH, w: frame.w, h: frame.h - titleH - headerH };
  const meta = SHEET_CATALOG.find((s) => s.id === sheetId)!;

  if (meta.kind === 'plan') {
    const sideW = Math.round(frame.w * (isA3 ? 0.3 : 0.31));
    const drawing: Box = { x: body.x, y: body.y, w: body.w - sideW, h: body.h };
    const sidebar: Box = { x: body.x + drawing.w + 2.5, y: body.y, w: sideW - 2.5, h: body.h };
    return { paper: { w: pw, h: ph }, fontScale: isA3 ? 1.18 : 1, margin: m, frame, header, body, drawing, sidebar, titleBlock };
  }

  if (meta.kind === 'elevation') {
    if (sheetId === 'elevationsFb') {
      const halfH = (body.h - 4) / 2;
      return {
        paper: { w: pw, h: ph },
        fontScale: isA3 ? 1.18 : 1,
        margin: m,
        frame,
        header,
        body,
        drawing: { x: body.x, y: body.y, w: body.w, h: halfH },
        subDrawing: { x: body.x, y: body.y + halfH + 4, w: body.w, h: halfH },
        titleBlock,
      };
    }
    const topH = Math.round(body.h * 0.45);
    return {
      paper: { w: pw, h: ph },
      fontScale: isA3 ? 1.18 : 1,
      margin: m,
      frame,
      header,
      body,
      drawing: { x: body.x, y: body.y, w: body.w, h: topH },
      subDrawing: { x: body.x, y: body.y + topH + 4, w: body.w, h: body.h - topH - 4 },
      titleBlock,
    };
  }

  return { paper: { w: pw, h: ph }, fontScale: isA3 ? 1.18 : 1, margin: m, frame, header, body, drawing: body, titleBlock };
}

export function getEnabledSheets(settings: PdfSettings): SheetMeta[] {
  return SHEET_CATALOG.filter((sheet) => settings.sheets[sheet.id]);
}

/** Skala metrik standar ISO 5455 (hindari skala janggal seperti 1:60 / 1:125). */
export const STANDARD_SCALES = [20, 25, 50, 75, 100, 150, 200, 250] as const;

export interface ResolvedScale {
  /** pembagi skala, mis. 75 untuk 1:75 */
  denominator: number;
  /** mm di kertas per 1 cm dunia nyata = 10 / denominator */
  mmPerCm: number;
  label: string;
  adjustedFrom?: ScaleOption;
}

function pickStandard(maxMmPerCm: number): number {
  for (const den of STANDARD_SCALES) {
    if (10 / den <= maxMmPerCm + 1e-6) return den;
  }
  return 300;
}

export function resolvePlanScale(design: Design, box: Box, requested: ScaleOption): ResolvedScale {
  const g = derive(design);
  const fencePad = design.fence.visible ? design.fence.gap : 0;
  const worldW = g.totalWidth + fencePad + 85 + 145;
  const worldH =
    Math.max(g.depth + 155, design.door.wall === 'front' ? g.depth + design.door.width + 75 : 0) + 125;
  const usableW = box.w - 10;
  const usableH = box.h - 12;
  const maxMmPerCm = Math.max(0.02, Math.min(usableW / worldW, usableH / worldH));
  const fitDen = pickStandard(maxMmPerCm);

  if (requested === 'fit') {
    return { denominator: fitDen, mmPerCm: 10 / fitDen, label: `1:${fitDen}` };
  }
  const reqDen = Number(requested.split(':')[1]);
  if (10 / reqDen <= maxMmPerCm + 1e-6) {
    return { denominator: reqDen, mmPerCm: 10 / reqDen, label: requested };
  }
  return {
    denominator: fitDen,
    mmPerCm: 10 / fitDen,
    label: `1:${fitDen}`,
    adjustedFrom: requested,
  };
}

export function resolveElevationScale(design: Design, boxes: Box[], requested: ScaleOption): ResolvedScale {
  const g = derive(design);
  const over = design.overhang;
  const fence = design.fence.visible ? design.fence.gap : 0;
  // Perkiraan ruang yang dibutuhkan masing-masing sub-gambar (termasuk garis dimensi).
  const requirements = boxes.map((box, i) => {
    const isSide = box.w < box.h * 2.2 && boxes.length > 1 && i === 0;
    const worldW = (isSide ? g.depth + over * 2 : g.totalWidth + over * 2) + fence + 130;
    const worldH = Math.max(g.ridgeH, 300) + 95;
    return Math.min((box.w - 10) / worldW, (box.h - 10) / worldH);
  });
  const maxMmPerCm = Math.max(0.02, Math.min(...requirements));
  const fitDen = pickStandard(maxMmPerCm);
  if (requested === 'fit') return { denominator: fitDen, mmPerCm: 10 / fitDen, label: `1:${fitDen}` };
  const reqDen = Number(requested.split(':')[1]);
  if (10 / reqDen <= maxMmPerCm + 1e-6) return { denominator: reqDen, mmPerCm: 10 / reqDen, label: requested };
  return { denominator: fitDen, mmPerCm: 10 / fitDen, label: `1:${fitDen}`, adjustedFrom: requested };
}

export function formatDocDate(iso: string): string {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  return `${String(d).padStart(2, '0')} ${months[m - 1] ?? m} ${y}`;
}

export function buildPdfFilename(projectDocNo: string, variant: string, revision: string): string {
  const slug = (s: string) =>
    s
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .toUpperCase() || 'DOK';
  return `${slug(projectDocNo)}_TATA-LETAK_${variant.toUpperCase()}_REV-${slug(revision)}.pdf`;
}
