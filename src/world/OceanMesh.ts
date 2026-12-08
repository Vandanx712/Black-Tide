import * as THREE from 'three';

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

  constructor(size = 2600) {
    // Only 2 triangles! All ripple detail runs cleanly in the fragment shader.                                                                                            
    const geometry = new THREE.PlaneGeometry(size, size, 1, 1);
    geometry.rotateX(-Math.PI / 2);

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uWaveScale: { value: 0.35 },
        uSunDir: { value: new THREE.Vector3(35, 50, 25).normalize() },
        uDeepColor: { value: new THREE.Color(0x062942) },
        uShallowColor: { value: new THREE.Color(0x116986) },
        uSkyColor: { value: new THREE.Color(0x6bb6d6) },
        uHorizonColor: { value: new THREE.Color(0x0b2239) },
        uFoamColor: { value: new THREE.Color(0xeaf8ff) },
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
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}