import { useGameStore } from '../store/useGameStore';
import { GameHud } from './hud/GameHud';
import { LobbyView } from './lobby/LobbyView';
import { MainMenuView } from './main-menu/MainMenuView';
import { PauseMenuModal } from './menus/PauseMenuModal';
import { NotificationOverlay } from './notifications/NotificationOverlay';
import { ShipyardView } from './shipyard/ShipyardView';

export function GameUI() {
  const screen = useGameStore((st) => st.screen);

  return (
    <div id="game-ui" className="pointer-events-none fixed inset-0 z-10">
      {screen === 'MAIN_MENU' && <MainMenuView />}
      {screen === 'LOBBY' && <LobbyView />}
      <ShipyardView />
      {screen === 'PLAYING' && <GameHud />}
      {screen === 'PAUSED' && <PauseMenuModal />}
      <NotificationOverlay />
    </div>
  );
}
