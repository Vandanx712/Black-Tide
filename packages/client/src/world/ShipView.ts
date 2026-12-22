import * as THREE from "three";
import { assetManager } from "../engine/AssetManager";
import type { ShipClassId } from "@black-tide/shared";
import {
  ShipSpraySystem,
  createCompassRingMaterial,
  createShieldDomeMaterial,
  createWakeMaterial,
} from "./ShipVfx";

const MODEL_PATHS: Partial<Record<ShipClassId, string>> = {
  sloop: "/assets/models/shp_sloop.glb",
};

interface SailPivotEntry {
  group: THREE.Group;
  mode: "vertical" | "stay";
}

export class ShipView {
  public readonly root = new THREE.Group();
  public readonly axesHelper = new THREE.AxesHelper(12);

  public readonly sailRig = new THREE.Group();
  public readonly rudderPivot = new THREE.Group();
  public readonly bowLantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.65, 0.45),
    new THREE.MeshStandardMaterial({
      color: 0xffcc66,
      emissive: 0xffaa33,
      emissiveIntensity: 2,
    })
  );
  public readonly lanternLight = new THREE.PointLight(0xffaa33, 0, 26);

  private readonly modelContainer = new THREE.Group();
  private readonly fallbackSailMat = new THREE.MeshStandardMaterial({
    color: 0xf3ead8,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  private readonly fallbackLanternMat = this.bowLantern.material as THREE.MeshStandardMaterial;

  private readonly hullMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly sailMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly lanternMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly sailPivots: SailPivotEntry[] = [];
  private readonly deckChests: THREE.Mesh[] = [];

  private readonly baseSailColor = new THREE.Color(0xf3ead8);
  private readonly damagedSailColor = new THREE.Color(0x6b5b4b);

  private shipClass: ShipClassId;
  private isGlbActive = false;
  private glbLoadVersion = 0;
  private disposed = false;

  private sailDeploy = 1.0;
  private lastSailRatio = 1.0;
  private lastNightFactor = 0;
  private wireframeEnabled = false;
  private carriedChestsCount = 0;

  // Stabilized horizontal group (cancels hull pitch/roll so wake & compass ring stay flat on sea)
  private readonly waterLevelGroup = new THREE.Group();

  // Shield v2: gilded Fresnel dome + wave-level rotating brass compass ring
  private readonly shieldDomeGroup = new THREE.Group();
  private readonly shieldDomeMat = createShieldDomeMaterial();
  private readonly shieldRingGroup = new THREE.Group();
  private readonly shieldRingMat = createCompassRingMaterial();
  private readonly shieldRingMesh: THREE.Mesh;
  private readonly shieldDomeMesh: THREE.Mesh;
  private shieldPulseTime = 0;
  private shieldAge = 0;
  private wasShieldActive = false;

  // Sailing v2: scrolling Kelvin V-wake + instanced bow spray + dynamic sail trim/billow
  private readonly wakeMat = createWakeMaterial();
  private readonly wakeMesh: THREE.Mesh;
  private readonly spraySystem = new ShipSpraySystem();
  private wakeScrollTime = 0;
  private sailTrimAngle = 0;
  private sailFlutterTime = 0;
  private sailBillow = 1.0;

  constructor(shipClass: ShipClassId = "sloop") {
    this.root.name = "ShipRoot";
    this.shipClass = shipClass;

    this.root.add(this.modelContainer);
    this.buildDeckChests();
    this.root.add(this.axesHelper);

    this.waterLevelGroup.rotation.order = "ZXY";
    this.root.add(this.waterLevelGroup);

    // Shield v2 — Dome (follows ship)
    const domeGeo = new THREE.SphereGeometry(9.6, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.shieldDomeMesh = new THREE.Mesh(domeGeo, this.shieldDomeMat);
    this.shieldDomeMesh.scale.set(0.64, 0.72, 1.18);
    this.shieldDomeMesh.position.y = 0.05;
    this.shieldDomeGroup.add(this.shieldDomeMesh);
    this.shieldDomeGroup.visible = false;
    this.root.add(this.shieldDomeGroup);

    // Shield v2 — Etched Compass Seal Ring (stays flat on waterline!)
    const ringGeo = new THREE.PlaneGeometry(24, 24);
    this.shieldRingMesh = new THREE.Mesh(ringGeo, this.shieldRingMat);
    this.shieldRingMesh.rotation.x = -Math.PI / 2;
    this.shieldRingMesh.position.y = 0.24;
    this.shieldRingGroup.add(this.shieldRingMesh);
    this.shieldRingGroup.visible = false;
    this.waterLevelGroup.add(this.shieldRingGroup);

    // Sailing v2 — Kelvin V-Wake Ribbon (+X right, +Z astern -> rotation.x = +PI/2 maps v=0 to bow -Z)
    const wakeGeo = new THREE.PlaneGeometry(20, 42);
    this.wakeMesh = new THREE.Mesh(wakeGeo, this.wakeMat);
    this.wakeMesh.rotation.x = Math.PI / 2;
    this.wakeMesh.position.set(0, 0.16, 12.5);
    this.wakeMesh.visible = false;
    this.waterLevelGroup.add(this.wakeMesh);

    // Sailing v2 — Bow Spray Particle Pool
    this.waterLevelGroup.add(this.spraySystem.mesh);

    this.applyClassModel(shipClass);
  }

  public setShipClass(nextClass: ShipClassId): void {
    if (this.shipClass === nextClass && this.modelContainer.children.length > 0) return;
    this.shipClass = nextClass;
    this.applyClassModel(nextClass);
  }

  private applyClassModel(shipClass: ShipClassId): void {
    const version = ++this.glbLoadVersion;
    const modelUrl = MODEL_PATHS[shipClass];

    if (modelUrl) {
      const cached = assetManager.instantiateCachedSync(modelUrl);
      if (cached) {
        this.mountGlbModel(cached);
        return;
      }

      // Render procedural fallback immediately while GLB streams in, then swap seamlessly
      this.mountProceduralFallback();
      assetManager
        .instantiateModel(modelUrl)
        .then((scene) => {
          if (this.disposed || this.glbLoadVersion !== version) {
            disposeSceneMaterials(scene);
            return;
          }
          this.mountGlbModel(scene);
        })
        .catch((err) => {
          console.warn(`[ShipView] Failed loading ${modelUrl}, keeping procedural fallback:`, err);
        });
      return;
    }

    this.mountProceduralFallback();
  }

  private clearActiveModel(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const disposeGeos = !this.isGlbActive;

    this.modelContainer.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (disposeGeos) {
          geometries.add(obj.geometry);
        }
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => materials.add(m));
        } else if (obj.material) {
          materials.add(obj.material);
        }
      }
    });

    this.modelContainer.clear();
    this.sailRig.clear();
    this.sailRig.scale.set(1, 1, 1);
    this.sailRig.position.set(0, 0, 0);
    this.rudderPivot.clear();
    this.rudderPivot.rotation.set(0, 0, 0);
    this.rudderPivot.position.set(0, 0, 0);
    this.bowLantern.clear();

    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => {
      if (m !== this.fallbackSailMat && m !== this.fallbackLanternMat) {
        m.dispose();
      }
    });

    this.hullMaterials.length = 0;
    this.sailMaterials.length = 0;
    this.lanternMaterials.length = 0;
    this.sailPivots.length = 0;
  }

  private mountGlbModel(modelRoot: THREE.Group): void {
    this.clearActiveModel();
    this.isGlbActive = true;

    const seenMaterials = new Set<THREE.Material>();
    modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof THREE.MeshStandardMaterial) || seenMaterials.has(m)) continue;
        seenMaterials.add(m);
        this.hullMaterials.push(m);
        m.wireframe = this.wireframeEnabled;

        if (m.name === "sail_canvas") {
          this.sailMaterials.push(m);
        } else if (m.name === "lantern_glow") {
          this.lanternMaterials.push(m);
        }
      }
    });

    // Pivot Rudder around sternpost hinge line (+Z = +5.55)
    const rudderGroup = modelRoot.getObjectByName("Rudder");
    if (rudderGroup) {
      this.rudderPivot.position.set(0, 0, 5.55);
      rudderGroup.position.set(0, 0, -5.55);
      this.rudderPivot.add(rudderGroup);
      modelRoot.add(this.rudderPivot);
    }

    // Wrap canvas sails in furl pivots around their real spars/tacks while keeping masts/spars fixed
    const sailRoot = modelRoot.getObjectByName("SailRig");
    if (sailRoot) {
      this.attachSailPivot(sailRoot, "mainsail", new THREE.Vector3(0, 4.30, 0), "vertical");
      this.attachSailPivot(sailRoot, "topsail", new THREE.Vector3(0, 13.50, -1.10), "vertical");
      this.attachSailPivot(sailRoot, "fore_staysail", new THREE.Vector3(0, 2.35, -6.25), "stay");
      this.attachSailPivot(sailRoot, "jib_sail", new THREE.Vector3(0, 3.55, -10.45), "stay");
    }

    // Mount stern lantern PointLight right on the brass stern lantern
    this.lanternLight.position.set(0, 2.85, 5.82);
    modelRoot.add(this.lanternLight);

    this.modelContainer.add(modelRoot);
    this.layoutDeckChestsForGlb();
    this.syncVisualStates();
  }

  private attachSailPivot(
    sailRoot: THREE.Object3D,
    meshName: string,
    pivotPos: THREE.Vector3,
    mode: "vertical" | "stay"
  ): void {
    const sailObj = sailRoot.getObjectByName(meshName);
    if (!sailObj) return;

    const pivot = new THREE.Group();
    pivot.name = `${meshName}_pivot`;
    pivot.position.copy(pivotPos);
    sailObj.position.sub(pivotPos);
    pivot.add(sailObj);
    sailRoot.add(pivot);

    this.sailPivots.push({ group: pivot, mode });
  }

  private mountProceduralFallback(): void {
    this.clearActiveModel();
    this.isGlbActive = false;

    const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.85 });
    const deckWood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2b303a, metalness: 0.6, roughness: 0.45 });

    this.hullMaterials.push(darkWood, deckWood, this.fallbackSailMat, iron);
    this.sailMaterials.push(this.fallbackSailMat);
    this.lanternMaterials.push(this.fallbackLanternMat);

    // 1. Main Hull (centered at y = 0.6 so bottom sits below waterline y = 0)
    const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.2, 11.5), darkWood);
    hull.position.set(0, 0.5, 0);
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.modelContainer.add(hull);

    // 2. Deck Surface
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 10.8), deckWood);
    deck.position.set(0, 1.62, 0);
    deck.receiveShadow = true;
    this.modelContainer.add(deck);

    // 3. Pointed Bow (-Z direction!) + Bowsprit
    const bowCone = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 4), darkWood);
    bowCone.rotation.y = Math.PI / 4;
    bowCone.rotation.x = -Math.PI / 2;
    bowCone.position.set(0, 0.5, -7.85);
    bowCone.castShadow = true;
    this.modelContainer.add(bowCone);

    const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 5.2, 8), darkWood);
    bowsprit.rotation.x = -Math.PI / 2.4;
    bowsprit.position.set(0, 2.1, -8.5);
    this.modelContainer.add(bowsprit);

    this.bowLantern.position.set(0, 2.6, -10.5);
    this.lanternLight.position.set(0, 0, 0);
    this.bowLantern.add(this.lanternLight);
    this.modelContainer.add(this.bowLantern);

    // 4. Quarterdeck (Stern +Z)
    const quarterdeck = new THREE.Mesh(new THREE.BoxGeometry(4.0, 1.1, 3.2), darkWood);
    quarterdeck.position.set(0, 2.15, 4.0);
    quarterdeck.castShadow = true;
    this.modelContainer.add(quarterdeck);

    // 5. Main Mast & Billowing Sail
    const mainMast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 11.5, 10), darkWood);
    mainMast.position.set(0, 5.75, 0);
    mainMast.castShadow = true;

    const mainSail = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 6.2, 8, 8), this.fallbackSailMat);
    mainSail.position.set(0, 6.0, -0.3);
    mainSail.castShadow = true;

    const secMast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 5.5, 8), darkWood);
    secMast.position.set(0, 13.0, 0);
    const secSail = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.2, 8, 8), this.fallbackSailMat);
    secSail.position.set(0, 13.0, -0.3);

    this.sailRig.position.set(0, 1.6, -0.5);
    this.sailRig.add(mainMast, mainSail, secMast, secSail);
    this.modelContainer.add(this.sailRig);

    this.rudderPivot.position.set(0, 0.3, 5.75);
    const rudderBlade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.4, 1.1), darkWood);
    rudderBlade.position.set(0, 0, 0.55); // offset +Z so hinge is at rudderPivot origin
    this.rudderPivot.add(rudderBlade);
    this.modelContainer.add(this.rudderPivot);

    const cannonGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.5, 8);
    const cannonZOffsets = [-2.2, 1.2];

    for (const zPos of cannonZOffsets) {
      const portCannon = new THREE.Mesh(cannonGeo, iron);
      portCannon.rotation.z = Math.PI / 2;
      portCannon.position.set(-2.1, 1.9, zPos);
      portCannon.castShadow = true;
      this.modelContainer.add(portCannon);

      const starboardCannon = new THREE.Mesh(cannonGeo, iron);
      starboardCannon.rotation.z = -Math.PI / 2;
      starboardCannon.castShadow = true;
      starboardCannon.position.set(2.2, 1.9, zPos);
      this.modelContainer.add(starboardCannon);
    }

    for (const m of this.hullMaterials) {
      m.wireframe = this.wireframeEnabled;
    }

    this.layoutDeckChestsForProcedural();
    this.syncVisualStates();
  }

  private buildDeckChests(): void {
    const chestGeo = new THREE.BoxGeometry(0.56, 0.38, 0.42);
    const chestMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      metalness: 0.45,
      roughness: 0.4,
    });
    for (let i = 0; i < 16; i++) {
      const chest = new THREE.Mesh(chestGeo, chestMat);
      chest.castShadow = true;
      chest.visible = false;
      this.deckChests.push(chest);
      this.root.add(chest);
    }
    this.layoutDeckChestsForProcedural();
  }

  private layoutDeckChestsForGlb(): void {
    // Stack cleanly atop the GLB cargo hatch (y top = 1.56, z = [-0.58..1.27], x = [-0.78..0.78])
    for (let i = 0; i < this.deckChests.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2) % 3;
      const layer = Math.floor(i / 6);
      this.deckChests[i].position.set(
        col === 0 ? -0.34 : 0.34,
        1.75 + layer * 0.39,
        -0.22 + row * 0.52
      );
    }
  }

  private layoutDeckChestsForProcedural(): void {
    for (let i = 0; i < this.deckChests.length; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2) % 3;
      const layer = Math.floor(i / 6);
      this.deckChests[i].position.set(
        col === 0 ? -0.65 : 0.65,
        1.97 + layer * 0.45,
        0.75 + row * 0.62
      );
    }
  }

  private syncVisualStates(): void {
    this.setFactionSailColor(this.baseSailColor.getHex());
    this.applySailDamageTint(this.lastSailRatio);
    this.setNightLantern(this.lastNightFactor);
    this.setDeckChestCount(this.carriedChestsCount);
    this.applySailScale(this.sailDeploy);
  }

  public setWireframe(enabled: boolean): void {
    this.wireframeEnabled = enabled;
    for (const mat of this.hullMaterials) {
      mat.wireframe = enabled;
    }
  }

  public setRudderAngle(rudderAngle: number): void {
    this.rudderPivot.rotation.y = rudderAngle * 0.55;
  }

  public setSailDeployment(sailLevel: number, dt: number): void {
    const target = sailLevel <= 0.01 ? 0.12 : sailLevel <= 0.6 ? 0.62 : 1.0;
    this.sailDeploy += (target - this.sailDeploy) * (1 - Math.exp(-8 * dt));
    this.applySailScale(this.sailDeploy);
  }

  private applySailScale(scale: number): void {
    const billow = this.sailBillow;
    const trim = this.sailTrimAngle;
    if (this.isGlbActive && this.sailPivots.length > 0) {
      for (const entry of this.sailPivots) {
        if (entry.mode === "vertical") {
          entry.group.scale.set(1, scale, billow);
          entry.group.rotation.y = trim;
        } else {
          const xz = 0.25 + 0.75 * scale;
          entry.group.scale.set(xz, scale, xz * billow);
          entry.group.rotation.y = trim * 0.45;
        }
      }
    } else {
      this.sailRig.scale.set(1, scale, billow);
      this.sailRig.rotation.y = trim;
    }
  }

  /**
   * Drives live waterline VFX (flat Kelvin V-wake, bow spray puffs) and dynamic
   * wind-reactive sail trim, belly billow, and luffing flutter. Zero allocations.
   */
  public updateSailingVfx(
    forwardSpeedMs: number,
    shipYaw: number,
    windAngleRad: number,
    windStrength: number,
    pointOfSailFactor: number,
    dt: number,
    sunk = false
  ): void {
    // Keep wake & compass seal level with ocean surface (inverse of hull pitch/roll)
    this.waterLevelGroup.rotation.set(-this.root.rotation.x, 0, -this.root.rotation.z);

    const classScale = this.shipClass === "galleon" ? 1.5 : this.shipClass === "brigantine" ? 1.2 : 1.0;
    const absSpeed = Math.abs(forwardSpeedMs);

    // 1. Kelvin V-wake foam ribbon
    const wakeAlpha = sunk ? 0 : Math.min(1, Math.max(0, (absSpeed - 0.6) / 7.5));
    this.wakeMesh.visible = wakeAlpha > 0.01;
    if (this.wakeMesh.visible) {
      this.wakeScrollTime += dt * (0.45 + absSpeed * 0.14);
      const lengthStretch = (0.7 + Math.min(1.0, absSpeed / 12) * 0.7) * classScale;
      const widthStretch = (0.85 + Math.min(1.0, absSpeed / 14) * 0.35) * classScale;
      this.wakeMesh.scale.set(widthStretch, lengthStretch, 1);
      this.wakeMesh.position.z = 11.5 * lengthStretch;
      this.wakeMat.uniforms.uTime.value = this.wakeScrollTime;
      this.wakeMat.uniforms.uAlpha.value = wakeAlpha * (0.55 + Math.min(0.45, absSpeed * 0.035));
    }

    // 2. Instanced bow spray puffs
    this.spraySystem.update(forwardSpeedMs, classScale, sunk, dt);

    // 3. Live sail wind trim, billow & luffing flutter
    this.sailFlutterTime += dt;
    let relWind = ((windAngleRad - shipYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (relWind < -Math.PI) relWind += Math.PI * 2;
    const targetTrim = sunk ? 0 : THREE.MathUtils.clamp(Math.sin(relWind) * 0.28, -0.26, 0.26) * this.sailDeploy;
    this.sailTrimAngle += (targetTrim - this.sailTrimAngle) * (1 - Math.exp(-3.5 * dt));

    const luffing = this.sailDeploy > 0.25 && pointOfSailFactor < 0.48;
    const flutterAmp = luffing ? 0.09 * windStrength : 0.018 * windStrength * this.sailDeploy;
    const flutter = Math.sin(this.sailFlutterTime * (luffing ? 11.0 : 3.2)) * flutterAmp;
    const targetBillow = sunk ? 1.0 : 1.0 + this.sailDeploy * pointOfSailFactor * windStrength * 0.24 + flutter;
    this.sailBillow += (targetBillow - this.sailBillow) * (1 - Math.exp(-5.0 * dt));
    this.applySailScale(this.sailDeploy);
  }

  public setNightLantern(factor: number, enablePointLight = true): void {
    this.lastNightFactor = factor;
    this.lanternLight.intensity = enablePointLight ? factor * 10 : 0;
    const emissive = 0.4 + factor * 2.8;
    for (const mat of this.lanternMaterials) {
      mat.emissiveIntensity = emissive;
    }
  }

  private applySailDamageTint(sailRatio: number): void {
    for (const mat of this.sailMaterials) {
      mat.color.copy(this.baseSailColor).lerp(this.damagedSailColor, 1 - sailRatio);
    }
  }

  public setSpawnShield(remainingSec: number, dt: number): void {
    const active = remainingSec > 0;
    this.shieldDomeGroup.visible = active;
    this.shieldRingGroup.visible = active;
    if (!active) {
      this.wasShieldActive = false;
      this.shieldAge = 0;
      return;
    }

    if (!this.wasShieldActive) {
      this.wasShieldActive = true;
      this.shieldAge = 0;
    }
    this.shieldAge += dt;
    this.shieldPulseTime += dt;

    const classScale = this.shipClass === "galleon" ? 1.5 : this.shipClass === "brigantine" ? 1.2 : 1.0;

    // Smooth expand-in over first 0.42s, then gentle outward dissolve over final 0.85s
    const spawnT = Math.min(1, this.shieldAge / 0.42);
    const spawnEase = 1 - Math.pow(1 - spawnT, 3);
    const expireT = Math.min(1, remainingSec / 0.85);
    const expireExpand = 1 + (1 - expireT) * 0.14;
    const totalScale = classScale * (0.35 + 0.65 * spawnEase) * expireExpand;

    this.shieldDomeGroup.scale.set(totalScale, totalScale, totalScale);
    this.shieldRingGroup.scale.set(totalScale, totalScale, totalScale);
    this.shieldRingMesh.rotation.z = this.shieldPulseTime * 0.35;

    const breath = 0.88 + 0.12 * Math.sin(this.shieldPulseTime * (remainingSec < 1.2 ? 9.0 : 3.2));
    const alpha = spawnEase * expireT * breath;

    this.shieldDomeMat.uniforms.uTime.value = this.shieldPulseTime;
    this.shieldDomeMat.uniforms.uAlpha.value = alpha;
    this.shieldRingMat.uniforms.uTime.value = this.shieldPulseTime;
    this.shieldRingMat.uniforms.uAlpha.value = alpha;
  }

  public setDamageVisuals(sailRatio: number, sinkProgress: number): void {
    this.lastSailRatio = sailRatio;
    this.applySailDamageTint(sailRatio);

    if (sinkProgress > 0) {
      this.root.position.y -= sinkProgress * 9.0;
      this.root.rotation.z += sinkProgress * 0.45;
      this.root.rotation.x += sinkProgress * 0.35;
    }
  }

  public setFactionSailColor(hex: number): void {
    this.baseSailColor.setHex(hex);
    this.applySailDamageTint(this.lastSailRatio);
  }

  public setDeckChestCount(count: number): void {
    this.carriedChestsCount = count;
    for (let i = 0; i < this.deckChests.length; i++) {
      this.deckChests[i].visible = i < count;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.glbLoadVersion++;
    this.clearActiveModel();

    const chestGeos = new Set<THREE.BufferGeometry>();
    const chestMats = new Set<THREE.Material>();
    for (const chest of this.deckChests) {
      chestGeos.add(chest.geometry);
      if (Array.isArray(chest.material)) {
        chest.material.forEach((m) => chestMats.add(m));
      } else {
        chestMats.add(chest.material);
      }
    }
    chestGeos.forEach((g) => g.dispose());
    chestMats.forEach((m) => m.dispose());

    this.bowLantern.geometry.dispose();
    this.fallbackSailMat.dispose();
    this.fallbackLanternMat.dispose();
    this.shieldDomeMesh.geometry.dispose();
    this.shieldDomeMat.dispose();
    this.shieldRingMesh.geometry.dispose();
    this.shieldRingMat.dispose();
    this.wakeMesh.geometry.dispose();
    this.wakeMat.dispose();
    this.spraySystem.dispose();
  }
}

function disposeSceneMaterials(scene: THREE.Group): void {
  const materials = new Set<THREE.Material>();
  scene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => materials.add(m));
      } else if (obj.material) {
        materials.add(obj.material);
      }
    }
  });
  materials.forEach((m) => m.dispose());
}
