import type { Design } from '../../types';
import { derive } from '../geometry';
import { roofHeightAt } from '../checks';
import { drawDimension, hatchRect, type Painter } from './painter';
import type { Box, ResolvedScale } from './sheetModel';

const INK = '#1a2220';
const MUTED = '#5a6763';
const STEEL = '#1d6b7c';
const AMBER = '#b45309';
const DOOR = '#8a4b1f';

interface ViewMap {
  X: (v: number) => number;
  Y: (h: number) => number;
  L: (cm: number) => number;
}

function makeViewMap(box: Box, worldX0: number, worldW: number, maxH: number, s: number): ViewMap {
  // Ruang bawah: 2.8mm hatch tanah + 6.5mm dimensi lebar + 8mm judul; ruang atas: 4mm.
  const bottomReserve = 17.5;
  const topReserve = 4.5;
  const availH = Math.max(10, box.h - bottomReserve - topReserve);
  const drawH = maxH * s;
  // Geser ke kiri sedikit agar dimensi tinggi di kanan (14 mm) punya ruang seimbang
  const ox = box.x + 10 + Math.max(0, (box.w - 24 - worldW * s) / 2) - worldX0 * s;
  const groundY = box.y + topReserve + Math.min(drawH, availH) + Math.max(0, (availH - drawH) / 2);
  return {
    X: (v) => ox + v * s,
    Y: (h) => groundY - h * s,
    L: (cm) => cm * s,
  };
}

function drawGround(p: Painter, m: ViewMap, x0: number, x1: number) {
  const gx0 = m.X(x0);
  const gx1 = m.X(x1);
  const gy = m.Y(0);
  p.line(gx0, gy, gx1, gy, { color: INK, width: 0.55 });
  hatchRect(p, gx0, gy, gx1 - gx0, 2.8, { spacing: 1.2, slope: 1, color: MUTED, width: 0.14 });
}

function caption(p: Painter, box: Box, text: string, scaleLabel: string) {
  p.text(text, box.x + box.w / 2, box.y + box.h - 5.2, {
    size: 2.5,
    bold: true,
    align: 'center',
    baseline: 'middle',
    color: INK,
  });
  p.text(`SKALA ${scaleLabel}`, box.x + box.w / 2, box.y + box.h - 1.8, {
    size: 1.85,
    align: 'center',
    baseline: 'bottom',
    color: MUTED,
  });
}

