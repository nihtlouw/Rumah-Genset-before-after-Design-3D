import { createElement, Fragment, type ReactNode } from 'react';
import type { jsPDF } from 'jspdf';

export interface StrokeOpts {
  color?: string;
  width?: number;
  dash?: number[];
  opacity?: number;
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'miter' | 'round' | 'bevel';
}

export interface FillOpts {
  fill?: string;
  opacity?: number;
}

export interface TextOpts {
  /** ukuran em dalam mm (2.8 mm ≈ 8 pt) */
  size?: number;
  bold?: boolean;
  italic?: boolean;
  mono?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right';
  baseline?: 'top' | 'middle' | 'bottom';
  /** rotasi searah jarum jam (derajat) */
  rotate?: number;
  maxWidth?: number;
}

export interface DimOpts {
  color?: string;
  size?: number;
  dashed?: boolean;
  tick?: number;
  /** latar label agar garis dimensi tidak memotong angka */
  knockout?: string;
  /** posisi teks: 0 = di atas garis, 1 = sisi kiri arah ukur */
  textSide?: 0 | 1 | -1;
}

export interface Painter {
  readonly width: number;
  readonly height: number;
  readonly monochrome: boolean;
  line(x1: number, y1: number, x2: number, y2: number, opts?: StrokeOpts): void;
  rect(x: number, y: number, w: number, h: number, opts?: StrokeOpts & FillOpts & { rx?: number }): void;
  circle(cx: number, cy: number, r: number, opts?: StrokeOpts & FillOpts): void;
  polygon(points: [number, number][], opts?: StrokeOpts & FillOpts & { close?: boolean }): void;
  text(text: string, x: number, y: number, opts?: TextOpts): void;
}

/* ------------------------------------------------------------------ */
/* Warna, pengukuran teks & sanitasi karakter                          */
/* ------------------------------------------------------------------ */
export function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

export function rgbHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Gabungkan opacity ke putih & konversi ke abu-abu bila mode monokrom aktif. */
export function resolveColor(hex: string, opacity = 1, monochrome = false): string {
  const [r0, g0, b0] = parseHex(hex);
  let r = r0 * opacity + 255 * (1 - opacity);
  let g = g0 * opacity + 255 * (1 - opacity);
  let b = b0 * opacity + 255 * (1 - opacity);
  if (monochrome) {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Pertahankan kontras: warna terang tetap terang, warna gelap tetap tegas.
    r = g = b = lum < 140 ? Math.min(lum, 65) : lum;
  }
  return rgbHex(r, g, b);
}

/**
 * Font standar PDF (WinAnsi) tidak memiliki simbol ≥ ≤ →. Ganti dengan padanan aman
 * agar teks hasil ekstraksi PDF tidak pernah rusak.
 */
export function sanitizePdfText(input: string): string {
  return String(input ?? '')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/…/g, '...')
    .replace(/\u00a0/g, ' ');
}

export function measureText(text: string, opts: TextOpts = {}): number {
  const size = opts.size ?? 2.8;
  const clean = sanitizePdfText(text);
  if (opts.mono) return clean.length * size * 0.6;
  // Estimasi konsisten Helvetica untuk perhitungan lebar tabel & label.
  let units = 0;
  for (const ch of clean) {
    if ('ilI.,:;!|\' '.includes(ch)) units += 0.3;
    else if ('mwMW@%'.includes(ch)) units += 0.86;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else units += 0.52;
  }
  return units * size * (opts.bold ? 1.07 : 1);
}

export function truncateText(text: string, maxWidth: number, opts: TextOpts = {}): string {
  const clean = sanitizePdfText(text);
  if (!maxWidth || measureText(clean, opts) <= maxWidth) return clean;
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measureText(clean.slice(0, mid) + '...', opts) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return clean.slice(0, Math.max(0, lo)).trimEnd() + '...';
}

export function wrapLines(text: string, maxWidth: number, opts: TextOpts = {}): string[] {
  const paragraphs = sanitizePdfText(text).split('\n');
  const lines: string[] = [];
  paragraphs.forEach((para) => {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push('');
      return;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (measureText(candidate, opts) <= maxWidth) current = candidate;
      else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  });
  return lines;
}

