import * as THREE from 'three';
import { WORLD_HALF, WORLD_SIZE, type ArchipelagoWorld } from '../sim/world/ArchipelagoGen';

const VERTEX_SHADER = /* glsl */ `
      varying vec3 vWorldPos;
                                                                                                                                                                               
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `;

const FRAGMENT_SHADER = /* glsl */ `
      uniform float uTime;
      uniform float uWaveScale;
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uFoamColor;
      uniform sampler2D uDepthMap;
      uniform float uWorldHalf;
      uniform vec3 uReefColor;
  
      varying vec3 vWorldPos;
  
      // Evaluates 3 domain-warped ripple octaves + analytical slopes (dHdx, dHdz)
      vec3 sampleStylizedRipples(vec2 p, float t) {
        // Gentle swirl so wave lines never look like rigid stripes
        vec2 warp = vec2(
          sin(p.y * 0.045 + t * 0.55),
          cos(p.x * 0.045 - t * 0.45)
        ) * 2.2;
        vec2 wp = p + warp;
  
        float h = 0.0; 
        float dHdx = 0.0; 
        float dHdz = 0.0;
  
        // Layer 1: Primary Caribbean trade swell
        {
          vec2 d = vec2(0.86, 0.51); 
          float k = 0.24;
          float phase = dot(wp, d) * k - t * 1.45;
          float amp = 0.35;
          h += sin(phase) * amp; 
          float c = cos(phase) * amp * k;
          dHdx += d.x * c; 
          dHdz += d.y * c; 
        }
  
        // Layer 2: Cross chop 
        {
          vec2 d = vec2(-0.42, 0.91);
          float k = 0.48; 
          float phase = dot(wp, d) * k - t * 2.05; 
          float amp = 0.18; 
          h += sin(phase) * amp;
          float c = cos(phase) * amp * k;
          dHdx += d.x * c;
          dHdz += d.y * c;
        } 
  
        // Layer 3: Crisp surface sparkle ripples
        {
          vec2 d = vec2(0.28, -0.96); 
          float k = 1.05; 
          float phase = dot(wp, d) * k + t * 2.6;
          float amp = 0.07;
          h += sin(phase) * amp;                                                                                                                                               
          float c = cos(phase) * amp * k;                                                                                                                                      
          dHdx += d.x * c;                                                                                                                                                     
          dHdz += d.y * c;                                                                                                                                                     
        }                                                                                                                                                                      
                                                                                                                                                                               
        return vec3(h, dHdx, dHdz);                                                                                                                                            
      }                                                                                                                                                                        
                                                                                                                                                                               
      void main() {                                                                                                                                                            
        float rippleStrength = clamp(0.45 + uWaveScale * 0.85, 0.2, 1.8);                                                                                                      
        vec3 wave = sampleStylizedRipples(vWorldPos.xz, uTime);                                                                                                                
        float h = wave.x;                                                                                                                                                      
                                                                                                                                                                               
        // Surface normal from analytical height slopes: (-dH/dx, 1, -dH/dz)                                                                                                   
        vec3 N = normalize(vec3(-wave.y * rippleStrength, 1.0, -wave.z * rippleStrength));                                                                                     
        vec3 V = normalize(cameraPosition - vWorldPos);                                                                                                                        
        vec3 L = normalize(uSunDir);                                                                                                                                           
        vec3 H = normalize(L + V);                                                                                                                                             
                                                                                                                                                                               
        // 1. Rich Caribbean navy -> turquoise gradient                                                                                                                        
        float crest = smoothstep(-0.45, 0.48, h);                                                                                                                              
        vec3 waterColor = mix(uDeepColor, uShallowColor, crest);             
        
        vec2 mapUv = (vWorldPos.xz + uWorldHalf) / (uWorldHalf * 2.0);
        float seabedNorm = texture2D(uDepthMap, clamp(mapUv, 0.0, 1.0)).r;
        float waterDepth = -mix(-14.0, 14.0, seabedNorm);
  
        // Glowing Caribbean turquoise over shallow reefs (0m .. 8.5m)                                                                                                                          
        float shallowFactor = 1.0 - smoothstep(0.5, 8.5, waterDepth);
        waterColor = mix(waterColor, uReefColor, shallowFactor * 0.85);
                                                                                                                                                                               
        // 2. Soft stylized diffuse wrap                                                                                                                                       
        float diffuse = max(dot(N, L), 0.0) * 0.35 + 0.65;                                                                                                                     
        waterColor *= diffuse;                                                                                                                                                 
                                                                                                                                                                               
        // 3. Fresnel sky reflection (cheap x^3 without pow())                                                                                                                 
        float ndotv = clamp(dot(N, V), 0.0, 1.0);                                                                                                                              
        float inv = 1.0 - ndotv;                                                                                                                                               
        float fresnel = inv * inv * inv;                                                                                                                                       
        waterColor = mix(waterColor, uSkyColor, clamp(fresnel * 0.68, 0.0, 0.8));                                                                                              
                                                                                                                                                                               
        // 4. Crisp sun diamond sparkles (ndoth^32 via multiplications!)                                                                                                       
        float ndoth = max(dot(N, H), 0.0);                                                                                                                                     
        float s = ndoth * ndoth; // ^2                                                                                                                                         
        s = s * s;               // ^4                                                                                                                                         
        s = s * s;               // ^8                                                                                                                                         
        s = s * s;               // ^16                                                                                                                                        
        s = s * s;               // ^32                                                                                                                                        
        waterColor += vec3(1.0, 0.95, 0.82) * s * 1.15;                                                                                                                        
                                                                                                                                                                               
        // 5. Stylized sunlit crest shimmer                                                                                                                                    
        float shimmer = smoothstep(0.30, 0.56, h);                                                                                                                             
        waterColor = mix(waterColor, uFoamColor, shimmer * 0.24);       
        
        float shoreFoam = 1.0 - smoothstep(0.0, 1.8, max(0.0, waterDepth + h * 0.6));
        waterColor = mix(waterColor, uFoamColor, shoreFoam * 0.72);
                                                                                                                                                                               
        // 6. Smooth distance fade into scene horizon background                                                                                                               
        float dist = length(cameraPosition.xz - vWorldPos.xz);                                                                                                                 
        float horizonFog = smoothstep(180.0, 1150.0, dist);                                                                                                                    
        waterColor = mix(waterColor, uHorizonColor, horizonFog);                                                                                                               
                                                                                                                                                                               
        gl_FragColor = vec4(waterColor, 1.0);                                                                                                                                  
        #include <tonemapping_fragment>                                                                                                                                        
        #include <colorspace_fragment>                                                                                                                                         
      }                                                                                                                                                                        
    `;