export function drawFacadeView(
  p: Painter,
  design: Design,
  box: Box,
  scale: ResolvedScale,
  view: 'front' | 'back',
) {
  const g = derive(design);
  const s = scale.mmPerCm;
  const mir = view === 'back';
  const fenceGap = design.fence.visible ? design.fence.gap : 0;
  const worldX0 = -(Math.max(fenceGap, design.overhang) + 45);
  const worldW = g.totalWidth + Math.max(fenceGap, design.overhang) + design.overhang + 90;
  const m = makeViewMap(box, worldX0, worldW, g.ridgeH + 18, s);
  const M = (x: number) => (mir ? g.totalWidth - x : x);
  const R = (x: number, w: number) => (mir ? g.totalWidth - x - w : x);
  const midMain = (g.mainX0 + g.mainX1) / 2;

  // Dinding utama + gable
  const mainX = m.X(R(g.mainX0, design.width));
  const mainW = m.L(design.width);
  p.rect(mainX, m.Y(g.wallH), mainW, m.L(g.wallH), { fill: '#e9ece8', color: INK, width: 0.3 });
  for (let x = 80; x < design.width; x += 80) {
    const sx = m.X(M(g.mainX0 + x));
    p.line(sx, m.Y(g.wallH), sx, m.Y(0), { color: '#b6c0ba', width: 0.12 });
  }
  p.polygon(
    [
      [m.X(M(g.mainX0)), m.Y(g.wallH)],
      [m.X(M(midMain)), m.Y(g.ridgeH)],
      [m.X(M(g.mainX1)), m.Y(g.wallH)],
    ],
    { fill: '#f5f6f3', color: INK, width: 0.3, close: true },
  );
  // Garis atap pelana + tritisan
  p.polygon(
    [
      [m.X(M(g.mainX0 - design.overhang)), m.Y(g.eaveH)],
      [m.X(M(midMain)), m.Y(g.ridgeH)],
      [m.X(M(g.mainX1 + design.overhang)), m.Y(g.eaveH)],
    ],
    { color: INK, width: 0.85, close: false, lineJoin: 'miter' },
  );

  // Perluasan atap datar
  if (g.canopy && g.ext > 0) {
    const extX = m.X(R(0, g.ext));
    const extW = m.L(g.ext);
    p.rect(extX, m.Y(g.canopy.wallH), extW, m.L(g.canopy.wallH), { fill: '#fbf3dd', color: AMBER, width: 0.3 });
    const rx0 = mir ? m.X(M(g.canopy.x1)) : m.X(M(g.canopy.x0));
    const rx1 = mir ? m.X(M(g.canopy.x0)) : m.X(M(g.canopy.x1));
    p.line(rx0, m.Y(g.canopy.y), rx1, m.Y(g.canopy.y), { color: AMBER, width: 0.85 });
    p.text('ATAP DATAR', m.X(M(g.ext * 0.24)), m.Y(g.canopy.y) - 1.0, {
      size: 1.7,
      bold: true,
      align: 'center',
      baseline: 'bottom',
      color: AMBER,
      maxWidth: Math.max(7, m.L(g.ext * 0.55)),
    });
  }

  // Pintu
  if (design.door.wall === view) {
    const dx = m.X(R(design.door.offset, design.door.width));
    const dw = m.L(design.door.width);
    p.rect(dx, m.Y(design.door.height), dw, m.L(design.door.height), { fill: '#f6e8df', color: DOOR, width: 0.35 });
    p.line(dx + dw / 2, m.Y(design.door.height), dx + dw / 2, m.Y(0), { color: DOOR, width: 0.2 });
  }

  // Pagar di latar depan tampak kiri
  if (design.fence.visible && view === 'front') {
    const fx = m.X(M(-fenceGap));
    p.line(fx, m.Y(design.fence.height), fx, m.Y(0), { color: MUTED, width: 0.3, dash: [1.0, 0.7] });
  }

  drawGround(p, m, worldX0 + 30, worldX0 + worldW - 30);

  // Dimensi tinggi di kanan
  const dimBaseX = m.X(mir ? 0 : g.totalWidth);
  const dir = mir ? -1 : 1;
  drawDimension(p, dimBaseX, m.Y(0), dimBaseX, m.Y(g.wallH), dir * 7, `${g.wallH}`, { size: 2.0, color: INK });
  drawDimension(p, dimBaseX, m.Y(0), dimBaseX, m.Y(g.ridgeH), dir * 14, `${g.ridgeH}`, { size: 2.0, color: INK });
  if (g.canopy) {
    const extEdge = m.X(mir ? g.totalWidth : 0);
    drawDimension(p, extEdge, m.Y(0), extEdge, m.Y(g.canopy.wallH), mir ? 7 : -7, `${Math.round(g.canopy.wallH)}`, {
      size: 2.0,
      color: AMBER,
    });
  }
  // Lebar total di bawah tanah
  drawDimension(p, m.X(0), m.Y(0), m.X(g.totalWidth), m.Y(0), 6.5, `${g.totalWidth}`, { size: 2.0, color: INK });

  // Label ketinggian +0.00
  p.text('±0.00', m.X(0) - 1.5, m.Y(0) - 3.6, { size: 1.85, mono: true, align: 'right', baseline: 'bottom', color: MUTED });
  p.text(`+${g.ridgeH}`, m.X(M(midMain)), m.Y(g.ridgeH) - 1.0, { size: 1.85, mono: true, align: 'center', baseline: 'bottom', color: MUTED });

  caption(p, box, view === 'front' ? 'TAMPAK DEPAN' : 'TAMPAK BELAKANG', scale.label);
}

