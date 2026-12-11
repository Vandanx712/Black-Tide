import { createRoot } from 'react-dom/client';
import { gameBus } from '../engine/EventBus';
import { useGameStore } from '../store/useGameStore';
import { GameUI } from './GameUI';

export function mountGameUI(): () => void {
    const container = document.getElementById('ui-root');
    if (!container) throw new Error('Missing #ui-root');

    const unsubSnap = gameBus.on('hud:snapshot', (snap) => {
        useGameStore.getState().setSnapshot(snap);
    });
    const unsubDry = gameBus.on('ui:toggleDrydock', (open) => {
        useGameStore.getState().setDrydockOpen(open);
    });

    const root = createRoot(container);
    root.render(<GameUI />);

    return () => {
        unsubSnap();
        unsubDry();
        root.unmount();
    };
}