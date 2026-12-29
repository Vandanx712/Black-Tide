import { gameBus } from '../../engine/EventBus';
import { AMMO_SPECS, SHIP_SPECS } from '@black-tide/shared';
import { useGameStore } from '../../store/useGameStore';
import {
  AnchorIconSvg,
  BrassRivetsOverlay,
  CannonIconSvg,
  DoubloonIconSvg,
} from '../components/NauticalArt';
import { TacticalMinimap } from '../TacticalMinimap';
import { WindCompass } from '../WindCompass';
import { DeathOverlay } from './DeathOverlay';

function formatWatchTime(timeOfDay: number): string {
  const totalMins = Math.floor(timeOfDay * 24 * 60);
  const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
  const mm = String(totalMins % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function GameHud() {
  const s = useGameStore((st) => st.snapshot);
  const drydockOpen = useGameStore((st) => st.drydockOpen);

  if (!s) return null;

  const hullRatio = Math.max(0, Math.min(1, s.hullHp / Math.max(1, s.maxHullHp)));
  const sailRatio = Math.max(0, Math.min(1, s.sailHp / Math.max(1, s.maxSailHp)));
  const portReadyRatio = Math.max(0, Math.min(1, 1 - s.portCooldown / Math.max(0.1, s.reloadTimeSec)));
  const stbdReadyRatio = Math.max(0, Math.min(1, 1 - s.starboardCooldown / Math.max(0.1, s.reloadTimeSec)));

  const portReady = portReadyRatio >= 0.999;
  const stbdReady = stbdReadyRatio >= 0.999;
  const shipSpecName = SHIP_SPECS[s.shipClass].name;
  const activeAmmoName = AMMO_SPECS[s.selectedAmmo].name;
  const isDead = s.lifeState !== 'alive';

  return (
    <div id="game-hud" className="pointer-events-none fixed inset-0 z-10 select-none">
      {/* Live HUD dimmed when vessel is lost */}
      <div
        className={`transition-opacity duration-500 ${isDead ? 'opacity-25' : 'opacity-100'
          }`}
      >
        {/* TOP LEFT: Wooden Ship Identification Plaque + Brass Menu Tabs */}
        <div className="absolute left-20 top-2.5 flex flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => gameBus.emit('ui:setScreen', 'PAUSED')}
              className="bt-plank-btn px-2.5 py-1 font-pirate text-[10px] font-bold tracking-wider"
            >
              Logbook [Esc]
            </button>
            <button
              type="button"
              onClick={() => {
                gameBus.emit('ui:openPauseTab', 'map');
                gameBus.emit('ui:setScreen', 'PAUSED');
              }}
              className="bt-plank-btn px-2.5 py-1 font-pirate text-[10px] font-bold tracking-wider"
            >
              Chart [M]
            </button>
          </div>

          <div className="bt-wood-oak bt-plank-carved relative px-4 py-1.5 text-xs">
            <BrassRivetsOverlay />
            <div className="font-pirate text-[13px] font-bold tracking-wider text-[var(--bt-parchment)]">
              {s.shipName}
            </div>
            <div className="text-[10px] font-medium text-[var(--bt-text-secondary)]">
              {shipSpecName} • Lv.{s.shipLevel} • {formatWatchTime(s.timeOfDay)} ({s.weather})
            </div>
          </div>
        </div>

        {/* TOP CENTER: Antique Brass Wind Compass & Contextual Sea Notices */}
        <div className="absolute left-1/2 top-2 flex -translate-x-1/2 flex-col items-center gap-1.5">
          <WindCompass
            shipYaw={s.shipYaw}
            headingDeg={s.headingDeg}
            windAngleRad={s.windAngleRad}
            windStrength={s.windStrength}
            pointOfSailFactor={s.pointOfSailFactor}
          />

          {s.spawnProtectionSec > 0 && s.lifeState === 'alive' && (
            <div className="bt-brass-plate min-w-[210px] px-3.5 py-1.5 text-center text-[11px] font-bold tracking-wider">
              <div>SAFE HARBOR SHIELD • {s.spawnProtectionSec.toFixed(1)}s</div>
              <div className="bt-gauge-track mt-1 h-1">
                <div
                  className="bt-gauge-fill bg-emerald-300 transition-transform duration-100 ease-linear"
                  style={{ transform: `scaleX(${Math.max(0, Math.min(1, s.spawnProtectionSec / 5))})` }}
                />
              </div>
            </div>
          )}

          {s.inSafeZone && (
            <div className="bt-brass-plate pointer-events-auto flex items-center gap-2.5 px-3.5 py-1 text-[11px] font-bold">
              <span>
                Safe Harbor{s.nearPortName ? `: ${s.nearPortName}` : ''}
              </span>
              {s.nearPortName && (
                <>
                  <span>• [F] Extract &amp; Repair</span>
                  {!drydockOpen && (
                    <button
                      type="button"
                      onClick={() => gameBus.emit('ui:toggleDrydock', true)}
                      className="bt-plank-btn px-2 py-0.5 text-[10px]"
                    >
                      Shipyard [B]
                    </button>
                  )}
                </>
              )}
            </div>
          )}

          {!s.nearPortName && s.nearbyChestCount > 0 && (
            <div className="bt-parchment-sheet bt-parchment-torn px-3.5 py-1 text-[11px] font-bold">
              {s.nearbyChestCount} Floating Chest(s) — Press [F] to Haul Aboard
            </div>
          )}

          {s.nearestEnemy && (
            <div className="bt-wood-oak relative flex min-w-[230px] items-center justify-between gap-3 border-[var(--bt-critical)] px-3.5 py-1.5 text-xs">
              <BrassRivetsOverlay />
              <div>
                <div className="font-pirate text-[10px] font-bold uppercase tracking-wider text-[#F09A8A]">
                  {s.nearestEnemy.label ?? s.nearestEnemy.role}
                </div>
                <div className="bt-gauge-track mt-1 w-28">
                  <div
                    className="bt-gauge-fill bg-[var(--bt-critical-bright)]"
                    style={{
                      transform: `scaleX(${Math.max(
                        0,
                        Math.min(1, s.nearestEnemy.hullHp / Math.max(1, s.nearestEnemy.maxHullHp))
                      )})`,
                    }}
                  />
                </div>
              </div>
              <div className="text-right text-[11px] tabular-nums">
                <div className="font-pirate font-bold text-[var(--bt-parchment)]">
                  {Math.round(s.nearestEnemy.distanceM)} m
                </div>
                <div className="text-[10px] text-[var(--bt-text-secondary)]">
                  {Math.ceil(s.nearestEnemy.hullHp)} HP
                </div>
              </div>
            </div>
          )}
        </div>

        {/* TOP RIGHT: Brass Currency Plate & Parchment Cargo Manifest (placed below collapsed debug bar) */}
        <div className="absolute right-3 top-9 flex flex-col items-end gap-1.5">
          <div className="bt-brass-plate flex items-center gap-2 px-3.5 py-1 text-xs font-extrabold tabular-nums">
            <DoubloonIconSvg className="h-4 w-4" />
            <span className="font-pirate">{s.bankedGold.toLocaleString()} g</span>
          </div>

          <div className="bt-parchment-sheet bt-parchment-torn px-3.5 py-1.5 text-right text-[11px] tabular-nums">
            <div className="font-bold">
              Cargo Hold: {s.carriedChests}/{s.maxCargo}
              {s.carriedGold > 0 ? ` (+${s.carriedGold} g)` : ''}
            </div>
            <div className="text-[10px] text-[#5C4630]">{s.statusMessage}</div>
          </div>
        </div>

        {/* BOTTOM LEFT: Brass Chart Instrument + Ship Condition Plaque */}
        <div className="absolute bottom-3 left-3 flex items-end gap-2.5">
          <TacticalMinimap snapshot={s} />

          <div className="bt-wood-oak relative w-[188px] px-3 py-2 text-xs">
            <BrassRivetsOverlay />
            <div className="flex items-center justify-between text-[11px] tabular-nums">
              <span className="font-pirate font-bold text-[var(--bt-parchment)]">Hull</span>
              <span>
                {Math.ceil(s.hullHp)}/{s.maxHullHp}
              </span>
            </div>
            <div className="bt-gauge-track mt-1">
              <div
                className={`bt-gauge-fill ${hullRatio < 0.28 ? 'bg-[var(--bt-critical-bright)]' : 'bg-[#557B72]'
                  }`}
                style={{ transform: `scaleX(${hullRatio})` }}
              />
            </div>

            <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums">
              <span className="font-pirate font-bold text-[var(--bt-parchment)]">Sails</span>
              <span>{Math.round(sailRatio * 100)}%</span>
            </div>
            <div className="bt-gauge-track mt-1">
              <div
                className="bt-gauge-fill bg-[var(--bt-gold-bright)]"
                style={{ transform: `scaleX(${sailRatio})` }}
              />
            </div>

            {(s.floodKg > 50 || s.isDraftDanger) && (
              <div className="mt-1.5 flex flex-wrap gap-1.5 text-[10px] font-bold text-[#F09A8A]">
                {s.floodKg > 50 && <span>FLOODING [R]</span>}
                {s.isDraftDanger && <span>SHOAL ({s.waterDepth.toFixed(1)}m)</span>}
              </div>
            )}
          </div>
        </div>

        {/* BOTTOM CENTER: Brass Ship Telegraph & Sailing Controls */}
        <div className="bt-brass-plate pointer-events-auto absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-4 px-4 py-2 text-xs tabular-nums">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#4A3214]">
              Speed
            </div>
            <div className="font-pirate text-base font-extrabold leading-tight">
              {s.speedMs.toFixed(1)} m/s
            </div>
          </div>

          <div className="border-l border-[#6E4E21] pl-3">
            <div className="text-[9px] font-bold uppercase tracking-wider text-[#4A3214]">
              Canvas [W/S]
            </div>
            <div className="font-bold">Sail {Math.round(s.sailLevel * 100)}%</div>
          </div>

          <div className="flex items-center gap-1.5 border-l border-[#6E4E21] pl-3">
            <AnchorIconSvg className="h-4 w-4" />
            <span className="text-[11px] font-bold">
              {s.anchorDropped ? (s.anchorRaising ? 'WEIGHING' : 'ANCHORED') : 'UNDERWAY'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => gameBus.emit('ui:toggleCamera', undefined)}
            className="bt-plank-btn px-2.5 py-1 text-[10px] font-bold"
          >
            [C] {s.cameraPreset}
          </button>
        </div>

        {/* BOTTOM RIGHT: Gun Deck Instrument (Port & Starboard Batteries + Shot Selector) */}
        <div className="bt-wood-oak pointer-events-auto absolute bottom-3 right-3 w-[256px] px-3.5 py-2.5 text-xs">
          <BrassRivetsOverlay />
          <div className="flex items-center justify-between text-[10px] text-[var(--bt-text-secondary)]">
            <span className="font-pirate flex items-center gap-1 font-bold text-[var(--bt-parchment)]">
              <CannonIconSvg className="h-3.5 w-3.5" />
              <span>Gun Deck ({activeAmmoName})</span>
            </span>
            <span className="tabular-nums">Timber: {s.timber}</span>
          </div>

          <div className="mt-1.5 grid grid-cols-2 gap-2.5 text-[10px] tabular-nums">
            <div>
              <div className="mb-0.5 flex justify-between">
                <span>Port [Q]</span>
                <span className={portReady ? 'font-bold text-[var(--bt-gold-bright)]' : ''}>
                  {portReady ? 'READY' : `${s.portCooldown.toFixed(1)}s`}
                </span>
              </div>
              <div className="bt-gauge-track">
                <div
                  className={`bt-gauge-fill ${portReady ? 'bg-[var(--bt-gold-bright)]' : 'bg-[#557B72]'}`}
                  style={{ transform: `scaleX(${portReadyRatio})` }}
                />
              </div>
            </div>

            <div>
              <div className="mb-0.5 flex justify-between">
                <span>Stbd [E]</span>
                <span className={stbdReady ? 'font-bold text-[var(--bt-gold-bright)]' : ''}>
                  {stbdReady ? 'READY' : `${s.starboardCooldown.toFixed(1)}s`}
                </span>
              </div>
              <div className="bt-gauge-track">
                <div
                  className={`bt-gauge-fill ${stbdReady ? 'bg-[var(--bt-gold-bright)]' : 'bg-[#557B72]'}`}
                  style={{ transform: `scaleX(${stbdReadyRatio})` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-3 gap-1 text-[10px]">
            {(['roundshot', 'chainshot', 'grapeshot'] as const).map((ammo, idx) => (
              <button
                key={ammo}
                type="button"
                onClick={() => gameBus.emit('ui:setAmmo', ammo)}
                className={
                  s.selectedAmmo === ammo
                    ? 'bt-brass-btn py-0.5 text-[10px]'
                    : 'bt-iron-btn py-0.5 text-[10px]'
                }
              >
                [{idx + 1}] {AMMO_SPECS[ammo].name.slice(0, 5)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isDead && (
        <DeathOverlay
          lifeState={s.lifeState as 'sinking' | 'dead'}
          respawnSec={s.respawnSec}
          sunkBy={s.sunkBy}
        />
      )}
    </div>
  );
}
