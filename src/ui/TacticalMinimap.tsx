import { useEffect, useRef } from 'react';
import type { HudSnapshot } from '../engine/EventBus';

export function TacticalMinimap({ snapshot }: { snapshot: HudSnapshot }) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const size = canvas.width;
        const half = size / 2;
        const rangeMeters = 900;
        const scale = half / rangeMeters;

        ctx.clearRect(0, 0, size, size);
        ctx.fillStyle = '#071c2c';
        ctx.fillRect(0, 0, size, size);

        // Radar range ring
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(half, half, half * 0.5, 0, Math.PI * 2);
        ctx.stroke();

        for (const b of snapshot.blips) {
            const mx = half + (b.x - snapshot.shipX) * scale;
            const mz = half + (b.z - snapshot.shipZ) * scale;
            if (mx < -24 || mx > size + 24 || mz < -24 || mz > size + 24) continue;

            if (b.kind === 'island') {
                ctx.fillStyle = '#3f624d';
                ctx.beginPath();
                ctx.arc(mx, mz, Math.max(4, (b.radius ?? 60) * scale), 0, Math.PI * 2);
                ctx.fill();
            } else if (b.kind === 'port') {
                ctx.strokeStyle = '#2dd4bf';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(mx, mz, 5, 0, Math.PI * 2);
                ctx.stroke();
            } else if (b.kind === 'chest') {
                ctx.fillStyle = '#facc15';
                ctx.fillRect(mx - 2, mz - 2, 4, 4);
            } else {
                ctx.fillStyle = b.kind === 'merchant' ? '#fde047' : b.kind === 'escort' ? '#60a5fa' : '#f43f5e';
                ctx.beginPath();
                ctx.arc(mx, mz, 3.5, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // Center Player Triangle
        ctx.save();
        ctx.translate(half, half);
        ctx.rotate(-snapshot.shipYaw);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(-5, 6);
        ctx.lineTo(5, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }, [snapshot]);

    return (
        <div className="overflow-hidden rounded-full border-2 border-amber-500/45 bg-slate-950/80 shadow-xl">
            <canvas ref={canvasRef} width={168} height={168} className="block" />
        </div>
    );
}            