import { derive, type Derived } from './geometry';
import type { AparDef, ColumnDef, Design, GensetDef } from '../types';

export type CheckLevel = 'error' | 'warn' | 'ok';
export type CheckCategory = 'Bangunan' | 'Genset' | 'APAR' | 'Akses';

export interface CheckItem {
  code: string;
  category: CheckCategory;
  level: CheckLevel;
  text: string;
  elementId?: string;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export const columnRect = (c: ColumnDef): Rect => ({
  x0: c.x - c.size / 2,
  z0: c.z - c.size / 2,
  x1: c.x + c.size / 2,
  z1: c.z + c.size / 2,
});

export const gensetRect = (gs: GensetDef, pad = 0): Rect => ({
  x0: gs.x - pad,
  z0: gs.z - pad,
  x1: gs.x + gs.w + pad,
  z1: gs.z + gs.d + pad,
});

export function overlapArea(a: Rect, b: Rect): { x: number; z: number } {
  return {
    x: Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0),
    z: Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0),
  };
}

/** Jarak minimum (cm) dari titik ke persegi; 0 bila titik berada di dalam persegi. */
export function pointRectDistance(x: number, z: number, r: Rect): number {
  const dx = Math.max(r.x0 - x, 0, x - r.x1);
  const dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.hypot(dx, dz);
}

export function doorCenter(d: Design, g = derive(d)): { x: number; z: number } {
  const mid = d.door.offset + d.door.width / 2;
  switch (d.door.wall) {
    case 'front':
      return { x: mid, z: g.depth };
    case 'back':
      return { x: mid, z: 0 };
    case 'left':
      return { x: 0, z: mid };
    default:
      return { x: g.totalWidth, z: mid };
  }
}

export function doorOpeningRect(d: Design, g = derive(d)): Rect {
  const s = d.door.offset;
  const e = d.door.offset + d.door.width;
  switch (d.door.wall) {
    case 'front':
      return { x0: s, z0: g.depth - 10, x1: e, z1: g.depth + 10 };
    case 'back':
      return { x0: s, z0: -10, x1: e, z1: 10 };
    case 'left':
      return { x0: -10, z0: s, x1: 10, z1: e };
    default:
      return { x0: g.totalWidth - 10, z0: s, x1: g.totalWidth + 10, z1: e };
  }
}

/** Tinggi bersih atap tepat di atas koordinat X (cm). */
export function roofHeightAt(_d: Design, g: Derived, x: number): number | null {
  if (g.canopy && x < g.mainX0) return g.canopy.y;
  if (x >= g.mainX0 && x <= g.mainX1) {
    const mid = (g.mainX0 + g.mainX1) / 2;
    return g.ridgeH - Math.abs(x - mid) * Math.tan(g.pitch);
  }
  return null;
}

/** Jarak bebas efektif 4 sisi genset, memperhitungkan dinding, genset lain, dan tiang. */
export function gensetClearances(d: Design, gs: GensetDef, g = derive(d)) {
  const others = d.gensets.filter((o) => o.id !== gs.id);
  let left = gs.x;
  let right = g.totalWidth - (gs.x + gs.w);
  let back = gs.z;
  let front = g.depth - (gs.z + gs.d);

  const r = gensetRect(gs);
  others.forEach((o) => {
    const or = gensetRect(o);
    const zOverlap = Math.min(r.z1, or.z1) - Math.max(r.z0, or.z0);
    const xOverlap = Math.min(r.x1, or.x1) - Math.max(r.x0, or.x0);
    if (zOverlap > 0) {
      if (or.x1 <= r.x0) left = Math.min(left, r.x0 - or.x1);
      if (or.x0 >= r.x1) right = Math.min(right, or.x0 - r.x1);
    }
    if (xOverlap > 0) {
      if (or.z1 <= r.z0) back = Math.min(back, r.z0 - or.z1);
      if (or.z0 >= r.z1) front = Math.min(front, or.z0 - r.z1);
    }
  });

  d.columns.forEach((c) => {
    const cr = columnRect(c);
    const zOverlap = Math.min(r.z1, cr.z1) - Math.max(r.z0, cr.z0);
    const xOverlap = Math.min(r.x1, cr.x1) - Math.max(r.x0, cr.x0);
    if (zOverlap > 0) {
      if (cr.x1 <= r.x0) left = Math.min(left, r.x0 - cr.x1);
      if (cr.x0 >= r.x1) right = Math.min(right, cr.x0 - r.x1);
    }
    if (xOverlap > 0) {
      if (cr.z1 <= r.z0) back = Math.min(back, r.z0 - cr.z1);
      if (cr.z0 >= r.z1) front = Math.min(front, cr.z0 - r.z1);
    }
  });

  return {
    left: Math.round(left),
    right: Math.round(right),
    back: Math.round(back),
    front: Math.round(front),
    min: Math.round(Math.min(left, right, back, front)),
  };
}

