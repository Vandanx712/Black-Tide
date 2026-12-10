import * as THREE from 'three';
import { WORLD_HALF, WORLD_SIZE, type ArchipelagoWorld } from '../sim/world/ArchipelagoGen';
import { createWaveSet, updateWaveDefinitions, type WaveDefinition } from '../sim/math/WaveSystem';
import type { WindState } from '../sim/math/WindSystem';
import type { SkyWeatherSystem } from './SkyWeatherSystem';
import { QUALITY_PROFILES, type EnvironmentQualityLevel } from './environment/QualitySettings';

const VERTEX_SHADER = /* glsl */ `
    uniform float uTime;
    uniform float uWaveScale;
    uniform vec2 uWaveDirs[3];
    uniform vec4 uWaveParams[3]; // x: steepness, y: wavelength, z: speedScale, w: unused
    uniform sampler2D uDepthMap;
    uniform float uWorldHalf;

    varying vec3 vWorldPos;
    varying vec3 vWaveNormal;
    varying float vWaveHeight;
    varying float vWaterDepth;

    void main() {
        vec4 baseWorld = modelMatrix * vec4(position, 1.0);
        vec2 restXZ = baseWorld.xz;

        // Sample seabed depth at rest coordinate to calm surf cleanly along beaches
        vec2 mapUv = (restXZ + uWorldHalf) / (uWorldHalf * 2.0);
        float seabedNorm = texture2D(uDepthMap, clamp(mapUv, 0.0, 1.0)).r;
        float waterDepth = -mix(-14.0, 14.0, seabedNorm);
        float shoreAtten = smoothstep(-0.2, 2.4, waterDepth);

        // Fade displacement gently near the outer rim of the ocean mesh
        float distFromCenter = length(position.xz);
        float rimAtten = 1.0 - smoothstep(950.0, 1280.0, distFromCenter);
        float atten = shoreAtten * rimAtten;

        vec3 disp = vec3(0.0);
        vec3 normAccum = vec3(0.0, 1.0, 0.0);

        for (int i = 0; i < 3; i++) {
            vec2 dir = uWaveDirs[i];
            float steepness = uWaveParams[i].x;
            float wavelength = uWaveParams[i].y;
            float speedScale = uWaveParams[i].z;

            float k = 6.2831853 / wavelength;
            float c = sqrt(9.81 / k) * speedScale;
            float phase = k * (dot(dir, restXZ) - c * uTime);

            float q = min(0.34, steepness * uWaveScale) * atten;
            float amp = q / k;

            float cosP = cos(phase);
            float sinP = sin(phase);

            disp.x += dir.x * (amp * cosP);
            disp.y += amp * sinP;
            disp.z += dir.y * (amp * cosP);

            normAccum.x -= dir.x * (q * cosP);
            normAccum.y -= q * sinP;
            normAccum.z -= dir.y * (q * cosP);
        }

        vec3 displacedWorld = baseWorld.xyz + disp;
        vWorldPos = displacedWorld;
        vWaveNormal = normalize(normAccum);
        vWaveHeight = disp.y;
        vWaterDepth = waterDepth;

        gl_Position = projectionMatrix * viewMatrix * vec4(displacedWorld, 1.0);
    }
`;

