import { gameBus, type NotificationCategory, type NotificationPayload } from '../../engine/EventBus';

export const MAX_NOTIFICATION_SLOTS = 5;

export interface NotificationSlot {
  slotIndex: number;
  active: boolean;
  seq: number;
  dedupeKey: string;
  category: NotificationCategory;
  title: string;
  detail: string;
  priority: number;
  persistent: boolean;
  expiresAtMs: number;
}

const DEFAULT_PRIORITY: Record<NotificationCategory, number> = {
  critical: 5,
  combat: 4,
  warning: 3,
  success: 2,
  info: 1,
};

const DEFAULT_DURATION_MS: Record<NotificationCategory, number> = {
  critical: 5000,
  combat: 3800,
  warning: 3800,
  success: 3200,
  info: 3000,
};

const DEDUPE_WINDOW_MS = 4500;

/**
 * Fixed-slot, pooled notification manager with priority ordering,
 * duplicate suppression, and zero dynamic DOM allocation.
 */
export class NotificationManager {
  public readonly slots: NotificationSlot[] = [];
  private readonly lastSeenByKey = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private seqCounter = 1;
  private sweepTimer: number | null = null;
  private unsubBus: (() => void) | null = null;

  constructor() {
    for (let i = 0; i < MAX_NOTIFICATION_SLOTS; i++) {
      this.slots.push({
        slotIndex: i,
        active: false,
        seq: 0,
        dedupeKey: '',
        category: 'info',
        title: '',
        detail: '',
        priority: 0,
        persistent: false,
        expiresAtMs: 0,
      });
    }
  }

  public start(): void {
    if (this.unsubBus) return;
    this.unsubBus = gameBus.on('ui:notify', (payload) => this.push(payload));
    this.sweepTimer = window.setInterval(() => this.sweepExpired(performance.now()), 350);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public push(payload: NotificationPayload): void {
    const now = performance.now();
    const dedupeKey = payload.dedupeKey ?? `${payload.category}:${payload.title}`;
    const priority = payload.priority ?? DEFAULT_PRIORITY[payload.category];
    const duration = payload.durationMs ?? DEFAULT_DURATION_MS[payload.category];
    const persistent = payload.persistent ?? false;

    // 1. Refresh existing active slot with matching dedupeKey
    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i];
      if (slot.active && slot.dedupeKey === dedupeKey) {
        slot.category = payload.category;
        slot.title = payload.title;
        slot.detail = payload.detail ?? '';
        slot.priority = priority;
        slot.persistent = persistent;
        slot.expiresAtMs = persistent ? Infinity : now + duration;
        this.lastSeenByKey.set(dedupeKey, now);
        this.emitChange();
        return;
      }
    }

    // 2. Suppress rapid duplicate re-fires of transient alerts
    const prevSeen = this.lastSeenByKey.get(dedupeKey);
    if (!persistent && prevSeen !== undefined && now - prevSeen < DEDUPE_WINDOW_MS) {
      return;
    }
    this.lastSeenByKey.set(dedupeKey, now);

    // 3. Find a free pooled slot, or evict lowest-priority / oldest non-persistent slot
    let target = this.slots.find((s) => !s.active);
    if (!target) {
      let bestVictim: NotificationSlot | null = null;
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i];
        if (s.persistent && !persistent) continue;
        if (s.priority > priority) continue;
        if (
          !bestVictim ||
          s.priority < bestVictim.priority ||
          (s.priority === bestVictim.priority && s.seq < bestVictim.seq)
        ) {
          bestVictim = s;
        }
      }
      if (!bestVictim) return;
      target = bestVictim;
    }

    target.active = true;
    target.seq = this.seqCounter++;
    target.dedupeKey = dedupeKey;
    target.category = payload.category;
    target.title = payload.title;
    target.detail = payload.detail ?? '';
    target.priority = priority;
    target.persistent = persistent;
    target.expiresAtMs = persistent ? Infinity : now + duration;

    this.emitChange();
  }

  public dismiss(dedupeKey: string): void {
    let changed = false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.active && s.dedupeKey === dedupeKey) {
        s.active = false;
        changed = true;
      }
    }
    if (changed) this.emitChange();
  }

  public dismissSlot(slotIndex: number): void {
    const slot = this.slots[slotIndex];
    if (slot && slot.active) {
      slot.active = false;
      this.emitChange();
    }
  }

  public clearAll(): void {
    let changed = false;
    for (let i = 0; i < this.slots.length; i++) {
      if (this.slots[i].active) {
        this.slots[i].active = false;
        changed = true;
      }
    }
    this.lastSeenByKey.clear();
    if (changed) this.emitChange();
  }

  private sweepExpired(now: number): void {
    let changed = false;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (s.active && !s.persistent && now >= s.expiresAtMs) {
        s.active = false;
        changed = true;
      }
    }
    if (changed) this.emitChange();
  }

  private emitChange(): void {
    for (const fn of this.listeners) fn();
  }

  public dispose(): void {
    this.unsubBus?.();
    this.unsubBus = null;
    if (this.sweepTimer !== null) {
      window.clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    this.listeners.clear();
    this.lastSeenByKey.clear();
  }
}

export const notificationManager = new NotificationManager();
