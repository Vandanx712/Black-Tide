import { useEffect, useRef } from 'react';
import type { HudSnapshot } from '../engine/EventBus';
import { useGameStore } from '../store/useGameStore';

export function TacticalMinimap({ snapshot }: { snapshot: HudSnapshot }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgGradientRef = useRef<CanvasGradient | null>(null);
  const worldIslands = useGameStore((st) => st.worldIslands);
  const discoveredIds = useGameStore((st) => st.profile.discoveredIslandIds);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const rangeMeters = 950;
    const scale = half / rangeMeters;

    if (!bgGradientRef.current) {
      const grad = ctx.createRadialGradient(half, half, 6, half, half, half);
      grad.addColorStop(0, '#DFCCA5');
      grad.addColorStop(1, '#B89862');
      bgGradientRef.current = grad;
    }

    ctx.fillStyle = bgGradientRef.current;
    ctx.fillRect(0, 0, size, size);

    // Chart rhumb crosshairs & distance ring
    ctx.strokeStyle = 'rgba(74, 51, 22, 0.25)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(half, 0);
    ctx.lineTo(half, size);
    ctx.moveTo(0, half);
    ctx.lineTo(size, half);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(half, half, half * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Islands from world:init
    for (let i = 0; i < worldIslands.length; i++) {
      const isl = worldIslands[i];
      const mx = half + (isl.x - snapshot.shipX) * scale;
      const mz = half + (isl.z - snapshot.shipZ) * scale;
      if (mx < -28 || mx > size + 28 || mz < -28 || mz > size + 28) continue;

      const discovered = discoveredIds.includes(isl.id);
      ctx.fillStyle = discovered ? '#9D8354' : 'rgba(138, 114, 72, 0.45)';
      ctx.strokeStyle = '#3B2711';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mx, mz, Math.max(4, isl.radius * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isl.hasPort) {
        const px = half + (isl.portX - snapshot.shipX) * scale;
        const pz = half + (isl.portZ - snapshot.shipZ) * scale;
        ctx.strokeStyle = '#2F665B';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(px, pz, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Dynamic vessels & loot marks
    for (let i = 0; i < snapshot.blips.length; i++) {
      const b = snapshot.blips[i];
      const mx = half + (b.x - snapshot.shipX) * scale;
      const mz = half + (b.z - snapshot.shipZ) * scale;
      if (mx < -10 || mx > size + 10 || mz < -10 || mz > size + 10) continue;

      if (b.kind === 'chest') {
        ctx.fillStyle = '#5A3D1C';
        ctx.fillRect(mx - 2, mz - 2, 4, 4);
      } else if (b.kind === 'player') {
        ctx.fillStyle = '#D93B2B';
        ctx.strokeStyle = '#F7E7B8';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(mx, mz, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle =
          b.kind === 'merchant' ? '#8A6430' : b.kind === 'escort' ? '#2B5B70' : '#8B2620';
        ctx.beginPath();
        ctx.arc(mx, mz, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center Player Ship Triangle
    ctx.save();
    ctx.translate(half, half);
    ctx.rotate(-snapshot.shipYaw);
    ctx.fillStyle = '#8B2620';
    ctx.strokeStyle = '#1E150F';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(-4.5, 5);
    ctx.lineTo(4.5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [snapshot, worldIslands, discoveredIds]);

  return (
    <div className="bt-brass-bezel relative h-[132px] w-[132px] shrink-0 p-1.5">
      <span className="font-pirate pointer-events-none absolute left-1/2 top-0.5 -translate-x-1/2 text-[8px] font-bold text-[#1B1208]">
        N
      </span>
      <canvas ref={canvasRef} width={118} height={118} className="block h-full w-full rounded-full" />
    </div>
  );
}
