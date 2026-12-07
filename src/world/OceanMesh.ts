import * as THREE from 'three'
import { DEFAULT_WAVES, type WaveDefinition } from '../sim/math/WaveSystem'

const VERTEX_SHADER = /* glsl */ `
      #define WAVE_COUNT 3
  
      uniform float uTime;
      uniform float uAmplitudeScale;
      uniform vec4 uWaves[WAVE_COUNT]; // (dirX, dirZ, steepness, wavelength)
  
      varying vec3 vWorldPos;
      varying vec3 vNormal;
      varying float vWaveHeight;
  
      void main() {
        vec4 worldRest = modelMatrix * vec4(position, 1.0);
        float x0 = worldRest.x;
        float z0 = worldRest.z; 
  
        vec3 disp = vec3(0.0);
        vec3 tangent = vec3(1.0, 0.0, 0.0);   // dP/dx0
        vec3 binormal = vec3(0.0, 0.0, 1.0);  // dP/dz0 
  
        for (int i = 0; i < WAVE_COUNT; i++) {
          vec2 dir = uWaves[i].xy;
          float steepness = uWaves[i].z * uAmplitudeScale;
          float wavelength = uWaves[i].w; 
  
          float k = 6.28318530718 / wavelength;
          float c = sqrt(9.81 / k);
          float phase = k * (dot(dir, vec2(x0, z0)) - c * uTime);
          float a = steepness / k; 
  
          float cosP = cos(phase);
          float sinP = sin(phase);
  
          disp.x += dir.x * (a * cosP);
          disp.y += a * sinP;
          disp.z += dir.y * (a * cosP);
  
          tangent += vec3(
            -dir.x * dir.x * steepness * sinP,
            dir.x * steepness * cosP, 
            -dir.x * dir.y * steepness * sinP
          );
          binormal += vec3(
            -dir.x * dir.y * steepness * sinP, 
            dir.y * steepness * cosP,
            -dir.y * dir.y * steepness * sinP
          ); 
        }
  
        vec3 displacedWorld = worldRest.xyz + disp;
        vWorldPos = displacedWorld;
        vNormal = normalize(cross(binormal, tangent)); // +Z x +X = +Y up 
        vWaveHeight = disp.y;
  
        gl_Position = projectionMatrix * viewMatrix * vec4(displacedWorld, 1.0);
      }
    `;

const FRAGMENT_SHADER = /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uSkyColor;
      uniform vec3 uFoamColor;
  
      varying vec3 vWorldPos; 
      varying vec3 vNormal; 
      varying float vWaveHeight;
  
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        vec3 H = normalize(L + V); 
  
        // 1. Base ocean depth/crest tint
        float heightFactor = smoothstep(-1.2, 1.5, vWaveHeight);
        vec3 waterColor = mix(uDeepColor, uShallowColor, heightFactor); 
  
        // 2. Diffuse sun wrap + Fresnel sky reflection
        float diffuse = max(dot(N, L), 0.0) * 0.45 + 0.55; 
        waterColor *= diffuse;
  
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        waterColor = mix(waterColor, uSkyColor, clamp(fresnel * 0.75, 0.0, 0.85));
  
        // 3. Sun specular sparkle
        float spec = pow(max(dot(N, H), 0.0), 96.0);
        waterColor += vec3(1.0, 0.94, 0.8) * spec * 1.1; 
  
        // 4. Subtle crest whitecaps
        float foam = smoothstep(0.95, 1.8, vWaveHeight);
        waterColor = mix(waterColor, uFoamColor, foam * 0.45); 
  
        gl_FragColor = vec4(waterColor, 1.0);
        #include <tonemapping_fragment>                                                                                                                                      
        #include <colorspace_fragment>                                                                                                                                       
      }                                                                                                                                                                      
`;

export class OceanMesh {
    public readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
    public readonly waves: readonly WaveDefinition[]

    constructor(size = 400, segments = 160, waves: readonly WaveDefinition[] = DEFAULT_WAVES) {
        this.waves = waves

        const geometry = new THREE.PlaneGeometry(size, size, segments, segments)
        geometry.rotateX(-Math.PI / 2)

        const waveUniforms = waves.slice(0, 3).map((w) => new THREE.Vector4(w.dirX, w.dirZ, w.steepness, w.wavelength))

        const material = new THREE.ShaderMaterial({
            vertexShader: VERTEX_SHADER,
            fragmentShader: FRAGMENT_SHADER,
            uniforms: {
                uTime: { value: 0 },
                uAmplitudeScale: { value: 1.0 },
                uWaves: { value: waveUniforms },
                uSunDir: { value: new THREE.Vector3(35, 50, 25).normalize() },
                uDeepColor: { value: new THREE.Color(0x062338) },
                uShallowColor: { value: new THREE.Color(0x0e5a7a) },
                uSkyColor: { value: new THREE.Color(0x6bb6d6) },
                uFoamColor: { value: new THREE.Color(0xeaf6ff) },
            }                                                               
        })
        this.mesh = new THREE.Mesh(geometry,material)
        this.mesh.name = "GerstnerOcean"
    }

    public update(time:number,amplitudeScale:number,wireframe = false):void{
        this.mesh.material.uniforms.uTime.value = time
        this.mesh.material.uniforms.uAmplitudeScale.value = amplitudeScale
        this.mesh.material.wireframe = wireframe
    }

    public dispose():void{
        this.mesh.geometry.dispose()
        this.mesh.material.dispose()
    }

}