/* ------------------------------------------------------------------ */
/* Primitif bersama: hatch ter-clip, dimensi arsitektur, tabel, paragraf */
/* ------------------------------------------------------------------ */
export function hatchRect(
  p: Painter,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { spacing?: number; slope?: 1 | -1; color?: string; width?: number } = {},
) {
  if (w <= 0 || h <= 0) return;
  const spacing = opts.spacing ?? 1.6;
  const slope = opts.slope ?? 1;
  const stroke: StrokeOpts = { color: opts.color ?? '#6b7672', width: opts.width ?? 0.16 };
  if (slope === 1) {
    // garis x - y = c
    const cMin = x - (y + h);
    const cMax = x + w - y;
    const start = Math.ceil(cMin / spacing) * spacing;
    for (let c = start; c <= cMax; c += spacing) {
      const pts: [number, number][] = [];
      const yAtX0 = x - c;
      if (yAtX0 >= y && yAtX0 <= y + h) pts.push([x, yAtX0]);
      const yAtX1 = x + w - c;
      if (yAtX1 >= y && yAtX1 <= y + h) pts.push([x + w, yAtX1]);
      const xAtY0 = y + c;
      if (xAtY0 >= x && xAtY0 <= x + w) pts.push([xAtY0, y]);
      const xAtY1 = y + h + c;
      if (xAtY1 >= x && xAtY1 <= x + w) pts.push([xAtY1, y + h]);
      if (pts.length >= 2) p.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], stroke);
    }
  } else {
    // garis x + y = c
    const cMin = x + y;
    const cMax = x + w + y + h;
    const start = Math.ceil(cMin / spacing) * spacing;
    for (let c = start; c <= cMax; c += spacing) {
      const pts: [number, number][] = [];
      const yAtX0 = c - x;
      if (yAtX0 >= y && yAtX0 <= y + h) pts.push([x, yAtX0]);
      const yAtX1 = c - (x + w);
      if (yAtX1 >= y && yAtX1 <= y + h) pts.push([x + w, yAtX1]);
      const xAtY0 = c - y;
      if (xAtY0 >= x && xAtY0 <= x + w) pts.push([xAtY0, y]);
      const xAtY1 = c - (y + h);
      if (xAtY1 >= x && xAtY1 <= x + w) pts.push([xAtY1, y + h]);
      if (pts.length >= 2) p.line(pts[0][0], pts[0][1], pts[1][0], pts[1][1], stroke);
    }
  }
}

/**
 * Garis dimensi arsitektur (satuan halaman = mm).
 * offset > 0 bergeser ke sisi kiri arah (x1,y1)->(x2,y2) (searah normal y-down).
 */
export function drawDimension(
  p: Painter,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offset: number,
  label: string,
  opts: DimOpts = {},
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const ax1 = x1 + nx * offset;
  const ay1 = y1 + ny * offset;
  const ax2 = x2 + nx * offset;
  const ay2 = y2 + ny * offset;
  const color = opts.color ?? '#33413d';
  const size = opts.size ?? 2.35;
  const extOver = Math.sign(offset || 1) * 1.1;
  const extGap = 0.5;
  const extStart = Math.sign(offset || 1) * extGap;

  p.line(x1 + nx * extStart, y1 + ny * extStart, ax1 + nx * extOver, ay1 + ny * extOver, {
    color,
    width: 0.16,
  });
  p.line(x2 + nx * extStart, y2 + ny * extStart, ax2 + nx * extOver, ay2 + ny * extOver, {
    color,
    width: 0.16,
  });
  p.line(ax1, ay1, ax2, ay2, {
    color,
    width: 0.22,
    dash: opts.dashed ? [1.2, 0.8] : undefined,
  });

  const tick = opts.tick ?? 1.15;
  const tx = (ux + nx) * 0.7071 * tick;
  const ty = (uy + ny) * 0.7071 * tick;
  p.line(ax1 - tx, ay1 - ty, ax1 + tx, ay1 + ty, { color, width: 0.32 });
  p.line(ax2 - tx, ay2 - ty, ax2 + tx, ay2 + ty, { color, width: 0.32 });

  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle > 90 || angle < -90) angle += 180;
  const textW = measureText(label, { size, mono: true, bold: true });
  const textH = size * 0.78;
  const side = opts.textSide ?? 0;
  const lift = side === 0 ? 0 : side * (size * 0.72 + 0.35) * (offset >= 0 ? 1 : -1);
  const mx = (ax1 + ax2) / 2 + nx * lift;
  const my = (ay1 + ay2) / 2 + ny * lift;

  if (opts.knockout !== 'none') {
    const kw = textW + 1.0;
    const kh = textH + 0.45;
    // Persegi latar diputar mengikuti sudut teks
    const rad = (angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const corners: [number, number][] = [
      [-kw / 2, -kh / 2],
      [kw / 2, -kh / 2],
      [kw / 2, kh / 2],
      [-kw / 2, kh / 2],
    ].map(([cx, cy]) => [mx + cx * cos - cy * sin, my + cx * sin + cy * cos]);
    p.polygon(corners, { fill: opts.knockout ?? '#ffffff', close: true });
  }
  p.text(label, mx, my, { size, mono: true, bold: true, color, align: 'center', baseline: 'middle', rotate: angle });
}

