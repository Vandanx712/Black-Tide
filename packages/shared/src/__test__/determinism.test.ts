import { describe, expect, it } from 'vitest';
import {
    createArchipelago,
    createShipSimState,
    createWaveSet,
    createWindState,
    getWaveHeightAt,
    stepSailLevel,
    stepShipPhysics,
} from '../index';

describe('Headless Simulation Determinism', () => {
    it('generates identical archipelago islands and depths from the same seed', () => {
        const worldA = createArchipelago(1715);
        const worldB = createArchipelago(1715);

        expect(worldA.islands).toEqual(worldB.islands);
        expect(worldA.getWaterDepthAt(150, -200)).toBe(worldB.getWaterDepthAt(150, -200));
        expect(getWaveHeightAt(42, -88, 12.5, createWaveSet())).toBe(
            getWaveHeightAt(42, -88, 12.5, createWaveSet())
        );
    });

    it('produces bit-for-bit identical ship trajectories for identical fixed timesteps', () => {
        const world = createArchipelago(1715);
        const windA = createWindState(Math.PI * 0.25, 1.0);
        const windB = createWindState(Math.PI * 0.25, 1.0);

        const shipA = createShipSimState('sloop');
        const shipB = createShipSimState('sloop');
        stepSailLevel(shipA, 1); // Full sails (1.0)                                                                                                                         
        stepSailLevel(shipB, 1);

        const FIXED_DT = 1 / 60;
        for (let tick = 0; tick < 600; tick++) {
            const steer = tick > 180 && tick < 360 ? 0.8 : 0;
            stepShipPhysics(shipA, { steer }, windA, FIXED_DT, 0, 1, world);
            stepShipPhysics(shipB, { steer }, windB, FIXED_DT, 0, 1, world);
        }

        expect(shipA).toEqual(shipB);
        expect(shipA.x).not.toBe(0); // sanity check: ship actually sailed                                                                                                   
    });

    it('shows why 20Hz servers must substep at 1/60 instead of passing dt = 1/20', () => {
        const world = createArchipelago(1715);
        const wind = createWindState(Math.PI * 0.25, 1.0);
        const ship60 = createShipSimState('sloop');
        const ship20 = createShipSimState('sloop');

        // 10 seconds at 60Hz (600 steps) vs 20Hz (200 steps)                                                                                                                
        for (let i = 0; i < 600; i++) {
            stepShipPhysics(ship60, { steer: 0.5 }, wind, 1 / 60, 0, 1, world);
        }
        for (let i = 0; i < 200; i++) {
            stepShipPhysics(ship20, { steer: 0.5 }, wind, 1 / 20, 0, 1, world);
        }

        // Notice they diverge if dt differs -> server must run 3 x (1/60) substeps per 20Hz tick!                                                                           
        expect(ship60.x).not.toBe(ship20.x);
    });
});                  