const FRAGMENT_SHADER = /* glsl */ `
    uniform float uTime;
    uniform float uWaveScale;
    uniform float uStormIntensity;
    uniform float uFoamIntensity;
    uniform float uNightFactor;
    uniform float uLightningFlash;
    uniform float uEnableWhitecaps;

    uniform vec2 uWindDir;
    uniform float uWindStrength;

    uniform vec3 uSunDir;
    uniform vec3 uMoonDir;
    uniform vec3 uMoonColor;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uSkyColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uFoamColor;
    uniform vec3 uReefColor;
    uniform float uFogDensity;

    varying vec3 vWorldPos;
    varying vec3 vWaveNormal;
    varying float vWaveHeight;
    varying float vWaterDepth;

    // Layer 4: Fine domain-warped surface ripples driven by wind
    vec3 sampleFineRipples(vec2 p, float t, vec2 windDir, float windStrength) {
        // Multi-frequency organic domain warp so ripples curve naturally instead of forming grid lines
        vec2 warp = vec2(
            sin(p.y * 0.047 + p.x * 0.019 + t * 0.58) + 0.5 * cos(p.y * 0.11 - t * 0.41),
            cos(p.x * 0.053 - p.y * 0.023 - t * 0.49) + 0.5 * sin(p.x * 0.13 + t * 0.37)
        ) * 2.4;
        vec2 wp = p + warp;

        vec2 perp = vec2(-windDir.y, windDir.x);
        float speedBoost = 0.78 + windStrength * 0.52;

        float h = 0.0;
        float dHdx = 0.0;
        float dHdz = 0.0;

        // Octave A: wind-aligned primary surface wavelet
        {
            vec2 d = normalize(windDir * 0.92 + perp * 0.39);
            float k = 0.51;
            float phase = dot(wp, d) * k - t * 1.95 * speedBoost;
            float amp = 0.11;
            h += sin(phase) * amp;
            float c = cos(phase) * amp * k;
            dHdx += d.x * c;
            dHdz += d.y * c;
        }

        // Octave B: skewed cross-wavelet (non-orthogonal angle avoids waffle/checkerboard)
        {
            vec2 d = normalize(windDir * 0.74 - perp * 0.67);
            float k = 0.93;
            float phase = dot(wp, d) * k - t * 2.55 * speedBoost + 1.3;
            float amp = 0.065;
            h += sin(phase) * amp;
            float c = cos(phase) * amp * k;
            dHdx += d.x * c;
            dHdz += d.y * c;
        }

        // Octave C: high-frequency sparkle ripple
        {
            vec2 d = normalize(windDir * 0.38 + perp * 0.92);
            float k = 1.78;
            float phase = dot(wp, d) * k + t * 2.85 * speedBoost + 2.7;
            float amp = 0.032;
            h += sin(phase) * amp;
            float c = cos(phase) * amp * k;
            dHdx += d.x * c;
            dHdz += d.y * c;
        }

        // Octave D: micro capillary shimmer
        {
            vec2 d = normalize(-windDir * 0.25 + perp * 0.97);
            float k = 3.1;
            float phase = dot(wp, d) * k - t * 3.4 * speedBoost;
            float amp = 0.015;
            h += sin(phase) * amp;
            float c = cos(phase) * amp * k;
            dHdx += d.x * c;
            dHdz += d.y * c;
        }

        return vec3(h, dHdx, dHdz);
    }

    void main() {
        float dist = length(cameraPosition.xz - vWorldPos.xz);
        // Attenuate micro-ripples in the far distance to prevent horizon shimmer
        float rippleDistFade = 1.0 - smoothstep(95.0, 520.0, dist);
        float rippleStrength = clamp(0.28 + uWaveScale * 0.42 + uStormIntensity * 0.22, 0.18, 0.95) * rippleDistFade;

        vec3 ripples = sampleFineRipples(vWorldPos.xz, uTime, uWindDir, uWindStrength);

        // Combine analytical Gerstner surface normal with fragment fine-ripple perturbation
        vec3 N = normalize(vec3(
            vWaveNormal.x - ripples.y * rippleStrength,
            vWaveNormal.y,
            vWaveNormal.z - ripples.z * rippleStrength
        ));

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // 1. Deep navy <-> Caribbean shallow turquoise across wave crests & troughs
        float totalH = vWaveHeight + ripples.x * 0.25;
        float crest = smoothstep(-0.75, 0.85, totalH);
        vec3 waterColor = mix(uDeepColor, uShallowColor, crest);

        // Glowing Caribbean turquoise over shallow reefs (attenuated naturally at night/storms)
        float shallowFactor = 1.0 - smoothstep(0.5, 8.5, vWaterDepth);
        float reefLightScale = mix(1.0, 0.32, uNightFactor) * (1.0 - uStormIntensity * 0.5);
        waterColor = mix(waterColor, uReefColor * reefLightScale, shallowFactor * 0.82);

        // Subsurface crest translucency when backlit by the sun
        float backScatter = pow(max(dot(V, -L), 0.0), 3.0) * smoothstep(0.15, 0.95, totalH) * (1.0 - uNightFactor);
        waterColor += uShallowColor * backScatter * 0.38;

        // 2. Soft stylized diffuse wrap
        float diffuse = max(dot(N, L), 0.0) * 0.38 + 0.62;
        waterColor *= diffuse;

        // 3. Stylized Fresnel sky reflection (x^4 keeps rich deep-water color at mid angles, strong reflection near horizon)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float inv = 1.0 - ndotv;
        float inv2 = inv * inv;
        float fresnel = inv2 * inv2;
        vec3 reflColor = mix(uSkyColor, uHorizonColor, 0.3);
        waterColor = mix(waterColor, reflColor, clamp(fresnel * 0.64, 0.02, 0.76));

        // 4. Crisp Sun Specular Reflections (warm gold/white, suppressed in heavy storms/night)
        float sunClear = (1.0 - uNightFactor) * (1.0 - uStormIntensity * 0.85) * smoothstep(-0.04, 0.14, uSunDir.y);
        if (sunClear > 0.01) {
            vec3 Hsun = normalize(L + V);
            float ndoth = max(dot(N, Hsun), 0.0);
            float s2 = ndoth * ndoth;
            float s4 = s2 * s2;
            float s8 = s4 * s4;
            float s16 = s8 * s8;
            float s32 = s16 * s16;
            float s64 = s32 * s32;
            float s128 = s64 * s64;
            vec3 sunSpec = vec3(1.0, 0.95, 0.82) * (s128 * 1.65 + s32 * 0.28 + s8 * 0.02);
            waterColor += sunSpec * sunClear;
        }

        // 5. Moonlight Reflections at Night
        float moonClear = uNightFactor * (1.0 - uStormIntensity * 0.85) * smoothstep(-0.02, 0.16, uMoonDir.y);
        if (moonClear > 0.01) {
            vec3 Hmoon = normalize(normalize(uMoonDir) + V);
            float mndoth = max(dot(N, Hmoon), 0.0);
            float m2 = mndoth * mndoth;
            float m4 = m2 * m2;
            float m8 = m4 * m4;
            float m16 = m8 * m8;
            float m32 = m16 * m16;
            waterColor += uMoonColor * (m32 * 0.85 + m8 * 0.08) * moonClear;
        }

        // Storm lightning shimmer on wave crests
        if (uLightningFlash > 0.01) {
            waterColor += vec3(0.45, 0.62, 0.9) * uLightningFlash * (0.2 + 0.55 * fresnel + 0.35 * crest);
        }

        // 6. Shoreline Foam + Storm Wave-Crest Whitecaps
        vec3 foamTint = mix(uFoamColor, uHorizonColor * 1.15, uNightFactor * 0.55);
        float shoreWave = vWaterDepth + ripples.x * 0.55 + vWaveHeight * 0.45;
        float shoreWidth = 1.45 + uWaveScale * 0.9;
        float shoreFoam = (1.0 - smoothstep(0.0, shoreWidth, max(0.0, shoreWave))) * smoothstep(-0.65, 0.15, vWaterDepth);
        float shoreBreakup = smoothstep(-0.22, 0.25, ripples.x);
        waterColor = mix(waterColor, foamTint, clamp(shoreFoam * (0.62 + 0.38 * shoreBreakup) * (0.55 + 0.45 * uFoamIntensity), 0.0, 0.9));

        if (uEnableWhitecaps > 0.5) {
            float crestMask = smoothstep(0.55 - uStormIntensity * 0.25, 1.35 - uStormIntensity * 0.35, vWaveHeight + ripples.x * 0.48);
            float whitecap = crestMask * clamp((uFoamIntensity - 0.3) * 0.65, 0.0, 0.85) * smoothstep(-0.1, 0.2, ripples.x);
            waterColor = mix(waterColor, foamTint, clamp(whitecap, 0.0, 0.82));
        }

        // 7. Smooth exponential horizon fog blend
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        waterColor = mix(waterColor, uHorizonColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(waterColor, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

export class OceanMesh {
    public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    private readonly depthTex: THREE.DataTexture;
    private readonly oceanSize: number;
    private subdivisions: number;
    private cellSize: number;
    private readonly waveDefs: WaveDefinition[] = createWaveSet();
    private qualityLevel: EnvironmentQualityLevel = 'Medium';

    // Pre-allocated shader uniform arrays
    private readonly uWaveDirs = [
        new THREE.Vector2(0.89, 0.45),
        new THREE.Vector2(0.71, 0.71),
        new THREE.Vector2(0.97, 0.24),
    ];
    private readonly uWaveParams = [
        new THREE.Vector4(0.24, 46, 1.0, 0),
        new THREE.Vector4(0.17, 24, 1.0, 0),
        new THREE.Vector4(0.12, 11.5, 1.12, 0),
    ];

    constructor(size = 2600, world: ArchipelagoWorld, initialQuality: EnvironmentQualityLevel = 'Medium') {
        this.oceanSize = size;
        this.qualityLevel = initialQuality;
        this.subdivisions = QUALITY_PROFILES[initialQuality].oceanSubdivisions;
        this.cellSize = this.oceanSize / this.subdivisions;

        const geometry = new THREE.PlaneGeometry(size, size, this.subdivisions, this.subdivisions);
        geometry.rotateX(-Math.PI / 2);

        this.depthTex = bakeDepthTexture(world, 512);

        const material = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER,
            uniforms: {
                uTime: { value: 0 },
                uWaveScale: { value: 0.45 },
                uStormIntensity: { value: 0.08 },
                uFoamIntensity: { value: 0.65 },
                uNightFactor: { value: 0 },
                uLightningFlash: { value: 0 },
                uEnableWhitecaps: { value: QUALITY_PROFILES[initialQuality].enableWhitecaps ? 1 : 0 },
                uWindDir: { value: new THREE.Vector2(-Math.SQRT1_2, -Math.SQRT1_2) },
                uWindStrength: { value: 1.0 },
                uWaveDirs: { value: this.uWaveDirs },
                uWaveParams: { value: this.uWaveParams },
                uSunDir: { value: new THREE.Vector3(60, 28, -45).normalize() },
                uMoonDir: { value: new THREE.Vector3(-0.35, 0.78, 0.4).normalize() },
                uMoonColor: { value: new THREE.Color(0x9bc4ff) },
                uDeepColor: { value: new THREE.Color(0x073b5c) },
                uShallowColor: { value: new THREE.Color(0x168aad) },
                uSkyColor: { value: new THREE.Color(0x8fd6f2) },
                uHorizonColor: { value: new THREE.Color(0x5eb8e0) },
                uFoamColor: { value: new THREE.Color(0xeaf8ff) },
                uDepthMap: { value: this.depthTex },
                uWorldHalf: { value: WORLD_HALF },
                uReefColor: { value: new THREE.Color(0x28d6c8) },
                uFogDensity: { value: 0.00055 },
            },
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'StylizedCaribbeanOcean';
        this.mesh.receiveShadow = false;
    }

    public setQuality(level: EnvironmentQualityLevel): void {
        if (this.qualityLevel === level) return;
        this.qualityLevel = level;
        const profile = QUALITY_PROFILES[level];

        this.mesh.material.uniforms.uEnableWhitecaps.value = profile.enableWhitecaps ? 1 : 0;

        if (this.subdivisions !== profile.oceanSubdivisions) {
            this.subdivisions = profile.oceanSubdivisions;
            this.cellSize = this.oceanSize / this.subdivisions;

            const newGeo = new THREE.PlaneGeometry(
                this.oceanSize,
                this.oceanSize,
                this.subdivisions,
                this.subdivisions
            );
            newGeo.rotateX(-Math.PI / 2);

            const oldGeo = this.mesh.geometry;
            this.mesh.geometry = newGeo;
            oldGeo.dispose();
        }
    }

    /**
     * Snaps ocean mesh position to vertex grid spacing around target XZ
     * so vertices stay locked in world space with zero vertex swimming.
     */
    public follow(worldX: number, worldZ: number): void {
        const snapX = Math.round(worldX / this.cellSize) * this.cellSize;
        const snapZ = Math.round(worldZ / this.cellSize) * this.cellSize;
        this.mesh.position.set(snapX, 0, snapZ);
    }

    public syncWaves(waves: readonly WaveDefinition[], wind?: WindState): void {
        const len = Math.min(3, waves.length);
        for (let i = 0; i < len; i++) {
            this.uWaveDirs[i].set(waves[i].dirX, waves[i].dirZ);
            this.uWaveParams[i].set(waves[i].steepness, waves[i].wavelength, waves[i].speedScale, 0);
        }
        if (wind) {
            (this.mesh.material.uniforms.uWindDir.value as THREE.Vector2).set(wind.dirX, wind.dirZ);
            this.mesh.material.uniforms.uWindStrength.value = wind.strength;
        }
    }

    public syncAtmosphere(sky: SkyWeatherSystem, wind?: WindState, waves?: readonly WaveDefinition[]): void {
        const u = this.mesh.material.uniforms;
        (u.uSunDir.value as THREE.Vector3).copy(sky.sunDir);
        (u.uMoonDir.value as THREE.Vector3).copy(sky.moonDir);
        (u.uMoonColor.value as THREE.Color).copy(sky.currentMoonColor);
        (u.uSkyColor.value as THREE.Color).copy(sky.currentSkyColor);
        (u.uHorizonColor.value as THREE.Color).copy(sky.currentHorizonColor);
        (u.uDeepColor.value as THREE.Color).copy(sky.currentDeepColor);
        (u.uShallowColor.value as THREE.Color).copy(sky.currentShallowColor);

        u.uFogDensity.value = sky.fog.density;
        u.uStormIntensity.value = sky.currentStormIntensity;
        u.uFoamIntensity.value = sky.currentFoamIntensity;
        u.uNightFactor.value = sky.nightFactor;
        u.uLightningFlash.value = sky.lightningFlash;

        if (waves) {
            this.syncWaves(waves, wind);
        } else if (wind) {
            updateWaveDefinitions(
                this.waveDefs,
                wind.angleRad,
                wind.strength,
                sky.currentStormIntensity
            );
            this.syncWaves(this.waveDefs, wind);
        }
    }

    public update(time: number, waveScale: number, wireframe = false): void {
        // Keep mesh snapped to vertex grid even if caller updated mesh.position directly
        this.follow(this.mesh.position.x, this.mesh.position.z);

        this.mesh.material.uniforms.uTime.value = time;
        this.mesh.material.uniforms.uWaveScale.value = waveScale;
        this.mesh.material.wireframe = wireframe;
    }

    public dispose(): void {
        this.depthTex.dispose();
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}

export function bakeDepthTexture(world: ArchipelagoWorld, res = 512): THREE.DataTexture {
    const data = new Uint8Array(res * res * 4);
    for (let row = 0; row < res; row++) {
        const z = -WORLD_HALF + (row / (res - 1)) * WORLD_SIZE;
        for (let col = 0; col < res; col++) {
            const x = -WORLD_HALF + (col / (res - 1)) * WORLD_SIZE;
            const y = world.getSeabedHeightAt(x, z); // -14 .. +40
            const norm = THREE.MathUtils.clamp((y + 14) / 28, 0, 1);
            const byte = Math.round(norm * 255);
            const idx = (row * res + col) * 4;
            data[idx] = byte;
            data[idx + 1] = byte;
            data[idx + 2] = byte;
            data[idx + 3] = 255;
        }
    }
    const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
}
