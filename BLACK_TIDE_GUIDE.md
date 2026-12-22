# BLACK TIDE (3D) — Master Game Design, Engine Architecture & Zero-to-Expert Learning Guide

> **Purpose of this file:** This is the **Single Source of Truth** for building **Black Tide** (3D Naval Pirate Sandbox & Extraction Game) and learning **Three.js + Custom 3D Game Engine Architecture + Realistic Naval Physics + Authoritative Multiplayer** from zero to expert.
> Use this file with **any AI agent** so every session resumes at the exact right step with consistent architecture, math conventions, and teaching style.

---

## 0. Project Snapshot & Agent Continuity Rules

### Verified Workspace & Stack Plan (`C:\PersonalProjects\Black-Tide`)
- **3D Renderer:** **Three.js** (`three` + `@types/three`) — chosen intentionally because Three.js is a **pure 3D renderer**, meaning we build and understand our own **Engine Loop, Fixed-Timestep Physics, Camera Director, Audio Mixer, and Scene Graph** from first principles.
- **Bundler & Language:** **Vite + TypeScript** (`strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true` — always prefix unused parameters with `_`, e.g. `_dt`).
- **UI & Meta-State (Added in Lesson 10):** **React + Tailwind CSS + Zustand** via a typed `EventBus` (zero React re-renders inside the 60fps WebGL loop).
- **Teaching Rule:** AI mentors explain concepts deeply, compare with React/TS mental models, and provide focused code examples/snippets; **the user writes/edits `src/` code themselves**. AI updates this `.md` progress tracker when a lesson milestone is completed or when explicitly requested.

