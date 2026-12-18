import { useState } from 'react';
import { gameBus } from '../../engine/EventBus';
import { SHIP_CARGO_CAPACITY, SHIP_SPECS } from '@black-tide/shared';
import {
  getShipLevel,
  hasSavedVoyage,
  useGameStore,
} from '../../store/useGameStore';
import type { EnvironmentQualityLevel } from '../../world/environment/QualitySettings';
import {
  BrassRivetsOverlay,
  DoubloonIconSvg,
  PirateCrestSvg,
  RopeHangerSvg,
  ShipSilhouetteSvg,
  WaxSealSvg,
} from '../components/NauticalArt';

type CabinDrawer = 'none' | 'log' | 'settings';

const NAV_ACTIONS = [
  { id: 'continue', label: 'Continue Voyage', sub: 'Resume charted waters' },
  { id: 'new', label: 'New Voyage', sub: 'Fresh solo archipelago' },
  { id: 'multiplayer', label: 'Sail Multiplayer', sub: 'Join live sea shard now' },
  { id: 'shipyard', label: 'Shipyard', sub: 'Commission & refit vessels' },
  { id: 'lobby', label: 'Voyage Table', sub: 'Account, roster & invite' },
  { id: 'log', label: "Captain's Log", sub: 'Voyage notes & codex' },
  { id: 'settings', label: 'Settings', sub: 'Rigging & sea acoustics' },
] as const;

const CODEX_ENTRIES: readonly { keys: string; label: string }[] = [
  { keys: 'W / S', label: 'Raise / Lower Sails (0% • 50% • 100%)' },
  { keys: 'A / D', label: 'Port / Starboard Rudder' },
  { keys: 'Space', label: 'Quick-Drop Anchor (Clubhaul Turn)' },
  { keys: 'Q / E / LMB', label: 'Port / Starboard / Aimed Broadside' },
  { keys: '1 / 2 / 3', label: 'Roundshot • Chain-shot • Grapeshot' },
  { keys: 'R', label: 'Emergency Timber Patch & Bail' },
  { keys: 'F', label: 'Haul Floating Loot / Bank at Port' },
  { keys: 'B', label: 'Enter Harbor Shipyard' },
  { keys: 'M / Esc', label: 'Nautical Chart / Captain Logbook' },
];