export function drawParagraph(
  p: Painter,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  opts: TextOpts & { lineHeight?: number; maxLines?: number } = {},
): number {
  const size = opts.size ?? 2.5;
  const lh = opts.lineHeight ?? size * 1.38;
  let lines = wrapLines(text, maxWidth, opts);
  if (opts.maxLines && lines.length > opts.maxLines) {
    lines = lines.slice(0, opts.maxLines);
    lines[lines.length - 1] = truncateText(lines[lines.length - 1] + '...', maxWidth, opts);
  }
  lines.forEach((line, i) => {
    p.text(line, x, y + i * lh, { ...opts, baseline: 'top' });
  });
  return lines.length * lh;
}

export interface TableColumn {
  header: string;
  width: number;
  align?: 'left' | 'center' | 'right';
  mono?: boolean;
}

export interface TableOpts {
  size?: number;
  rowHeight?: number;
  headerFill?: string;
  borderColor?: string;
  textColor?: string;
  zebra?: boolean;
  cellColors?: (row: number, col: number, value: string) => string | undefined;
}

export function drawTable(
  p: Painter,
  x: number,
  y: number,
  columns: TableColumn[],
  rows: string[][],
  opts: TableOpts = {},
): number {
  const size = opts.size ?? 2.35;
  const rh = opts.rowHeight ?? size * 2.05;
  const border = opts.borderColor ?? '#9aa5a0';
  const totalW = columns.reduce((s, c) => s + c.width, 0);
  const headerH = rh;

  p.rect(x, y, totalW, headerH, {
    fill: opts.headerFill ?? '#e9ede8',
    color: border,
    width: 0.2,
  });
  let cx = x;
  columns.forEach((col, ci) => {
    if (ci > 0) p.line(cx, y, cx, y + headerH + rows.length * rh, { color: border, width: 0.16 });
    const pad = 1.2;
    const tx = col.align === 'center' ? cx + col.width / 2 : col.align === 'right' ? cx + col.width - pad : cx + pad;
    p.text(col.header, tx, y + headerH / 2, {
      size,
      bold: true,
      color: '#1a2220',
      align: col.align ?? 'left',
      baseline: 'middle',
      maxWidth: col.width - pad * 2,
    });
    cx += col.width;
  });

  rows.forEach((row, ri) => {
    const ry = y + headerH + ri * rh;
    p.rect(x, ry, totalW, rh, {
      fill: opts.zebra !== false && ri % 2 === 1 ? '#f6f8f5' : '#ffffff',
      color: border,
      width: 0.16,
    });
    let rx = x;
    columns.forEach((col, ci) => {
      const pad = 1.2;
      const value = row[ci] ?? '';
      const tx = col.align === 'center' ? rx + col.width / 2 : col.align === 'right' ? rx + col.width - pad : rx + pad;
      p.text(value, tx, ry + rh / 2, {
        size,
        mono: col.mono,
        bold: ci === 0,
        color: opts.cellColors?.(ri, ci, value) ?? opts.textColor ?? '#1a2220',
        align: col.align ?? 'left',
        baseline: 'middle',
        maxWidth: col.width - pad * 2,
      });
      rx += col.width;
    });
  });
  p.line(x, y + headerH, x + totalW, y + headerH, { color: border, width: 0.2 });
  p.line(x, y + headerH + rows.length * rh, x + totalW, y + headerH + rows.length * rh, { color: border, width: 0.2 });
  return headerH + rows.length * rh;
}

/* ------------------------------------------------------------------ */
/* Backend 1: SVG React (untuk pratinjau layar & cetak browser)          */
/* ------------------------------------------------------------------ */
export class SvgPainter implements Painter {
  readonly monochrome: boolean;
  private children: ReactNode[] = [];
  private key = 0;

