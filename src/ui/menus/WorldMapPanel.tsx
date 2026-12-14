import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot, IslandTier, WorldIslandInfo } from '../../engine/EventBus';
import { WORLD_HALF, WORLD_SIZE } from '../../sim/world/ArchipelagoGen';
import { useGameStore } from '../../store/useGameStore';
import { WaxSealSvg } from '../components/NauticalArt';

const TIER_SERVICES: Record<IslandTier, string[]> = {
  major: [
    'Harbor Shipyard & Commissioning',
    'Safe Zone & Plunder Extraction',
    'Full Hull, Sail & Timber Repair',
    'Treasury Storage',
  ],
  medium: ['Coastal Hull Patching', 'Fighting Supplies', 'Sheltered Anchorage'],
  small: ['Loot Stash Point', 'Shallow Reef Cover'],
};

function drawOrganicCoast(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  seed: number,
  wobbleRatio = 0.2
): void {
  const pts = 16;
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const wob =
      1 +
      Math.sin(a * 3 + seed * 1.7) * wobbleRatio * 0.6 +
      Math.cos(a * 5 - seed * 2.3) * wobbleRatio * 0.4;
    const px = cx + Math.cos(a) * radius * wob;
    const py = cy + Math.sin(a) * radius * wob;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCompassRose(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = 'rgba(74, 50, 24, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const len = i % 2 === 0 ? r * 0.96 : r * 0.68;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = i % 2 === 0 ? '#5C3D1C' : '#8A6430';
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(4.5, -r * 0.16);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#B89862';
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(-4.5, -r * 0.16);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.fillStyle = '#3B2711';
  ctx.font = 'bold 10px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -r - 4);
  ctx.restore();
}

export function WorldMapPanel({ snapshot }: { snapshot: HudSnapshot }) {
  const worldIslands = useGameStore((s) => s.worldIslands);
  const discoveredIds = useGameStore((s) => s.profile.discoveredIslandIds);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [selectedIsland, setSelectedIsland] = useState<WorldIslandInfo | null>(
    worldIslands[0] ?? null
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const pad = 22;
    const chartW = w - pad * 2;
    const chartH = h - pad * 2;

    const toPxX = (worldX: number): number =>
      pad + ((worldX + WORLD_HALF) / WORLD_SIZE) * chartW * zoom + pan.x + (chartW * (1 - zoom)) * 0.5;
    const toPxY = (worldZ: number): number =>
      pad + ((worldZ + WORLD_HALF) / WORLD_SIZE) * chartH * zoom + pan.y + (chartH * (1 - zoom)) * 0.5;

    // 1. Aged parchment ocean base (subtle transparent wash over textured CSS backing)
    ctx.clearRect(0, 0, w, h);
    const seaTint = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.62);
    seaTint.addColorStop(0, 'rgba(225, 206, 166, 0.88)');
    seaTint.addColorStop(1, 'rgba(182, 152, 102, 0.92)');
    ctx.fillStyle = seaTint;
    ctx.fillRect(0, 0, w, h);

    // Clip interior chart area inside antique map border
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad, pad, chartW, chartH);
    ctx.clip();

    // 2. Nautical rhumb lines radiating from rose + latitude/longitude ink grid
    const roseX = pad + 62;
    const roseY = h - pad - 58;
    ctx.strokeStyle = 'rgba(92, 62, 28, 0.16)';
    ctx.lineWidth = 0.9;
    for (let r = 0; r < 16; r++) {
      const a = (r / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(roseX, roseY);
      ctx.lineTo(roseX + Math.cos(a) * 900, roseY + Math.sin(a) * 900);
      ctx.stroke();
    }

    const gridCols = 8;
    for (let i = 1; i < gridCols; i++) {
      const gx = pad + (chartW / gridCols) * i;
      const gy = pad + (chartH / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(gx, pad);
      ctx.lineTo(gx, h - pad);
      ctx.moveTo(pad, gy);
      ctx.lineTo(w - pad, gy);
      ctx.stroke();
    }

    // 3. Hand-drawn dashed sea routes connecting Major Ports
    const majorPorts = worldIslands.filter((i) => i.hasPort);
    if (majorPorts.length > 1) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(110, 72, 30, 0.42)';
      ctx.lineWidth = 1.25;
      for (let i = 0; i < majorPorts.length; i++) {
        const a = majorPorts[i];
        const b = majorPorts[(i + 1) % majorPorts.length];
        const ax = toPxX(a.portX);
        const ay = toPxY(a.portZ);
        const bx = toPxX(b.portX);
        const by = toPxY(b.portZ);
        const midX = (ax + bx) * 0.5 + (ay - by) * 0.08;
        const midY = (ay + by) * 0.5 + (bx - ax) * 0.08;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo(midX, midY, bx, by);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Hand-drawn Archipelago Islands (Major / Medium / Small symbols)
    for (let i = 0; i < worldIslands.length; i++) {
      const isl = worldIslands[i];
      const ix = toPxX(isl.x);
      const iz = toPxY(isl.z);
      const rPx = Math.max(5.5, (isl.radius / WORLD_SIZE) * chartW * zoom);
      const reefPx = Math.max(rPx + 4, (isl.reefRadius / WORLD_SIZE) * chartW * zoom);
      const discovered = discoveredIds.includes(isl.id);
      const isSelected = selectedIsland?.id === isl.id;

      // Shoal stipple ring
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = discovered ? 'rgba(65, 96, 86, 0.65)' : 'rgba(95, 75, 45, 0.35)';
      ctx.lineWidth = 1;
      drawOrganicCoast(ctx, ix, iz, reefPx, isl.id + 0.5, 0.14);
      ctx.stroke();
      ctx.restore();

      // Organic hand-drawn island coastline
      drawOrganicCoast(ctx, ix, iz, rPx, isl.id, 0.22);
      ctx.fillStyle = discovered ? '#B59B69' : 'rgba(176, 152, 110, 0.45)';
      ctx.fill();
      ctx.strokeStyle = isSelected ? '#8B2620' : '#3B2711';
      ctx.lineWidth = isSelected ? 2.2 : 1.3;
      ctx.stroke();

      // Distinct Tier Symbols: Major (Anchor/Fort), Medium (Peaks), Small (Shoal dot)
      ctx.strokeStyle = '#3B2711';
      ctx.fillStyle = '#3B2711';
      if (isl.tier === 'major') {
        // Bastion square + port safe-zone ring
        ctx.fillRect(ix - 3, iz - 3, 6, 6);
        const px = toPxX(isl.portX);
        const pz = toPxY(isl.portZ);
        ctx.save();
        ctx.setLineDash([3, 2]);
        ctx.strokeStyle = '#2F665B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, pz, 6.5 * Math.min(1.4, zoom), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (isl.tier === 'medium') {
        // Hand-inked twin mountain peaks
        ctx.beginPath();
        ctx.moveTo(ix - 4.5, iz + 2.5);
        ctx.lineTo(ix - 1, iz - 3.5);
        ctx.lineTo(ix + 1.5, iz + 2.5);
        ctx.lineTo(ix + 3.5, iz - 2);
        ctx.lineTo(ix + 5.5, iz + 2.5);
        ctx.stroke();
      } else {
        // Small cay rock tick
        ctx.beginPath();
        ctx.arc(ix, iz, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ink label
      ctx.fillStyle = discovered ? '#2B1D10' : 'rgba(72, 52, 28, 0.68)';
      ctx.font = discovered ? '700 10px Cinzel, Georgia, serif' : 'italic 9px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(discovered ? isl.name : 'Uncharted', ix, iz - reefPx - 4);
    }

    // 5. Dynamic vessels & chests on chart
    for (let i = 0; i < snapshot.blips.length; i++) {
      const b = snapshot.blips[i];
      const bx = toPxX(b.x);
      const bz = toPxY(b.z);
      if (b.kind === 'chest') {
        ctx.strokeStyle = '#6E4E21';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx - 3, bz - 3);
        ctx.lineTo(bx + 3, bz + 3);
        ctx.moveTo(bx + 3, bz - 3);
        ctx.lineTo(bx - 3, bz + 3);
        ctx.stroke();
      } else {
        ctx.fillStyle =
          b.kind === 'merchant' ? '#7A5218' : b.kind === 'escort' ? '#2B5B70' : '#8B2620';
        ctx.beginPath();
        ctx.arc(bx, bz, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Player Ship Marker
    const sx = toPxX(snapshot.shipX);
    const sy = toPxY(snapshot.shipZ);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-snapshot.shipYaw);
    ctx.fillStyle = '#8B2620';
    ctx.strokeStyle = '#1B1208';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(-5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 7. Ornate Compass Rose
    drawCompassRose(ctx, roseX, roseY, 34);
    ctx.restore();

    // 8. Double-ruled antique chart border with degree markings
    ctx.strokeStyle = '#3B2711';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, chartW, chartH);
    ctx.lineWidth = 1;
    ctx.strokeRect(pad - 4, pad - 4, chartW + 8, chartH + 8);
  }, [worldIslands, discoveredIds, snapshot, selectedIsland, zoom, pan]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>): void => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pad = 22;
    const w = canvas.width;
    const h = canvas.height;
    const chartW = w - pad * 2;
    const chartH = h - pad * 2;

    const clickX = ((e.clientX - rect.left) / rect.width) * w;
    const clickY = ((e.clientY - rect.top) / rect.height) * h;

    const worldX =
      ((clickX - pad - pan.x - chartW * (1 - zoom) * 0.5) / (chartW * zoom)) * WORLD_SIZE -
      WORLD_HALF;
    const worldZ =
      ((clickY - pad - pan.y - chartH * (1 - zoom) * 0.5) / (chartH * zoom)) * WORLD_SIZE -
      WORLD_HALF;

    let closest: WorldIslandInfo | null = null;
    let best = 240 / zoom;
    for (const isl of worldIslands) {
      const d = Math.hypot(isl.x - worldX, isl.z - worldZ);
      if (d < best) {
        best = d;
        closest = isl;
      }
    }
    if (closest) setSelectedIsland(closest);
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <div className="bt-parchment-sheet relative p-2">
          <canvas
            ref={canvasRef}
            width={560}
            height={420}
            onClick={handleCanvasClick}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.85, Math.min(2.6, z + (e.deltaY < 0 ? 0.18 : -0.18))));
            }}
            onMouseDown={(e) => {
              dragRef.current = { dragging: true, lastX: e.clientX, lastY: e.clientY };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current.dragging) return;
              const dx = e.clientX - dragRef.current.lastX;
              const dy = e.clientY - dragRef.current.lastY;
              dragRef.current.lastX = e.clientX;
              dragRef.current.lastY = e.clientY;
              setPan((p) => ({
                x: Math.max(-220, Math.min(220, p.x + dx)),
                y: Math.max(-180, Math.min(180, p.y + dy)),
              }));
            }}
            onMouseUp={() => {
              dragRef.current.dragging = false;
            }}
            onMouseLeave={() => {
              dragRef.current.dragging = false;
            }}
            className="h-auto w-full cursor-grab active:cursor-grabbing"
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-semibold text-[#4A3316]">
            <span>
              Caribbean Archipelago • {discoveredIds.length}/{worldIslands.length} Isles Charted
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.6, z + 0.25))}
                className="bt-brass-btn px-2 py-0.5 text-[10px]"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.85, z - 0.25))}
                className="bt-brass-btn px-2 py-0.5 text-[10px]"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                className="bt-brass-btn px-2 py-0.5 text-[10px]"
              >
                Reset
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Margin Dossier on Torn Parchment */}
      <div className="flex flex-col gap-3 lg:col-span-4">
        <div className="bt-parchment-sheet bt-parchment-torn relative p-4 text-xs">
          <div className="flex items-start justify-between gap-2 border-b border-[#8A6430] pb-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#6E4E21]">
                Navigator&apos;s Dossier
              </div>
              <h3 className="font-pirate text-base font-bold">
                {selectedIsland
                  ? discoveredIds.includes(selectedIsland.id)
                    ? selectedIsland.name
                    : 'Terra Incognita'
                  : 'Select an Isle'}
              </h3>
            </div>
            <WaxSealSvg
              variant={selectedIsland?.hasPort ? 'gold' : 'crimson'}
              className="h-8 w-8 shrink-0"
            />
          </div>

          {selectedIsland && (
            <div className="mt-2.5 space-y-1.5 text-[11px]">
              <div>
                Island Class: <strong className="uppercase">{selectedIsland.tier}</strong>
              </div>
              <div>
                Discovery:{' '}
                <strong>
                  {discoveredIds.includes(selectedIsland.id) ? 'Charted' : 'Uncharted'}
                </strong>
              </div>
              <div>
                Distance:{' '}
                <strong>
                  {Math.round(
                    Math.hypot(selectedIsland.x - snapshot.shipX, selectedIsland.z - snapshot.shipZ)
                  )}{' '}
                  m
                </strong>
              </div>
              <div>
                Safe Zone Harbor:{' '}
                <strong>{selectedIsland.hasPort ? 'Yes (Major Port)' : 'None'}</strong>
              </div>

              <hr className="bt-rope-divider my-2" />

              <div className="font-pirate font-bold">Available Island Services</div>
              <ul className="list-inside list-disc space-y-0.5 text-[#4A3316]">
                {TIER_SERVICES[selectedIsland.tier].map((svc) => (
                  <li key={svc}>{svc}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="bt-wood-oak p-3 text-[11px] text-[var(--bt-text-secondary)]">
          <div className="font-pirate mb-1 font-bold text-[var(--bt-parchment)]">Cartographer&apos;s Key</div>
          <div className="space-y-0.5">
            <div>Crimson Arrow: Your Vessel</div>
            <div>Square Bastion &amp; Ring: Major Port Safe Zone</div>
            <div>Twin Peaks: Medium Isle • Dot: Small Cay</div>
            <div>Crossed Mark (×): Floating Loot Chest</div>
          </div>
        </div>
      </div>
    </div>
  );
}
