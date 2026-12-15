import { setWindAngle, type WindState } from '../math/WindSystem';

export type WeatherStateId = 'Calm' | 'TradeWind' | 'FogBank' | 'StormSquall';

export interface WeatherSpec {
    fogDensity: number;
    windMultiplier: number;
    waveScale: number;
    stormDarkness: number;
    rainIntensity: number;
    cloudCoverage: number;
    visibility: number;
    foamIntensity: number;
}

export const WEATHER_SPECS: Record<WeatherStateId, WeatherSpec> = {
    Calm: {
        fogDensity: 0.00038,
        windMultiplier: 0.58,
        waveScale: 0.22,
        stormDarkness: 0.0,
        rainIntensity: 0.0,
        cloudCoverage: 0.25,
        visibility: 1.0,
        foamIntensity: 0.35,
    },
    TradeWind: {
        fogDensity: 0.00055,
        windMultiplier: 1.0,
        waveScale: 0.45,
        stormDarkness: 0.08,
        rainIntensity: 0.0,
        cloudCoverage: 0.48,
        visibility: 0.92,
        foamIntensity: 0.65,
    },
    FogBank: {
        fogDensity: 0.0034,
        windMultiplier: 0.72,
        waveScale: 0.3,
        stormDarkness: 0.36,
        rainIntensity: 0.06,
        cloudCoverage: 0.75,
        visibility: 0.25,
        foamIntensity: 0.45,
    },
    StormSquall: {
        fogDensity: 0.00185,
        windMultiplier: 1.6,
        waveScale: 1.18,
        stormDarkness: 0.82,
        rainIntensity: 0.92,
        cloudCoverage: 0.96,
        visibility: 0.42,
        foamIntensity: 1.35,
    },
};

export const FULL_DAY_SECONDS = 1440; // 24 real minutes = 1 in-game day

/**
 * Compact server-authoritative environment snapshot sent over the network.
 * Clients derive all visual sky, clouds, rain, and ocean waves locally from this state.
 */
export interface AuthoritativeEnvironmentSnapshot {
    worldTime: number;      // 0..1 normalized time of day
    weather: WeatherStateId;
    windAngleRad: number;   // direction wind blows toward
    windSpeed: number;      // wind strength scalar
    waveScale: number;      // smoothed gameplay wave amplitude scale
    stormIntensity: number; // 0..1 smoothed storm darkness/intensity
    timestamp: number;      // server simulation timestamp (seconds)
}

export interface EnvironmentSimulationState {
    timeOfDay: number;
    daySpeedMultiplier: number;
    weather: WeatherStateId;
    simTime: number;

    // Smoothed shared scalars (pure numbers, zero Three.js dependency)
    fogDensity: number;
    windMultiplier: number;
    waveScale: number;
    stormIntensity: number;
    rainIntensity: number;
    cloudCoverage: number;
    visibility: number;
    foamIntensity: number;

    // Target overrides when synced from authoritative server snapshot
    targetWindAngleRad: number;
    hasAuthoritativeSync: boolean;
}

export function createEnvironmentState(
    initialWeather: WeatherStateId = 'TradeWind',
    initialTimeOfDay = 0.38
): EnvironmentSimulationState {
    const spec = WEATHER_SPECS[initialWeather];
    return {
        timeOfDay: initialTimeOfDay,
        daySpeedMultiplier: 1.0,
        weather: initialWeather,
        simTime: 0,
        fogDensity: spec.fogDensity,
        windMultiplier: spec.windMultiplier,
        waveScale: spec.waveScale,
        stormIntensity: spec.stormDarkness,
        rainIntensity: spec.rainIntensity,
        cloudCoverage: spec.cloudCoverage,
        visibility: spec.visibility,
        foamIntensity: spec.foamIntensity,
        targetWindAngleRad: Math.PI * 0.25,
        hasAuthoritativeSync: false,
    };
}

function lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
}

/**
 * Shortest-angle interpolation on [-PI, PI] for smooth wind direction shifts.
 */
function lerpAngle(current: number, target: number, t: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * t;
}

/**
 * Advances authoritative or local environment simulation at fixed dt.
 * Smoothly interpolates weather scalars and updates WindState.
 */
export function stepEnvironmentSimulation(
    env: EnvironmentSimulationState,
    wind: WindState,
    dt: number
): void {
    env.simTime += dt;
    env.timeOfDay = (env.timeOfDay + (dt * env.daySpeedMultiplier) / FULL_DAY_SECONDS) % 1;
    if (env.timeOfDay < 0) env.timeOfDay += 1;

    const target = WEATHER_SPECS[env.weather];
    const blend = 1 - Math.exp(-0.85 * dt);

    env.fogDensity = lerp(env.fogDensity, target.fogDensity, blend);
    env.windMultiplier = lerp(env.windMultiplier, target.windMultiplier, blend);
    env.waveScale = lerp(env.waveScale, target.waveScale, blend);
    env.stormIntensity = lerp(env.stormIntensity, target.stormDarkness, blend);
    env.rainIntensity = lerp(env.rainIntensity, target.rainIntensity, blend);
    env.cloudCoverage = lerp(env.cloudCoverage, target.cloudCoverage, blend);
    env.visibility = lerp(env.visibility, target.visibility, blend);
    env.foamIntensity = lerp(env.foamIntensity, target.foamIntensity, blend);

    if (env.hasAuthoritativeSync) {
        const nextAngle = lerpAngle(wind.angleRad, env.targetWindAngleRad, blend);
        setWindAngle(wind, nextAngle);
    }
    wind.strength = env.windMultiplier;
}

export function captureEnvironmentSnapshot(
    env: EnvironmentSimulationState,
    wind: WindState,
    out: AuthoritativeEnvironmentSnapshot
): AuthoritativeEnvironmentSnapshot {
    out.worldTime = env.timeOfDay;
    out.weather = env.weather;
    out.windAngleRad = wind.angleRad;
    out.windSpeed = env.windMultiplier;
    out.waveScale = env.waveScale;
    out.stormIntensity = env.stormIntensity;
    out.timestamp = env.simTime;
    return out;
}

export function applyAuthoritativeEnvironmentSnapshot(
    env: EnvironmentSimulationState,
    wind: WindState,
    snapshot: AuthoritativeEnvironmentSnapshot
): void {
    env.timeOfDay = snapshot.worldTime;
    env.weather = snapshot.weather;
    env.targetWindAngleRad = snapshot.windAngleRad;
    env.hasAuthoritativeSync = true;
    env.windMultiplier = snapshot.windSpeed;
    env.waveScale = snapshot.waveScale;
    env.stormIntensity = snapshot.stormIntensity;
    env.simTime = snapshot.timestamp;
    setWindAngle(wind, snapshot.windAngleRad);
    wind.strength = snapshot.windSpeed;
}
