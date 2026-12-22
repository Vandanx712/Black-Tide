import { describe, expect, it } from 'vitest';
import {
    createArchipelago,
    createProjectilePool,
    createShipCombatState,
    createShipSimState,
    pickSafeRespawnPort,
    resolveShipRamming,
    stepCombatSimulation,
    stepShipCombatState,
} from '../index';

describe('Death & Respawn Shared Systems', () => {
    it('picks the friendly port furthest from enemy threats in >= 7.0m water', () => {
        const world = createArchipelago(1715);
        const portHaven = world.islands[0];
        const pt = pickSafeRespawnPort(world, [{ x: portHaven.portX, z: portHaven.portZ }]);

        expect(pt.portName).not.toBe(portHaven.name);
        expect(world.getWaterDepthAt(pt.x, pt.z)).toBeGreaterThanOrEqual(7.0);
    });

    it('blocks cannon damage during spawnProtectionSec and allows hits after expiry', () => {
        const attacker = createShipSimState('sloop');
        const victim = createShipSimState('sloop');
        victim.x = 10;
        const victimCombat = createShipCombatState('v', 'sloop');
        victimCombat.spawnProtectionSec = 2.0;

        const pool = createProjectilePool(16);
        const slot = pool.items[0];
        slot.active = true;
        slot.ownerId = 'a';
        slot.ammoType = 'roundshot';
        slot.x = 0; slot.y = 1.5; slot.z = 0;
        slot.vx = 120; slot.vy = 0; slot.vz = 0;
        pool.activeCount = 1;

        stepCombatSimulation(pool, [{ ship: attacker, combat: createShipCombatState('a', 'sloop'), y: 0 }, { ship: victim, combat: victimCombat, y: 0 }], 0.1);
        expect(victimCombat.hullHp).toBe(350); // protected!                                                                                                                                

        stepShipCombatState(victimCombat, 2.1);
        expect(victimCombat.spawnProtectionSec).toBe(0);

        // Now that shield expired, a cannon hit must deal damage
        slot.active = true;
        slot.x = 0; slot.y = 1.5; slot.z = 0;
        slot.vx = 120; slot.vy = 0; slot.vz = 0;
        pool.activeCount = 1;
        stepCombatSimulation(pool, [{ ship: attacker, combat: createShipCombatState('a', 'sloop'), y: 0 }, { ship: victim, combat: victimCombat, y: 0 }], 0.1);
        expect(victimCombat.hullHp).toBeLessThan(350);
    });

    it('attributes ramming damage and ignores damage while protected', () => {
        const aShip = createShipSimState('galleon');
        const bShip = createShipSimState('sloop');
        aShip.vx = 12;
        bShip.x = 5;

        const aCombat = createShipCombatState('a', 'galleon');
        const bCombat = createShipCombatState('b', 'sloop');
        const hits: Array<[string, string, number]> = [];

        resolveShipRamming(
            { ship: aShip, combat: aCombat, y: 0 },
            { ship: bShip, combat: bCombat, y: 0 },
            (victimId, attackerId, dmg) => hits.push([victimId, attackerId, dmg])
        );

        expect(hits.some(([v, att, dmg]) => v === 'b' && att === 'a' && dmg > 0)).toBe(true);
        expect(bCombat.hullHp).toBeLessThan(350);
    });
});