export function drawSideView(
  p: Painter,
  design: Design,
  box: Box,
  scale: ResolvedScale,
  side: 'left' | 'right',
) {
  const g = derive(design);
  const s = scale.mmPerCm;
  const worldX0 = -(design.overhang + 45);
  const worldW = g.depth + design.overhang * 2 + 90;
  const sideH = side === 'left' && g.canopy ? g.canopy.wallH : g.wallH;
  const maxH = Math.max(sideH, g.eaveH) + 18;
  const m = makeViewMap(box, worldX0, worldW, maxH, s);
  const M = (z: number) => (side === 'right' ? g.depth - z : z);
  const R = (z: number, w: number) => (side === 'right' ? g.depth - z - w : z);

  p.rect(m.X(0), m.Y(sideH), m.L(g.depth), m.L(sideH), {
    fill: side === 'left' && g.canopy ? '#fbf3dd' : '#e9ece8',
    color: side === 'left' && g.canopy ? AMBER : INK,
    width: 0.3,
  });
  for (let z = 90; z < g.depth; z += 90) {
    p.line(m.X(M(z)), m.Y(sideH), m.X(M(z)), m.Y(0), { color: '#b6c0ba', width: 0.12 });
  }
  // Tepi atap (datar di kiri bila ada perluasan, miring/eave di kanan)
  const roofY = side === 'left' && g.canopy ? g.canopy.y : g.eaveH;
  p.line(m.X(-design.overhang), m.Y(roofY), m.X(g.depth + design.overhang), m.Y(roofY), { color: INK, width: 0.85 });

  if (design.door.wall === side) {
    const dx = m.X(R(design.door.offset, design.door.width));
    p.rect(dx, m.Y(design.door.height), m.L(design.door.width), m.L(design.door.height), {
      fill: '#f6e8df',
      color: DOOR,
      width: 0.35,
    });
  }

  if (side === 'left' && design.fence.visible) {
    p.rect(m.X(0) - 0.6, m.Y(design.fence.height), m.L(g.depth) + 1.2, m.L(design.fence.height), {
      color: MUTED,
      width: 0.22,
      dash: [1.2, 0.8],
    });
  }

  drawGround(p, m, worldX0 + 30, worldX0 + worldW - 30);
  const rightX = m.X(g.depth);
  drawDimension(p, rightX, m.Y(0), rightX, m.Y(sideH), 7, `${Math.round(sideH)}`, { size: 2.0, color: INK });
  drawDimension(p, m.X(0), m.Y(0), m.X(g.depth), m.Y(0), 6.5, `${g.depth}`, { size: 2.0, color: INK });

  caption(p, box, side === 'left' ? 'TAMPAK SAMPING KIRI' : 'TAMPAK SAMPING KANAN', scale.label);
}

