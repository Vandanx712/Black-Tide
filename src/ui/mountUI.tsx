import { createRoot } from 'react-dom/client';
import { gameBus } from '../engine/EventBus';
import { useGameStore } from '../store/useGameStore';
import { GameUI } from './GameUI';
import { notificationManager } from './notifications/NotificationManager';

export function mountGameUI(): () => void {
  const container = document.getElementById('ui-root');
  if (!container) throw new Error('Missing #ui-root');

  const unsubSnap = gameBus.on('hud:snapshot', (snap) => {
    useGameStore.getState().setSnapshot(snap);
  });
  const unsubDry = gameBus.on('ui:toggleDrydock', (open) => {
    useGameStore.getState().setDrydockOpen(open);
  });
  const unsubScreen = gameBus.on('ui:setScreen', (screen) => {
    useGameStore.getState().setScreen(screen);
  });
  const unsubTab = gameBus.on('ui:openPauseTab', (tab) => {
    useGameStore.getState().setPauseTab(tab);
  });

  const root = createRoot(container);
  root.render(<GameUI />);

  return () => {
    unsubSnap();
    unsubDry();
    unsubScreen();
    unsubTab();
    notificationManager.dispose();
    root.unmount();
  };
}