### Sacred 3D Coordinate & Engine Conventions (NEVER Violate!)
Every AI agent and every `.glb` model or physics formula MUST obey these exact standards from Day 1:
1. **Scale:** `1 Three.js unit = 1 meter`.
2. **Axes (Right-Handed, Three.js Default):**
   - `+Y` = **Up** (sky)
   - `-Z` = **Ship Forward (Bow)** *(when `rotation.y = 0`, the ship faces `-Z`)*
   - `+X` = **Starboard (Right)**, `-X` = **Port (Left)**
   - `y = 0` = **Calm Mean Waterline** (ship origin `(0, 0, 0)` sits at the hull's calm waterline center).
3. **Fixed-Timestep Physics Separation:**
   - Simulation runs at fixed `FIXED_DT = 1 / 60` seconds (`16.67ms`) inside an accumulator loop.
   - Rendering runs at monitor refresh rate (`60–144Hz`) using `requestAnimationFrame` with interpolation `alpha` where needed.
   - Pure simulation math lives in pure TypeScript modules with **zero Three.js DOM/WebGL dependencies** where possible, so extracting `packages/shared` in Lesson 11 is painless.
4. **Zero-Allocation Hot Loop:** Never allocate `new THREE.Vector3()`, `new THREE.Quaternion()`, or meshes inside `update()` / `fixedUpdate()`. Pre-allocate scratch vectors (`private readonly tmpVec = new THREE.Vector3()`) at class level and reuse them.
5. **Memory Cleanup:** Every scene/entity teardown must cleanly `.dispose()` geometries, materials, and textures, and remove event listeners.

### Agent Handoff Instructions (Read Before Teaching!)
1. **Check Section 6 (Live Progress Tracker)** first to see which Lesson the user is on.
2. **Review Section 9 (Latest Docs, Tools & Deep-Dive Physics/Engine Resources) BEFORE starting any lesson:** Check the latest official docs for the active tools/APIs (`Three.js`, `Vite`, `React`, etc.) and study the relevant Section 9 deep-dive references for that lesson's physics/engine topic (e.g., *Fix Your Timestep!* for Lesson 1, *GPU Gems / Catlike Coding Gerstner Waves* + *Jacques Kerner Boat Physics* for Lessons 2–3) so every explanation and snippet reflects modern APIs and accurate physics principles.
3. **Respect the user's background:** The user knows **JavaScript, TypeScript, and React** well and is **learning 3D game development & engine architecture**. Explicitly bridge concepts from **React / Browser DOM → 3D Engine / Linear Algebra**.
4. **Go step-by-step and deep:** Explain *why* a formula or engine pattern works (e.g., why quaternions avoid gimbal lock, why anisotropic drag makes water feel real). Never skip ahead until the user runs the code, checks visual gizmos (`F3`), and passes the lesson's **Verification Checkpoints**.
5. **Keep `lil-gui` & Visual Debug Gizmos (`F3`) first-class:** Whenever building physics, waves, or AI, teach visual debugging arrows/spheres alongside the math so the user can *see* forces live in 3D.

---

## 1. Game Design Document (GDD) — *BLACK TIDE*

### 1.1 High Concept & Pillars
- **Working Title:** *Black Tide*
- **Genre:** **3D Hybrid Pirate Sandbox + Risk-Reward Extraction**
- **Inspiration Blend:**
  - ***Sid Meier's Pirates!*** — Wind & point-of-sail tactics, tacking, open-sea convoys, ports, ship classes, and angled tactical overview.
  - ***Sea of Thieves*** — Heavy ship inertia, quick-drop drift anchor, physical chest cargo, living Gerstner ocean waves, dynamic day/night skies, storms, glowing lanterns, and rich spatial audio.
- **5 Core Design Pillars:**
  1. **Real Naval Physics & Living Ocean:** Ships have real mass, cargo weight, keel drag, speed-dependent rudder curves, and 4-point wave buoyancy across 3D Gerstner swells.
  2. **Master the Wind & Anchor:** Reading wind direction, choosing Sail State (`0% / 50% / 100%`), tacking into headwinds, and dropping anchor for high-speed `180°` broadside turns.
  3. **Dual-Feel Camera (Behind-Stern ↔ Tactical 3/4 + On-Deck):** Scroll smoothly from *Sea of Thieves* behind-the-helm immersion to *Sid Meier's Pirates!* tactical overhead, or press `C` for Captain's Deck view.
  4. **High-Stakes Physical Plunder:** Looted chests stack visibly on your deck, weighing your ship down. Gold is only banked permanently when you sail safely into a **Friendly Port**.
  5. **Atmospheric World & Cinematics:** 24-minute day/night cycle, dynamic fog & storm squalls, spatial 3D cannons/thunder/creaks, and smooth spline-driven cutscenes.

### 1.2 World & Core Gameplay Loop
- **Map:** Seeded procedural **`4000m × 4000m` Caribbean Archipelago** (`simplex-noise` heightfield) centered at `(0, 0)` (keeps WebGL `Float32` precision rock-solid).
- **Water Depth & Reefs:**
  - Deep Navy Open Sea (`depth > 8m`) — safe for all ships, largest wave swells.
  - Turquoise Shallows / Sandbars (`depth 1.5m–5m`) — **Sloops** slip across safely; heavy **Galleons** scrape hulls, slow down, or take reef damage.
  - Islands & Coastal Sea Forts — block cannonballs/wind slightly and host Ports.
- **Core Loop:**
  1. **Port / Drydock:** Repair hull/sails, buy ammo/supplies, upgrade ship modules, accept Bounty or Merchant Hunt contracts.
  2. **Sail & Hunt:** Navigate around islands using wind & currents. Spot **AI Merchant Convoys**, **Navy Escorts**, **Pirate Hunters** (triggered by high Infamy), or **Storm Wrecks**.
  3. **Broadside Combat:** Time volleys on wave crests. Shred sails with **Chain-shot**, crush hulls/cause flooding with **Roundshot**, disrupt crew reload with **Grapeshot**, or **Ram** with an iron prow.
  4. **Haul & Weigh Down:** Scoop floating Gold Chests & Timber crates aboard. Physical chests appear on deck and add mass.
  5. **Extract & Bank:** Return to a Friendly Port ring (surviving any interceptors) to bank Gold, clear Bounty, or spend plunder.

### 1.3 Controls Specification

| Input | Action | Behavior |
| :--- | :--- | :--- |
| **`W` / `S`** | Raise / Lower Sails | Discrete steps: `Anchored/Furled (0%)` ↔ `Battle Sails (50%)` ↔ `Full Sails (100%)` |
| **`A` / `D`** | Rudder Left / Right | Smooth rudder angle with angular momentum & speed-scaled turn curve |
| **`Space`** | Drop / Raise Anchor | **Quick Drop:** slams stern drag for sharp `180°` drift turn. **Raise:** `~2.5s` winch recovery |
| **`Q` / `E`** | Fire Port / Starboard | Fires full left (`Q`) or right (`E`) broadside battery |
| **`Left Click`** | Smart Broadside | Fires whichever side (Port or Starboard) faces the 3D aim point |
| **`1` / `2` / `3`** | Switch Ammo | `1`: Roundshot (Hull + Leak), `2`: Chain-shot (Sails), `3`: Grapeshot (Reload slow) |
| **`R`** | Emergency Repair | Uses Timber to patch hull leaks & stitch torn sails (cooldown) |
| **`F`** | Harpoon / Loot / Dock | Pull nearby floating chests aboard or enter Port Drydock |
| **`Mouse Wheel`** | Seamless Camera Zoom | Smoothly blends **Behind-Stern** (`18m`) ↔ **3/4 Tactical Overview** (`95m`) |
| **`Right Drag`** | Orbit Free Look | Look around the horizon without steering the ship |
| **`C`** | Captain's Deck View | Toggle **On-Deck Helm** first-person-style perspective |
| **`F3`** | Physics Debug Gizmos | Toggle 3D arrows for Wind, Velocity, Keel Drag & 4 Buoyancy Spheres |

### 1.4 Ship Classes & Balance Matrix

| Spec | **Sloop** (Scout / Raider) | **Brigantine** (Skirmisher) | **Galleon** (Flagship) |
| :--- | :--- | :--- | :--- |
| **Role** | Shallow-reef flanker, loot runner | Balanced hunter & convoy raider | Heavy siege tank, tailwind beast |
| **Rigging Type** | Fore-and-aft *(Strong close-to-wind)* | Mixed *(Balanced all points)* | Square-rigged *(Dominant in tailwind)* |
| **Base Mass** | `18,000 kg` | `42,000 kg` | `95,000 kg` |
| **Draft (Min Depth)** | `2.0 m` *(Clears most reefs!)* | `3.8 m` | `6.2 m` *(Avoids shallows!)* |
| **Hull HP** | `350` | `650` | `1,150` |
| **Sail HP** | `160` | `280` | `450` |
| **Max Base Speed** | `16 m/s` (~31 knots game-feel) | `14 m/s` | `11.5 m/s` |
| **Cannons / Side** | `2` | `4` | `6` |
| **Reload Time** | `2.2s` | `3.0s` | `4.0s` |
| **Cargo Capacity** | `5` chests | `9` chests | `16` chests |

### 1.5 Modular Drydock Upgrades
1. **Hull Plating:** Oak → Ironwood → Copper-Sheathed *(Max Hull HP, leak resistance, ram defense)*
2. **Sail Rigging:** Linen → Heavy Canvas → Storm-Silk *(Wind capture efficiency & headwind angle tolerance)*
3. **Cannon Battery:** *Culverins* (high velocity, flat trajectory, long range) vs. *Demi-Cannons* (heavy arc, massive close-range punch)
4. **Prow Attachment:** Reinforced Bow → Iron Ram → Kraken Spikes *(Ramming multiplier)*
5. **Crew Specialists:** *Master Carpenter* (auto-bail & faster repairs), *Master Gunner* (-15% reload), *Boatswain* (-35% anchor raise time), *Lookout* (wider fog/night spotting)

---

## 2. Realistic Naval Physics Specification (The "Tactical Sim" Dial)

> **Design Philosophy:** Ships must feel **heavy, fluid, and readable**—realistic enough that wind, weight, anchor turns, and wave timing win fights, while tuned with game-friendly speeds so cruising stays exciting.

### 2.1 Mass, Draft & Cargo Weight
$$\text{TotalMass} = \text{BaseHullMass} + (\text{CarriedChests} \times \text{ChestMass}) + \text{FloodWaterMass}$$
- Higher mass reduces acceleration ($a = F / m$), increases stopping/coasting distance, and amplifies **Ramming Kinetic Impact**.
- **Flooding & Hull Health:** Heavy hull hits below the waterline can trigger slow water intake (`FloodWaterMass` grows until patched with `R`), causing the ship to visibly **sit deeper in the water** (lower waterline offset) and lose top speed.

### 2.2 Anisotropic Water Drag (Keel Physics)
Why ships don't drive like cars on asphalt or slide like hockey pucks on ice:
1. Decompose ship horizontal velocity $\vec{v} = (v_x, v_z)$ into the ship's local basis:
   - **Forward speed** $v_{\text{fwd}} = \vec{v} \cdot \vec{\text{forward}}$
   - **Lateral (sideways) speed** $v_{\text{lat}} = \vec{v} \cdot \vec{\text{right}}$
2. Apply **two separate drag coefficients**:
   - **Low Forward Drag** ($c_{\text{fwd}}$): Ship glides smoothly forward along its keel.
   - **High Lateral Drag** ($c_{\text{lat}} \approx 6\times\text{ to }10\times c_{\text{fwd}}$): The deep keel resists sideways sliding, creating a natural **carving drift** during hard turns.
3. Add quadratic water resistance ($-k \cdot v \cdot |v|$) so top speed naturally caps smoothly without hard clamping.

### 2.3 Wind, Point-of-Sail & Sail Health
- **Wind Field:** Global wind direction + speed (knots), gently shifting over time and surging during **Storm Squalls**.
- **Point-of-Sail Curve** (angle $\theta$ between Ship Heading and Wind Direction):
  - **Into the Wind ("In Irons", $0^\circ\text{–}35^\circ$):** Sails luff/flap; thrust drops to a **~22% crawl** *(prevents getting permanently stuck while strongly rewarding real zig-zag **tacking**!)*.
  - **Close-Hauled / Beam Reach ($45^\circ\text{–}110^\circ$):** Crisp acceleration (`0.85×–1.10×`); **Sloops** shine here.
  - **Broad Reach / Tailwind ($120^\circ\text{–}180^\circ$):** Maximum push (`1.25×`); **Galleons** dominate here.
- **Effective Sail Power:**
  $$\text{SailThrust} = \text{WindStrength} \times \text{PointOfSailFactor}(\theta, \text{Rigging}) \times \text{SailLevel} \times \left(0.25 + 0.75 \cdot \frac{\text{SailHP}}{\text{MaxSailHP}}\right)$$

### 2.4 Rudder, Angular Inertia & *Sea of Thieves* Anchor Drift
- **Speed-Scaled Rudder:** A rudder only pushes when water flows over it. Turn torque scales with forward speed (peaking around `Battle Sails 50%`—best combat maneuverability!).
- **Angular Inertia:** Applying `A`/`D` builds angular velocity $\omega$ smoothly with water rotational damping—releasing the key lets the bow ease out of the swing instead of snapping dead.
- **Anchor Mechanics (`Space`):**
  - **Quick Drop:** Dropping the anchor engages a stern drag spike + temporary yaw-pivot boost, letting skilled captains pull a violent **180° "Clubhaul" drift turn** at full speed to whip broadsides onto a pursuer!
  - **Slow Raise:** Raising the anchor takes `~2.5s`, creating high-stakes risk/reward.

### 2.5 4-Point Gerstner Wave Buoyancy (CPU ↔ GPU Sync)
- **Single Source of Wave Truth:** Both the GLSL ocean vertex shader and a pure TypeScript `WaveSystem.getHeightAt(x, z, time)` evaluate the **exact same sum of 3–4 Gerstner/Sine wave octaves**.
- **4-Point Hull Sampling:** Sample wave height at **Bow**, **Stern**, **Port**, and **Starboard** offsets in world space every `fixedUpdate`:
  - **Heave (Y position):** Average of the 4 wave heights minus hull draft/flood offset.
  - **Pitch (Nose Up/Down):** Slope between Bow height and Stern height.
  - **Roll (Side Tilt):** Slope between Port height and Starboard height + **centrifugal turn heel** + **crosswind heel**.
- **Result:** Ships visibly climb crests, slam bows into troughs, and rock cannons during storms—so timing shots at the top of a swell feels incredible.

### 2.6 Ballistics, Recoil & Ramming
- **True 3D Projectile Arcs:** Cannonballs follow $\vec{p}(t)$ under gravity ($g = 9.81\text{ m/s}^2$) and **inherit a fraction (~60%) of the firing ship's velocity**, requiring realistic lead aiming.
- **Broadside Recoil:** Firing a full battery applies an opposite impulse to the hull's roll and lateral velocity.
- **Momentum-Based Ramming:** Collision impulse & damage scale with $(\vec{v}_{\text{rel}} \cdot \hat{n}) \times \text{Mass}_{\text{attacker}} \times \text{ProwMultiplier}$—T-boning a broadside crushes hulls, while side-scraping deals light splinter damage.

---

## 3. Atmosphere, Audio & Cutscene Systems

### 3.1 Day/Night Cycle & Weather State Machine
- **Time of Day (`0.0 → 1.0` over 24 real minutes, accelerated via `lil-gui` for testing):**
  - Procedural `THREE.Sky` sun elevation + color temperature (dawn peach, noon azure, sunset crimson, deep indigo night with moon directional light).
  - Dynamic **Ship Lanterns (`PointLight` / emissive glow)** & **Port Beacons** fade on automatically at dusk.
- **Weather States (`Calm` → `TradeWind` → `FogBank` → `StormSquall`):**
  - Smoothly interpolates wave amplitude/choppiness, wind speed, `THREE.FogExp2` density, rain streak particles, and random lightning flashes (briefly lighting the entire dark sea!).

### 3.2 3D Spatial Audio Architecture
Built on WebAudio via `THREE.AudioListener` (mounted on the active Camera) + `THREE.PositionalAudio` + 4 mix buses (`Master`, `Ocean`, `SFX`, `Music`):
1. **Living Ocean & Ship Bed:** Continuous ocean surf + wind howling crossfaded by wind speed + **wood hull creak** one-shots triggered when roll velocity peaks.
2. **Spatial Combat SFX:**
   - Distance-layered cannons (sharp crack up close → deep low-pass *thoom* across kilometers + optional speed-of-sound delay `dist / 343`).
   - Water splash plumes, wood splinters, sail canvas snap, anchor chain rattle.
3. **Weather Audio:** Rain deck patter + thunder rumbles delayed dynamically after each lightning strike.
4. **Adaptive Music:** Calm acoustic sea melody while exploring → crossfades seamlessly into intense percussion/brass during combat or storms.

### 3.3 Cutscene & Camera Director (`CameraDirector`)
No external cutscene library required—driven by our own lightweight director:
- **Camera Modes:**
  - `FOLLOW_SAIL` (Mouse wheel seamlessly blends **Behind-Stern `18m`** ↔ **Tactical 3/4 `95m`**, plus `Right-Drag` orbit).
  - `DECK_HELM` (`C` toggle — low on-deck perspective behind the wheel).
  - `CUTSCENE` (Spline-driven camera path).
- **Cutscene Features:**
  - `THREE.CatmullRomCurve3` camera position & look-at target splines with `smoothstep` / `easeInOutCubic` curves.
  - `Engine.timeScale` support for dramatic slow-motion (`0.35×`) during flagship sinkings or ramming impacts.
  - Smoothly hides gameplay HUD and animates **cinematic letterbox bars** + title/subtitle captions via `EventBus`.
- **Planned Cutscene Moments:** Harbor departure flyover, Drydock live 3D showcase orbit, Storm/Boss ship arrival reveal, and Flagship sinking epilogue.

---

## 4. Technical Architecture, Tools & Asset Pipeline

### 4.1 Target Project Evolution (Lessons 1–10 → Monorepo in Lesson 11)
During **Lessons 1–10**, build cleanly inside `src/` while keeping `src/sim/` free of Three.js/DOM imports so extracting `packages/shared` in Lesson 11 is effortless:

```text
Black-Tide/
├── BLACK_TIDE_GUIDE.md             # This Master Guide
├── public/
│   └── assets/
│       ├── models/                 # .glb ships, islands, forts, chests (Y-up, -Z forward)
│       ├── textures/               # Foam noise, sail fabric, sky/particles
│       └── audio/                  # .ogg / .mp3 (cannon, splash, creak, thunder, wind)
└── src/
    ├── main.ts                     # Bootstrap Engine + Debug GUI (+ React UI in L10)
    ├── engine/                     # Reusable 3D Engine Core (Renderer, Loop, AssetLoader, EventBus)
    │   ├── Engine.ts               # Fixed-timestep accumulator + rAF loop + timeScale
    │   ├── AssetManager.ts         # GLTFLoader + AudioLoader + progress tracking
    │   ├── CameraDirector.ts       # Behind-stern <-> 3/4 zoom, On-Deck, Spline Cutscenes
    │   ├── AudioSystem.ts          # AudioListener, buses, spatial SFX & adaptive music
    │   ├── DebugOverlay.ts         # F3 3D Vector Gizmos + lil-gui + stats.js
    │   └── EventBus.ts             # Typed Pub/Sub bridge (Engine <-> React UI)
    ├── sim/                        # PURE TypeScript Simulation (NO 'three' or DOM imports!)
    │   ├── constants/              # Ship specs, ammo stats, physics tuning constants
    │   ├── math/                   # Gerstner wave height, anisotropic drag, collision math
    │   ├── world/                  # Seeded archipelago & depth/reef sampler
    │   └── entities/               # ShipSimState, ProjectileSim, CargoState
    ├── world/                      # Three.js Visual Representation & Shaders
    │   ├── OceanMesh.ts            # Custom GLSL Gerstner Wave ShaderMaterial + depth foam
    │   ├── SkyWeatherSystem.ts     # Day/night Sky, Sun/Moon, Fog, Rain, Lightning
    │   ├── ArchipelagoView.ts      # Procedural terrain + InstancedMesh palms/rocks + Forts
    │   ├── ShipView.ts             # Normalized .glb hierarchy (Hull, Sails, Cannons, Lanterns, Wake)
    │   ├── BallisticsPool.ts       # InstancedMesh/Pooled cannonballs, splashes & smoke
    │   └── AIShipController.ts     # Finite State Machine (Patrol, Tack, Broadside, Flee)
    ├── store/                      # Zustand store (Lesson 10)
    └── ui/                         # React + Tailwind overlays (HUD, Compass, Drydock, Port)
```

### 4.2 Essential Tools & Libraries Matrix

| Tool / Package | Phase | Purpose in *Black Tide* |
| :--- | :--- | :--- |
| **`three` + `@types/three`** | L1+ | WebGL 3D renderer, `GLTFLoader`, `Sky`, `AudioListener`, `InstancedMesh`, `CatmullRomCurve3` |
| **`lil-gui` + `stats.js`** | L1+ | Live browser sliders for physics/waves/time-of-day + FPS/draw-call profiling |
| **`simplex-noise`** | L5+ | Deterministic seeded islands, reefs, ocean depth map, and wind variation |
| **`vitest`** | L3+ | Unit tests for pure naval math (`sim/`) so physics changes never break feel |
| **`react` + `tailwindcss` + `zustand`** | L10+ | Crisp UI overlays (Compass HUD, Minimap, Drydock 3D shop, Port contracts) |
| **Blender** *(Free desktop tool)* | L1+ | Inspect `.glb` models, fix origin to waterline `(0,0,0)`, orient bow to `-Z`, split hull/sails/cannons |
| **Kenney Pirate Kit / Quaternius** *(CC0)* | L1+ | Free low-poly 3D ships, cannons, chests, palm trees, and fort props |
| **Freesound.org + Audacity** *(CC0)* | L8+ | Trim/normalize cannon blasts, wood creaks, ocean waves, and thunder |
| **`ws` + `zod` + `msgpackr`** | L11–12 | Authoritative `20Hz` multiplayer server + strict packet validation + binary frames |
| **PostgreSQL (Drizzle) + Redis** | L12 | Accounts, Gold, Ship Loadouts, Leaderboards, Live Room State |

### 4.3 Authoritative Multiplayer & 6-Layer Security Plan (Lessons 11–12)
*(Same battle-tested architecture carried into 3D—because `src/sim/` stays pure TypeScript!)*
1. **Intent-Only Input:** Clients send `{ seq, sailLevel, rudderInput, anchorDrop, fireSide, ammoType }` at `20–60Hz`, never `(x, z)` or damage.
2. **Authoritative `20Hz` Server:** Advances `packages/shared` ship/wave/ballistics physics and broadcasts compressed binary `SNAPSHOT`s (`msgpackr`).
3. **Client-Side Prediction & Reconciliation + `100ms` Entity Interpolation** for buttery-smooth remote ships even on `120ms` ping.
4. **6 Security Layers:** Server authority, `Zod` schema guards, rate-limiting & cooldown enforcement, **Server Fog-of-War Culling** (hide ships beyond storm/fog range from `SNAPSHOT`), `WSS`/JWT/`argon2` auth, and atomic SQL Drydock transactions.

---

## 5. React → 3D Game Engine Mental Bridge (Quick Reference)

| Concept | What You Know (React / Web) | 3D Engine Reality (Three.js) |
| :--- | :--- | :--- |
| **Rendering** | Declarative DOM (`UI = f(state)`) | Retained 3D Scene Graph (`mesh.position.set(...)` mutated every frame) |
| **Loop** | Event-driven re-renders | Continuous `requestAnimationFrame` loop (`fixedUpdate` + `render`) |
| **Component Hierarchy** | `<Parent><Child /></Parent>` | `THREE.Group` (moving/rotating Ship `Group` transforms Hull, Masts, Cannons, Lanterns together) |
| **Styling / CSS** | CSS classes & animations | `Material` (`MeshStandardMaterial`, `ShaderMaterial`) + Vertex/Fragment GLSL |
| **Memory** | Garbage collector handles JSX | **Must reuse objects** in loops and manually call `.dispose()` when destroying meshes/textures |
| **UI Overlays** | Everything is JSX | **HTML/React floats over `<canvas>`**, synced via `EventBus` → `Zustand` |

---

## 6. Complete 12-Lesson Zero-to-Expert Roadmap & Live Progress Tracker

> **Rule:** Mark `[x]` ONLY after the user writes & runs the code, verifies all checkpoints (including `F3` debug gizmos), and understands *why* it works.
> **Note for AI Mentors:** Sections **7+** below hold detailed study guides for active lessons. Expand the next lesson's full study guide as the user reaches it.

- [x] **Lesson 1 — Custom 3D Engine Core, Scene Graph & Normalized Ship Hierarchy**
  - *Learn:* `WebGLRenderer`, `PerspectiveCamera`, `Scene`, `THREE.Group` hierarchy, fixed-timestep `Engine` loop (`accumulator` + `FIXED_DT`), Coordinate Standard (`Y-up`, `-Z` bow, waterline pivot), `lil-gui` + `stats.js`, `GLTFLoader` + fallback procedural ship mesh.
  - *Tips:* Never scale/rotate raw `.glb` meshes inside physics code—wrap every loaded model inside a normalized root `THREE.Group` once on load so `-Z` is always forward. Keep `stats.js` visible from Lesson 1 to build performance habits early.
  - *Build:* `Engine.ts`, `DebugOverlay.ts`, and `ShipView.ts` (3D ship with Hull, Masts, Sails, Port/Starboard cannons, and orbital studio lighting).

- [x] **Lesson 2 — Gerstner Wave Ocean Shader & 4-Point Buoyancy**
  - *Learn:* Custom GLSL `ShaderMaterial` (Vertex displacement + Fragment Fresnel/foam lighting), mirroring GPU wave math in pure TS `WaveSystem.getWaveHeight(x, z, t)`, 4-point hull sampling (Bow/Stern/Port/Starboard) to compute **Heave, Pitch, and Roll** without gimbal lock. *(Adapted to ultra-fast 2-triangle stylized Caribbean fragment-ripple shader + `WaveSystem` buoyancy for locked 60+ FPS!)*
  - *Tips:* Start with **3 Gerstner waves** shared via a single `WaveParams` config array exported to both shader uniforms and CPU math. Use `F3` debug spheres at the 4 sample points to visually verify the ship rides the exact rendered waves!
  - *Build:* `OceanMesh.ts` + `WaveSystem.ts` + floating rocking ship on a living 3D sea.

- [x] **Lesson 3 — Real Naval Physics Engine (Mass, Keel Drag, Wind & Anchor Drift)**
  - *Learn:* Anisotropic keel drag (forward vs. lateral dot-product projection), quadratic water resistance, Point-of-Sail wind curves + rigging types, discrete sail steps (`W/S`), speed-scaled rudder + angular inertia, and *Sea of Thieves* quick-drop anchor drift (`Space`).
  - *Tips:* Write unit tests (`vitest`) for `WindSystem` and `ShipPhysics` in `src/sim/`! Use `F3` `ArrowHelper` gizmos for Velocity (green), Heading (white), Wind (yellow), and Lateral Keel Force (red) while tuning curves live in `lil-gui`.
  - *Build:* Pure TS `src/sim/ShipPhysics.ts` + `WindSystem.ts` + stern wake foam particles + live `lil-gui` tuning sliders.

- [x] **Lesson 4 — Dynamic Camera Modes & Spline Cutscene Director**
  - *Learn:* Smooth spring-damped camera follow (`Behind-Stern` ↔ `3/4 Tactical` scroll zoom), `Right-Drag` orbit, `C` On-Deck helm camera, `THREE.CatmullRomCurve3` spline paths, easing functions, `Engine.timeScale`, and letterbox HUD events.
  - *Tips:* Always damp camera *position* and *lookAt target* separately using frame-rate-independent exponential smoothing (`1 - Math.exp(-speed * dt)`), and clamp camera `Y` above `WaveSystem.getWaveHeight(camX, camZ) + 1.5m` so the camera never clips underwater!
  - *Build:* `CameraDirector.ts` with seamless zoom/deck toggle and a playable Harbor Intro flyover cutscene (`P` to replay).

- [x] **Lesson 5 — Seeded Archipelago, Water Depth, Shallow Reefs & Ports**
  - *Learn:* `simplex-noise` multi-octave island terrain generation, continuous `getDepthAt(x, z)` function (shared between terrain mesh, ocean shallow-turquoise shader coloring, and ship draft grounding!), `THREE.InstancedMesh` for hundreds of palms/rocks in 1 draw call, Port docking zones.
  - *Tips:* Keep island beaches sloped gently into `y < 0` underwater so the ocean shader can compute `waterDepth = waveHeight - seabedHeight` for realistic turquoise shallows and shoreline foam rings!
  - *Build:* `ArchipelagoGen.ts` + `ArchipelagoView.ts` + Sea Forts + Sloop-safe / Galleon-danger reef grounding physics.

- [x] **Lesson 6 — 24-Minute Day/Night Cycle, Sky Shader & Storm Squalls**
  - *Learn:* `THREE.Sky` atmospheric scattering, sun/moon orbit (`DirectionalLight` shadow frustum following the player ship!), automatic dusk Ship Lanterns (`PointLight` + emissive), `THREE.FogExp2`, Storm Weather FSM (rain streaks, wind surges, lightning flashes, storm wave amplification).
  - *Tips:* Shadows look blurry if stretched over `4000m`—center the `DirectionalLight`'s shadow camera around the **player ship** (`±120m` shadow box) every frame and snap to texel increments to prevent shadow shimmering!
  - *Build:* `SkyWeatherSystem.ts` with Dawn/Noon/Sunset/Night transitions and playable Storm Squalls.

- [x] **Lesson 7 — 3D Broadside Ballistics, Object Pooling & Hull/Sail Damage**
  - *Learn:* Pre-allocated Object Pools + `InstancedMesh` cannonballs/splashes/smoke, 3D projectile gravity + `60%` ship velocity inheritance, Port/Starboard/Smart-Click broadside aiming arcs, recoil impulses, Roundshot (hull + flooding leaks), Chain-shot (sail HP), Grapeshot (reload delay), and Ramming physics.
  - *Tips:* Draw a subtle 3D dotted water arc or floating broadside reticle showing where cannons will land based on *current hull roll*—this makes wave-crest aiming intuitive and super rewarding.
  - *Build:* `BallisticsPool.ts` + `CombatSystem.ts` + visible tattered sails, hull leaks (`R` repair), and sinking ship tilt/submerge animation.

- [x] **Lesson 8 — 3D Spatial Audio, Adaptive Music & AAA Game Feel**
  - *Learn:* `THREE.AudioListener` + `PositionalAudio` rolloff curves, WebAudio gain buses (`Master/Ocean/SFX/Music`), wind-driven ocean/creak layering, distance-delayed cannon/thunder booms, camera trauma shake, and hit-stop `timeScale` micro-dips.
  - *Tips:* Vary cannon & splash playback rate slightly (`0.92–1.08`) on every shot so a 6-cannon broadside sounds like roaring timber and iron rather than an identical machine-gun sample.
  - *Build:* `AudioSystem.ts` + complete naval soundscape, hull creaks, thunder delay, and combat camera shake.

- [x] **Lesson 9 — Living Archipelago: AI Ships (FSM), Convoys & Loot Extraction**
  - *Learn:* Finite State Machines (`Patrol`, `Intercept`, `BroadsideOrbit`, `TackIntoWind`, `RepairAndFlee`), AI steering using the *exact same* wind/rudder physics as the player, floating Gold Chests with 1-point wave buoyancy, physical chest stacking on deck (mass penalty!), and Port Extraction banking.
  - *Tips:* AI captains feel amazingly smart just by following one naval rule: *"Try to keep `60°–110°` off the player's bow (crossing the T / broadside angle) while avoiding reefs (`getDepthAt` look-ahead ray probes)."*
  - *Build:* `AIShipController.ts` + Merchant Convoys, Navy Escorts, Pirate Hunters, Loot Chests, and Port Banking loop.

- [x] **Lesson 10 — React + Tailwind + Zustand UI, Live 3D Drydock & Save System**
  - *Learn:* Bridging Engine ↔ React cleanly via `EventBus` → `Zustand` (throttled HUD snapshots at `15–20Hz` so React never chokes 60fps WebGL), Wind Compass, Tactical Sea Chart Minimap, Drydock 3D customization (with Cutscene Orbit camera), and `localStorage`/IndexedDB save persistence.
  - *Tips:* Never push `60Hz` raw numbers straight into React `useState`. Emit a lightweight `hud:snapshot` from the engine every `50–100ms` (or only when values meaningfully change) and keep pointer/keyboard focus cleanly managed when modals open.
  - *Build:* Full React HUD (Compass, Sail/Anchor/Ammo, Minimap), Port Tavern Contracts, and live 3D Drydock Ship Builder.

- [x] **Lesson 11 — Extract `packages/shared` & Authoritative Node.js `ws` Server**
  - *Learn:* `pnpm` monorepo (`packages/shared`, `packages/client`, `packages/server`), sharing `src/sim/` (`WaveSystem`, `ShipPhysics`, `ArchipelagoGen`, `Ballistics`) identically between browser & Node.js, `20Hz` server simulation loop, `Zod` packet validation, Match/Shard rooms.
  - *Tips:* Because `src/sim/` never imported `three` or `window`, moving it to `packages/shared` takes minutes! Test server ticks deterministically with headless unit tests before connecting two browser tabs.
  - *Build:* Live multiplayer sea battles across two browser tabs with server-authoritative hits, wind, waves, and loot.

- [x] **Lesson 12 — Pro Netcode, Anti-Cheat Security & PostgreSQL Persistence**
  - *Learn:* Client-Side Prediction & Server Reconciliation (`lastProcessedSeq`), `100ms` Entity Interpolation buffer for remote ships, artificial latency/packet-loss simulator, `msgpackr` binary packets, **Server Fog-of-War Culling** in storms/fog, and Drizzle ORM (PostgreSQL) + Redis persistence.
  - *Tips:* Always build a **"Fake 150ms Ping + 5% Packet Loss" toggle** in `lil-gui`! If your ship steers smoothly and remote ships don't teleport under fake lag, your netcode is genuinely production-grade.
  - *Build:* Smooth lag-tolerant multiplayer, saved player Gold/Loadouts/Infamy, and match leaderboards.

---

## 7. LESSON 1 — Detailed Study Guide & Starter Blueprint

> **Goal:** Build our minimal **3D Engine Core** from scratch so you understand how a game engine ticks, manages a 3D scene graph, enforces strict ship coordinate conventions, and profiles FPS/draw calls live.

### 7.1 Inside a Custom 3D Game Engine (Why No Big Engine Needed Yet)
Every real 3D engine (Unity, Unreal, Godot) boils down to 4 core pieces inside a loop:
1. **`WebGLRenderer`:** Draws your `Scene` as seen by a `Camera` onto `<canvas>`.
2. **Scene Graph (`Scene` & `Group`):** A tree of `Object3D` transforms (`position`, `rotation`, `scale`). Moving a parent `ShipGroup` moves Hull, Sails, Cannons, and Lanterns together—just like a React tree, except **mutated in place** instead of diffed!
3. **Fixed-Timestep Accumulator Loop:**
   - Monitor frame times (`delta`) vary (`16.6ms` at 60Hz, `6.9ms` at 144Hz, or `80ms` if a browser tab stutters).
   - We clamp `frameDelta <= 0.1s` (prevents "spiral of death" when switching tabs), accumulate `elapsed += frameDelta * timeScale`, and step physics in exact `FIXED_DT = 1 / 60` chunks:
   ```ts
   while (this.accumulator >= FIXED_DT) {
       this.fixedUpdate(FIXED_DT);
       this.accumulator -= FIXED_DT;
   }
   this.render(this.accumulator / FIXED_DT);
   ```
4. **Asset & Disposal Discipline:** Load `.glb` models once via `AssetManager`, clone instances cleanly, and always call `.dispose()` on teardown.

### 7.2 Ship Coordinate Standard (Verify Visually on Day 1!)
- Create a `ShipView` root `THREE.Group`:
  - **Bow points toward `-Z`** (Three.js's natural `getWorldDirection` forward when looking along `-Z` or `translateZ(-speed * dt)`).
  - **Pivot `(0, 0, 0)` sits at the calm waterline** (so pitching/rolling rotates naturally around the water surface, not around the top of the mast!).
  - **Helper Pro Tip:** In Lesson 1, attach a `THREE.AxesHelper(12)` to your ship (`Red = +X Starboard`, `Green = +Y Sky`, `Blue = +Z Stern`). Seeing the axes confirms your ship's bow aligns with `-Z` immediately!

### 7.3 Lesson 1 Verification Checkpoints (Before Lesson 2!)
1. **Project Boot:** Clean Vite + TypeScript + `three` + `lil-gui` + `stats.js` runs with `npm run dev` and zero `tsc --noEmit` errors.
2. **Loop Proof:** Console/HUD or `lil-gui` shows fixed physics ticks running smoothly at `60Hz` independent of monitor refresh rate, and pausing/slowing `timeScale` (`0.2×`, `1.0×`, `0×`) visibly slows ship motion/bobbing.
3. **Orientation Proof:** With `AxesHelper` toggled on, the ship's pointed **Bow** faces **`-Z`** (opposite the Blue `+Z` axis), **Starboard** is Red (`+X`), and **Up** is Green (`+Y`).
4. **Hierarchy Proof:** Rotating the parent `ShipGroup` smoothly rotates Hull, Masts, Sails, and Cannons together as one rigid assembly, and resizing the browser window cleanly updates camera aspect ratio and renderer size.
5. **Coding Mini-Challenge:** Add a second `OrbitControls` debug toggle in `lil-gui` and build a simple procedural fallback ship (tapered hull + 2 masts + angled sails + 4 side cannons) in `ShipView.ts` so the engine runs even before loading external `.glb` models.

---

## 7B. LESSON 2 — Gerstner Wave Ocean Shader & 4-Point Buoyancy

> **Goal:** Replace the flat reference sea plane with a living 3D ocean driven by **Gerstner Waves** on the GPU, mirror the **exact same wave math** in pure TypeScript (`src/sim/`), and float the ship naturally using **4-Point Hull Buoyancy** verified with `F3` debug spheres.

### 7B.1 Single Source of Wave Truth (GPU ↔ CPU Sync)
If the GPU draws waves one way and the ship's physics computes another, the ship will float in mid-air or sink through crests.
1. Define a pure TS `WaveParams` array (start with **3–4 Gerstner wave octaves**):
   - `direction: [number, number]` (normalized XZ travel direction)
   - `steepness: number` (`0.0–1.0`, sum of steepnesses should stay `< 1.0` so wave peaks don't loop inside themselves!)
   - `wavelength: number` (meters between crests, e.g. `28m`, `17m`, `9m`)
2. **Pure TS (`src/sim/math/WaveSystem.ts`):** Zero `three` or DOM imports! Evaluates `sampleWaveAt(x, z, time, out)` using the exact same `WaveParams`.
3. **GLSL Shader (`src/world/OceanMesh.ts`):** Pass the same `WaveParams` via `ShaderMaterial` `uniforms` (`uWaves`, `uTime`) so the vertex shader displaces a high-segment ocean grid identically.

### 7B.2 4-Point Hull Buoyancy (Heave, Pitch & Roll)
Instead of hardcoding `Math.sin(time)`, sample wave height at 4 world-space points around the ship hull every `fixedUpdate`:
- **Bow** `(0, 0, -halfLength)`
- **Stern** `(0, 0, +halfLength)`
- **Port** `(-halfWidth, 0, 0)`
- **Starboard** `(+halfWidth, 0, 0)`
From those 4 heights:
- **Heave (`y`):** Average of the 4 wave heights minus draft offset.
- **Pitch (`rotation.x`):** `Math.atan2(bowY - sternY, hullLength)` (bow higher than stern = positive pitch up!).
- **Roll (`rotation.z`):** `Math.atan2(starboardY - portY, hullWidth)` (positive `rotation.z` lifts `+X` Starboard up!).

### 7B.3 Lesson 2 Verification Checkpoints (Before Lesson 3!)
1. **Pure Sim Separation:** `src/sim/math/WaveSystem.ts` compiles with zero `three` or `window` imports.
2. **Living Ocean Shader:** `OceanMesh.ts` renders moving 3D Gerstner swells with depth/crest color variation + Fresnel reflection.
3. **GPU ↔ CPU Sync Proof (`F3` Gizmos):** Toggle `F3` to render 4 small debug spheres at `(bowX, waveY, bowZ)`, `(sternX, waveY, sternZ)`, `(portX, waveY, portZ)`, `(starboardX, waveY, starboardZ)`—every sphere must kiss the rendered water surface smoothly!
4. **Natural Rocking:** Turning off `autoTestMotion` and rotating the ship manually (`Y` yaw) makes Pitch & Roll adapt realistically to wave direction without gimbal-lock flips.
5. **Live Tuning:** `lil-gui` sliders for wave `steepness` / `amplitudeScale` update both the shader uniforms and `WaveSystem` in real time.

---

## 7C. LESSON 3 — Real Naval Physics Engine (Mass, Keel Drag, Wind & Anchor Drift)

> **Goal:** Replace Lesson 2's fake `forwardSpeed` slider with a true **Pure-TypeScript Naval Physics Engine** in `src/sim/` (`WindSystem.ts` + `ShipPhysics.ts`), complete with anisotropic keel drag, Point-of-Sail wind thrust, `W/S` sail steps, `A/D` speed-scaled rudder, `Space` quick-drop anchor drift, `vitest` unit tests, and `F3` 3D vector arrows!

### 7C.1 Pure Simulation Architecture (`src/sim/`)
Keep **zero `three` or `window` imports** inside `src/sim/`:
1. `src/sim/constants/ShipSpecs.ts` — Sloop / Brigantine / Galleon specs (mass, sail multipliers, rudder turn rate, drag coefficients).
2. `src/sim/math/WindSystem.ts` — Global wind vector (`angleRad`, `speedKnots`) + `getPointOfSailFactor(headingRad, windAngleRad)` curve ("In Irons" `~0.22×` headwind, crisp `0.85–1.10×` beam reach, `1.25×` tailwind).
3. `src/sim/entities/ShipPhysics.ts` — `ShipSimState` + `ShipInput` + `stepShipPhysics(state, input, wind, dt)`:
   - **Sail State (`W/S`):** Discrete `0% (Furled)` ↔ `50% (Battle)` ↔ `100% (Full)`.
   - **Anisotropic Keel Drag:** Project `(vx, vz)` onto ship's local `forward` and `right` unit vectors:
     - Low forward drag (`c_fwd`) → smooth coasting glide.
     - High lateral drag (`c_lat ≈ 8× c_fwd`) → hull carves through turns instead of sliding sideways like ice!
   - **Speed-Scaled Rudder + Angular Inertia:** Rudder torque scales with forward water flow (`clamp(|v_fwd| / 5.0, 0.15, 1.0)`), smoothly accelerating/damping `angularVel`.
   - **Anchor (`Space`):** Quick-drop spikes stern drag + boosts yaw pivot for a `180°` broadside clubhaul drift; raising takes `~2.5s`.

### 7C.2 Lesson 3 Verification Checkpoints (Before Lesson 4!)
1. **Pure Unit Tests (`vitest`):** `WindSystem` and `ShipPhysics` pass deterministic headless tests (`In Irons` slows, beam/tailwind accelerates, lateral velocity decays much faster than forward velocity).
2. **No Ice Skating:** Turning hard (`A/D`) at full sail visibly carves an arc and heels the ship outward/inward instead of sliding sideways endlessly.
3. **Clubhaul Anchor Turn:** Dropping anchor (`Space`) at speed whips the stern around into a tight `180°` broadside turn.
4. **`F3` Force Arrows:** `ArrowHelper` gizmos clearly show **Heading (white)**, **Velocity (green)**, **Wind (yellow)**, and **Lateral Keel Drag (red)** live in 3D!

---

## 7D. LESSON 4 — Dynamic Camera Modes & Spline Cutscene Director

> **Goal:** Replace temporary `OrbitControls` with a dedicated **`CameraDirector`** (`src/engine/CameraDirector.ts`) that seamlessly blends **Behind-Stern (`18m`) ↔ Tactical 3/4 Overview (`95m`)**, supports **Right-Drag Free Orbit**, **`C` On-Deck Helm view**, and plays **Spline-driven Cutscenes (`CatmullRomCurve3`)** with slow-motion `timeScale` & letterbox bars!

### 7D.1 Core Camera Architecture
1. **3 Camera Modes:**
   - `FOLLOW_SAIL`: Mouse Wheel smoothly zooms `zoomDist` (`18m → 95m`). Closer = low behind-stern *Sea of Thieves* camera; farther = higher *Sid Meier's Pirates!* 3/4 tactical angle (pitch angle ramps smoothly with distance!). Right-Click + Drag orbits around the ship (`orbitYawOffset`, `orbitPitchOffset`).
   - `DECK_HELM` (`C` toggle): Snaps smoothly onto the quarterdeck behind the wheel looking over the bow & masts, pitching/rolling slightly with the ship!
   - `CUTSCENE` (`P` replay): Follows two `THREE.CatmullRomCurve3` splines (`positionCurve` & `lookAtCurve`) with `easeInOutCubic` progress, optional `Engine.timeScale`, and restores `FOLLOW_SAIL` when finished.
2. **Frame-Rate-Independent Exponential Damping:**
   Never do `pos.lerp(target, 0.1)` (that runs 2.4× faster at 144Hz than 60Hz!). Always use:
   ```ts
   const t = 1 - Math.exp(-dampingSpeed * dt);
   currentPos.lerp(desiredPos, t);
   ```
3. **Never Clip Underwater:**
   In `FOLLOW_SAIL` and `CUTSCENE`, clamp `camera.position.y >= getWaveHeightAt(camX, camZ, simTime) + 1.5`.

### 7D.2 Lesson 4 Verification Checkpoints (Before Lesson 5!)
1. **Seamless Scroll Zoom:** Mouse wheel smoothly transitions from behind-the-stern (`~18m`) up to tactical 3/4 (`~95m`) without jitter or clipping underwater.
2. **Right-Drag Orbit:** Holding Right Mouse Button & dragging orbits freely around the moving ship while sailing (`W/A/S/D`), without hijacking ship steering.
3. **On-Deck Helm (`C`):** Pressing `C` toggles smoothly between `FOLLOW_SAIL` and `DECK_HELM` on the quarterdeck.
4. **Harbor Flyover Cutscene (`P`):** Pressing `P` plays a smooth `CatmullRomCurve3` flyover around the ship (with subtle `timeScale` + CSS letterbox bars) and returns cleanly to gameplay control!

---

## 7E. LESSON 5 — Seeded Archipelago, Water Depth, Shallow Reefs & Ports

> **Goal:** Build a deterministic **`4000m × 4000m` Caribbean Archipelago** (`src/sim/world/ArchipelagoGen.ts`) with a single `getSeabedHeightAt(x, z)` function shared between 3D island terrain (`ArchipelagoView.ts`), `InstancedMesh` palm trees/rocks, **turquoise shallow-water Ocean tinting**, **Port docking zones**, and **ship-draft reef grounding** (`Sloop` slips over reefs that trap a `Galleon`!).

### 7E.1 Single Source of Truth: `getSeabedHeightAt(x, z)`
- `y > 0m`: Island beaches, cliffs & peaks.
- `-5m < y <= 0m`: Turquoise shoals & reefs (`waterDepth = -y`).
- `y <= -8m`: Deep open sea.
- **Keep `(0, 0)` safe open water** and place a **Starter Port** just nearby so the player can sail straight into a port ring!

### 7E.2 Performance Discipline (`InstancedMesh` + Baked Depth Map)
- **Islands:** Generate geometry only around island footprints (or chunked terrain), with vertex colors (`sand → grass → rock`) so no heavy terrain textures are needed.
- **Props (`InstancedMesh`):** Render 400+ palm trees and coastal rocks in **2 draw calls total**.
- **Ocean Depth Tint:** Bake `getSeabedHeightAt` once at startup into a lightweight `256×256` `DataTexture` passed to `OceanMesh`, giving gorgeous Caribbean turquoise reefs & shoreline foam at zero per-frame CPU cost!

### 7E.3 Lesson 5 Verification Checkpoints (Before Lesson 6!)
1. **Pure Sim Determinism:** Same `seed` in `ArchipelagoGen.ts` always produces identical island coordinates, ports, and `getDepthAt(x, z)`.
2. **Turquoise Reefs & Shorelines:** Islands slope gently into glowing turquoise shallows with crisp shoreline foam where land meets water.
3. **Draft Grounding Physics:** Sailing a **Galleon (`6.2m` draft)** into shallow sandbars slows/scrapes the ship, while a **Sloop (`2.0m` draft)** glides right across!
4. **1-Draw-Call Foliage:** `renderer.info.render.calls` stays low (~10–20 draw calls) even with hundreds of palms and rocks.

---

## 7F. LESSON 6 — 24-Minute Day/Night Cycle, Sky Shader & Storm Squalls

> **Goal:** Build `src/world/SkyWeatherSystem.ts` to drive a dynamic **24-minute Day/Night cycle** (`THREE.Sky` atmospheric scattering + moving Sun/Moon light), **player-centered texel-snapped shadows**, automatic dusk **Ship Lanterns**, `THREE.FogExp2` haze, and **Weather States** (`Calm` → `TradeWind` → `FogBank` → `StormSquall` with rain streaks & lightning flashes)!

### 7F.1 Key Atmosphere & Performance Rules
1. **Normalized `timeOfDay` (`0.0 → 1.0` over `1440s` = 24 real minutes):**
   - `0.00` = Midnight, `0.25` = Dawn, `0.50` = Noon, `0.75` = Sunset.
   - Expose `timeOfDay` + `daySpeedMultiplier` in `lil-gui` so you can scrub Dawn → Noon → Sunset → Midnight live!
2. **Player-Centered, Texel-Snapped Shadow Frustum:**
   - A `1024×1024` shadow map stretched across `4000m` looks blocky/invisible. Keep a crisp `±90m` shadow box following `(shipX, shipZ)` **snapped to shadow-texel increments** (`180 / 1024`) so tree/mast shadows never shimmer as the ship sails!
3. **Syncing Ocean & Sky Colors:**
   - Feed live `sunDir`, `skyColor`, `horizonColor`, and `deepWaterColor` from `SkyWeatherSystem` straight into `OceanMesh` uniforms + `scene.fog` every frame so ocean horizon seamlessly matches Dawn peach, Noon azure, Sunset crimson, and Stormy slate!
4. **Storm Squall (`Rain` + `Lightning` + `Wind Surge`):**
   - Render rain streaks in **1 draw call** via `THREE.LineSegments` (or `Points`) centered around the camera.
   - Trigger brief random lightning bursts (`intensity` spike on an ambient/flash light) that light up the dark sea!

### 7F.2 Lesson 6 Verification Checkpoints (Before Lesson 7!)
1. **Day/Night Scrubbing:** Dragging `timeOfDay` (`0 → 1`) transitions smoothly through Dawn, Noon, Golden Sunset, and Indigo Moonlight.
2. **Moving Shadows:** Sailing past islands still casts crisp shadows from trees, rocks, and ship masts (`sunLight` + `sunLight.target` follow the ship).
3. **Dusk Lanterns:** Ship `bowLantern` (`PointLight` + emissive intensity) automatically fades ON at dusk/night and OFF at noon.
4. **Storm Squall:** Switching weather to `StormSquall` thickens `FogExp2`, boosts wind & wave scale, drops rain streaks around the camera, and flashes lightning!

---

## 7G. LESSON 7 — 3D Broadside Ballistics, Object Pooling & Hull/Sail Damage

> **Goal:** Build real-time **3D Naval Combat** with zero-GC **Object Pooling + `InstancedMesh`** cannonballs/splashes/smoke (`src/world/BallisticsPool.ts`), pure-TS ballistics & damage (`src/sim/combat/CombatSystem.ts`), `Q`/`E` Port/Starboard & Left-Click Smart Broadside aiming, `1`/`2`/`3` ammo switching (**Roundshot / Chain-shot / Grapeshot**), `R` emergency repairs, recoil impulses, and ship-to-ship **Ramming**!

### 7G.1 Core Combat Systems
1. **Pure Simulation (`src/sim/constants/AmmoSpecs.ts` & `src/sim/combat/CombatSystem.ts`):**
   - `Roundshot` (`1`): High hull damage + triggers flooding leak (`floodWaterMass` rises until patched with `R`!).
   - `Chain-shot` (`2`): Tears enemy sails (`sailHp`), crippling speed without sinking cargo!
   - `Grapeshot` (`3`): Slows crew reload (`reloadPenaltyTimer`) to win broadside trades.
   - **60% Ship Velocity Inheritance:** Cannonballs inherit `0.6 × (ship.vx, ship.vz)` so moving ships lead their shots naturally!
   - **Hull Roll Firing Angle:** Firing Port (`Q`) or Starboard (`E`) launches cannonballs along the ship's **tilted broadside normal** (so wave crests lob farther and troughs fire short!).
2. **Object Pooling & `InstancedMesh` (`src/world/BallisticsPool.ts`):**
   - Pre-allocate fixed arrays (`MAX_PROJECTILES = 128`, `MAX_PARTICLES = 256`) at startup—**zero `new THREE.Mesh()` during combat**!
   - Render all active cannonballs in **1 `InstancedMesh` draw call** and all water splashes / muzzle smoke puffs in **1–2 `InstancedMesh` draw calls**.
3. **3D Broadside Aiming Reticle / Dotted Arc (`Q` / `E` / `Left-Click`):**
   - Project where Port/Starboard cannons will splash on `y = 0` based on current ship velocity and hull roll so aiming on swells feels tactile and readable.

### 7G.2 Lesson 7 Verification Checkpoints (Before Lesson 8!)
1. **Zero-Allocation Combat:** Firing rapid 6-cannon broadsides spawns zero new Three.js meshes (`renderer.info.memory.geometries` stays flat).
2. **Velocity & Roll Physics:** Firing while turning/rolling visibly tilts the volley arc and applies a crisp **broadside recoil roll** to your ship.
3. **Three Ammo Types (`1/2/3`) + Target Practice:** Hitting a floating test target hull/fort deals Roundshot hull leaks, Chain-shot sail damage, or Grapeshot reload slow.
4. **Emergency Repair (`R`) & Sinking:** Taking flood damage visibly sinks the waterline deeper (`draftOffset` grows) until patched with `R`, or capsizes/sinks at `0` Hull HP!

---

## 7H. LESSON 8 — 3D Spatial Audio, Adaptive Music & AAA Game Feel

> **Goal:** Build `src/engine/AudioSystem.ts` using `THREE.AudioListener` + WebAudio gain buses (`Master / Ocean / SFX / Music`), procedural WebAudio synthesis + optional `.ogg/.mp3` buffer overrides, distance-delayed & low-pass cannon/thunder booms, wind-driven ocean/creak layering, plus **Camera Trauma Shake** and **Micro Hit-Stop** for tactile AAA naval combat!

### 7H.1 Audio Architecture & Game Feel
1. **Browser Autoplay Unlock:**
   - Browsers block WebAudio until the first pointer/key gesture. Call `audio.unlock()` on first `pointerdown`/`keydown`.
2. **4-Bus Gain Routing (`Master → Ocean / SFX / Music`):**
   - Expose bus volume sliders in `lil-gui` (`master`, `ocean`, `sfx`, `music`, `muted`) so sound mixes cleanly.
3. **Zero-Asset Procedural WebAudio + Optional `.ogg` Overrides:**
   - Synthesize cannon blasts (low punch + filtered noise crack, pitch-varied `0.92–1.08`), water splashes, wood splinter hits, hull creaks, anchor chain rattle, ocean surf, and wind howling directly via WebAudio nodes—so audio works immediately with zero external downloads, while letting real `.ogg/.mp3` clips plug in later!
4. **Speed-of-Sound Delay & Low-Pass Distance Filtering:**
   - Cannon & lightning thunder schedule delayed playback `delay = dist / 343` with a `BiquadFilterNode` (`lowpass`) whose cutoff drops from `4500 Hz` up close down to `~350 Hz` across kilometers!
5. **Camera Trauma Shake & Micro Hit-Stop:**
   - Add `cameraDirector.addTrauma(0..1)` (squared `shake = trauma²` so tiny hits feel crisp and ramming shakes hard!) and `engine.triggerHitStop(durationSec, scale)` for visceral broadside/ramming impact!

### 7H.2 Lesson 8 Verification Checkpoints (Before Lesson 9!)
1. **Audio Unlocks Cleanly:** Clicking or pressing a key starts continuous ocean surf & wind that crossfades louder during `StormSquall` / high speed.
2. **Spatial & Varied Broadsides:** Firing `Q`/`E` plays layered multi-cannon booms with pitch variation (`0.92–1.08`), muffled splashes at distance, and wood splinter impacts on hit.
3. **Hull Creaks & Thunder Delay:** Heavy wave roll triggers wood creaks, and storm lightning triggers delayed deep thunder (`dist / 343`).
4. **Trauma Shake & Hit-Stop:** Firing broadsides, taking hits, and bow ramming visibly kick the camera and trigger a crisp micro hit-stop!

---

## 7I. LESSON 9 — Living Archipelago: AI Ships (FSM), Convoys & Loot Extraction

> **Goal:** Turn the archipelago into a living sandbox with **AI Pirate/Navy/Merchant Captains** (`src/sim/ai/AIShipController.ts`), **Floating Gold Chests** (`CargoLootSystem.ts`) that stack visibly on your deck and add real mass, and **Friendly Port Extraction** (`F` to bank Gold & restock Timber)!

### 7I.1 Core Gameplay Systems
1. **Pure-TS Finite State Machine (`AIShipController.ts`):**
   - **AI Roles:** `merchant` (flees & drops rich Gold Chests when sunk), `escort` (Navy Brigantine defending convoys), `hunter` (aggressive Sloop/Galleon).
   - **States:** `PATROL` → `INTERCEPT` → `BROADSIDE_ORBIT` → `TACK_INTO_WIND` → `FLEE_AND_REPAIR`.
   - **Zero Cheating:** AI captains pass `{ steer }` and `sailLevel` into the **exact same `stepShipPhysics` + `fireBroadside` + `WindSystem`** as the player!
   - **Smart Reef Avoidance:** Probe `world.getWaterDepthAt(lookAheadX, lookAheadZ)` along left/center/right rays to steer smoothly around islands & shallow reefs!
   - **Broadside Crossing-the-T:** Aim to keep enemies `60°–110°` off the bow (broadside angle) and fire `Port` or `Starboard` automatically when lined up within cannon range!
2. **Physical Plunder & Weight (`LootSystem.ts`):**
   - Sinking an enemy ship spawns `2–5` floating **Gold Chests** with 1-point `WaveSystem` buoyancy!
   - Pressing **`F`** near floating chests hauls them onto your ship's **visible deck stack** (each chest adds **`+350 kg`** mass to `stepShipPhysics`, slowing heavy haulers!).
3. **Port Extraction (`F` inside Friendly Port Ring):**
   - Sailing into a glowing Port ring (`Port Haven`, etc.) and pressing **`F`** banks carried chests into permanent **Banked Gold**, repairs Hull/Sails, and refills Timber!

### 7I.2 Lesson 9 Verification Checkpoints (Before Lesson 10!)
1. **Living Sea:** At least 3 AI ships (`Merchant`, `Navy Escort`, `Pirate Raider`) patrol islands, avoid reefs/beaches, and engage in broadside duels using real wind physics.
2. **Risk-Reward Plunder:** Sinking an AI ship drops bobbing Gold Chests; pressing `F` stacks physical chests on your deck and increases ship mass.
3. **Extraction Loop:** Sailing into a Port ring and pressing `F` banks Gold, clears deck chests, and repairs your ship!

---

## 7J. LESSON 10 — React + Tailwind + Zustand UI, Live 3D Drydock & Save System

> **Goal:** Bridge the 60fps Three.js engine cleanly into a **React + Tailwind CSS + Zustand** UI overlay using a typed **`EventBus`** (`src/engine/EventBus.ts`) throttled at `~15Hz` so React never chokes WebGL! Build a **Naval HUD** (Wind Compass, Sail/Anchor/Ammo/HP bars, Tactical Sea Chart Minimap), **Port Drydock Shop** (buy ship upgrades & switch Sloop/Brigantine/Galleon), and **`localStorage` Save Persistence**!

### 7J.1 Architecture Rule: Zero React Re-Renders Inside the 60Hz Loop
1. **Typed `EventBus` (`src/engine/EventBus.ts`):**
   - Engine emits `hud:snapshot` at **15Hz (`~66ms`)** and UI commands (`ui:selectShip`, `ui:buyUpgrade`, `ui:toggleDrydock`) flow back to the engine cleanly.
2. **Zustand Store (`src/store/useGameStore.ts`):**
   - Holds UI-only state (HUD snapshot, Drydock open/closed, saved Banked Gold, owned upgrades, active ship class) + persists `bankedGold`, `ownedUpgrades`, and `shipClass` to `localStorage`.
3. **Live 3D Drydock Orbit:**
   - Opening the Drydock (`F` inside a Port or Drydock button) pauses/anchors the ship, orbits the camera around your ship in 3D, and lets you upgrade **Hull Plating / Sail Rigging / Cannon Battery** or switch **Sloop ↔ Brigantine ↔ Galleon**!

### 7J.2 Lesson 10 Verification Checkpoints (Before Lesson 11!)
1. **Zero 60Hz React Churn:** HUD updates smoothly at `~15Hz` (`stats.js` FPS stays locked!).
2. **Wind Compass & Tactical Minimap:** Live SVG/Canvas Compass rotates with ship yaw + wind angle; Minimap plots islands, Ports, AI ships, and floating chests!
3. **Live 3D Drydock & Save Persistence:** Buying an upgrade or switching ship class in Port deducts `bankedGold`, applies stats immediately, and persists across page refresh (`localStorage`).

---

## 8. Future Ideas & Post-1.0 Roadmap (Backlog — Do Not Build During Lessons 1–12!)

> **Rule:** Keep Lessons 1–12 focused so we actually *ship* a complete, polished playable game! Drop big expansion ideas here to build after Lesson 12 (or as optional bonus modules).

### Gameplay & Combat Expansions
- **Deck-to-Deck Boarding Combat:** Grapple crippled ships alongside you, swing across ropes, and fight AI/player crews on deck (sword/pistol or tactical crew clash).
- **Coastal Fort Sieges & Town Captures:** Knock out fort cannon towers from range, then sail into port to flip faction ownership on the Archipelago map.
- **Faction Diplomacy & Letters of Marque:** *Sid Meier's Pirates!* style reputation with **England, Spain, France, and Pirate Brotherhood**—privateer permits, naval ranks, and shifting port hostility.
- **Treasure Maps & Island Landing:** Rowboat/dinghy landing on procedural islands with landmark riddles (`"20 paces North of the Skull Rock"`) and shovel digging.
- **Sea Monsters & World Bosses:**
  - **The Kraken:** Tentacles erupting around slowed ships in deep dark water, wrapping masts until blasted off with cannons.
  - **Ghost Galleon (*The Black Tide*):** Spawns only during Midnight Storm Squalls with eerie green lanterns and cursed broadsides.

### Visual, Audio & Polish Upgrades
- **Dynamic Sail Damage & Burning Physics:** Real-time holes tearing in sail cloth shaders, snapping masts falling overboard, and spreading deck fires extinguished by rain or buckets.
- **Custom Flag, Sail Emblem & Hull Paint Designer:** Player-uploaded or layered SVG/Canvas emblems baked onto 3D ship sails.
- **3D Sea Shanties & Crew Voice Callouts:** Crew shouting *"Enemy ship on the Port bow!"*, *"Brace for impact!"*, and synchronized shanties when sailing in peaceful trade winds.
- **WebGPU Renderer Upgrade:** Porting Three.js `WebGLRenderer` → `WebGPURenderer` + TSL (Three Shading Language) ocean compute/shaders once browser support & ecosystem mature.

### Controls & Platform Extensions
- **Gamepad / Controller Support** (left stick rudder, triggers broadsides, D-pad sail trim).
- **Proximity Voice Chat (WebRTC)** for multiplayer fleet coordination & trash-talk when ships pull within broadside range.
- **Replay & Photo Mode:** Record `SNAPSHOT` stream to replay epic naval battles from any cinematic camera angle.

---

## 9. Latest Docs, Tools & Deep-Dive Physics/Engine Resources

> Use these canonical references when building or studying complex systems in **Black Tide**.

### 9.1 Core Framework & Tool Documentation
- **Three.js Official Docs & API Reference:** https://threejs.org/docs/ *(Check `WebGLRenderer`, `ShaderMaterial`, `GLTFLoader`, `InstancedMesh`, `Sky`, `AudioListener`, `PositionalAudio`, `CatmullRomCurve3`)*
- **Three.js Official Manual (Architecture & Shaders):** https://threejs.org/manual/ *(Best step-by-step explanations for scene graph, disposal, custom shaders, shadows, and post-processing)*
- **Vite (Build Tool):** https://vite.dev/
- **TypeScript Docs:** https://www.typescriptlang.org/docs/
- **Vitest (Simulation Unit Testing):** https://vitest.dev/
- **React + Tailwind CSS + Zustand (Lesson 10 UI):** https://react.dev/ | https://tailwindcss.com/docs | https://zustand.docs.pmnd.rs/
- **Multiplayer & Backend (Lessons 11–12):** **Zod** (https://zod.dev/) | **Drizzle ORM** (https://orm.drizzle.team/)
- **Blender Docs (3D Model Origin/Axis Fixes):** https://docs.blender.org/

### 9.2 Free 3D, Texture & Audio/SFX Asset Sources (CC0 / Indie-Friendly)
- **3D Models & Character Animations (`.glb` / `.fbx`→`.glb`):**
  - **Kenney 3D Pirate Kit (CC0 ships, cannons, forts, chests):** https://kenney.nl/assets/pirate-kit
  - **Quaternius (CC0 modular low-poly ships, nature & props):** https://quaternius.com/
  - **Poly Pizza (Free low-poly `.glb` models ready for `GLTFLoader`):** https://poly.pizza/
  - **KayKit (`itch.io` — stylized low-poly props & animated characters, CC0):** https://kaylousberg.com/
  - **Sketchfab (Filter: Downloadable + CC0/CC-BY + glTF/GLB):** https://sketchfab.com/ *(Keep ships under `~20k–40k` triangles for smooth 60fps browser play)*
  - **Mixamo (Free rigged character animations):** https://www.mixamo.com/ *(Exports `.fbx` — import into Blender, combine/orient, and export `.glb` for Three.js)*
- **PBR Textures, Water Foam & Sky HDRIs:**
  - **Poly Haven (100% CC0 wood, cloth, rock textures & Sunset/Storm/Night HDRIs):** https://polyhaven.com/
  - **ambientCG (100% CC0 seamless PBR `Color/Normal/Roughness` maps):** https://ambientcg.com/
- **Audio, SFX & Adaptive Music Sources (Lesson 8):**
  - **Freesound (Filter by CC0 — ocean waves, wind, wood creaks, thunder, cannons):** https://freesound.org/
  - **Sonniss GDC Game Audio Bundles (AAA royalty-free SFX libraries):** https://gdc.sonniss.com/ *(Archive: https://sonniss.com/gameaudiogdc)*
  - **Kenney Audio Packs (CC0 UI clicks, gold/coin clinks, impacts):** https://kenney.nl/
  - **Pixabay Sound Effects & Music (Royalty-free SFX + ambient/pirate music):** https://pixabay.com/sound-effects/
  - **OpenGameArt (CC0 / CC-BY game SFX & background loops):** https://opengameart.org/
  - **Audacity (Free audio editor to trim, loop & normalize `.ogg`/`.mp3` clips):** https://www.audacityteam.org/
  - **MDN Web Audio API Guide (Spatial Audio & Gain Buses):** https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API

### 9.3 Deep-Dive Engine, Shader, Physics & Netcode References
1. **Fixed-Timestep Game Loop (`Lesson 1 & 3`):**
   - *Fix Your Timestep!* by Glenn Fiedler — https://gafferongames.com/post/fix_your_timestep/ *(The industry-standard accumulator loop + `frameTime` cap + render interpolation)*
2. **Gerstner Ocean Waves & Shaders (`Lesson 2`):**
   - *GPU Gems, Ch. 1: Effective Water Simulation from Physical Models* (NVIDIA) — explains Gerstner wave trochoid math, analytical normals/tangents, and vertex + normal-map layering
   - *Catlike Coding — Waves (Gerstner Shader & Steepness Math)* — https://catlikecoding.com/unity/tutorials/flow/waves/ *(Super clear math breakdown that maps 1:1 to GLSL & TypeScript)*
   - *The Book of Shaders* — https://thebookofshaders.com/ *(Best interactive intro to GLSL fragment shaders, `sin`/`cos`, Fresnel, and procedural noise)*
3. **Boat Buoyancy, Keel Drag & Hydrodynamics (`Lesson 2 & 3`):**
   - *Water Interaction Model for Boats in Video Games* (Jacques Kerner, Avalanche Studios):
     - Part 1 (Buoyancy): https://www.gamedeveloper.com/programming/water-interaction-model-for-boats-in-video-games
     - Part 2 (Hydrodynamic Drag & Planing): https://www.gamedeveloper.com/programming/water-interaction-model-for-boats-in-video-games-part-2
4. **Procedural Islands & Map Topology (`Lesson 5`):**
   - *Red Blob Games (Amit Patel)* — https://www.redblobgames.com/ *(Polygonal/noise island shaping, coastlines, elevation & biome math)*
5. **Game Architecture Patterns (`Lesson 4, 7, 9`):**
   - *Game Programming Patterns* by Robert Nystrom (Free online book) — https://gameprogrammingpatterns.com/ *(Essential chapters: **Game Loop**, **Update Method**, **State / FSM**, **Component**, **Object Pool**)*
6. **Authoritative Multiplayer Netcode (`Lesson 11 & 12`):**
   - *Fast-Paced Multiplayer* by Gabriel Gambetta — https://www.gabrielgambetta.com/client-server-game-architecture.html *(Client-side prediction, server reconciliation, entity interpolation, and lag compensation)*

---

## 10. Post-1.0 Module: Death & Respawn System (`Step-by-Step Plan`)

> **Goal:** Upgrade multiplayer ship destruction from a permanent underwater soft-lock into a full **server-authoritative Death, Wreckage/Loot, Death Cam, Safe Port Respawn & Spawn-Protection lifecycle**—without rewriting existing physics or combat modules.

### 10.1 Step 1 — Architecture Investigation Findings (Verified Baseline)
- **Already Exists:**
  - `ShipCombatState` (`hullHp`, `sailHp`, `floodWaterKg`, `sunk`, `sinkProgress`) and `stepShipCombatState` (`0 → 1` over `4s`) in `packages/shared/src/combat/CombatSystem.ts`.
  - Visual sink tilt & submerge (`ShipView.setDamageVisuals`), singleplayer 5s respawn (`main.ts`), AI 14s respawn (`main.ts`), 5 Friendly Ports in `ArchipelagoGen.ts` (`id <= 4`), and `LootSystem.ts` (`spawnLootFromShip`, `dropPlayerCargoOnSink`, `stepFloatingChests`, `tryHarpoonChests`).
  - Server `GameRoom.ts` tracks `lastHitById` (on cannon `onHullHit`) and `sinkRewarded` to award Gold + Infamy once per sink.
- **Missing / Partial in Multiplayer:**
  - No server-side `LifeState` FSM (`ALIVE` → `SINKING` → `RESPAWNING` → `PROTECTED`) or respawn timer in `GameRoom.ts`.
  - No `sunk` lock on `stepSailLevel` / `toggleAnchor` / client-predicted `stepShipPhysics`.
  - No ramming kill attribution in `resolveShipRamming`, no multiplayer loot spawning/harpoon sync (`snap.chests` unused on client), no safe-port selection, no spawn shield, and no Death/Spectate UI or Camera mode.

### 10.2 Target Death & Respawn Step Plan
- [ ] **Step 1 — Architecture Investigation & Learning** *(Investigation complete — no source files modified)*
- [ ] **Step 2 — Shared Death/Lifecycle State & Protocol Fields (`packages/shared`)**
  - Add `ShipLifeState` (`'alive' | 'sinking' | 'dead'`), `respawnSec`, `spawnProtectionSec`, and `sunkBy` to `NetShipState`, plus optional `harpoon` input & `ramming` killer attribution.
- [ ] **Step 3 — Server-Authoritative Death, Loot Drop, Safe Port Picker & Respawn (`packages/server`)**
  - Implement finite-state lifecycle inside `GameRoom.ts`: freeze inputs while `sinking`/`dead`, drop wreck flotsam (`spawnLootFromShip`), award single-execution sink rewards, pick Friendly Port furthest from live enemies, reset ship/combat/buoyancy cleanly, and apply 5s spawn protection.
- [ ] **Step 4 — Client Death Camera, Wreck/Loot Sync & Respawn HUD (`packages/client`)**
  - Sync `snap.chests` into `LootView`, add Death Orbit / Spectate camera mode in `CameraDirector`, add Respawn Countdown + Killer Banner + optional Shipyard/Ship-Switch before redeploy in `GameHud.tsx`, and handle respawn position snap cleanly without camera lerp-whip or prediction rubber-banding.
