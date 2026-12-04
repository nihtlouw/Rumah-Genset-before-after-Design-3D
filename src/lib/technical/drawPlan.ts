import type { Design } from '../../types';
import { derive } from '../geometry';
import { aparDoorDistance, doorCenter, gensetClearances } from '../checks';
import { drawDimension, hatchRect, type Painter } from './painter';
import type { Box, ResolvedScale } from './sheetModel';

export type PlanMode = 'floorplan' | 'genset' | 'apar';

const INK = '#1a2220';
const MUTED = '#5a6763';
const STEEL = '#1d6b7c';
const AMBER = '#b45309';
const RED = '#c62828';
const GREEN = '#2e7d32';

export function drawArrowHead(
  p: Painter,
  tipX: number,
  tipY: number,
  fromX: number,
  fromY: number,
  size: number,
  color: string,
) {
  const dx = tipX - fromX;
  const dy = tipY - fromY;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  p.polygon(
    [
      [tipX, tipY],
      [tipX - ux * size + nx * size * 0.48, tipY - uy * size + ny * size * 0.48],
      [tipX - ux * size - nx * size * 0.48, tipY - uy * size - ny * size * 0.48],
    ],
    { fill: color, close: true },
  );
}

export function drawNorthArrow(p: Painter, cx: number, cy: number, r = 5) {
  p.circle(cx, cy, r, { fill: '#ffffff', color: INK, width: 0.3 });
  p.polygon(
    [
      [cx, cy - r * 0.78],
      [cx + r * 0.32, cy + r * 0.55],
      [cx, cy + r * 0.18],
      [cx - r * 0.32, cy + r * 0.55],
    ],
    { fill: INK, close: true },
  );
  p.text('U*', cx, cy - r - 0.8, { size: 2.5, bold: true, align: 'center', baseline: 'bottom', color: INK });
  p.text('*asumsi', cx, cy + r + 1.0, { size: 1.9, align: 'center', baseline: 'top', color: MUTED });
}

/** Bar skala grafis dalam meter (akurat terhadap mmPerCm). */
export function drawScaleBar(p: Painter, x: number, y: number, scale: ResolvedScale, totalMeters = 5) {
  const segM = 100 * scale.mmPerCm >= 10 ? 1 : 0.5;
  const segments = Math.round(totalMeters / segM);
  const segW = segM * 100 * scale.mmPerCm;
  const h = 1.8;
  for (let i = 0; i < segments; i += 1) {
    p.rect(x + i * segW, y, segW, h, {
      fill: i % 2 === 0 ? INK : '#ffffff',
      color: INK,
      width: 0.2,
    });
  }
  for (let i = 0; i <= segments; i += 1) {
    p.text(`${Number((i * segM).toFixed(1))}`, x + i * segW, y - 0.8, {
      size: 2.0,
      mono: true,
      align: 'center',
      baseline: 'bottom',
      color: INK,
    });
  }
  p.text('m', x + segments * segW + 1.5, y + h / 2, { size: 2.1, bold: true, baseline: 'middle', color: INK });
  p.text(`BAR SKALA ${scale.label}`, x, y + h + 1.2, { size: 2.1, bold: true, baseline: 'top', color: MUTED });
}

