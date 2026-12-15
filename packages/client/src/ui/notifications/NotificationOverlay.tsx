import { useEffect, useState } from 'react';
import type { NotificationCategory } from '../../engine/EventBus';
import {
  AnchorIconSvg,
  CannonIconSvg,
  CompassRoseSvg,
  WaxSealSvg,
} from '../components/NauticalArt';
import { notificationManager, type NotificationSlot } from './NotificationManager';

interface DispatchTheme {
  shell: string;
  tag: string;
  titleColor: string;
  detailColor: string;
  dismissColor: string;
  badge: string;
}

const DISPATCH_THEME: Record<NotificationCategory, DispatchTheme> = {
  info: {
    shell: 'bt-parchment-sheet bt-parchment-torn border-[#7B592B]',
    tag: 'border border-[#7B592B]/60 bg-[#C7AE7D] text-[#2B1D10]',
    titleColor: 'text-[#24160A]',
    detailColor: 'text-[#4F3922]',
    dismissColor: 'text-[#5C4630] hover:text-[#24160A]',
    badge: 'LOG DISPATCH',
  },
  success: {
    shell: 'bt-parchment-sheet border-[#8A6430] border-l-4 border-l-[#557B72]',
    tag: 'border border-[#3D5E55] bg-[#557B72] text-[#F2E9D6]',
    titleColor: 'text-[#1F352E]',
    detailColor: 'text-[#443523]',
    dismissColor: 'text-[#5C4630] hover:text-[#24160A]',
    badge: 'CHARTER SEALED',
  },
  warning: {
    shell: 'bt-brass-plate border-[#C89B50]',
    tag: 'border border-[#7E5B24] bg-[#2D2011] text-[#E6C07C]',
    titleColor: 'text-[#1B1207]',
    detailColor: 'text-[#33220E]',
    dismissColor: 'text-[#33220E] hover:text-[#000000]',
    badge: 'SIGNAL FLAG',
  },
  combat: {
    shell: 'bt-wood-oak border-[#6E2C26] border-l-4 border-l-[#C7564C]',
    tag: 'border border-[#913F38] bg-[#4C1A16] text-[#F5B8B0]',
    titleColor: 'text-[#F0D5BC]',
    detailColor: 'text-[#C8B29A]',
    dismissColor: 'text-[#C8B29A] hover:text-[#F0D5BC]',
    badge: 'QUARTERS',
  },
  critical: {
    shell: 'bt-wood-oak border-2 border-[#C7564C]',
    tag: 'border border-[#E58A7E] bg-[#913F38] text-[#FFF1EE]',
    titleColor: 'text-[#FFD6D0]',
    detailColor: 'text-[#E3B8B2]',
    dismissColor: 'text-[#E3B8B2] hover:text-[#FFFFFF]',
    badge: 'ALL HANDS',
  },
};

function DispatchEmblem({ category }: { category: NotificationCategory }) {
  if (category === 'success') {
    return <WaxSealSvg variant="gold" className="h-8 w-8 shrink-0" />;
  }
  if (category === 'critical') {
    return <WaxSealSvg variant="crimson" className="h-8 w-8 shrink-0" />;
  }
  if (category === 'combat') {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#913F38] bg-[#2A1110] text-[#E88A7E]">
        <CannonIconSvg className="h-5 w-5" />
      </div>
    );
  }
  if (category === 'warning') {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#6E4D1B] bg-[#36260E] text-[#E6C07C]">
        <AnchorIconSvg className="h-5 w-5" />
      </div>
    );
  }
  return <CompassRoseSvg className="h-8 w-8 shrink-0 text-[#5C3F1E]" />;
}

export function NotificationOverlay() {
  const [, setTick] = useState(0);

  useEffect(() => {
    notificationManager.start();
    const unsub = notificationManager.subscribe(() => setTick((n) => n + 1));
    return () => {
      unsub();
    };
  }, []);

  // Fixed pool of slots rendered in-place; visibility controlled via opacity/transform
  const ordered: NotificationSlot[] = [...notificationManager.slots].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.seq - a.seq;
  });

  return (
    <div
      id="notifications"
      aria-live="polite"
      className="pointer-events-none fixed right-3 top-32 z-30 flex flex-col gap-2"
      style={{ width: 'min(372px, calc(100vw - 1.5rem))' }}
    >
      {ordered.map((slot) => {
        const theme = DISPATCH_THEME[slot.category];
        return (
          <div
            key={slot.slotIndex}
            className={`bt-dispatch flex items-start gap-2.5 px-3 py-2.5 text-xs ${theme.shell} ${
              slot.active ? 'bt-dispatch-visible pointer-events-auto' : 'bt-dispatch-hidden'
            }`}
            style={{ display: slot.active ? 'flex' : 'none' }}
          >
            <DispatchEmblem category={slot.category} />

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className={`font-pirate px-1.5 py-0.5 text-[9px] font-bold tracking-widest ${theme.tag}`}>
                  {theme.badge}
                </span>
                <span className={`font-pirate truncate text-xs font-bold tracking-wide ${theme.titleColor}`}>
                  {slot.title}
                </span>
              </div>
              {slot.detail && (
                <p className={`mt-1 text-[11px] leading-snug ${theme.detailColor}`}>
                  {slot.detail}
                </p>
              )}
            </div>

            {!slot.persistent && (
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => notificationManager.dismissSlot(slot.slotIndex)}
                className={`shrink-0 px-1 text-[11px] font-bold ${theme.dismissColor}`}
              >
                ✕
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
