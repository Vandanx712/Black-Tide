import * as THREE from 'three';

const SUN_VERTEX = /* glsl */ `
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
`;

const SUN_FRAGMENT = /* glsl */ `
    uniform vec3 uCoreColor;
    uniform vec3 uGlowColor;
    uniform float uOpacity;
    varying vec2 vUv;

    void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float r = length(centered);
        if (r > 1.0) discard;

        // Crisp stylized solar disc + soft atmospheric corona
        float disc = 1.0 - smoothstep(0.16, 0.21, r);
        float innerGlow = exp(-r * 4.2) * 0.65;
        float outerGlow = exp(-r * 1.9) * 0.26 * (1.0 - smoothstep(0.65, 1.0, r));

        float alpha = clamp(disc + innerGlow + outerGlow, 0.0, 1.0) * uOpacity;
        if (alpha < 0.004) discard;

        vec3 color = mix(uGlowColor, uCoreColor, clamp(disc + innerGlow * 0.7, 0.0, 1.0));
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }
`;

const SUN_DISTANCE = 3400;
const SUN_PLANE_SIZE = 340;

export class SunSystem {
    public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
    private readonly coreNoon = new THREE.Color(0xfffbe8);
    private readonly coreHorizon = new THREE.Color(0xffb56b);
    private readonly glowNoon = new THREE.Color(0xffe19c);
    private readonly glowHorizon = new THREE.Color(0xff7738);

    constructor(scene: THREE.Scene) {
        const geo = new THREE.PlaneGeometry(SUN_PLANE_SIZE, SUN_PLANE_SIZE, 1, 1);
        const mat = new THREE.ShaderMaterial({
            vertexShader: SUN_VERTEX,
            fragmentShader: SUN_FRAGMENT,
            uniforms: {
                uCoreColor: { value: new THREE.Color(0xfffbe8) },
                uGlowColor: { value: new THREE.Color(0xffe19c) },
                uOpacity: { value: 1.0 },
            },
            transparent: true,
            depthWrite: false,
            fog: false,
            blending: THREE.AdditiveBlending,
        });

        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.name = 'SkySunDisc';
        this.mesh.renderOrder = 2;
        this.mesh.frustumCulled = false;
        scene.add(this.mesh);
    }

    public update(
        sunDir: THREE.Vector3,
        cameraPos: THREE.Vector3,
        stormIntensity: number,
        visibility: number,
        cameraQuaternion?: THREE.Quaternion
    ): void {
        const elev = sunDir.y;
        const aboveHorizon = THREE.MathUtils.clamp((elev + 0.05) / 0.14, 0, 1);
        const weatherFade = (1 - stormIntensity * 0.88) * THREE.MathUtils.clamp(visibility * 1.15, 0.12, 1);
        const opacity = aboveHorizon * weatherFade;

        this.mesh.visible = opacity > 0.01;
        if (!this.mesh.visible) return;

        this.mesh.position.copy(cameraPos).addScaledVector(sunDir, SUN_DISTANCE);
        if (cameraQuaternion) {
            this.mesh.quaternion.copy(cameraQuaternion);
        } else {
            this.mesh.lookAt(cameraPos);
        }

        const horizonMix = THREE.MathUtils.clamp(elev / 0.35, 0, 1);
        const u = this.mesh.material.uniforms;
        (u.uCoreColor.value as THREE.Color).copy(this.coreHorizon).lerp(this.coreNoon, horizonMix);
        (u.uGlowColor.value as THREE.Color).copy(this.glowHorizon).lerp(this.glowNoon, horizonMix);
        u.uOpacity.value = opacity;
    }

    public dispose(): void {
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}