export function MainMenuView() {
  const screen = useGameStore((s) => s.screen);
  const profile = useGameStore((s) => s.profile);
  const lobby = useGameStore((s) => s.lobby);
  const worldIslands = useGameStore((s) => s.worldIslands);
  const updateProfile = useGameStore((s) => s.updateProfile);
  const resetProfileForNewVoyage = useGameStore((s) => s.resetProfileForNewVoyage);

  const [drawer, setDrawer] = useState<CabinDrawer>('none');

  if (screen !== 'MAIN_MENU') return null;

  const activeSpec = SHIP_SPECS[profile.shipClass];
  const shipLevel = getShipLevel(profile.upgrades);
  const canContinue = hasSavedVoyage() || profile.lastPlayedIso !== null || profile.bankedGold > 0;
  const qualities: EnvironmentQualityLevel[] = ['Low', 'Medium', 'High'];

  const handleNavClick = (id: (typeof NAV_ACTIONS)[number]['id']): void => {
    if (id === 'continue') {
      if (canContinue) gameBus.emit('ui:setSail', { mode: 'continue' });
    } else if (id === 'new') {
      resetProfileForNewVoyage();
      gameBus.emit('ui:setSail', { mode: 'new' });
    } else if (id === 'multiplayer') {
      gameBus.emit('ui:setSail', { mode: 'multiplayer' });
    } else if (id === 'shipyard') {
      gameBus.emit('ui:setScreen', 'SHIPYARD');
    } else if (id === 'lobby') {
      gameBus.emit('ui:setScreen', 'LOBBY');
    } else if (id === 'log') {
      setDrawer((prev) => (prev === 'log' ? 'none' : 'log'));
    } else if (id === 'settings') {
      setDrawer((prev) => (prev === 'settings' ? 'none' : 'settings'));
    } 
  };

  return (
    <div
      id="main-menu"
      className="bt-cabin-window pointer-events-auto fixed inset-0 z-30 flex flex-col justify-between p-6 md:px-10 md:py-7"
    >
      {/* Top Row: Carved Wooden Sign & Cabin Notice */}
      <div className="flex items-start justify-between gap-6">
        <div className="flex flex-col items-start">
          <div className="bt-wood-oak bt-plank-carved relative flex items-center gap-4 px-7 py-3.5">
            <BrassRivetsOverlay />
            <PirateCrestSvg className="h-12 w-12 shrink-0" />
            <div>
              <p className="font-pirate text-[10px] font-bold uppercase tracking-[0.28em] text-[var(--bt-gold-bright)]">
                West Indies Admiralty • Est. 1715
              </p>
              <h1 className="font-pirate bt-title-xl leading-none font-extrabold tracking-widest text-[var(--bt-parchment)] drop-shadow-[0_3px_8px_rgba(0,0,0,0.85)]">
                BLACK TIDE
              </h1>
            </div>
          </div>
        </div>

        {/* Right: Open Leather-Bound Captain's Logbook (Profile + Optional Drawer) */}
        <div className="hidden w-[390px] flex-col items-end gap-3 lg:flex">
          <div className="bt-logbook-spread relative w-full p-5 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-pirate text-[10px] font-bold uppercase tracking-[0.2em] text-[#6E4E21]">
                  Captain&apos;s Commission
                </div>
                <input
                  type="text"
                  maxLength={22}
                  value={profile.captainName}
                  onChange={(e) => updateProfile((p) => ({ ...p, captainName: e.target.value }))}
                  className="font-pirate mt-1 w-full border-b border-[#8A6430] bg-transparent pb-0.5 text-base font-bold text-[#2B1D10] outline-none focus:border-[#557B72]"
                  aria-label="Captain Name"
                />
              </div>
              <WaxSealSvg variant="crimson" className="h-10 w-10 shrink-0" />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#8A6430]/45 pt-2.5">
              <div>
                <div className="text-[10px] uppercase text-[#5C4630]">Active Vessel</div>
                <div className="font-pirate text-xs font-bold">{profile.shipName}</div>
                <div className="text-[11px] text-[#5C4630]">
                  {activeSpec.name} • Lv.{shipLevel}
                </div>
              </div>
              <div className="flex flex-col items-end justify-between">
                <div className="text-[10px] uppercase text-[#5C4630]">Treasury</div>
                <div className="font-pirate flex items-center gap-1.5 text-sm font-bold text-[#5A3A10] tabular-nums">
                  <DoubloonIconSvg className="h-4 w-4" />
                  <span>{profile.bankedGold.toLocaleString()} g</span>
                </div>
                <div className="text-[10px] text-[#5C4630]">
                  {profile.lastPlayedIso
                    ? `Last: ${new Date(profile.lastPlayedIso).toLocaleDateString()}`
                    : 'Maiden Voyage'}
                </div>
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-[#8A6430]/45 pt-2">
              <ShipSilhouetteSvg shipClass={profile.shipClass} className="h-12 w-24" />
              <div className="text-right text-[11px] text-[#5C4630] tabular-nums">
                <div>{activeSpec.cannonsPerSide * 2} Broadside Guns</div>
                <div>Hold {SHIP_CARGO_CAPACITY[profile.shipClass]} Chests • Draft {activeSpec.draftMeters}m</div>
              </div>
            </div>
          </div>

          {drawer === 'log' && (
            <div className="bt-parchment-sheet bt-parchment-torn w-full p-4 text-xs">
              <div className="flex items-center justify-between border-b border-[#8A6430]/50 pb-1.5">
                <h2 className="font-pirate text-sm font-bold">Standing Orders &amp; Codex</h2>
                <span className="text-[10px] font-semibold">
                  {profile.discoveredIslandIds.length}/{worldIslands.length || 14} Isles Charted
                </span>
              </div>
              <div className="mt-2 space-y-1">
                {CODEX_ENTRIES.map((c) => (
                  <div key={c.keys} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#6E4E21]">{c.keys}</span>
                    <span className="text-right text-[#2B1D10]">{c.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {drawer === 'settings' && (
            <div className="bt-wood-oak relative w-full p-4 text-xs">
              <BrassRivetsOverlay />
              <h2 className="font-pirate border-b border-[var(--bt-border-brass)] pb-1.5 text-sm font-bold text-[var(--bt-parchment)]">
                Instrument &amp; Acoustic Rigging
              </h2>
              <div className="mt-2.5 space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5">
                  {qualities.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        updateProfile((p) => ({ ...p, quality: q }));
                        gameBus.emit('ui:setQuality', q);
                      }}
                      className={profile.quality === q ? 'bt-brass-btn py-1 text-[11px]' : 'bt-plank-btn py-1 text-[11px]'}
                    >
                      {q}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[var(--bt-text-secondary)]">Audio Output</span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !profile.muted;
                      updateProfile((p) => ({ ...p, muted: nextMuted }));
                      gameBus.emit('ui:setAudio', { muted: nextMuted });
                    }}
                    className="bt-iron-btn px-2.5 py-1 text-[11px]"
                  >
                    {profile.muted ? 'Muted' : 'Active'}
                  </button>
                </div>

                {(
                  [
                    { label: 'Master', key: 'masterVolume', bus: 'master' },
                    { label: 'Ocean', key: 'oceanVolume', bus: 'ocean' },
                    { label: 'Weather', key: 'weatherVolume', bus: 'weather' },
                    { label: 'Cannons', key: 'sfxVolume', bus: 'sfx' },
                    { label: 'Music', key: 'musicVolume', bus: 'music' },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--bt-text-secondary)]">{item.label}</span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={profile[item.key]}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        updateProfile((p) => ({ ...p, [item.key]: val }));
                        gameBus.emit('ui:setAudio', { [item.bus]: val });
                      }}
                      className="w-40 accent-[#A77B3C]"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Middle-Left: Vertical Hanging Wooden Notice Board */}
      <div className="my-auto flex w-full max-w-[300px] flex-col items-start">
        <div className="ml-6 -mb-1">
          <RopeHangerSvg className="h-4 w-28" />
        </div>
        <nav
          aria-label="Captain Cabin Navigation"
          className="bt-wood-oak relative flex w-full flex-col gap-2 p-3.5"
        >
          <BrassRivetsOverlay />
          {NAV_ACTIONS.map((item, idx) => {
            const disabled = item.id === 'continue' && !canContinue;
            const isPrimary = item.id === 'continue' || (item.id === 'new' && !canContinue);
            const isParchment = item.id === 'lobby' || item.id === 'log';
            const isSelected =
              (item.id === 'log' && drawer === 'log') ||
              (item.id === 'settings' && drawer === 'settings');

            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => handleNavClick(item.id)}
                className={`relative flex items-center justify-between px-3.5 py-2 text-left transition-transform ${
                  isPrimary
                    ? 'bt-brass-btn bt-plank-carved py-2.5'
                    : isParchment
                      ? 'bt-parchment-sheet hover:translate-x-1'
                      : 'bt-plank-btn bt-plank-carved'
                } ${isSelected ? 'ring-2 ring-[var(--bt-gold-bright)]' : ''}`}
                style={{
                  transform: idx % 2 === 1 && !isPrimary ? 'rotate(-0.35deg)' : undefined,
                }}
              >
                <div>
                  <div className="font-pirate text-xs font-bold tracking-wider">
                    {item.label}
                  </div>
                  <div
                    className={`text-[10px] ${
                      isPrimary || isParchment
                        ? 'text-[#3D2B17]'
                        : 'text-[var(--bt-text-secondary)]'
                    }`}
                  >
                    {item.sub}
                  </div>
                </div>
                {item.id === 'lobby' && (
                  <WaxSealSvg variant="gold" className="h-6 w-6 shrink-0" />
                )}
              </button>
            );
          })}

        </nav>
      </div>

      {/* Bottom Brass Cabin Sill: Server & Version Telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="bt-brass-plate flex items-center gap-3 px-3.5 py-1 text-[11px] font-bold">
          <span>Shard: {lobby.status === 'connected' ? 'Multiplayer Online' : 'Local Archipelago'}</span>
          <span>•</span>
          <span>Connection: {lobby.status.toUpperCase()}</span>
        </div>
        <div className="bt-wood-oak px-3 py-1 text-[11px] text-[var(--bt-text-secondary)]">
          Black-Tide • Build 1715
        </div>
      </div>
    </div>
  );
}