/** Potongan melintang A-A pada tengah bangunan: memperlihatkan tinggi genset & ruang bebas atap. */
export function drawSectionView(p: Painter, design: Design, box: Box, scale: ResolvedScale) {
  const g = derive(design);
  const s = scale.mmPerCm;
  const worldX0 = -(design.overhang + 45);
  const worldW = g.totalWidth + design.overhang * 2 + 90;
  const maxH = g.ridgeH + 18;
  const m = makeViewMap(box, worldX0, worldW, maxH, s);
  const midMain = (g.mainX0 + g.mainX1) / 2;

  // Dinding dalam terpotong (hatch tebal)
  const drawCutWall = (x: number, h: number, isNew = false) => {
    const t = 12;
    const rx = x === 0 ? m.X(0) : m.X(x) - m.L(t);
    p.rect(rx, m.Y(h), m.L(t), m.L(h), { fill: '#ffffff' });
    hatchRect(p, rx, m.Y(h), m.L(t), m.L(h), { spacing: 0.7, slope: 1, color: isNew ? AMBER : INK, width: 0.2 });
    p.rect(rx, m.Y(h), m.L(t), m.L(h), { color: isNew ? AMBER : INK, width: 0.35 });
  };
  drawCutWall(0, g.canopy?.wallH ?? g.wallH, g.ext > 0);
  drawCutWall(g.totalWidth, g.wallH);

  // Profil atap bagian dalam
  p.polygon(
    [
      [m.X(g.mainX0 - design.overhang), m.Y(g.eaveH - 8)],
      [m.X(midMain), m.Y(g.ridgeH - 8)],
      [m.X(g.mainX1 + design.overhang), m.Y(g.eaveH - 8)],
    ],
    { color: STEEL, width: 0.55, close: false },
  );
  p.line(m.X(g.mainX0), m.Y(g.wallH - 8), m.X(g.mainX1), m.Y(g.wallH - 8), { color: STEEL, width: 0.4 });
  if (g.canopy) {
    p.line(m.X(g.canopy.x0), m.Y(g.canopy.y - 6), m.X(g.mainX0), m.Y(g.canopy.y - 6), { color: AMBER, width: 0.6 });
  }

  // Genset & pondasi di dalam potongan
  design.gensets.forEach((gs, index) => {
    const base = gs.foundationH;
    if (base > 0) {
      const px = m.X(gs.x - 10);
      const pw = m.L(gs.w + 20);
      p.rect(px, m.Y(base), pw, m.L(base), { fill: '#eef0ec' });
      hatchRect(p, px, m.Y(base), pw, m.L(base), { spacing: 1.0, slope: -1, color: MUTED, width: 0.12 });
      p.rect(px, m.Y(base), pw, m.L(base), { color: MUTED, width: 0.25 });
    }
    const gx = m.X(gs.x);
    const gw = m.L(gs.w);
    p.rect(gx, m.Y(base + gs.h), gw, m.L(gs.h), { fill: gs.color, opacity: 0.22, color: INK, width: 0.35 });
    p.text(`GS-${String(index + 1).padStart(2, '0')}`, gx + gw / 2, m.Y(base + gs.h) - 2.2, {
      size: 1.95,
      bold: true,
      align: 'center',
      baseline: 'bottom',
      color: INK,
    });

    const sampleX = [gs.x, gs.x + gs.w / 2, gs.x + gs.w];
    let lowest = Number.POSITIVE_INFINITY;
    let lowestX = gs.x;
    sampleX.forEach((x) => {
      const h = roofHeightAt(design, g, Math.min(g.totalWidth, Math.max(0, x)));
      if (h !== null && h < lowest) {
        lowest = h;
        lowestX = x;
      }
    });
    if (Number.isFinite(lowest)) {
      const roofUnder = lowest - 8;
      const top = base + gs.h;
      const insetX = lowestX <= gs.x + 1 ? gs.x + 16 : lowestX >= gs.x + gs.w - 1 ? gs.x + gs.w - 16 : lowestX;
      const cx = m.X(insetX);
      drawDimension(p, cx, m.Y(top), cx, m.Y(roofUnder), 0, `${Math.round(roofUnder - top)}`, {
        size: 1.85,
        color: (roofUnder - top) < 15 ? '#c62828' : STEEL,
        dashed: true,
      });
    }
    drawDimension(p, gx, m.Y(0), gx, m.Y(base + gs.h), -3.2, `${base + gs.h}`, { size: 1.85, color: MUTED });
  });

  // Tiang dekat bidang potong
  design.columns
    .filter((c) => Math.abs(c.z - g.depth / 2) <= 80)
    .forEach((c) => {
      const h = c.x < g.ext ? (g.canopy?.wallH ?? g.wallH) : g.wallH;
      p.rect(m.X(c.x - c.size / 2), m.Y(h), m.L(c.size), m.L(h), {
        fill: '#d8e5ea',
        color: STEEL,
        width: 0.3,
      });
    });

  drawGround(p, m, worldX0 + 30, worldX0 + worldW - 30);
  const rightX = m.X(g.totalWidth);
  drawDimension(p, rightX, m.Y(0), rightX, m.Y(g.wallH), 7, `${g.wallH}`, { size: 2.0, color: INK });
  drawDimension(p, rightX, m.Y(0), rightX, m.Y(g.ridgeH), 14, `${g.ridgeH}`, { size: 2.0, color: INK });
  drawDimension(p, m.X(0), m.Y(0), m.X(g.totalWidth), m.Y(0), 6.5, `${g.totalWidth}`, { size: 2.0, color: INK });

  caption(p, box, 'POTONGAN A-A (MELINTANG TENGAH RUANG)', scale.label);
}
