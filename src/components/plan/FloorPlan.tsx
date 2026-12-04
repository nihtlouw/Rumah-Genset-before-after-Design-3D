import { useId, useRef, useState } from 'react';
import type { Design, PlanLayer } from '../../types';
import { derive, clamp, snap } from '../../lib/geometry';
import { aparDoorDistance, doorCenter, gensetClearances } from '../../lib/checks';
import { Dim, HatchDefs } from './Dim';

interface Props {
  design: Design;
  onChange?: (d: Design) => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  showDetailDims?: boolean;
  compact?: boolean;
  printView?: boolean;
  /** Fokus tampilan: semua elemen, ruang servis genset, atau APAR & jalur akses */
  layer?: Exclude<PlanLayer, 'elevations'>;
}

type DragState =
  | { kind: 'column'; id: string; dx: number; dz: number }
  | { kind: 'genset'; id: string; dx: number; dz: number }
  | { kind: 'apar'; id: string; dx: number; dz: number }
  | null;

export function FloorPlan({
  design,
  onChange,
  selectedId,
  onSelect,
  showDetailDims = true,
  compact = false,
  printView = false,
  layer = 'all',
}: Props) {
  const g = derive(design);
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const pat = (name: string) => `url(#${uid}${name})`;
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<DragState>(null);
  const editable = !!onChange;
  const apars = design.apars ?? [];
  const isGensetLayer = layer === 'genset';
  const isAparLayer = layer === 'apar';

  const fenceX = design.fence.visible ? -design.fence.gap : 0;
  const doorReach = design.door.width + 35;
  const padL = Math.max(260, -fenceX + 200, design.door.wall === 'left' ? doorReach : 0);
  const padR = Math.max(230, design.door.wall === 'right' ? doorReach : 0);
  const padT = Math.max(190, design.door.wall === 'back' ? doorReach : 0);
  const padB = Math.max(compact ? 190 : 260, design.door.wall === 'front' ? doorReach : 0);
  const vb = {
    x: -padL,
    y: -padT,
    w: g.totalWidth + padL + padR,
    h: g.depth + padT + padB,
  };

  const WALL_T = 8;
  const fs = 18;

  const toSvg = (e: React.PointerEvent) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const loc = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: loc.x, z: loc.y };
  };

  const startDrag = (e: React.PointerEvent, kind: 'column' | 'genset' | 'apar', id: string) => {
    if (!editable) {
      e.stopPropagation();
      onSelect?.(id);
      return;
    }
    e.stopPropagation();
    const p = toSvg(e);
    if (kind === 'column') {
      const c = design.columns.find((item) => item.id === id)!;
      setDrag({ kind, id, dx: p.x - c.x, dz: p.z - c.z });
    } else if (kind === 'genset') {
      const gs = design.gensets.find((item) => item.id === id)!;
      setDrag({ kind, id, dx: p.x - gs.x, dz: p.z - gs.z });
    } else {
      const ap = apars.find((item) => item.id === id)!;
      setDrag({ kind, id, dx: p.x - ap.x, dz: p.z - ap.z });
    }
    onSelect?.(id);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    svgRef.current?.setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag || !onChange) return;
    const p = toSvg(e);
    if (drag.kind === 'column') {
      onChange({
        ...design,
        columns: design.columns.map((c) =>
          c.id === drag.id
            ? {
                ...c,
                x: clamp(snap(p.x - drag.dx), c.size / 2, g.totalWidth - c.size / 2),
                z: clamp(snap(p.z - drag.dz), c.size / 2, g.depth - c.size / 2),
              }
            : c,
        ),
      });
    } else if (drag.kind === 'genset') {
      onChange({
        ...design,
        gensets: design.gensets.map((gs) =>
          gs.id === drag.id
            ? {
                ...gs,
                x: clamp(snap(p.x - drag.dx), 0, g.totalWidth - gs.w),
                z: clamp(snap(p.z - drag.dz), 0, g.depth - gs.d),
              }
            : gs,
        ),
      });
    } else {
      onChange({
        ...design,
        apars: apars.map((ap) =>
          ap.id === drag.id
            ? {
                ...ap,
                x: clamp(snap(p.x - drag.dx), 10, g.totalWidth - 10),
                z: clamp(snap(p.z - drag.dz), 10, g.depth - 10),
              }
            : ap,
        ),
      });
    }
  };

  const endDrag = () => setDrag(null);

  const door = design.door;
  const doorRect = (() => {
    const t = WALL_T;
    switch (door.wall) {
      case 'front':
        return { x: door.offset, y: g.depth - t / 2, w: door.width, h: t, dir: 'front' as const };
      case 'back':
        return { x: door.offset, y: -t / 2, w: door.width, h: t, dir: 'back' as const };
      case 'left':
        return { x: -t / 2, y: door.offset, w: t, h: door.width, dir: 'left' as const };
      default:
        return { x: g.totalWidth - t / 2, y: door.offset, w: t, h: door.width, dir: 'right' as const };
    }
  })();

  const backCols = [...design.columns].filter((c) => c.z < 100).sort((a, b) => a.x - b.x);
  const frontCols = [...design.columns].filter((c) => c.z > g.depth - 100).sort((a, b) => a.x - b.x);
  const leftCols = [...design.columns].filter((c) => c.x < 100).sort((a, b) => a.z - b.z);
  const rightCols = [...design.columns].filter((c) => c.x > g.totalWidth - 100).sort((a, b) => a.z - b.z);

  const isAfter = design.extension.enabled;
  const dc = doorCenter(design, g);

  // Jalur evakuasi sederhana dari zona kerja tengah menuju pintu (ortogonal).
  const evacPath = (() => {
    if (door.wall === 'front' || door.wall === 'back') {
      const startZ = door.wall === 'front' ? 35 : g.depth - 35;
      const endZ = door.wall === 'front' ? g.depth - 4 : 4;
      return `${g.totalWidth / 2},${startZ} ${dc.x},${startZ} ${dc.x},${endZ}`;
    }
    const startX = door.wall === 'right' ? 35 : g.totalWidth - 35;
    const endX = door.wall === 'right' ? g.totalWidth - 4 : 4;
    return `${startX},${g.depth / 2} ${startX},${dc.z} ${endX},${dc.z}`;
  })();

  return (
    <svg
      ref={svgRef}
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      className={cnJoin('h-auto w-full select-none', editable ? 'touch-none' : '')}
      style={{ aspectRatio: `${vb.w} / ${vb.h}` }}
      onPointerMove={onMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerDown={() => onSelect?.(null)}
    >
      <HatchDefs idPrefix={uid} />
      <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={printView ? '#fff' : '#ecece2'} />
      {!printView && <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill={pat('grid50')} />}

      <rect x={vb.x} y={vb.y} width={Math.max(0, padL + fenceX)} height={vb.h} fill={printView ? '#fff' : '#e8eddd'} opacity={0.6} />
      <text x={vb.x + 20} y={g.depth / 2} fontSize={fs} fill="#4f7444" transform={`rotate(-90 ${vb.x + 20} ${g.depth / 2})`} textAnchor="middle" fontWeight={600}>
        TAMAN / AREA LUAR
      </text>

      {/* lantai */}
      <rect x={0} y={0} width={g.totalWidth} height={g.depth} fill="#f6f6ee" stroke="none" />

      {/* perluasan */}
      {isAfter && (
        <g>
          <rect x={0} y={0} width={g.ext} height={g.depth} fill="#e7e6c6" opacity={0.75} />
          <rect x={0} y={0} width={g.ext} height={g.depth} fill={pat('hatchLight')} opacity={0.45} />
          <text
            x={g.ext / 2 - 8}
            y={g.depth / 2}
            fontSize={fs - 2}
            fill="#8a6a1f"
            textAnchor="middle"
            fontWeight={700}
            transform={`rotate(-90 ${g.ext / 2 - 8} ${g.depth / 2})`}
          >
            AREA PERLUASAN {g.ext} cm
          </text>
          <line x1={g.mainX0} y1={0} x2={g.mainX0} y2={g.depth} stroke="#a8612b" strokeWidth={2} strokeDasharray="12 8" />
          <text x={g.mainX0 - 6} y={g.depth - 20} fontSize={fs - 5} fill="#a8612b" transform={`rotate(-90 ${g.mainX0 - 6} ${g.depth - 20})`} textAnchor="start">
            dinding kiri lama (dibongkar)
          </text>
        </g>
      )}

      {/* zona ruang servis genset */}
      {isGensetLayer &&
        design.gensets.map((gs) => {
          const c = Math.max(0, design.serviceClearance ?? 100);
          const x0 = Math.max(0, gs.x - c);
          const y0 = Math.max(0, gs.z - c);
          const x1 = Math.min(g.totalWidth, gs.x + gs.w + c);
          const y1 = Math.min(g.depth, gs.z + gs.d + c);
          return (
            <g key={`${gs.id}-clearance`} pointerEvents="none">
              <rect
                x={x0}
                y={y0}
                width={Math.max(0, x1 - x0)}
                height={Math.max(0, y1 - y0)}
                fill="#7ec8d8"
                fillOpacity={0.12}
                stroke="#2f6f80"
                strokeWidth={2}
                strokeDasharray="10 6"
              />
              <text x={(x0 + x1) / 2} y={Math.max(28, y0 + 22)} fontSize={fs - 5} fill="#2f6f80" textAnchor="middle" fontWeight={700}>
                ZONA SERVIS ≥ {c} cm
              </text>
            </g>
          );
        })}

      {/* jalur akses / evakuasi */}
      {isAparLayer && (
        <g pointerEvents="none">
          <polyline
            points={evacPath}
            fill="none"
            stroke="#2d7a3e"
            strokeWidth={6}
            strokeOpacity={0.22}
            strokeLinejoin="round"
          />
          <polyline
            points={evacPath}
            fill="none"
            stroke="#2d7a3e"
            strokeWidth={2.5}
            strokeDasharray="12 7"
            markerEnd={pat('arrowGreen')}
          />
          <text
            x={dc.x - 12}
            y={door.wall === 'back' ? g.depth * 0.3 : g.depth * 0.7}
            fontSize={fs - 4}
            fill="#2d7a3e"
            fontWeight={700}
            textAnchor="end"
          >
            JALUR EVAKUASI
          </text>
          {apars.map((ap) => (
            <line
              key={`${ap.id}-route`}
              x1={ap.x}
              y1={ap.z}
              x2={door.wall === 'left' || door.wall === 'right' ? ap.x : dc.x}
              y2={door.wall === 'left' || door.wall === 'right' ? dc.z : ap.z}
              stroke="#2d7a3e"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              opacity={0.8}
            />
          ))}
        </g>
      )}

      {/* dinding */}
      {g.walls.map((w) => {
        const isX = w.axis === 'x';
        const x = isX ? w.a0 : w.at - WALL_T / 2;
        const y = isX ? w.at - WALL_T / 2 : w.a0;
        const wd = isX ? w.a1 - w.a0 : WALL_T;
        const ht = isX ? WALL_T : w.a1 - w.a0;
        return (
          <rect
            key={w.id}
            x={x}
            y={y}
            width={wd}
            height={ht}
            fill={w.isNew ? '#a8612b' : '#26312b'}
            opacity={w.isNew ? 0.85 : 1}
          />
        );
      })}

      {/* pintu */}
      <g
        className={onSelect ? 'cursor-pointer' : ''}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect?.('door');
        }}
      >
        <rect x={doorRect.x} y={doorRect.y} width={doorRect.w} height={doorRect.h} fill="#fff" />
        {selectedId === 'door' && (
          <rect
            x={doorRect.x - 8}
            y={doorRect.y - 8}
            width={doorRect.w + 16}
            height={doorRect.h + 16}
            fill="none"
            stroke="#2f6f80"
            strokeWidth={4}
          />
        )}
        {doorRect.dir === 'front' && (
          <>
            <path d={`M ${door.offset} ${g.depth} A ${door.width} ${door.width} 0 0 1 ${door.offset + door.width} ${g.depth + door.width}`} fill="none" stroke="#8a4b1f" strokeWidth={1.5} strokeDasharray="5 3" />
            <line x1={door.offset} y1={g.depth} x2={door.offset} y2={g.depth + door.width} stroke="#8a4b1f" strokeWidth={4} />
            <text x={door.offset + door.width / 2} y={g.depth + 28} fontSize={fs - 3} fill={isAparLayer ? '#2d7a3e' : '#8a4b1f'} textAnchor="middle" fontWeight={700}>
              {isAparLayer ? 'PINTU KELUAR' : 'PINTU'}
            </text>
          </>
        )}
        {doorRect.dir === 'back' && (
          <>
            <path d={`M ${door.offset} 0 A ${door.width} ${door.width} 0 0 0 ${door.offset + door.width} ${-door.width}`} fill="none" stroke="#8a4b1f" strokeWidth={1.5} strokeDasharray="5 3" />
            <line x1={door.offset} y1={0} x2={door.offset} y2={-door.width} stroke="#8a4b1f" strokeWidth={4} />
            <text x={door.offset + door.width / 2} y={-16} fontSize={fs - 3} fill={isAparLayer ? '#2d7a3e' : '#8a4b1f'} textAnchor="middle" fontWeight={700}>
              {isAparLayer ? 'PINTU KELUAR' : 'PINTU'}
            </text>
          </>
        )}
        {doorRect.dir === 'left' && (
          <>
            <path d={`M 0 ${door.offset} A ${door.width} ${door.width} 0 0 0 ${-door.width} ${door.offset + door.width}`} fill="none" stroke="#8a4b1f" strokeWidth={1.5} strokeDasharray="5 3" />
            <line x1={0} y1={door.offset} x2={-door.width} y2={door.offset} stroke="#8a4b1f" strokeWidth={4} />
            <text x={-door.width - 14} y={door.offset + door.width / 2} fontSize={fs - 4} fill={isAparLayer ? '#2d7a3e' : '#8a4b1f'} textAnchor="middle" fontWeight={700} transform={`rotate(-90 ${-door.width - 14} ${door.offset + door.width / 2})`}>
              {isAparLayer ? 'PINTU KELUAR' : 'PINTU'}
            </text>
          </>
        )}
        {doorRect.dir === 'right' && (
          <>
            <path d={`M ${g.totalWidth} ${door.offset} A ${door.width} ${door.width} 0 0 1 ${g.totalWidth + door.width} ${door.offset + door.width}`} fill="none" stroke="#8a4b1f" strokeWidth={1.5} strokeDasharray="5 3" />
            <line x1={g.totalWidth} y1={door.offset} x2={g.totalWidth + door.width} y2={door.offset} stroke="#8a4b1f" strokeWidth={4} />
            <text x={g.totalWidth + door.width + 16} y={door.offset + door.width / 2} fontSize={fs - 4} fill={isAparLayer ? '#2d7a3e' : '#8a4b1f'} textAnchor="middle" fontWeight={700} transform={`rotate(90 ${g.totalWidth + door.width + 16} ${door.offset + door.width / 2})`}>
              {isAparLayer ? 'PINTU KELUAR' : 'PINTU'}
            </text>
          </>
        )}
      </g>

      {/* genset */}
      {design.gensets.map((gs, index) => {
        const sel = selectedId === gs.id;
        const cl = gensetClearances(design, gs, g);
        return (
          <g
            key={gs.id}
            className={editable ? 'cursor-move' : 'cursor-pointer'}
            opacity={isAparLayer && !sel ? 0.72 : 1}
            onPointerDown={(e) => startDrag(e, 'genset', gs.id)}
          >
            {gs.foundationH > 0 && (
              <rect
                x={gs.x - 10}
                y={gs.z - 10}
                width={gs.w + 20}
                height={gs.d + 20}
                fill={pat('concrete')}
                stroke="#5d6a61"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
            )}
            <rect
              x={gs.x}
              y={gs.z}
              width={gs.w}
              height={gs.d}
              fill={gs.color}
              fillOpacity={0.28}
              stroke={sel ? '#2f6f80' : gs.color}
              strokeWidth={sel ? 5 : 3}
            />
            <line x1={gs.x} y1={gs.z} x2={gs.x + gs.w} y2={gs.z + gs.d} stroke={gs.color} strokeWidth={1} opacity={0.5} />
            <line x1={gs.x + gs.w} y1={gs.z} x2={gs.x} y2={gs.z + gs.d} stroke={gs.color} strokeWidth={1} opacity={0.5} />
            <text
              x={gs.x + gs.w / 2}
              y={gs.z + gs.d / 2}
              fontSize={fs - 1}
              fontWeight={700}
              fill="#202a27"
              textAnchor="middle"
              dominantBaseline="middle"
              transform={`rotate(-90 ${gs.x + gs.w / 2} ${gs.z + gs.d / 2})`}
            >
              GS-{String(index + 1).padStart(2, '0')} · {gs.label.toUpperCase()} {gs.w}×{gs.d}
              {gs.foundationH > 0 ? ` (pondasi ${gs.foundationH} cm)` : ''}
            </text>
            {isGensetLayer && (
              <g pointerEvents="none" fontSize={fs - 5} fill="#2f6f80" fontWeight={700}>
                <text x={gs.x / 2} y={gs.z + gs.d / 2} textAnchor="middle">{cl.left}</text>
                <text x={(gs.x + gs.w + g.totalWidth) / 2} y={gs.z + gs.d / 2} textAnchor="middle">{cl.right}</text>
              </g>
            )}
          </g>
        );
      })}

      {/* tiang */}
      {design.columns.map((c) => {
        const sel = selectedId === c.id;
        return (
          <g
            key={c.id}
            className={editable ? 'cursor-move' : 'cursor-pointer'}
            onPointerDown={(e) => startDrag(e, 'column', c.id)}
          >
            <rect
              x={c.x - c.size / 2}
              y={c.z - c.size / 2}
              width={c.size}
              height={c.size}
              fill={pat(c.isNew ? 'hatchNew' : 'hatch')}
              stroke={sel ? '#2f6f80' : c.isNew ? '#a8612b' : '#202a27'}
              strokeWidth={sel ? 4 : 2}
            />
            <text
              x={c.x + (c.x < g.totalWidth / 2 ? c.size / 2 + 6 : -c.size / 2 - 6)}
              y={c.z + (c.z < g.depth / 2 ? c.size / 2 + 16 : -c.size / 2 - 8)}
              fontSize={fs - 4}
              fontWeight={700}
              fill={c.isNew ? '#a8612b' : '#202a27'}
              textAnchor={c.x < g.totalWidth / 2 ? 'start' : 'end'}
            >
              {c.label}
            </text>
          </g>
        );
      })}

      {/* APAR */}
      {apars.map((ap) => {
        const sel = selectedId === ap.id;
        const dist = aparDoorDistance(design, ap, g);
        const r = isAparLayer ? 22 : 17;
        const toRight = ap.x < g.totalWidth / 2;
        return (
          <g
            key={ap.id}
            className={editable ? 'cursor-move' : 'cursor-pointer'}
            onPointerDown={(e) => startDrag(e, 'apar', ap.id)}
          >
            {sel && <circle cx={ap.x} cy={ap.z} r={r + 9} fill="#2f6f80" fillOpacity={0.15} stroke="#2f6f80" strokeWidth={2} />}
            {/* simbol APAR: segitiga merah + lingkaran + huruf A */}
            <circle cx={ap.x} cy={ap.z} r={r} fill="#c62828" stroke="#7f1010" strokeWidth={2.5} />
            <path d={`M ${ap.x} ${ap.z - r * 0.62} L ${ap.x + r * 0.6} ${ap.z + r * 0.48} L ${ap.x - r * 0.6} ${ap.z + r * 0.48} Z`} fill="none" stroke="#fff" strokeWidth={2} />
            <text x={ap.x} y={ap.z + r * 0.28} fontSize={r * 0.78} fontWeight={800} fill="#fff" textAnchor="middle">A</text>
            <g transform={`translate(${ap.x + (toRight ? r + 6 : -r - 6)}, ${ap.z})`}>
              <rect
                x={toRight ? 0 : -132}
                y={-22}
                width={132}
                height={isAparLayer ? 44 : 24}
                rx={4}
                fill="#fff"
                stroke={sel ? '#2f6f80' : '#c62828'}
                strokeWidth={1.5}
              />
              <text x={toRight ? 6 : -126} y={-6} fontSize={fs - 5} fontWeight={800} fill="#b71c1c">
                {ap.label} · {ap.media === 'CO2' ? 'CO2' : 'ABC'} {ap.capacityKg}kg
              </text>
              {isAparLayer && (
                <text x={toRight ? 6 : -126} y={13} fontSize={fs - 6} fill="#3c4a44">
                  t.{ap.mountHeight}cm · {dist}cm ke pintu
                </text>
              )}
            </g>
          </g>
        );
      })}

      {/* pagar */}
      {design.fence.visible && (
        <g pointerEvents="none">
          <polyline
            points={Array.from({ length: Math.ceil(g.depth / 20) + 1 }, (_, i) => {
              const z = Math.min(g.depth, i * 20);
              const x = fenceX + (i % 2 === 0 ? -8 : 8);
              return `${x},${z}`;
            }).join(' ')}
            fill="none"
            stroke="#3c4a44"
            strokeWidth={2.5}
          />
          <line x1={fenceX} y1={0} x2={fenceX} y2={g.depth} stroke="#3c4a44" strokeWidth={1} />
          <text x={fenceX - 20} y={g.depth / 2} fontSize={fs} fill="#3c4a44" fontWeight={700} textAnchor="middle" transform={`rotate(-90 ${fenceX - 20} ${g.depth / 2})`}>
            PAGAR {isAfter ? '(SUDAH DIGESER)' : 'EXISTING'}
          </text>
        </g>
      )}

      {/* ---- DIMENSI ---- */}
      <Dim x1={0} y1={0} x2={g.totalWidth} y2={0} offset={-110} label={`${g.totalWidth} cm`} fontSize={fs + 2} />
      {isAfter && (
        <>
          <Dim x1={0} y1={0} x2={g.ext} y2={0} offset={-70} label={`${g.ext}`} fontSize={fs} color="#a8612b" />
          <Dim x1={g.ext} y1={0} x2={g.totalWidth} y2={0} offset={-70} label={`${design.width}`} fontSize={fs} />
        </>
      )}
      {!isAparLayer &&
        backCols.length >= 2 &&
        backCols.slice(1).map((c, i) => (
          <Dim
            key={c.id}
            x1={backCols[i].x}
            y1={0}
            x2={c.x}
            y2={0}
            offset={-38}
            label={`${Math.round(c.x - backCols[i].x)} (as-as)`}
            fontSize={fs - 3}
            color="#5d6a61"
          />
        ))}

      <Dim x1={g.totalWidth} y1={0} x2={g.totalWidth} y2={g.depth} offset={-120} label={`${g.depth} cm`} fontSize={fs + 2} />
      {!isAparLayer &&
        rightCols.length >= 2 &&
        rightCols.slice(1).map((c, i) => (
          <Dim
            key={c.id}
            x1={g.totalWidth}
            y1={rightCols[i].z}
            x2={g.totalWidth}
            y2={c.z}
            offset={-60}
            label={`${Math.round(c.z - rightCols[i].z)}`}
            fontSize={fs - 3}
            color="#5d6a61"
          />
        ))}

      {design.fence.visible && design.fence.gap > 0 && (
        <Dim x1={fenceX} y1={g.depth} x2={0} y2={g.depth} offset={-60} label={`${design.fence.gap}`} fontSize={fs} color="#3c4a44" />
      )}
      {!isAparLayer &&
        leftCols.length >= 2 &&
        leftCols.slice(1).map((c, i) => (
          <Dim
            key={c.id}
            x1={0}
            y1={leftCols[i].z}
            x2={0}
            y2={c.z}
            offset={(design.fence.visible ? design.fence.gap : 0) + 60}
            label={`${Math.round(c.z - leftCols[i].z)}`}
            fontSize={fs - 3}
            color="#5d6a61"
          />
        ))}

      {door.wall === 'front' && (
        <>
          <Dim x1={0} y1={g.depth} x2={door.offset} y2={g.depth} offset={125} label={`${door.offset}`} fontSize={fs - 2} color="#8a4b1f" />
          <Dim x1={door.offset} y1={g.depth} x2={door.offset + door.width} y2={g.depth} offset={125} label={`${door.width}`} fontSize={fs - 2} color="#8a4b1f" />
          <Dim x1={door.offset + door.width} y1={g.depth} x2={g.totalWidth} y2={g.depth} offset={125} label={`${g.totalWidth - door.offset - door.width}`} fontSize={fs - 2} color="#8a4b1f" />
        </>
      )}
      {!isAparLayer && frontCols.length >= 2 && (
        <Dim x1={frontCols[0].x} y1={g.depth} x2={frontCols[frontCols.length - 1].x} y2={g.depth} offset={60} label={`${Math.round(frontCols[frontCols.length - 1].x - frontCols[0].x)} (as-as)`} fontSize={fs - 3} color="#5d6a61" />
      )}

      {showDetailDims &&
        !isAparLayer &&
        design.gensets.map((gs) => (
          <g key={gs.id + '-dims'} pointerEvents="none">
            <Dim x1={gs.x} y1={gs.z} x2={gs.x + gs.w} y2={gs.z} offset={30} label={`${gs.w}`} fontSize={fs - 3} color="#2f6f80" />
            <Dim x1={gs.x + gs.w} y1={gs.z} x2={gs.x + gs.w} y2={gs.z + gs.d} offset={-30} label={`${gs.d}`} fontSize={fs - 3} color="#2f6f80" />
            <Dim x1={gs.x + gs.w / 2} y1={0} x2={gs.x + gs.w / 2} y2={gs.z} offset={0} label={`${gs.z}`} fontSize={fs - 4} color="#778074" dashed />
            <Dim x1={gs.x + gs.w / 2} y1={gs.z + gs.d} x2={gs.x + gs.w / 2} y2={g.depth} offset={0} label={`${g.depth - gs.z - gs.d}`} fontSize={fs - 4} color="#778074" dashed />
          </g>
        ))}

      {/* orientasi */}
      <text x={g.totalWidth / 2} y={-150} fontSize={fs - 2} fill="#778074" textAnchor="middle" letterSpacing={3}>SISI BELAKANG</text>
      <text x={g.totalWidth / 2} y={g.depth + 165} fontSize={fs - 2} fill="#778074" textAnchor="middle" letterSpacing={3}>SISI DEPAN</text>
      <text x={g.totalWidth + 170} y={g.depth / 2} fontSize={fs - 2} fill="#778074" textAnchor="middle" letterSpacing={3} transform={`rotate(90 ${g.totalWidth + 170} ${g.depth / 2})`}>SISI KANAN</text>

      {/* panah utara */}
      <g transform={`translate(${g.totalWidth + 150}, -120)`} pointerEvents="none">
        <circle r={28} fill="#fff" stroke="#202a27" strokeWidth={1.5} />
        <path d="M 0 -22 L 8 8 L 0 2 L -8 8 Z" fill="#202a27" />
        <text y={-34} fontSize={fs - 4} textAnchor="middle" fontWeight={700} fill="#202a27">U (asumsi)</text>
      </g>

      {/* blok judul ringkas */}
      {!compact && (
        <g transform={`translate(${-padL + 20}, ${g.depth + 190})`} pointerEvents="none">
          <rect x={0} y={0} width={vb.w - 40} height={60} fill="#202a27" rx={6} />
          <text x={16} y={25} fontSize={fs + 1} fill="#fff" fontWeight={700}>
            {isGensetLayer ? 'TATA LETAK GENSET & RUANG SERVIS' : isAparLayer ? 'TATA LETAK APAR & JALUR EVAKUASI' : `DENAH ${design.title.toUpperCase()}`}
          </text>
          <text x={16} y={48} fontSize={fs - 3} fill="#c8cbbd">
            Satuan: cm • Luas lantai {g.floorArea.toFixed(2)} m² • Tiang {design.columns.length} bh • Genset {design.gensets.length} unit • APAR {apars.length} titik • Skala menyesuaikan layar
          </text>
          <g transform={`translate(${Math.max(16, vb.w - 520)}, 14)`} fontSize={fs - 4} fill="#fff">
            {isAparLayer ? (
              <>
                <circle cx={8} cy={7} r={7} fill="#c62828" />
                <text x={22} y={12}>APAR</text>
                <line x1={80} y1={7} x2={104} y2={7} stroke="#7ac889" strokeWidth={2.5} strokeDasharray="6 3" />
                <text x={112} y={12}>Jalur evakuasi / akses</text>
              </>
            ) : (
              <>
                <rect x={0} y={0} width={22} height={14} fill={pat('hatch')} stroke="#fff" strokeWidth={0.8} />
                <text x={28} y={12}>Tiang existing</text>
                <rect x={130} y={0} width={22} height={14} fill={pat('hatchNew')} stroke="#fff" strokeWidth={0.8} />
                <text x={158} y={12}>Tiang / dinding baru</text>
                <rect x={300} y={0} width={22} height={14} fill="#e7e6c6" />
                <text x={328} y={12}>Perluasan</text>
                <rect x={0} y={22} width={22} height={14} fill={pat('concrete')} stroke="#fff" strokeWidth={0.8} />
                <text x={28} y={34}>Pondasi genset</text>
                <line x1={130} y1={29} x2={152} y2={29} stroke="#7ec8d8" strokeWidth={2} strokeDasharray="4 3" />
                <text x={158} y={34}>Zona servis / jarak bebas</text>
              </>
            )}
          </g>
        </g>
      )}
    </svg>
  );
}

function cnJoin(...classes: string[]) {
  return classes.filter(Boolean).join(' ');
}
