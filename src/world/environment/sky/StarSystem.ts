import * as THREE from 'three';

const STAR_VERTEX = /* glsl */ `
    attribute float aSize;
    attribute float aPhase;
    attribute float aTint;

    uniform float uTime;
    uniform float uOpacity;
    uniform float uPixelRatio;

    varying float vAlpha;
    varying float vTint;

    void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float twinkle = 0.72 + 0.28 * sin(uTime * 1.65 + aPhase);
        float horizonFade = smoothstep(-0.02, 0.22, normalize(position).y);
        vAlpha = uOpacity * twinkle * horizonFade;
        vTint = aTint;

        gl_PointSize = aSize * uPixelRatio;
    }
`;

const STAR_FRAGMENT = /* glsl */ `
    varying float vAlpha;
    varying float vTint;

    void main() {
        vec2 c = (gl_PointCoord - 0.5) * 2.0;
        float r2 = dot(c, c);
        if (r2 > 1.0) discard;

        float core = exp(-r2 * 4.5);
        vec3 warmStar = vec3(1.0, 0.92, 0.82);
        vec3 coolStar = vec3(0.78, 0.88, 1.0);
        vec3 col = mix(warmStar, coolStar, vTint);

        gl_FragColor = vec4(col, core * vAlpha);
    }
`;

const MAX_STARS = 1400;
const STAR_RADIUS = 3850;

export class StarSystem {
    public readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
    private activeCount = 800;

    constructor(scene: THREE.Scene) {
        const positions = new Float32Array(MAX_STARS * 3);
        const sizes = new Float32Array(MAX_STARS);
        const phases = new Float32Array(MAX_STARS);
        const tints = new Float32Array(MAX_STARS);

        // Deterministic Fibonacci-like seeded distribution over upper dome
        let seed = 171501;
        const nextRand = (): number => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };

        for (let i = 0; i < MAX_STARS; i++) {
            const theta = nextRand() * Math.PI * 2;
            const u = nextRand();
            const phi = Math.acos(THREE.MathUtils.lerp(-0.04, 1.0, Math.pow(u, 0.85)));

            const sinP = Math.sin(phi);
            positions[i * 3] = Math.cos(theta) * sinP * STAR_RADIUS;
            positions[i * 3 + 1] = Math.cos(phi) * STAR_RADIUS;
            positions[i * 3 + 2] = Math.sin(theta) * sinP * STAR_RADIUS;

            sizes[i] = 1.6 + Math.pow(nextRand(), 2.2) * 3.0;
            phases[i] = nextRand() * Math.PI * 2;
            tints[i] = nextRand();
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
        geo.setAttribute('aTint', new THREE.BufferAttribute(tints, 1));
        geo.setDrawRange(0, this.activeCount);

        const mat = new THREE.ShaderMaterial({
            vertexShader: STAR_VERTEX,
            fragmentShader: STAR_FRAGMENT,
            uniforms: {
                uTime: { value: 0 },
                uOpacity: { value: 0 },
                uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            },
            transparent: true,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending,
        });

        this.points = new THREE.Points(geo, mat);
        this.points.name = 'SkyStars';
        this.points.renderOrder = 1;
        this.points.frustumCulled = false;
        scene.add(this.points);
    }

    public setStarCount(count: number): void {
        this.activeCount = Math.min(MAX_STARS, Math.max(0, Math.floor(count)));
        this.points.geometry.setDrawRange(0, this.activeCount);
    }

    public update(
        time: number,
        cameraPos: THREE.Vector3,
        nightFactor: number,
        stormIntensity: number,
        cloudCoverage: number,
        visibility: number
    ): void {
        const skyClearness =
            (1 - stormIntensity * 0.92) *
            (1 - cloudCoverage * 0.55) *
            THREE.MathUtils.clamp(visibility * 1.35, 0.1, 1);

        const opacity = THREE.MathUtils.clamp(nightFactor * 1.15 - 0.1, 0, 1) * skyClearness;
        this.points.visible = opacity > 0.01 && this.activeCount > 0;
        if (!this.points.visible) return;

        this.points.position.copy(cameraPos);
        this.points.rotation.y = time * 0.0025; // Very subtle celestial drift
        this.points.material.uniforms.uTime.value = time;
        this.points.material.uniforms.uOpacity.value = opacity;
    }

    public dispose(): void {
        this.points.geometry.dispose();
        this.points.material.dispose();
    }
}