export class OceanMesh {
  public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly depthTex: THREE.DataTexture;

  constructor(size = 2600, world: ArchipelagoWorld) {
    // Only 2 triangles! All ripple detail runs cleanly in the fragment shader.                                                                                            
    const geometry = new THREE.PlaneGeometry(size, size, 1, 1);
    geometry.rotateX(-Math.PI / 2);

    this.depthTex = bakeDepthTexture(world, 512);

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uWaveScale: { value: 0.35 },
        uSunDir: { value: new THREE.Vector3(60, 28, -45).normalize() },
        uDeepColor: { value: new THREE.Color(0x073b5c) },
        uShallowColor: { value: new THREE.Color(0x168aad) },
        uSkyColor: { value: new THREE.Color(0x8fd6f2) },
        uHorizonColor: { value: new THREE.Color(0x5eb8e0) },
        uFoamColor: { value: new THREE.Color(0xeaf8ff) },
        uDepthMap: { value: this.depthTex },
        uWorldHalf: { value: WORLD_HALF },
        uReefColor: { value: new THREE.Color(0x28d6c8) },
      },
    });

    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'StylizedCaribbeanOcean';
  }

  public update(time: number, waveScale: number, wireframe = false): void {
    this.mesh.material.uniforms.uTime.value = time;
    this.mesh.material.uniforms.uWaveScale.value = waveScale;
    this.mesh.material.wireframe = wireframe;
  }

  public dispose(): void {
    this.depthTex.dispose()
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