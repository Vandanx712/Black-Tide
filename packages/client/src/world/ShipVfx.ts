import * as THREE from 'three';

const SPRAY_COUNT = 26;

interface SprayParticle {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

/**
 * Custom GLSL Fresnel + rising tide-band Safe Harbor ward dome.
 * Warm gilded brass rim fading into sea-foam mist so it matches the 1715 pirate theme.
 */
export function createShieldDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uRimColor: { value: new THREE.Color(0xf4d58d) },
      uMistColor: { value: new THREE.Color(0x4ad4c4) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      void main() {
        vUv = uv;
        vLocalPos = position;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uRimColor;
      uniform vec3 uMistColor;

      varying vec3 vNormalView;
      varying vec3 vViewDir;
      varying vec3 vLocalPos;
      varying vec2 vUv;

      void main() {
        // Strong Fresnel rim, nearly clear center
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 2.6);

        // Rising gentle tide bands
        float band = smoothstep(0.65, 1.0, sin(vLocalPos.y * 1.9 - uTime * 2.4));
        float fineShimmer = 0.85 + 0.15 * sin(vUv.x * 50.265 + uTime * 1.3);

        // Soft feathered skirt near waterline (sphere equator)
        float bottomFade = smoothstep(-0.8, 1.6, vLocalPos.y);
        float baseContact = exp(-abs(vLocalPos.y - 0.15) * 1.4) * 0.45;

        // Subtle meridian ribs like a brass astrolabe
        float ribs = pow(abs(cos(vUv.x * 37.6991)), 18.0) * 0.22;

        float intensity = (fresnel * 0.92 + band * 0.16 * fresnel + baseContact + ribs * (0.35 + fresnel)) * fineShimmer;
        vec3 color = mix(uMistColor, uRimColor, clamp(fresnel * 0.8 + baseContact * 0.9 + band * 0.35, 0.0, 1.0));

        float alpha = clamp(intensity * bottomFade * uAlpha, 0.0, 0.88);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(color, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/**
 * Custom GLSL etched brass compass seal ring that floats level on the ocean surface.
 */
export function createCompassRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uGoldColor: { value: new THREE.Color(0xf4d58d) },
      uMistColor: { value: new THREE.Color(0x5ae2d0) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uGoldColor;
      uniform vec3 uMistColor;

      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);

        // Two crisp etched brass circles
        float outerRing = smoothstep(0.032, 0.008, abs(r - 0.90));
        float innerRing = smoothstep(0.022, 0.006, abs(r - 0.78));

        // 16 compass ticks between the rings
        float tickZone = step(0.79, r) * step(r, 0.89);
        float ticks16 = pow(abs(cos(ang * 8.0)), 24.0) * tickZone;

        // 4 cardinal glowing diamonds (N/E/S/W)
        float cardinal = pow(abs(cos(ang * 2.0)), 40.0) * smoothstep(0.06, 0.01, abs(r - 0.84));

        // Slowly sweeping golden ward glint
        float sweep = 0.45 + 0.55 * pow(max(0.0, cos(ang - uTime * 1.4)), 3.0);

        // Soft glowing mist halo underneath the brass lines
        float halo = exp(-abs(r - 0.85) * 14.0) * 0.28;

        float mask = (outerRing * 0.95 + innerRing * 0.65 + ticks16 * 0.75 + cardinal * 1.15) * sweep + halo;
        vec3 col = mix(uMistColor, uGoldColor, clamp(outerRing + ticks16 + cardinal * 1.2 + innerRing * 0.7, 0.0, 1.0));

        float alpha = clamp(mask * uAlpha, 0.0, 0.9);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

/**
 * Custom GLSL Kelvin V-wake + frothy stern trail rendered flat at waterline height.
 * Bow points toward -Z; wake streams backward toward +Z.
 */
export function createWakeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uFoamColor: { value: new THREE.Color(0xeaf8fb) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uFoamColor;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // v = 0 at bow (-Z), v = 1 far astern (+Z)
        // u = 0.5 centerline
        float v = vUv.y;
        float x = abs(vUv.x - 0.5) * 2.0;

        // Scroll foam textures backwards along wake
        float n1 = noise(vec2(x * 7.0, v * 14.0 - uTime * 2.8));
        float n2 = noise(vec2(x * 16.0 + 3.1, v * 28.0 - uTime * 4.1));
        float foamNoise = n1 * 0.65 + n2 * 0.35;

        // V-shaped Kelvin wave arms flaring out from bow shoulder
        float armPos = 0.14 + v * 0.68;
        float armWidth = 0.055 + v * 0.095;
        float arm = smoothstep(armWidth, 0.0, abs(x - armPos));
        float armTrailFade = smoothstep(0.0, 0.08, v) * pow(1.0 - v, 1.25);

        // Secondary feathered inner chevron ripples
        float innerArm = smoothstep(0.07, 0.0, abs(x - (0.06 + v * 0.42))) * 0.45 * armTrailFade;

        // Churning stern center wash (starts behind hull around v=0.26)
        float sternStart = smoothstep(0.20, 0.34, v);
        float sternWidth = 0.16 + v * 0.18;
        float centerWash = smoothstep(sternWidth, 0.0, x) * sternStart * pow(1.0 - v, 1.55) * 0.72;

        // Small crisp bow mustache foam right at the cutwater
        float bowMustache = smoothstep(0.11, 0.0, abs(v - 0.10)) * smoothstep(0.28, 0.04, x) * 0.85;

        float raw = (arm * armTrailFade * 0.9 + innerArm + centerWash + bowMustache);
        float broken = raw * smoothstep(0.18, 0.78, foamNoise + bowMustache * 0.35);

        // Clean edge feathering so plane borders never show
        float edgeMask = smoothstep(1.0, 0.82, x) * smoothstep(1.0, 0.85, v) * smoothstep(0.0, 0.04, v);
        float alpha = clamp(broken * edgeMask * uAlpha, 0.0, 0.72);
        if (alpha < 0.01) discard;

        gl_FragColor = vec4(uFoamColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * Zero-allocation instanced bow spray puffs drifting off port & starboard shoulders.
 */
export class ShipSpraySystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.SphereGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly particles: SprayParticle[] = [];
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;
  private spawnAccum = 0;

  constructor() {
    this.geometry = new THREE.SphereGeometry(0.42, 6, 5);
    this.material = new THREE.MeshBasicMaterial({
      color: 0xeef9fc,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, SPRAY_COUNT);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;

    for (let i = 0; i < SPRAY_COUNT; i++) {
      this.particles.push({
        active: false,
        age: 0,
        maxAge: 0.7,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 1,
      });
    }
  }

  public update(
    speedMs: number,
    classScale: number,
    sunk: boolean,
    dt: number
  ): void {
    const absSpeed = Math.abs(speedMs);
    if (!sunk && absSpeed > 2.2) {
      const rate = Math.min(26, (absSpeed - 1.5) * 2.1);
      this.spawnAccum += dt * rate;
      while (this.spawnAccum >= 1) {
        this.spawnAccum -= 1;
        this.spawnPair(absSpeed, classScale);
      }
    } else {
      this.spawnAccum = 0;
    }

    let highestActive = 0;
    for (let i = 0; i < SPRAY_COUNT; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = p.age / p.maxAge;
      const s = p.baseScale * (0.45 + t * 1.45) * (1 - t * 0.85);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.set(s, s * 0.72, s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      highestActive = i + 1;
    }

    this.mesh.count = highestActive;
    if (highestActive > 0) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private spawnPair(speedMs: number, classScale: number): void {
    const side = this.cursor % 2 === 0 ? -1 : 1;
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % SPRAY_COUNT;

    const speedFactor = Math.min(1.5, speedMs / 11);
    p.active = true;
    p.age = 0;
    p.maxAge = 0.45 + Math.random() * 0.35;
    // Bow cutwater shoulders (-Z is bow)
    p.x = side * (1.75 + Math.random() * 0.55) * classScale;
    p.y = 0.35 + Math.random() * 0.3;
    p.z = (-5.8 + Math.random() * 1.6) * classScale;
    p.vx = side * (1.8 + Math.random() * 2.2) * speedFactor;
    p.vy = (2.1 + Math.random() * 2.0) * speedFactor;
    p.vz = (speedMs * 0.42 + Math.random() * 1.6);
    p.baseScale = (0.55 + Math.random() * 0.65) * Math.min(1.3, 0.7 + speedFactor * 0.45) * classScale;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
