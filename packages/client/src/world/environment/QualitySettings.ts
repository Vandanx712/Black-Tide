export type EnvironmentQualityLevel = 'Low' | 'Medium' | 'High';

export interface EnvironmentQualityProfile {
    level: EnvironmentQualityLevel;
    oceanSubdivisions: number;
    cloudCount: number;
    rainCount: number;
    starCount: number;
    shadowMapSize: number;
    enableWhitecaps: boolean;
    enableLightningBolts: boolean;
}

export const QUALITY_PROFILES: Record<EnvironmentQualityLevel, EnvironmentQualityProfile> = {
    Low: {
        level: 'Low',
        oceanSubdivisions: 64,
        cloudCount: 36,
        rainCount: 320,
        starCount: 350,
        shadowMapSize: 512,
        enableWhitecaps: false,
        enableLightningBolts: false,
    },
    Medium: {
        level: 'Medium',
        oceanSubdivisions: 128,
        cloudCount: 84,
        rainCount: 800,
        starCount: 800,
        shadowMapSize: 1024,
        enableWhitecaps: true,
        enableLightningBolts: true,
    },
    High: {
        level: 'High',
        oceanSubdivisions: 192,
        cloudCount: 132,
        rainCount: 1200,
        starCount: 1400,
        shadowMapSize: 2048,
        enableWhitecaps: true,
        enableLightningBolts: true,
    },
};
