import type { ShipSpec } from "../constants/ShipSpecs";


export interface WindState {
    /** Angle in radians the wind blows TOWARD (0 = -Z North) */
    angleRad: number;
    /** Unit direction X (derived from angleRad) */
    dirX: number;
    /** Unit direction Z (derived from angleRad) */
    dirZ: number;
    /** Wind strength scalar (e.g. 0.5 calm -> 1.0 trade -> 1.5 squall) */
    strength: number;
}

export function createWindState(angleRad = Math.PI * 0.25, strength = 1.0): WindState {
    return {
        angleRad,
        dirX: -Math.sin(angleRad),
        dirZ: -Math.cos(angleRad),
        strength,
    };
}

export function setWindAngle(wind: WindState, angleRad: number): void {
    wind.angleRad = angleRad;
    wind.dirX = -Math.sin(angleRad);
    wind.dirZ = -Math.cos(angleRad);
}

export function getPointOfSailFactor(
    shipYaw: number,
    wind: WindState,
    spec: ShipSpec
): number {
    const fwdX = -Math.sin(shipYaw);
    const fwdZ = -Math.cos(shipYaw);

    // +1 = pure tailwind, 0 = beam reach, -1 = pure headwind
    const alignment = fwdX * wind.dirX + fwdZ * wind.dirZ;

    if (alignment >= 0) {
        // Beam Reach (~0.95) -> Tailwind (spec.tailwindEfficiency)
        return 0.95 + (spec.tailwindEfficiency - 0.95) * alignment;
    }

    // Close-hauled -> In Irons (headwind)
    const intoWind = -alignment; // 0 at beam -> 1 straight into wind
    const smooth = intoWind * intoWind; // forgiving near 70°, sharp drop near 0-35°
    return 0.95 + (spec.headwindEfficiency - 0.95) * smooth;
}