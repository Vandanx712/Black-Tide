import { useEffect, useState, type FormEvent } from 'react';
import { gameBus } from '../../engine/EventBus';
import { SHIP_CARGO_CAPACITY, SHIP_SPECS, type ShipClassId } from '@black-tide/shared';
import {
  fetchLeaderboard,
  fetchMyProfile,
  loginCaptain,
  registerCaptain,
} from '../../net/apiClient';
import { getShipLevel, SHIP_PRICES, useGameStore } from '../../store/useGameStore';
import { normalizeWsUrl } from '../../net/NetworkClient';
import {
  AnchorIconSvg,
  BrassRivetsOverlay,
  CompassRoseSvg,
  DoubloonIconSvg,
  RopeHangerSvg,
  ShipSilhouetteSvg,
  WaxSealSvg,
} from '../components/NauticalArt';

export function LobbyView() {
  const screen = useGameStore((s) => s.screen);
  const profile = useGameStore((s) => s.profile);
  const auth = useGameStore((s) => s.auth);
  const lobby = useGameStore((s) => s.lobby);
  const updateLobby = useGameStore((s) => s.updateLobby);
  const setAuth = useGameStore((s) => s.setAuth);
  const logout = useGameStore((s) => s.logout);
  const applyServerProfile = useGameStore((s) => s.applyServerProfile);

  const [inviteCopied, setInviteCopied] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [leaderboard, setLeaderboard] = useState<Array<{ username: string; infamy: number }>>([]);

  useEffect(() => {
    if (screen !== 'LOBBY') return;
    void fetchLeaderboard()
      .then(setLeaderboard)
      .catch(() => {});
  }, [screen]);

  if (screen !== 'LOBBY') return null;

  const shipIds: ShipClassId[] = ['sloop', 'brigantine', 'galleon'];
  const activeSpec = SHIP_SPECS[profile.shipClass];
  const shipLevel = getShipLevel(profile.upgrades);

  const handleConnect = (): void => {
    const normalized = normalizeWsUrl(lobby.serverUrl);
    if (!normalized.startsWith('ws://') && !normalized.startsWith('wss://')) {
      updateLobby({
        status: 'unavailable',
        statusDetail: 'Invalid server URL (enter a ws://, wss://, or https:// host).',
      });
      return;
    }
    updateLobby({ serverUrl: normalized });
    gameBus.emit('ui:connectLobby', normalized);
  };

  const handleCopyInvite = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/?mp=1&ws=${encodeURIComponent(lobby.serverUrl)}`,
      );
      setInviteCopied(true);
      window.setTimeout(() => setInviteCopied(false), 2000);
    } catch {
      setInviteCopied(false);
    }
  };

  const handleAuthSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = authMode === 'register'
        ? await registerCaptain(username.trim(), password)
        : await loginCaptain(username.trim(), password);
      setAuth(res.token, res.user);
      const serverProfile = await fetchMyProfile(res.token);
      applyServerProfile(serverProfile);
      setPassword('');
      gameBus.emit('ui:notify', {
        dedupeKey: 'auth:signed-in',
        category: 'success',
        title: authMode === 'register' ? 'COMMISSION ISSUED' : 'WELCOME ABOARD',
        detail: `Signed in as ${res.user.username} (${serverProfile.bankedGold.toLocaleString()} g).`,
      });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setAuthLoading(false);
    }
  };

  const statusTone =
    lobby.status === 'connected'
      ? 'text-[#8EC7B9]'
      : lobby.status === 'connecting'
        ? 'text-[#E3BC78]'
        : 'text-[#F0A092]';

  return (
    <div
      id="lobby"
      className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4 shadow-[inset_0_0_96px_rgba(12,7,4,0.88)] md:px-7 md:py-5"
    >
      {/* Top Mahogany Header Strip */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto flex flex-col items-start">
          <RopeHangerSvg className="ml-6 h-3.5 w-24" />
          <div className="bt-wood-table bt-plank-carved relative flex items-center gap-3 px-5 py-2.5">
            <BrassRivetsOverlay />
            <CompassRoseSvg className="h-7 w-7 text-[var(--bt-gold-bright)]" />
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-[var(--bt-gold-bright)]">
                Captain&apos;s Voyage Preparation Table
              </p>
              <h2 className="font-pirate text-xl font-bold tracking-wider text-[var(--bt-parchment)]">
                HARBOR MUSTER &amp; CHARTER
              </h2>
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex items-center gap-3">
          <div className="bt-wood-oak flex items-center gap-2 px-3.5 py-2 text-xs">
            <span
              className={`h-2 w-2 rounded-full ${
                lobby.status === 'connected'
                  ? 'bg-[#6DBFA8]'
                  : lobby.status === 'connecting'
                    ? 'bg-[#E3BC78]'
                    : 'bg-[#C7564C]'
              }`}
            />
            <span className={`font-semibold uppercase tracking-wider ${statusTone}`}>
              Server: {lobby.status}
            </span>
          </div>
          <button
            type="button"
            onClick={() => gameBus.emit('ui:setScreen', 'MAIN_MENU')}
            className="bt-plank-btn bt-plank-carved px-4 py-2 font-pirate text-xs font-bold tracking-wider"
          >
            Back to Menu
          </button>
        </div>
      </div>

      {/* Main 3-Zone Table Layout: Sailor Roster | Open Live 3D Ship | Parchment Voyage Orders */}
      <div className="my-2 grid min-h-0 flex-1 grid-cols-1 items-center gap-4 lg:grid-cols-12">
        {/* LEFT: Sailor Cards & Signal Telegraph */}
        <div className="pointer-events-auto flex max-h-[68vh] flex-col gap-3 overflow-y-auto pr-1 lg:col-span-4">
          <section className="bt-wood-table relative p-4 text-xs">
            <BrassRivetsOverlay />
            <div className="flex items-center justify-between border-b border-[#6E4E28]/60 pb-2">
              <h3 className="font-pirate text-sm font-bold tracking-wider text-[var(--bt-parchment)]">
                Crew Muster Cards
              </h3>
              <span className="text-[10px] uppercase tracking-widest text-[var(--bt-gold-bright)]">
                Quarters Log
              </span>
            </div>

            {/* Active Captain Sailor Card */}
            <div className="bt-parchment-sheet mt-3 flex items-center justify-between gap-2 px-3 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center border border-[#7B592B] bg-[#C9B080] text-[#2B1D10]">
                  <AnchorIconSvg className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-pirate truncate text-xs font-bold text-[#24160A]">
                    {profile.captainName} (You)
                  </div>
                  <div className="text-[11px] font-medium text-[#523B24]">
                    {activeSpec.name} • Lv.{shipLevel} • {lobby.status === 'connected' ? 'Online Shard' : 'Local'}
                  </div>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {lobby.localReady && <WaxSealSvg variant="gold" className="h-6 w-6" />}
                <span
                  className={`border px-2 py-0.5 font-pirate text-[10px] font-bold uppercase ${
                    lobby.localReady
                      ? 'border-[#3C5D54] bg-[#557B72] text-[#F2E9D6]'
                      : 'border-[#7B592B] bg-[#C5AD7D] text-[#3B2916]'
                  }`}
                >
                  {lobby.localReady ? 'Ready' : 'Preparing'}
                </span>
              </div>
            </div>

            {/* Live Connected Remote Captains */}
            {lobby.status === 'connected' ? (
              lobby.peers.length > 0 ? (
                <div className="mt-2.5 space-y-1.5">
                  {lobby.peers.map((peer) => (
                    <div
                      key={peer.id}
                      className="bt-parchment-sheet flex items-center justify-between px-3 py-1.5 text-[#24160A]"
                    >
                      <span className="font-pirate text-xs font-bold">{peer.name}</span>
                      <span className="text-[11px] text-[#523B24]">
                        {SHIP_SPECS[peer.shipClass].name} • Online
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-2.5 border border-dashed border-[#6DBFA8]/60 bg-[#1B120C]/75 px-3 py-2 text-[11px] leading-snug text-[#8EC7B9]">
                  Connected to shard — waiting for other captains to join (or share Invite link).
                </div>
              )
            ) : (
              <div className="mt-2.5 border border-dashed border-[#8A6430]/70 bg-[#1B120C]/75 px-3 py-2 text-[11px] leading-snug text-[#C9BA9E]">
                Connect below to see live sailors in the shard, or launch Solo immediately.
              </div>
            )}

            <div className="mt-3 flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => updateLobby({ localReady: !lobby.localReady })}
                className={
                  lobby.localReady
                    ? 'bt-brass-btn min-w-0 flex-1 py-1.5 font-pirate text-xs font-bold tracking-wider'
                    : 'bt-plank-btn min-w-0 flex-1 py-1.5 font-pirate text-xs font-bold tracking-wider'
                }
              >
                {lobby.localReady ? 'Ready for Sea' : 'Mark Ready'}
              </button>
              <button
                type="button"
                disabled={lobby.status !== 'connected'}
                title={
                  lobby.status !== 'connected'
                    ? 'Connect to a multiplayer server first'
                    : 'Copy shard invite link'
                }
                onClick={handleCopyInvite}
                className="bt-plank-btn shrink-0 px-3 py-1.5 text-xs"
              >
                {inviteCopied ? 'Copied' : 'Invite'}
              </button>
            </div>
          </section>

          {/* Admiralty Account (Register / Login / Profile) */}
          <section className="bt-wood-table relative min-w-0 p-4 text-xs">
            <BrassRivetsOverlay />
            <div className="flex items-center justify-between border-b border-[#6E4E28]/60 pb-2">
              <h3 className="font-pirate text-sm font-bold tracking-wider text-[var(--bt-parchment)]">
                Admiralty Ledger
              </h3>
              <span className="text-[10px] uppercase tracking-widest text-[var(--bt-gold-bright)]">
                {auth.user ? 'Verified' : 'Guest'}
              </span>
            </div>

            {auth.user ? (
              <div className="mt-3 space-y-2">
                <div className="bt-parchment-sheet flex items-center justify-between px-3 py-2 text-[#24160A]">
                  <div>
                    <div className="font-pirate text-xs font-bold">{auth.user.username}</div>
                    <div className="text-[10px] text-[#5C4630]">
                      PostgreSQL Vault • {profile.bankedGold.toLocaleString()} g
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={logout}
                    className="bt-iron-btn px-2.5 py-1 text-[11px]"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleAuthSubmit} className="mt-3 space-y-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => { setAuthMode('login'); setAuthError(null); }}
                    className={authMode === 'login' ? 'bt-brass-btn py-1 font-pirate text-[11px] font-bold' : 'bt-plank-btn py-1 font-pirate text-[11px]'}
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthMode('register'); setAuthError(null); }}
                    className={authMode === 'register' ? 'bt-brass-btn py-1 font-pirate text-[11px] font-bold' : 'bt-plank-btn py-1 font-pirate text-[11px]'}
                  >
                    Register
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={20}
                  placeholder="Captain Username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full border border-[#7E5B2A] bg-[#120D09] px-2.5 py-1.5 text-xs text-[var(--bt-text-primary)] outline-none focus:border-[var(--bt-gold-bright)]"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  maxLength={128}
                  placeholder="Passphrase (min 6 chars)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-[#7E5B2A] bg-[#120D09] px-2.5 py-1.5 text-xs text-[var(--bt-text-primary)] outline-none focus:border-[var(--bt-gold-bright)]"
                />
                {authError && (
                  <p className="text-[11px] text-[#F0A092]">{authError}</p>
                )}
                <button
                  type="submit"
                  disabled={authLoading}
                  className="bt-brass-btn w-full py-1.5 font-pirate text-xs font-bold tracking-wider disabled:opacity-60"
                >
                  {authLoading
                    ? 'Signing...'
                    : authMode === 'register'
                      ? 'Create Commission'
                      : 'Sign In'}
                </button>
              </form>
            )}

            {leaderboard.length > 0 && (
              <div className="mt-3 border-t border-[#6E4E28]/60 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-[var(--bt-gold-bright)]">
                  Top Infamy (Redis)
                </div>
                <ul className="mt-1 space-y-0.5 text-[11px] text-[#D8C7A8]">
                  {leaderboard.slice(0, 5).map((row, idx) => (
                    <li key={row.username} className="flex justify-between">
                      <span>{idx + 1}. {row.username}</span>
                      <span className="tabular-nums text-[var(--bt-gold-bright)]">{row.infamy}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Harbor Telegraph / Authoritative Server Link */}
          <section className="bt-wood-oak relative min-w-0 p-4 text-xs">
            <BrassRivetsOverlay />
            <h3 className="font-pirate text-sm font-bold tracking-wider text-[var(--bt-parchment)]">
              Harbor Signal Telegraph
            </h3>
            <label className="mt-2 block text-[10px] font-semibold uppercase tracking-widest text-[var(--bt-gold-bright)]">
              Authoritative Server URL
            </label>
            <div className="mt-1.5 flex min-w-0 gap-2">
              <input
                type="text"
                size={1}
                value={lobby.serverUrl}
                onChange={(e) => updateLobby({ serverUrl: e.target.value })}
                className="w-full min-w-0 flex-1 border border-[#7E5B2A] bg-[#120D09] px-2.5 py-1.5 text-xs text-[var(--bt-text-primary)] outline-none focus:border-[var(--bt-gold-bright)]"
              />
              {lobby.status === 'connected' ? (
                <button
                  type="button"
                  onClick={() => gameBus.emit('ui:disconnectLobby', undefined)}
                  className="bt-iron-btn shrink-0 px-3 py-1.5 text-xs"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  disabled={lobby.status === 'connecting'}
                  onClick={handleConnect}
                  className="bt-plank-btn shrink-0 px-3 py-1.5 text-xs"
                >
                  {lobby.status === 'connecting' ? 'Dialing...' : 'Connect'}
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] leading-snug text-[var(--bt-text-secondary)]">
              {lobby.statusDetail}
            </p>
          </section>
        </div>

        {/* CENTER: Open Viewport onto Live 3D Ship + Miniature Hull Switcher */}
        <div className="flex h-full min-h-[240px] flex-col items-center justify-between py-1 lg:col-span-4">
          <div className="bt-brass-plate px-4 py-1 text-[10px] font-bold uppercase tracking-[0.22em]">
            Vessel on the Ways • {activeSpec.name}
          </div>

          <div className="pointer-events-auto mt-auto w-full max-w-md">
            <div className="bt-wood-oak relative p-2.5">
              <BrassRivetsOverlay />
              <div className="grid grid-cols-3 gap-2">
                {shipIds.map((id) => {
                  const spec = SHIP_SPECS[id];
                  const owned = profile.unlockedShips.includes(id);
                  const selected = profile.shipClass === id;
                  const price = SHIP_PRICES[id];
                  const canAfford = profile.bankedGold >= price;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={!owned && !canAfford}
                      onClick={() => gameBus.emit('ui:selectShip', id)}
                      className={`border px-2 py-2 text-center transition ${
                        selected
                          ? 'border-[#DFB874] bg-[#462F1B] text-[#FFF1D6]'
                          : 'border-[#563D26] bg-[#1F150D] text-[#CBB898] hover:border-[#A77B3C] disabled:opacity-45'
                      }`}
                    >
                      <ShipSilhouetteSvg
                        shipClass={id}
                        className="mx-auto h-7 w-16 text-current"
                      />
                      <div className="font-pirate mt-1 text-[11px] font-bold">{spec.name}</div>
                      <div className="text-[10px] text-[#D8A95A]">
                        {selected ? 'Active' : owned ? 'Owned' : `${price} g`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: Torn Parchment Voyage Orders & Ship Specification Manifest */}
        <aside className="pointer-events-auto max-h-[68vh] overflow-y-auto lg:col-span-4">
          <div className="bt-parchment-sheet bt-parchment-torn p-5 text-xs">
            <div className="flex items-start justify-between gap-2 border-b border-[#7B592B]/55 pb-2.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#6B4A23]">
                  Signed Charter Orders
                </p>
                <h3 className="font-pirate text-lg font-bold text-[#24160A]">
                  {activeSpec.name} Manifest
                </h3>
              </div>
              <WaxSealSvg variant={lobby.localReady ? 'gold' : 'crimson'} className="h-9 w-9 shrink-0" />
            </div>

            <div className="mt-3 flex items-center justify-between border border-[#8A6430]/55 bg-[#D1B989]/65 px-3 py-1.5">
              <span className="font-pirate text-[11px] font-bold uppercase text-[#4B341C]">
                Voyage Waters
              </span>
              <span className="font-semibold text-[#24160A]">Archipelago Sea (12 Islands)</span>
            </div>

            <div className="mt-2 flex items-center justify-between border border-[#8A6430]/55 bg-[#D1B989]/65 px-3 py-1.5">
              <span className="font-pirate text-[11px] font-bold uppercase text-[#4B341C]">
                Captain&apos;s Purse
              </span>
              <span className="flex items-center gap-1.5 font-bold tabular-nums text-[#24160A]">
                <DoubloonIconSvg className="h-3.5 w-3.5" />
                {profile.bankedGold.toLocaleString()} g
              </span>
            </div>

            <hr className="bt-rope-divider my-3" />

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Hull Scantlings</span>
                <div className="font-bold tabular-nums text-[#24160A]">{activeSpec.maxHullHp} HP</div>
              </div>
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Broadside Battery</span>
                <div className="font-bold tabular-nums text-[#24160A]">
                  {activeSpec.cannonsPerSide * 2} Guns
                </div>
              </div>
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Displacement</span>
                <div className="font-bold tabular-nums text-[#24160A]">
                  {(activeSpec.baseMassKg / 1000).toFixed(0)} Tons
                </div>
              </div>
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Cargo Hold</span>
                <div className="font-bold tabular-nums text-[#24160A]">
                  {SHIP_CARGO_CAPACITY[activeSpec.id]} Chests
                </div>
              </div>
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Reload Base</span>
                <div className="font-bold tabular-nums text-[#24160A]">
                  {activeSpec.reloadTimeSec.toFixed(1)} s
                </div>
              </div>
              <div className="border-b border-[#8A6430]/40 pb-1">
                <span className="text-[#5C4630]">Wind Pointing</span>
                <div className="font-bold tabular-nums text-[#24160A]">
                  {Math.round(activeSpec.headwindEfficiency * 100)}% / {Math.round(activeSpec.tailwindEfficiency * 100)}%
                </div>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Bottom Mahogany Launch Bar */}
      <div className="pointer-events-auto bt-wood-table relative flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs">
        <BrassRivetsOverlay />
        <span className="text-[11px] text-[#D2C2A2]">
          {lobby.status === 'connected'
            ? 'Multiplayer shard ready for departure.'
            : 'No live multiplayer server connected — launching enters Solo Archipelago simulation.'}
        </span>
        <button
          type="button"
          onClick={() => gameBus.emit('ui:setSail', { mode: 'continue' })}
          className="bt-brass-btn bt-plank-carved px-7 py-2 font-pirate text-sm font-bold tracking-widest"
        >
          {lobby.status === 'connected' ? 'Join Voyage' : 'Join Voyage (Solo)'}
        </button>
      </div>
    </div>
  );
}