export function drawTechnicalPlan(
  p: Painter,
  design: Design,
  box: Box,
  scale: ResolvedScale,
  mode: PlanMode,
  showDimensions = true,
) {
  const g = derive(design);
  const s = scale.mmPerCm;
  const apars = design.apars ?? [];
  const fenceX = design.fence.visible ? -design.fence.gap : 0;
  const x0 = fenceX - 85;
  const x1 = g.totalWidth + 145;
  const z0 = -125;
  const z1 = Math.max(g.depth + 155, design.door.wall === 'front' ? g.depth + design.door.width + 75 : 0);
  const ox = box.x + (box.w - (x1 - x0) * s) / 2 - x0 * s;
  const oy = box.y + (box.h - (z1 - z0) * s) / 2 - z0 * s;
  const X = (x: number) => ox + x * s;
  const Y = (z: number) => oy + z * s;
  const L = (cm: number) => cm * s;
  const labelSize = Math.max(2.0, Math.min(2.5, 16 * s));
  const smallSize = Math.max(1.8, Math.min(2.25, 14 * s));

  // Lantai & grid 100 cm
  const fx = X(0);
  const fy = Y(0);
  const fw = L(g.totalWidth);
  const fh = L(g.depth);
  p.rect(fx, fy, fw, fh, { fill: '#fcfcf9' });
  for (let gx = 100; gx < g.totalWidth; gx += 100) {
    p.line(X(gx), fy, X(gx), fy + fh, { color: '#dde3dc', width: 0.1 });
  }
  for (let gz = 100; gz < g.depth; gz += 100) {
    p.line(fx, Y(gz), fx + fw, Y(gz), { color: '#dde3dc', width: 0.1 });
  }

  // Area perluasan
  if (g.ext > 0) {
    p.rect(X(0), Y(0), L(g.ext), fh, { fill: '#fdf6dd' });
    hatchRect(p, X(0), Y(0), L(g.ext), fh, { spacing: 2.4, slope: -1, color: '#d9c48f', width: 0.12 });
    p.line(X(g.mainX0), Y(0), X(g.mainX0), Y(g.depth), { color: AMBER, width: 0.28, dash: [1.5, 1.0] });
    p.text(`PERLUASAN ${g.ext} cm`, X(g.ext / 2), Y(g.depth * 0.28), {
      size: smallSize,
      bold: true,
      color: AMBER,
      align: 'center',
      baseline: 'middle',
      rotate: -90,
    });
  }

  // Zona servis genset (mode genset)
  if (mode === 'genset') {
    const c = Math.max(0, design.serviceClearance ?? 100);
    design.gensets.forEach((gs) => {
      const cx0 = Math.max(0, gs.x - c);
      const cz0 = Math.max(0, gs.z - c);
      const cx1 = Math.min(g.totalWidth, gs.x + gs.w + c);
      const cz1 = Math.min(g.depth, gs.z + gs.d + c);
      p.rect(X(cx0), Y(cz0), L(cx1 - cx0), L(cz1 - cz0), {
        fill: '#e3f2f6',
        color: STEEL,
        width: 0.25,
        dash: [1.4, 0.9],
      });
    });
  }

  // Jalur akses & evakuasi (mode APAR)
  const dc = doorCenter(design, g);
  if (mode === 'apar') {
    let pts: [number, number][];
    if (design.door.wall === 'front' || design.door.wall === 'back') {
      const startZ = design.door.wall === 'front' ? 35 : g.depth - 35;
      pts = [
        [X(g.totalWidth / 2), Y(startZ)],
        [X(dc.x), Y(startZ)],
        [X(dc.x), Y(design.door.wall === 'front' ? g.depth - 2 : 2)],
      ];
    } else {
      const startX = design.door.wall === 'right' ? 35 : g.totalWidth - 35;
      pts = [
        [X(startX), Y(g.depth / 2)],
        [X(startX), Y(dc.z)],
        [X(design.door.wall === 'right' ? g.totalWidth - 2 : 2), Y(dc.z)],
      ];
    }
    p.polygon(pts, { color: GREEN, width: 1.6, opacity: 0.16, close: false, lineJoin: 'round' });
    p.polygon(pts, { color: GREEN, width: 0.4, dash: [1.8, 1.0], close: false, lineJoin: 'round' });
    const last = pts[pts.length - 1];
    const prev = pts[pts.length - 2];
    drawArrowHead(p, last[0], last[1], prev[0], prev[1], 2.6, GREEN);
    apars.forEach((ap) => {
      const targetX = design.door.wall === 'left' || design.door.wall === 'right' ? X(ap.x) : X(dc.x);
      const targetY = design.door.wall === 'left' || design.door.wall === 'right' ? Y(dc.z) : Y(ap.z);
      p.line(X(ap.x), Y(ap.z), targetX, targetY, { color: GREEN, width: 0.22, dash: [0.8, 0.7] });
    });
  }

  // Garis potongan A-A (pada denah bangunan & tata letak genset)
  if (mode !== 'apar') {
    const secZ = Math.round(g.depth / 2);
    const yA = Y(secZ);
    const ax0 = X(-45);
    const ax1 = X(g.totalWidth + 45);
    p.line(ax0, yA, ax1, yA, { color: MUTED, width: 0.25, dash: [2.4, 0.7, 0.5, 0.7] });
    [ax0, ax1].forEach((ax) => {
      p.circle(ax, yA, 2.2, { fill: '#ffffff', color: INK, width: 0.3 });
      p.text('A', ax, yA, { size: 2.3, bold: true, align: 'center', baseline: 'middle', color: INK });
    });
  }

  // Dinding (kecuali panel di atas pintu)
  const WALL_T = 10;
  g.walls
    .filter((w) => !w.id.endsWith('-top'))
    .forEach((w) => {
      const isX = w.axis === 'x';
      const rx = isX ? X(w.a0) : X(w.at - WALL_T / 2);
      const ry = isX ? Y(w.at - WALL_T / 2) : Y(w.a0);
      const rw = isX ? L(w.a1 - w.a0) : L(WALL_T);
      const rh = isX ? L(WALL_T) : L(w.a1 - w.a0);
      p.rect(rx, ry, rw, rh, { fill: w.isNew ? AMBER : INK });
    });

  // Pintu & ayunan daun pintu
  const dr = design.door;
  const doorColor = '#8a4b1f';
  const drawArc = (cxCm: number, czCm: number, rCm: number, a0: number, a1: number) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 16; i += 1) {
      const a = a0 + ((a1 - a0) * i) / 16;
      pts.push([X(cxCm + Math.cos(a) * rCm), Y(czCm + Math.sin(a) * rCm)]);
    }
    p.polygon(pts, { color: doorColor, width: 0.2, dash: [0.8, 0.5], close: false });
  };
  if (dr.wall === 'front') {
    p.rect(X(dr.offset), Y(g.depth) - L(WALL_T) / 2, L(dr.width), L(WALL_T), { fill: '#ffffff' });
    p.line(X(dr.offset), Y(g.depth), X(dr.offset), Y(g.depth + dr.width), { color: doorColor, width: 0.5 });
    drawArc(dr.offset, g.depth, dr.width, 0, Math.PI / 2);
  } else if (dr.wall === 'back') {
    p.rect(X(dr.offset), Y(0) - L(WALL_T) / 2, L(dr.width), L(WALL_T), { fill: '#ffffff' });
    p.line(X(dr.offset), Y(0), X(dr.offset), Y(-dr.width), { color: doorColor, width: 0.5 });
    drawArc(dr.offset, 0, dr.width, -Math.PI / 2, 0);
  } else if (dr.wall === 'left') {
    p.rect(X(0) - L(WALL_T) / 2, Y(dr.offset), L(WALL_T), L(dr.width), { fill: '#ffffff' });
    p.line(X(0), Y(dr.offset), X(-dr.width), Y(dr.offset), { color: doorColor, width: 0.5 });
    drawArc(0, dr.offset, dr.width, Math.PI / 2, Math.PI);
  } else {
    p.rect(X(g.totalWidth) - L(WALL_T) / 2, Y(dr.offset), L(WALL_T), L(dr.width), { fill: '#ffffff' });
    p.line(X(g.totalWidth), Y(dr.offset), X(g.totalWidth + dr.width), Y(dr.offset), { color: doorColor, width: 0.5 });
    drawArc(g.totalWidth, dr.offset, dr.width, 0, Math.PI / 2);
  }

  // Genset & pondasi
  design.gensets.forEach((gs, index) => {
    const tag = `GS-${String(index + 1).padStart(2, '0')}`;
    if (gs.foundationH > 0) {
      const px = X(gs.x - 10);
      const py = Y(gs.z - 10);
      const pw = L(gs.w + 20);
      const ph = L(gs.d + 20);
      p.rect(px, py, pw, ph, { fill: '#f1f2ee', color: MUTED, width: 0.22, dash: [1.0, 0.6] });
      hatchRect(p, px, py, pw, ph, { spacing: 2.6, slope: 1, color: '#b9c1ba', width: 0.1 });
    }
    const gx = X(gs.x);
    const gy = Y(gs.z);
    const gw = L(gs.w);
    const gh = L(gs.d);
    p.rect(gx, gy, gw, gh, {
      fill: mode === 'apar' ? '#eef0ec' : gs.color,
      opacity: mode === 'apar' ? 1 : 0.24,
      color: INK,
      width: 0.4,
    });
    p.line(gx, gy, gx + gw, gy + gh, { color: MUTED, width: 0.14 });
    p.line(gx + gw, gy, gx, gy + gh, { color: MUTED, width: 0.14 });
    p.rect(gx, gy, gw, gh, { color: INK, width: 0.4 });

    const cx = gx + gw / 2;
    const cy = gy + gh / 2;
    if (gh > gw * 1.4) {
      p.text(`${tag} · ${gs.label}`, cx, cy - 2.0, {
        size: labelSize,
        bold: true,
        color: INK,
        align: 'center',
        baseline: 'middle',
        rotate: -90,
      });
      p.text(`${gs.w} x ${gs.d} x ${gs.h} cm`, cx, cy + 2.0, {
        size: smallSize,
        mono: true,
        color: MUTED,
        align: 'center',
        baseline: 'middle',
        rotate: -90,
      });
    } else {
      p.text(`${tag} · ${gs.label}`, cx, cy - 1.4, { size: labelSize, bold: true, align: 'center', baseline: 'middle', color: INK });
      p.text(`${gs.w} x ${gs.d}`, cx, cy + 1.6, { size: smallSize, mono: true, align: 'center', baseline: 'middle', color: MUTED });
    }
  });

  // Tiang
  design.columns.forEach((c) => {
    const rx = X(c.x - c.size / 2);
    const ry = Y(c.z - c.size / 2);
    const rw = L(c.size);
    p.rect(rx, ry, rw, rw, { fill: '#ffffff' });
    hatchRect(p, rx, ry, rw, rw, { spacing: 0.75, slope: 1, color: c.isNew ? AMBER : INK, width: 0.22 });
    p.rect(rx, ry, rw, rw, { color: c.isNew ? AMBER : INK, width: 0.28 });
    const leftSide = c.x < g.totalWidth / 2;
    p.text(c.label.replace(' (Baru)', '*'), rx + (leftSide ? rw + 0.8 : -0.8), ry + rw + 1.8, {
      size: smallSize,
      bold: true,
      color: c.isNew ? AMBER : INK,
      align: leftSide ? 'left' : 'right',
      baseline: 'middle',
    });
  });

  // APAR
  apars.forEach((ap) => {
    const ax = X(ap.x);
    const ay = Y(ap.z);
    const r = mode === 'apar' ? 2.5 : 1.8;
    p.circle(ax, ay, r, { fill: RED, color: '#7f1010', width: 0.25 });
    p.polygon(
      [
        [ax, ay - r * 0.62],
        [ax + r * 0.58, ay + r * 0.45],
        [ax - r * 0.58, ay + r * 0.45],
      ],
      { color: '#ffffff', width: 0.22, close: true },
    );
    p.text('A', ax, ay + r * 0.1, { size: r * 0.85, bold: true, color: '#ffffff', align: 'center', baseline: 'middle' });

    if (mode === 'apar') {
      const right = ap.x < g.totalWidth / 2;
      const bw = 25;
      const bh = 7.2;
      const bx = right ? ax + r + 0.8 : ax - r - 0.8 - bw;
      const by = ay - bh / 2;
      p.rect(bx, by, bw, bh, { fill: '#ffffff', color: RED, width: 0.2, rx: 0.5 });
      p.text(`${ap.label} · ${ap.media === 'CO2' ? 'CO2' : 'ABC'} ${ap.capacityKg}kg`, bx + 1.0, by + 2.0, {
        size: 1.95,
        bold: true,
        color: RED,
        baseline: 'middle',
        maxWidth: bw - 1.8,
      });
      p.text(`t.${ap.mountHeight}cm · ${aparDoorDistance(design, ap, g)}cm ke pintu`, bx + 1.0, by + 5.1, {
        size: 1.8,
        color: INK,
        baseline: 'middle',
        maxWidth: bw - 1.8,
      });
    } else {
      const right = ap.x < g.totalWidth / 2;
      p.text(ap.label, ax + (right ? r + 0.8 : -r - 0.8), ay, {
        size: 1.9,
        bold: true,
        color: RED,
        align: right ? 'left' : 'right',
        baseline: 'middle',
      });
    }
  });

  // Pagar
  if (design.fence.visible) {
    const px = X(fenceX);
    p.line(px - 0.5, Y(0), px - 0.5, Y(g.depth), { color: MUTED, width: 0.22 });
    p.line(px + 0.5, Y(0), px + 0.5, Y(g.depth), { color: MUTED, width: 0.22 });
    for (let z = 0; z <= g.depth; z += 25) {
      p.line(px - 0.8, Y(z), px + 0.8, Y(z + 12), { color: MUTED, width: 0.16 });
    }
    p.text('PAGAR', px - 1.8, Y(g.depth / 2), {
      size: smallSize,
      bold: true,
      color: MUTED,
      align: 'center',
      baseline: 'middle',
      rotate: -90,
    });
  }

  // Label jalur evakuasi di atas semua objek, sejajar koridor tengah
  if (mode === 'apar') {
    if (dr.wall === 'front' || dr.wall === 'back') {
      p.text('JALUR AKSES / EVAKUASI', X(dc.x) + 2.2, Y(g.depth * 0.42), {
        size: 1.9,
        bold: true,
        color: GREEN,
        align: 'center',
        baseline: 'middle',
        rotate: -90,
      });
    } else {
      p.text('JALUR AKSES / EVAKUASI', X(g.totalWidth / 2), Y(dc.z) - 1.8, {
        size: 1.9,
        bold: true,
        color: GREEN,
        align: 'center',
        baseline: 'bottom',
      });
    }
  }

  // Label pintu di sisi luar ayunan daun pintu
  const doorText = mode === 'apar' ? 'PINTU KELUAR' : `PINTU ${dr.width}x${dr.height}`;
  const doorTextColor = mode === 'apar' ? GREEN : doorColor;
  if (dr.wall === 'front') {
    p.text(doorText, X(dr.offset + dr.width * 0.5), Y(g.depth + dr.width) + 1.2, {
      size: 1.85, bold: true, color: doorTextColor, align: 'center', baseline: 'top',
    });
  } else if (dr.wall === 'back') {
    p.text(doorText, X(dr.offset + dr.width) + 2.5, Y(-dr.width * 0.62), {
      size: 1.95, bold: true, color: doorTextColor, align: 'left', baseline: 'middle',
    });
  }

  // Dimensi
  if (showDimensions) {
    const dimSize = Math.max(1.95, Math.min(2.3, 15 * s));
    drawDimension(p, X(0), Y(0), X(g.totalWidth), Y(0), -10.5, `${g.totalWidth}`, { size: dimSize, color: INK });
    if (g.ext > 0) {
      drawDimension(p, X(0), Y(0), X(g.ext), Y(0), -5.2, `${g.ext}`, { size: dimSize, color: AMBER });
      drawDimension(p, X(g.ext), Y(0), X(g.totalWidth), Y(0), -5.2, `${design.width}`, { size: dimSize, color: INK });
    }
    drawDimension(p, X(g.totalWidth), Y(0), X(g.totalWidth), Y(g.depth), -10.5, `${g.depth}`, { size: dimSize, color: INK });

    if (design.fence.visible && design.fence.gap >= 15) {
      drawDimension(p, X(fenceX), Y(g.depth), X(0), Y(g.depth), 5.5, `${design.fence.gap}`, { size: dimSize, color: MUTED });
    }

    if (dr.wall === 'front') {
      const yDoor = Y(g.depth);
      const doorDimOff = mode === 'genset' ? 10.2 : 8.0;
      if (dr.offset > 10) drawDimension(p, X(0), yDoor, X(dr.offset), yDoor, doorDimOff, `${dr.offset}`, { size: dimSize, color: doorColor });
      drawDimension(p, X(dr.offset), yDoor, X(dr.offset + dr.width), yDoor, doorDimOff, `${dr.width}`, { size: dimSize, color: doorColor });
      const rem = g.totalWidth - dr.offset - dr.width;
      if (rem > 10) drawDimension(p, X(dr.offset + dr.width), yDoor, X(g.totalWidth), yDoor, doorDimOff, `${rem}`, { size: dimSize, color: doorColor });
    }

    if (mode === 'floorplan') {
      const backCols = [...design.columns].filter((c) => c.z < 100).sort((a, b) => a.x - b.x);
      backCols.slice(1).forEach((c, i) => {
        drawDimension(p, X(backCols[i].x), Y(0), X(c.x), Y(0), g.ext > 0 ? -15.2 : -5.2, `${Math.round(c.x - backCols[i].x)}`, {
          size: 1.85,
          color: MUTED,
        });
      });
      const rightCols = [...design.columns].filter((c) => c.x > g.totalWidth - 100).sort((a, b) => a.z - b.z);
      rightCols.slice(1).forEach((c, i) => {
        drawDimension(p, X(g.totalWidth), Y(rightCols[i].z), X(g.totalWidth), Y(c.z), -5.4, `${Math.round(c.z - rightCols[i].z)}`, {
          size: 1.85,
          color: MUTED,
        });
      });
    }

    if (mode === 'genset') {
      design.gensets.forEach((gs) => {
        const cl = gensetClearances(design, gs, g);
        const midX = X(gs.x + gs.w / 2);
        if (gs.z > 5) drawDimension(p, midX, Y(0), midX, Y(gs.z), 0, `${cl.back}`, { size: 1.85, color: STEEL, dashed: true });
        if (g.depth - gs.z - gs.d > 5)
          drawDimension(p, midX, Y(gs.z + gs.d), midX, Y(g.depth), 0, `${cl.front}`, { size: 1.85, color: STEEL, dashed: true });
      });
      // Rantai dimensi horizontal di luar dinding depan (standar CAD: tidak bersilangan dengan objek interior)
      const sorted = [...design.gensets].sort((a, b) => a.x - b.x);
      const zChain = Y(g.depth);
      let cursor = 0;
      sorted.forEach((gs) => {
        if (gs.x - cursor > 5) {
          drawDimension(p, X(cursor), zChain, X(gs.x), zChain, dr.wall === 'front' ? 4.6 : 0, `${Math.round(gs.x - cursor)}`, { size: 1.8, color: STEEL });
        }
        drawDimension(p, X(gs.x), zChain, X(gs.x + gs.w), zChain, dr.wall === 'front' ? 4.6 : 0, `${gs.w}`, { size: 1.8, color: MUTED });
        cursor = gs.x + gs.w;
      });
      if (g.totalWidth - cursor > 5) {
        drawDimension(p, X(cursor), zChain, X(g.totalWidth), zChain, dr.wall === 'front' ? 4.6 : 0, `${Math.round(g.totalWidth - cursor)}`, { size: 1.8, color: STEEL });
      }
    }
  }

  // Arah sisi
  p.text('SISI BELAKANG', X(g.totalWidth / 2), Y(0) - 12.8, { size: 1.9, bold: true, align: 'center', baseline: 'bottom', color: MUTED });
  const frontLabelY = Math.max(
    Y(g.depth) + (mode === 'genset' && dr.wall === 'front' ? 14.5 : 11.5),
    dr.wall === 'front' ? Y(g.depth + dr.width) + 3.0 : 0,
  );
  p.text('SISI DEPAN', X(g.totalWidth / 2), frontLabelY, { size: 1.9, bold: true, align: 'center', baseline: 'top', color: MUTED });
}
