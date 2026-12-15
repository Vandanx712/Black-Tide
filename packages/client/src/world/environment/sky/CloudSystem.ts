import * as THREE from 'three';

const CLOUD_VERTEX = /* glsl */ `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLocalY;

    void main() {
        vec4 localPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
            vec4 worldPos = modelMatrix * instanceMatrix * localPos;
            mat3 instMat3 = mat3(instanceMatrix);
            vWorldNormal = normalize(mat3(modelMatrix) * (instMat3 * normal));
        #else
            vec4 worldPos = modelMatrix * localPos;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
        #endif

        vWorldPos = worldPos.xyz;
        vLocalY = position.y;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
`;

const CLOUD_FRAGMENT = /* glsl */ `
    uniform vec3 uSunDir;
    uniform vec3 uLitColor;
    uniform vec3 uShadowColor;
    uniform vec3 uHorizonColor;
    uniform float uFogDensity;
    uniform float uLightningFlash;
    uniform float uCoverageOpacity;

    varying vec3 vWorldNormal;
    varying vec3 vWorldPos;
    varying float vLocalY;

    void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 L = normalize(uSunDir);
        vec3 V = normalize(cameraPosition - vWorldPos);

        // Soft stylized wrap diffuse + silver-lining rim toward the sun
        float ndotl = dot(N, L) * 0.5 + 0.5;
        float topBias = smoothstep(-0.35, 0.75, vLocalY);
        float shade = clamp(mix(ndotl, topBias, 0.35), 0.0, 1.0);

        vec3 cloudCol = mix(uShadowColor, uLitColor, shade);

        // Subtle forward-scattering silver lining near the sun
        float sunAlign = max(dot(-V, L), 0.0);
        float rim = 1.0 - max(dot(N, V), 0.0);
        float silver = pow(sunAlign, 5.0) * rim * 0.55;
        cloudCol += uLitColor * silver;

        // Lightning illumination bounce during storm flashes
        cloudCol += vec3(0.55, 0.68, 0.95) * uLightningFlash * (0.4 + 0.6 * (1.0 - topBias));

        // Blend distant clouds smoothly into horizon/fog (eliminates harsh pop-in)
        float dist = length(cameraPosition.xz - vWorldPos.xz);
        float horizonFade = smoothstep(850.0, 1850.0, dist);
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist * 0.55);
        float totalFade = clamp(max(horizonFade, fogFactor), 0.0, 1.0);

        cloudCol = mix(cloudCol, uHorizonColor, totalFade);
        // Soft edge Fresnel fade into horizon/sky without transparent overdraw
        float edgeSoft = pow(clamp(rim, 0.0, 1.0), 2.5) * 0.35 * uCoverageOpacity;
        cloudCol = mix(cloudCol, uHorizonColor, edgeSoft);

        gl_FragColor = vec4(cloudCol, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

const MAX_CLOUDS = 132;
const CLOUD_BOX_SPAN = 3400;
const CLOUD_HALF_SPAN = CLOUD_BOX_SPAN * 0.5;

interface CloudRecord {
    x: number;
    y: number;
    z: number;
    scaleX: number;
    scaleY: number;
    scaleZ: number;
    rotY: number;
    threshold: number; // 0..1 determines at what cloudCoverage this cloud appears
    speedScale: number;
}

/**
 * Builds a single sculpted cumulus cluster geometry by merging 5 low-poly spheres.
 * Rendered via a single InstancedMesh draw call with zero transparent overdraw.
 */
function createCumulusGeometry(): THREE.BufferGeometry {
    const lobes = [
        { x: 0.0, y: 0.15, z: 0.0, rx: 1.35, ry: 0.95, rz: 1.1 },
        { x: -1.1, y: -0.08, z: 0.25, rx: 0.95, ry: 0.72, rz: 0.9 },
        { x: 1.15, y: -0.05, z: -0.2, rx: 1.0, ry: 0.78, rz: 0.95 },
        { x: 0.35, y: 0.42, z: 0.55, rx: 0.8, ry: 0.68, rz: 0.78 },
        { x: -0.4, y: 0.35, z: -0.55, rx: 0.85, ry: 0.64, rz: 0.82 },
    ];

    const base = new THREE.SphereGeometry(1, 12, 8);
    const basePos = base.attributes.position;
    const baseNorm = base.attributes.normal;
    const baseIndex = base.index;

    const vertPerLobe = basePos.count;
    const idxPerLobe = baseIndex ? baseIndex.count : vertPerLobe;
    const totalVerts = vertPerLobe * lobes.length;
    const totalIndices = idxPerLobe * lobes.length;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const indices = new Uint32Array(totalIndices);

    const nVec = new THREE.Vector3();

    for (let l = 0; l < lobes.length; l++) {
        const lobe = lobes[l];
        const vOffset = l * vertPerLobe;
        const iOffset = l * idxPerLobe;

        for (let i = 0; i < vertPerLobe; i++) {
            const px = basePos.getX(i);
            const py = basePos.getY(i);
            const pz = basePos.getZ(i);

            // Slight flattening on the underside for classic Caribbean cumulus flat bases
            const flatY = py < 0 ? py * 0.55 : py;
            const ripple = 1.0 + 0.08 * Math.sin(px * 3.1 + pz * 2.7);

            const wx = lobe.x + px * lobe.rx * ripple;
            const wy = lobe.y + flatY * lobe.ry * ripple;
            const wz = lobe.z + pz * lobe.rz * ripple;

            const outIdx = (vOffset + i) * 3;
            positions[outIdx] = wx;
            positions[outIdx + 1] = wy;
            positions[outIdx + 2] = wz;

            nVec.set(
                baseNorm.getX(i) / lobe.rx,
                baseNorm.getY(i) / lobe.ry,
                baseNorm.getZ(i) / lobe.rz
            ).normalize();

            normals[outIdx] = nVec.x;
            normals[outIdx + 1] = nVec.y;
            normals[outIdx + 2] = nVec.z;
        }

        for (let i = 0; i < idxPerLobe; i++) {
            indices[iOffset + i] = (baseIndex ? baseIndex.getX(i) : i) + vOffset;
        }
    }

    base.dispose();

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
    return merged;
}

export class CloudSystem {
    public readonly instancedMesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    private readonly records: CloudRecord[] = [];
    private activeMaxCount = 84;

    // Pre-allocated scratch objects (zero per-frame allocation)
    private readonly dummy = new THREE.Object3D();
    private readonly cLitDay = new THREE.Color(0xfffaf0);
    private readonly cLitDawn = new THREE.Color(0xffb885);
    private readonly cLitNight = new THREE.Color(0x283c5e);
    private readonly cLitStorm = new THREE.Color(0x465260);
    private readonly cShadowDay = new THREE.Color(0x9fb8d4);
    private readonly cShadowDawn = new THREE.Color(0x98687a);
    private readonly cShadowNight = new THREE.Color(0x111a2c);
    private readonly cShadowStorm = new THREE.Color(0x1f2730);
    private readonly tmpLit = new THREE.Color();
    private readonly tmpShadow = new THREE.Color();

    constructor(scene: THREE.Scene) {
        const geo = createCumulusGeometry();
        const mat = new THREE.ShaderMaterial({
            vertexShader: CLOUD_VERTEX,
            fragmentShader: CLOUD_FRAGMENT,
            uniforms: {
                uSunDir: { value: new THREE.Vector3(0.4, 0.7, -0.4).normalize() },
                uLitColor: { value: new THREE.Color(0xfffaf0) },
                uShadowColor: { value: new THREE.Color(0x9fb8d4) },
                uHorizonColor: { value: new THREE.Color(0x5eb8e0) },
                uFogDensity: { value: 0.00055 },
                uLightningFlash: { value: 0 },
                uCoverageOpacity: { value: 0.5 },
            },
            fog: false,
        });

        this.instancedMesh = new THREE.InstancedMesh(geo, mat, MAX_CLOUDS);
        this.instancedMesh.name = 'SkyClouds';
        this.instancedMesh.frustumCulled = false;
        this.instancedMesh.renderOrder = 3;

        let seed = 71823;
        const rand = (): number => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        for (let i = 0; i < MAX_CLOUDS; i++) {
            const baseScale = 36 + rand() * 58;
            this.records.push({
                x: (rand() - 0.5) * CLOUD_BOX_SPAN,
                y: 260 + rand() * 145,
                z: (rand() - 0.5) * CLOUD_BOX_SPAN,
                scaleX: baseScale * (1.1 + rand() * 0.65),
                scaleY: baseScale * (0.42 + rand() * 0.25),
                scaleZ: baseScale * (0.95 + rand() * 0.5),
                rotY: rand() * Math.PI * 2,
                threshold: i / MAX_CLOUDS,
                speedScale: 0.8 + rand() * 0.4,
            });
        }

        scene.add(this.instancedMesh);
    }

    public setCloudCount(count: number): void {
        this.activeMaxCount = Math.min(MAX_CLOUDS, Math.max(0, Math.floor(count)));
    }

    public update(
        dt: number,
        cameraPos: THREE.Vector3,
        windDirX: number,
        windDirZ: number,
        windStrength: number,
        cloudCoverage: number,
        stormIntensity: number,
        dayFactor: number,
        horizonFactor: number,
        sunDir: THREE.Vector3,
        horizonColor: THREE.Color,
        fogDensity: number,
        lightningFlash: number
    ): void {
        const driftSpeed = (7.5 + windStrength * 16.0) * dt;
        const wrapMinX = cameraPos.x - CLOUD_HALF_SPAN;
        const wrapMinZ = cameraPos.z - CLOUD_HALF_SPAN;

        let visibleInstances = 0;

        for (let i = 0; i < this.activeMaxCount; i++) {
            const c = this.records[i];

            // Drift clouds along wind vector and wrap around camera smoothly
            c.x += windDirX * driftSpeed * c.speedScale;
            c.z += windDirZ * driftSpeed * c.speedScale;

            c.x = wrapMinX + ((((c.x - wrapMinX) % CLOUD_BOX_SPAN) + CLOUD_BOX_SPAN) % CLOUD_BOX_SPAN);
            c.z = wrapMinZ + ((((c.z - wrapMinZ) % CLOUD_BOX_SPAN) + CLOUD_BOX_SPAN) % CLOUD_BOX_SPAN);

            // Smoothly scale clouds based on weather coverage threshold
            const covDelta = THREE.MathUtils.clamp((cloudCoverage - c.threshold * 0.88) / 0.16, 0, 1);
            if (covDelta <= 0.01) continue;

            // Storm clouds lower slightly and thicken vertically
            const stormLower = stormIntensity * 45;
            const stormThicken = 1.0 + stormIntensity * 0.35;

            this.dummy.position.set(c.x, c.y - stormLower, c.z);
            this.dummy.rotation.set(0, c.rotY, 0);
            this.dummy.scale.set(
                c.scaleX * covDelta,
                c.scaleY * covDelta * stormThicken,
                c.scaleZ * covDelta
            );
            this.dummy.updateMatrix();
            this.instancedMesh.setMatrixAt(visibleInstances, this.dummy.matrix);
            visibleInstances++;
        }

        this.instancedMesh.count = visibleInstances;
        this.instancedMesh.visible = visibleInstances > 0;
        if (!this.instancedMesh.visible) return;

        this.instancedMesh.instanceMatrix.needsUpdate = true;

        this.tmpLit
            .copy(this.cLitNight)
            .lerp(this.cLitDay, dayFactor)
            .lerp(this.cLitDawn, horizonFactor * 0.65)
            .lerp(this.cLitStorm, stormIntensity * 0.82);

        this.tmpShadow
            .copy(this.cShadowNight)
            .lerp(this.cShadowDay, dayFactor)
            .lerp(this.cShadowDawn, horizonFactor * 0.55)
            .lerp(this.cShadowStorm, stormIntensity * 0.88);

        const u = this.instancedMesh.material.uniforms;
        (u.uSunDir.value as THREE.Vector3).copy(sunDir);
        (u.uLitColor.value as THREE.Color).copy(this.tmpLit);
        (u.uShadowColor.value as THREE.Color).copy(this.tmpShadow);
        (u.uHorizonColor.value as THREE.Color).copy(horizonColor);
        u.uFogDensity.value = fogDensity;
        u.uLightningFlash.value = lightningFlash;
        u.uCoverageOpacity.value = 1 - stormIntensity * 0.65;
    }

    public dispose(): void {
        this.instancedMesh.geometry.dispose();
        this.instancedMesh.material.dispose();
    }
}