export function aparDoorDistance(d: Design, apar: AparDef, g = derive(d)): number {
  const dc = doorCenter(d, g);
  return Math.round(Math.hypot(apar.x - dc.x, apar.z - dc.z));
}

/**
 * Pemeriksaan otomatis desain bangunan, tata letak genset, ruang servis, dan APAR.
 * Nilai ambang merupakan acuan konsep yang dapat disesuaikan; keputusan akhir tetap
 * mengikuti manual pabrikan genset, kajian K3/HSE, serta verifikasi lapangan.
 */
export function checkDesign(d: Design): CheckItem[] {
  const g = derive(d);
  const items: CheckItem[] = [];
  const apars = d.apars ?? [];
  const target = Math.max(0, d.serviceClearance ?? 100);

  // ---------------- bangunan & pintu ----------------
  const wallLen = d.door.wall === 'front' || d.door.wall === 'back' ? g.totalWidth : g.depth;
  const doorEnd = d.door.offset + d.door.width;
  if (d.door.offset < 0 || doorEnd > wallLen + 0.5) {
    items.push({
      code: 'AK-01',
      category: 'Akses',
      level: 'error',
      text: `Pintu melewati batas dinding: posisi ${Math.round(d.door.offset)}–${Math.round(doorEnd)} cm pada dinding ${wallLen} cm.`,
    });
  }
  const doorWallH =
    d.door.wall === 'left'
      ? (g.canopy?.wallH ?? g.wallH)
      : g.canopy && d.door.offset < g.ext
        ? Math.min(g.canopy.wallH, g.wallH)
        : g.wallH;
  if (d.door.height > doorWallH - 10) {
    items.push({
      code: 'AK-02',
      category: 'Akses',
      level: 'warn',
      text: `Tinggi pintu ${d.door.height} cm terlalu dekat ke balok atas (dinding ${Math.round(doorWallH)} cm). Sisakan minimal 10–20 cm untuk kusen.`,
    });
  }
  // Bukaan pintu terhalang genset di sisi dalam maupun ayunan di sisi luar
  d.gensets.forEach((gs, idx) => {
    const gr = gensetRect(gs, gs.foundationH > 0 ? 10 : 0);
    // Cek apakah persegi genset memotong koridor 60 cm tepat di depan bukaan pintu
    const corridor: Rect =
      d.door.wall === 'front'
        ? { x0: d.door.offset, z0: g.depth - 60, x1: doorEnd, z1: g.depth }
        : d.door.wall === 'back'
          ? { x0: d.door.offset, z0: 0, x1: doorEnd, z1: 60 }
          : d.door.wall === 'left'
            ? { x0: 0, z0: d.door.offset, x1: 60, z1: doorEnd }
            : { x0: g.totalWidth - 60, z0: d.door.offset, x1: g.totalWidth, z1: doorEnd };
    const ov = overlapArea(gr, corridor);
    if (ov.x > 0 && ov.z > 0) {
      items.push({
        code: 'AK-03',
        category: 'Akses',
        level: 'error',
        elementId: gs.id,
        text: `Genset ${idx + 1} (${gs.label}) menghalangi area 60 cm di depan bukaan pintu.`,
      });
    }
  });

  // ---------------- atap perluasan ----------------
  if (g.canopy) {
    if (g.canopy.capped) {
      items.push({
        code: 'BG-01',
        category: 'Bangunan',
        level: 'warn',
        text: `Tinggi dinding perluasan dibatasi otomatis ke ${Math.round(g.canopy.y)} cm (input ${d.extension.wallHeight} cm) agar atap datar tidak menembus tritisan atap pelana.`,
      });
    } else {
      items.push({
        code: 'BG-01',
        category: 'Bangunan',
        level: 'ok',
        text: `Atap perluasan datar di ${Math.round(g.canopy.y)} cm, masih ${Math.round(g.eaveH - g.canopy.y)} cm di bawah tritisan atap pelana.`,
      });
    }
  }

  // ---------------- tiang ----------------
  d.columns.forEach((c) => {
    if (
      c.x - c.size / 2 < -0.5 ||
      c.x + c.size / 2 > g.totalWidth + 0.5 ||
      c.z - c.size / 2 < -0.5 ||
      c.z + c.size / 2 > g.depth + 0.5
    ) {
      items.push({
        code: 'BG-02',
        category: 'Bangunan',
        level: 'error',
        elementId: c.id,
        text: `Tiang ${c.label} berada di luar batas denah (${Math.round(c.x)}, ${Math.round(c.z)}).`,
      });
    }
    d.gensets.forEach((gs) => {
      const ov = overlapArea(columnRect(c), gensetRect(gs));
      if (ov.x > 0 && ov.z > 0) {
        items.push({
          code: 'GS-01',
          category: 'Genset',
          level: 'error',
          elementId: c.id,
          text: `Tiang ${c.label} bertumpuk dengan ${gs.label} sepanjang ${Math.round(ov.x)} × ${Math.round(ov.z)} cm.`,
        });
      }
    });
  });

  // ---------------- genset ----------------
  d.gensets.forEach((gs, idx) => {
    const tag = `GS-${String(idx + 1).padStart(2, '0')}`;
    if (gs.x < -0.5 || gs.x + gs.w > g.totalWidth + 0.5 || gs.z < -0.5 || gs.z + gs.d > g.depth + 0.5) {
      items.push({
        code: 'GS-02',
        category: 'Genset',
        level: 'error',
        elementId: gs.id,
        text: `${gs.label} (${tag}) keluar dari batas bangunan.`,
      });
    }

    const top = gs.foundationH + gs.h;
    const sampleX = [gs.x, gs.x + gs.w / 2, gs.x + gs.w];
    const roofHeights = sampleX
      .map((x) => roofHeightAt(d, g, Math.min(g.totalWidth, Math.max(0, x))))
      .filter((h): h is number => h !== null);
    if (roofHeights.length) {
      const lowestRoof = Math.min(...roofHeights);
      const clearance = lowestRoof - top;
      if (clearance < 0) {
        items.push({
          code: 'GS-03',
          category: 'Genset',
          level: 'error',
          elementId: gs.id,
          text: `${gs.label} menembus atap: tinggi total ${top} cm melebihi titik atap terendah ${Math.round(lowestRoof)} cm.`,
        });
      } else if (clearance < 15) {
        items.push({
          code: 'GS-03',
          category: 'Genset',
          level: 'warn',
          elementId: gs.id,
          text: `${gs.label}: ruang bebas vertikal hanya ${Math.round(clearance)} cm ke atap terendah (${Math.round(lowestRoof)} cm). Cek kebutuhan cerobong & pemasangan.`,
        });
      }
    }

    const cl = gensetClearances(d, gs, g);
    const tightSides = [
      { name: 'kiri', v: cl.left },
      { name: 'kanan', v: cl.right },
      { name: 'belakang', v: cl.back },
      { name: 'depan', v: cl.front },
    ].filter((s) => s.v < target);
    if (tightSides.length) {
      items.push({
        code: 'GS-04',
        category: 'Genset',
        level: cl.min < 50 ? 'error' : 'warn',
        elementId: gs.id,
        text: `${gs.label}: ruang bebas ${tightSides.map((s) => `${s.name} ${s.v} cm`).join(', ')} di bawah target servis ${target} cm.`,
      });
    }
  });

  for (let i = 0; i < d.gensets.length; i += 1) {
    for (let j = i + 1; j < d.gensets.length; j += 1) {
      const a = d.gensets[i];
      const b = d.gensets[j];
      const ov = overlapArea(gensetRect(a), gensetRect(b));
      if (ov.x > 1 && ov.z > 1) {
        items.push({
          code: 'GS-05',
          category: 'Genset',
          level: 'error',
          elementId: b.id,
          text: `${a.label} dan ${b.label} saling bertumpuk (${Math.round(ov.x)} × ${Math.round(ov.z)} cm).`,
        });
      }
    }
  }

  // ---------------- APAR ----------------
  if (apars.length === 0) {
    items.push({
      code: 'AP-00',
      category: 'APAR',
      level: 'warn',
      text: 'Belum ada titik APAR pada denah. Tambahkan minimal satu APAR dekat akses keluar.',
    });
  }

  const seenLabels = new Set<string>();
  const opening = doorOpeningRect(d, g);
  apars.forEach((apar) => {
    if (apar.x < 0 || apar.x > g.totalWidth || apar.z < 0 || apar.z > g.depth) {
      items.push({
        code: 'AP-01',
        category: 'APAR',
        level: 'error',
        elementId: apar.id,
        text: `${apar.label} berada di luar batas bangunan.`,
      });
    }
    const labelKey = apar.label.trim().toLowerCase();
    if (seenLabels.has(labelKey)) {
      items.push({
        code: 'AP-02',
        category: 'APAR',
        level: 'warn',
        elementId: apar.id,
        text: `Label "${apar.label}" dipakai lebih dari satu kali; gunakan kode unik untuk jadwal APAR.`,
      });
    }
    seenLabels.add(labelKey);

    d.gensets.forEach((gs) => {
      const pad = gs.foundationH > 0 ? 10 : 0;
      const dist = pointRectDistance(apar.x, apar.z, gensetRect(gs, pad));
      if (dist <= 0) {
        items.push({
          code: 'AP-03',
          category: 'APAR',
          level: 'error',
          elementId: apar.id,
          text: `${apar.label} bertumpuk dengan bodi/pondasi ${gs.label}.`,
        });
      } else if (dist < 50) {
        items.push({
          code: 'AP-04',
          category: 'APAR',
          level: 'warn',
          elementId: apar.id,
          text: `${apar.label} hanya ${Math.round(dist)} cm dari ${gs.label}; hindari paparan panas langsung agar aman dijangkau saat darurat.`,
        });
      }
    });

    d.columns.forEach((c) => {
      if (pointRectDistance(apar.x, apar.z, columnRect(c)) < 18) {
        items.push({
          code: 'AP-05',
          category: 'APAR',
          level: 'warn',
          elementId: apar.id,
          text: `${apar.label} terlalu berimpit dengan tiang ${c.label}; pastikan tabung & signage terlihat jelas.`,
        });
      }
    });

    if (pointRectDistance(apar.x, apar.z, opening) < 45) {
      items.push({
        code: 'AP-06',
        category: 'APAR',
        level: 'warn',
        elementId: apar.id,
        text: `${apar.label} terlalu dekat dengan daun/kusen pintu (<45 cm); geser agar tidak mengganggu bukaan.`,
      });
    }

    if (apar.mountHeight < 90 || apar.mountHeight > 125) {
      items.push({
        code: 'AP-07',
        category: 'APAR',
        level: 'warn',
        elementId: apar.id,
        text: `Tinggi pegangan ${apar.label} ${apar.mountHeight} cm di luar acuan ergonomis 90–125 cm dari lantai.`,
      });
    }

    const travel = aparDoorDistance(d, apar, g);
    if (travel > 600) {
      items.push({
        code: 'AP-08',
        category: 'APAR',
        level: 'warn',
        elementId: apar.id,
        text: `${apar.label} berjarak ${travel} cm dari pusat pintu; pastikan mudah dijangkau tanpa melewati sumber panas.`,
      });
    }
  });

  const hasIssues = items.some((i) => i.level !== 'ok');
  items.push({
    code: 'OK-01',
    category: 'Bangunan',
    level: hasIssues ? 'ok' : 'ok',
    text: hasIssues
      ? `${items.filter((i) => i.level === 'error').length} error dan ${items.filter((i) => i.level === 'warn').length} perhatian perlu ditinjau sebelum dokumen disetujui.`
      : 'Seluruh batas bangunan, ruang servis genset, dan posisi APAR memenuhi parameter konsep saat ini.',
  });

  return items;
}

export function summarizeChecks(items: CheckItem[]) {
  return {
    errors: items.filter((i) => i.level === 'error').length,
    warns: items.filter((i) => i.level === 'warn').length,
    issues: items.filter((i) => i.level !== 'ok'),
  };
}
