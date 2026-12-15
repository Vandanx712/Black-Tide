import * as THREE from 'three';

const MOON_VERTEX = /* glsl */ `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const MOON_FRAGMENT = /* glsl */ `
    uniform vec3 uMoonColor;
    uniform vec3 uGlowColor;
    uniform float uOpacity;
    varying vec2 vUv;

    void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        // Crisp stylized lunar disc + soft cool atmospheric halo
        float disc = 1.0 - smoothstep(0.24, 0.265, r);

        // Subtle stylized maria craters/shading across the disc
        vec2 moonUv = centered / 0.265;
        float maria = sin(moonUv.x * 3.1 + 0.6) * cos(moonUv.y * 2.7 - 0.4) * 0.5 + 0.5;
        float craterPatch = smoothstep(0.35, 0.85, maria);
        // Gentle limb darkening
        float limb = 1.0 - smoothstep(0.45, 1.0, length(moonUv)) * 0.22;

        vec3 discColor = uMoonColor * mix(0.84, 1.06, craterPatch) * limb;
        float halo = exp(-r * 3.8) * 0.38 * (1.0 - smoothstep(0.65, 1.0, r));

        vec3 finalColor = mix(uGlowColor, discColor, disc);
        float alpha = clamp(disc + halo, 0.0, 1.0) * uOpacity;
        if (alpha < 0.004) discard;

        gl_FragColor = vec4(finalColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

const MOON_DISTANCE = 3300;
const MOON_PLANE_SIZE = 240;

export class MoonSystem {
    public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    private readonly moonColor = new THREE.Color(0xe4eeff);
    private readonly glowColor = new THREE.Color(0x6d99d6);

    constructor(scene: THREE.Scene) {
        const geo = new THREE.PlaneGeometry(MOON_PLANE_SIZE, MOON_PLANE_SIZE, 1, 1);
        const mat = new THREE.ShaderMaterial({
            vertexShader: MOON_VERTEX,
            fragmentShader: MOON_FRAGMENT,
            uniforms: {
                uMoonColor: { value: this.moonColor.clone() },
                uGlowColor: { value: this.glowColor.clone() },
                uOpacity: { value: 0 },
            },
            transparent: true,
            depthWrite: false,
            fog: false,
            blending: THREE.NormalBlending,
        });

        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.name = 'SkyMoonDisc';
        this.mesh.renderOrder = 2;
        this.mesh.frustumCulled = false;
        scene.add(this.mesh);
    }

    public update(
        moonDir: THREE.Vector3,
        cameraPos: THREE.Vector3,
        nightFactor: number,
        stormIntensity: number,
        visibility: number,
        cameraQuaternion?: THREE.Quaternion
    ): void {
        const elevFade = THREE.MathUtils.clamp((moonDir.y + 0.04) / 0.16, 0, 1);
        // Subtle twilight visibility + full strength at night
        const cycleVis = THREE.MathUtils.clamp(nightFactor * 1.15 + 0.12, 0, 1);
        const weatherFade = (1 - stormIntensity * 0.85) * THREE.MathUtils.clamp(visibility * 1.25, 0.1, 1);
        const opacity = elevFade * cycleVis * weatherFade;

        this.mesh.visible = opacity > 0.01;
        if (!this.mesh.visible) return;

        this.mesh.position.copy(cameraPos).addScaledVector(moonDir, MOON_DISTANCE);
        if (cameraQuaternion) {
            this.mesh.quaternion.copy(cameraQuaternion);
        } else {
            this.mesh.lookAt(cameraPos);
        }
        this.mesh.material.uniforms.uOpacity.value = opacity;
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