  constructor(
    readonly width: number,
    readonly height: number,
    monochrome = false,
  ) {
    this.monochrome = monochrome;
  }

  private nextKey() {
    return this.key++;
  }

  private color(hex = '#1a2220', opacity = 1) {
    return resolveColor(hex, opacity, this.monochrome);
  }

  line(x1: number, y1: number, x2: number, y2: number, opts: StrokeOpts = {}) {
    this.children.push(
      createElement('line', {
        key: this.nextKey(),
        x1: n(x1),
        y1: n(y1),
        x2: n(x2),
        y2: n(y2),
        stroke: this.color(opts.color, opts.opacity),
        strokeWidth: n(opts.width ?? 0.25),
        strokeDasharray: opts.dash?.map(n).join(' '),
        strokeLinecap: opts.lineCap ?? 'butt',
      }),
    );
  }

  rect(x: number, y: number, w: number, h: number, opts: StrokeOpts & FillOpts & { rx?: number } = {}) {
    if (w <= 0 || h <= 0) return;
    this.children.push(
      createElement('rect', {
        key: this.nextKey(),
        x: n(x),
        y: n(y),
        width: n(w),
        height: n(h),
        rx: opts.rx ? n(opts.rx) : undefined,
        fill: opts.fill ? this.color(opts.fill, opts.opacity) : 'none',
        stroke: opts.color ? this.color(opts.color, opts.opacity) : 'none',
        strokeWidth: opts.color ? n(opts.width ?? 0.25) : undefined,
        strokeDasharray: opts.dash?.map(n).join(' '),
      }),
    );
  }

  circle(cx: number, cy: number, r: number, opts: StrokeOpts & FillOpts = {}) {
    this.children.push(
      createElement('circle', {
        key: this.nextKey(),
        cx: n(cx),
        cy: n(cy),
        r: n(r),
        fill: opts.fill ? this.color(opts.fill, opts.opacity) : 'none',
        stroke: opts.color ? this.color(opts.color, opts.opacity) : 'none',
        strokeWidth: opts.color ? n(opts.width ?? 0.25) : undefined,
        strokeDasharray: opts.dash?.map(n).join(' '),
      }),
    );
  }

  polygon(points: [number, number][], opts: StrokeOpts & FillOpts & { close?: boolean } = {}) {
    if (!points.length) return;
    const tag = opts.close === false ? 'polyline' : 'polygon';
    this.children.push(
      createElement(tag, {
        key: this.nextKey(),
        points: points.map(([px, py]) => `${n(px)},${n(py)}`).join(' '),
        fill: opts.fill && opts.close !== false ? this.color(opts.fill, opts.opacity) : 'none',
        stroke: opts.color ? this.color(opts.color, opts.opacity) : 'none',
        strokeWidth: opts.color ? n(opts.width ?? 0.25) : undefined,
        strokeDasharray: opts.dash?.map(n).join(' '),
        strokeLinejoin: opts.lineJoin ?? 'miter',
      }),
    );
  }

  text(text: string, x: number, y: number, opts: TextOpts = {}) {
    const clean = opts.maxWidth ? truncateText(text, opts.maxWidth, opts) : sanitizePdfText(text);
    const size = opts.size ?? 2.8;
    const anchor = opts.align === 'center' ? 'middle' : opts.align === 'right' ? 'end' : 'start';
    const baseline = opts.baseline === 'middle' ? 'central' : opts.baseline === 'top' ? 'text-before-edge' : 'text-after-edge';
    const fontStyle = opts.italic ? 'italic' : 'normal';
    const fontFamily = opts.mono ? '"Courier New", Courier, monospace' : 'Helvetica, Arial, sans-serif';
    const el = createElement(
      'text',
      {
        x: 0,
        y: 0,
        fill: this.color(opts.color),
        fontSize: n(size),
        fontFamily,
        fontWeight: opts.bold ? 700 : 400,
        fontStyle,
        textAnchor: anchor,
        dominantBaseline: baseline,
      },
      clean,
    );
    const rotate = opts.rotate ? ` rotate(${n(opts.rotate)})` : '';
    this.children.push(
      createElement('g', { key: this.nextKey(), transform: `translate(${n(x)} ${n(y)})${rotate}` }, el),
    );
  }

  render(): ReactNode {
    return createElement(Fragment, null, ...this.children);
  }
}

const n = (v: number) => Number(v.toFixed(3));

/* ------------------------------------------------------------------ */
/* Backend 2: jsPDF vektor (satuan mm, font standar helvetica/courier)   */
/* ------------------------------------------------------------------ */
export class JsPdfPainter implements Painter {
  readonly monochrome: boolean;

  constructor(
    readonly doc: jsPDF,
    readonly width: number,
    readonly height: number,
    monochrome = false,
  ) {
    this.monochrome = monochrome;
  }

  private applyStroke(opts: StrokeOpts = {}) {
    const [r, g, b] = parseHex(this.color(opts.color, opts.opacity));
    this.doc.setDrawColor(r, g, b);
    this.doc.setLineWidth(opts.width ?? 0.25);
    this.doc.setLineDashPattern(opts.dash?.length ? opts.dash : [], 0);
    if (opts.lineCap) this.doc.setLineCap(opts.lineCap);
    if (opts.lineJoin) this.doc.setLineJoin(opts.lineJoin);
  }

  private applyFill(hex: string, opacity = 1) {
    const [r, g, b] = parseHex(this.color(hex, opacity));
    this.doc.setFillColor(r, g, b);
  }

  private color(hex = '#1a2220', opacity = 1) {
    return resolveColor(hex, opacity, this.monochrome);
  }

  line(x1: number, y1: number, x2: number, y2: number, opts: StrokeOpts = {}) {
    this.applyStroke(opts);
    this.doc.line(n(x1), n(y1), n(x2), n(y2));
    this.doc.setLineDashPattern([], 0);
  }

  rect(x: number, y: number, w: number, h: number, opts: StrokeOpts & FillOpts & { rx?: number } = {}) {
    if (w <= 0 || h <= 0) return;
    if (opts.fill) this.applyFill(opts.fill, opts.opacity);
    if (opts.color) this.applyStroke(opts);
    const style = opts.fill && opts.color ? 'FD' : opts.fill ? 'F' : 'S';
    if (opts.rx) this.doc.roundedRect(n(x), n(y), n(w), n(h), n(opts.rx), n(opts.rx), style);
    else this.doc.rect(n(x), n(y), n(w), n(h), style);
    this.doc.setLineDashPattern([], 0);
  }

  circle(cx: number, cy: number, r: number, opts: StrokeOpts & FillOpts = {}) {
    if (opts.fill) this.applyFill(opts.fill, opts.opacity);
    if (opts.color) this.applyStroke(opts);
    const style = opts.fill && opts.color ? 'FD' : opts.fill ? 'F' : 'S';
    this.doc.circle(n(cx), n(cy), n(r), style);
    this.doc.setLineDashPattern([], 0);
  }

  polygon(points: [number, number][], opts: StrokeOpts & FillOpts & { close?: boolean } = {}) {
    if (points.length < 2) return;
    if (opts.fill && opts.close !== false) this.applyFill(opts.fill, opts.opacity);
    if (opts.color) this.applyStroke(opts);
    const lines = points.slice(1).map(([px, py], i) => [n(px - points[i][0]), n(py - points[i][1])]);
    const filled = !!opts.fill && opts.close !== false;
    const stroked = !!opts.color;
    const style = filled && stroked ? 'FD' : filled ? 'F' : stroked ? 'S' : null;
    this.doc.lines(lines, n(points[0][0]), n(points[0][1]), [1, 1], style, opts.close !== false);
    this.doc.setLineDashPattern([], 0);
  }

  text(text: string, x: number, y: number, opts: TextOpts = {}) {
    const clean = opts.maxWidth ? truncateText(text, opts.maxWidth, opts) : sanitizePdfText(text);
    if (!clean) return;
    const sizeMm = opts.size ?? 2.8;
    const font = opts.mono ? 'courier' : 'helvetica';
    const style = opts.bold && opts.italic ? 'bolditalic' : opts.bold ? 'bold' : opts.italic ? 'italic' : 'normal';
    this.doc.setFont(font, style);
    this.doc.setFontSize(sizeMm * (72 / 25.4));
    const [r, g, b] = parseHex(this.color(opts.color));
    this.doc.setTextColor(r, g, b);
    this.doc.text(clean, n(x), n(y), {
      align: opts.align ?? 'left',
      baseline: opts.baseline ?? 'alphabetic',
      angle: opts.rotate ? -opts.rotate : 0,
    });
  }
}
