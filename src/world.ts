import {
  Scene, Vector2, Vector3, Color3, Color4, MeshBuilder, TransformNode, AbstractMesh,
  PBRMaterial, StandardMaterial, HemisphericLight, DirectionalLight, ShadowGenerator,
  UniversalCamera, ParticleSystem, GPUParticleSystem, DynamicTexture, Texture, SceneLoader, Mesh,
  DefaultRenderingPipeline, PointLight
} from "@babylonjs/core";
import { WaterMaterial } from "@babylonjs/materials/water/waterMaterial";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsCharacterController } from "@babylonjs/core/Physics/v2/characterController";
import HavokPhysics from "@babylonjs/havok";
import "@babylonjs/loaders/glTF";
import { RiggedCharacterSystem, type CharacterMotion } from "./characterRig";
import { MegaCityBuilder, type CityObstacle } from "./city";

export type WeatherType = "clear" | "cloudy" | "rain" | "storm" | "fog" | "snow";
export type ZoneId = "school" | "town" | "park" | "city" | "residential" | "industrial" | "waterfront";
export interface MovementInput {
  forward: boolean; back: boolean; left: boolean; right: boolean;
  jump: boolean; sprint: boolean;
}
export type InteractionTarget =
  | { kind: "npc"; id: string; name: string; distance: number }
  | { kind: "screwdriver"; name: string; distance: number }
  | { kind: "station"; name: string; distance: number }
  | null;

type Actor = { id: string; name: string; root: TransformNode; start: Vector3; pace: number };
type Rect = { x: number; z: number; w: number; d: number };

export class GameWorld {
  readonly scene: Scene;
  readonly player: TransformNode;
  readonly camera: UniversalCamera;
  readonly canvas: HTMLCanvasElement;
  readonly engine: import("@babylonjs/core").Engine;
  readonly actors = new Map<string, Actor>();
  readonly importedAssets: string[] = [];
  onCaught?: () => void;

  private shadowGenerator: ShadowGenerator;
  private sun: DirectionalLight;
  private ambientLight: HemisphericLight;
  private skyMaterial: StandardMaterial;
  private groundMaterial: PBRMaterial;
  private roadMaterial: PBRMaterial;
  private waterMaterial?: WaterMaterial;
  private weatherParticles?: ParticleSystem | GPUParticleSystem;
  private snowCover: Mesh;
  private snowMaterial: PBRMaterial;
  private snowCovers: Mesh[] = [];
  private puddles: Mesh[] = [];
  private puddleMaterial!: PBRMaterial;
  private renderPipeline: DefaultRenderingPipeline;
  private riggedCharacters: RiggedCharacterSystem;
  private city: MegaCityBuilder;
  private screwdriver: TransformNode;
  private stationTarget = new Vector3(125, 0, 10);
  private velocity = new Vector3(0, 0, 0);
  private verticalVelocity = 0;
  private grounded = true;
  private elapsed = 0;
  private dayTime = 9.1;
  private weather: WeatherType = "clear";
  private weatherIntensity = 0.72;
  private windSpeed = 2.8;
  private windDirection = new Vector2(0.72, 0.34);
  private temperature = 14;
  private snowAccumulation = 0;
  private thunderFlash = 0;
  private physicsReady = false;
  private characterController?: PhysicsCharacterController;
  private principalCaughtCooldown = 0;
  private screwdriverCollected = false;
  private lightingBucket = -1;
  private colliders: Rect[] = [];
  private waterNoise: DynamicTexture;
  private clouds: TransformNode[] = [];
  private cloudMaterial?: StandardMaterial;
  private lightning?: PointLight;
  private lightningBolt?: Mesh;
  private lightningFlash = 0;
  private nextLightning = 8;
  private cameraYawOffset = 0;
  private cameraPitch = 0.22;
  private cameraDistance = 9.4;
  private cameraPointerId: number | null = null;
  private lastCameraPointerX = 0;
  private lastCameraPointerY = 0;

  constructor(engine: import("@babylonjs/core").Engine, canvas: HTMLCanvasElement) {
    this.engine = engine;
    this.canvas = canvas;
    this.scene = new Scene(engine);
    // Always retain a visible sky-colored clear frame even during shader fallback.
    this.scene.clearColor = new Color4(0.36, 0.54, 0.66, 1);
    this.scene.autoClear = true;
    this.scene.autoClearDepthAndStencil = true;
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.0014;
    this.scene.fogColor = new Color3(0.54, 0.67, 0.72);
    this.scene.skipPointerMovePicking = true;

    this.ambientLight = new HemisphericLight("soft-sky-light", new Vector3(0, 1, 0), this.scene);
    this.ambientLight.intensity = 0.78;
    this.ambientLight.diffuse = new Color3(0.8, 0.88, 1);
    this.ambientLight.groundColor = new Color3(0.2, 0.24, 0.28);
    this.sun = new DirectionalLight("late-morning-sun", new Vector3(-0.45, -1, 0.34), this.scene);
    this.sun.position = new Vector3(60, 100, -40);
    this.sun.intensity = 2.0;
    const compactDevice = window.matchMedia("(pointer: coarse)").matches;
    this.shadowGenerator = new ShadowGenerator(compactDevice ? 1024 : 2048, this.sun);
    this.shadowGenerator.useBlurExponentialShadowMap = true;
    this.shadowGenerator.blurKernel = 28;
    this.shadowGenerator.bias = 0.0004;
    this.shadowGenerator.normalBias = 0.025;

    const sky = MeshBuilder.CreateBox("sky-dome", { size: 4200 }, this.scene);
    this.skyMaterial = new StandardMaterial("sky-material", this.scene);
    this.skyMaterial.backFaceCulling = false;
    this.skyMaterial.disableLighting = true;
    this.skyMaterial.emissiveColor = new Color3(0.24, 0.42, 0.56);
    sky.material = this.skyMaterial;
    // The old inside-facing box sky was covering most of the view as dark
    // polygon faces on several mobile/WebGL implementations. Use clearColor.
    sky.isVisible = false;
    sky.isPickable = false;

    this.groundMaterial = this.makePBR("courtyard-stone", new Color3(0.34, 0.39, 0.4), 0.88);
    this.roadMaterial = this.makePBR("asphalt-wettable", new Color3(0.12, 0.15, 0.17), 0.93);
    const ground = MeshBuilder.CreateGround("world-ground", { width: 2200, height: 1650, subdivisions: 72 }, this.scene);
    ground.material = this.groundMaterial;
    ground.receiveShadows = true;
    this.shadowGenerator.addShadowCaster(ground);

    this.player = this.makeCharacter("player", "دانش‌آموز", new Color3(0.12, 0.33, 0.52), new Color3(0.78, 0.58, 0.43), 0.82, false);
    this.player.position.set(0, 0, 24);
    // Explicit third-person camera: its position is calculated behind the
    // player every frame, so it never flips to the wrong side of the target.
    this.camera = new UniversalCamera(
      "third-person-camera",
      new Vector3(0, 3.5, 14.6),
      this.scene
    );
    this.camera.fov = 0.92;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 1800;
    this.camera.inertia = 0.08;
    this.camera.setTarget(new Vector3(0, 1.35, 24));
    this.scene.activeCamera = this.camera;
    this.bindCameraOrbit();
    this.renderPipeline = new DefaultRenderingPipeline("campus-cinematic-pipeline", true, this.scene, [this.camera]);
    this.renderPipeline.samples = compactDevice ? 1 : 2;
    this.renderPipeline.fxaaEnabled = true;
    this.renderPipeline.bloomEnabled = true;
    this.renderPipeline.bloomThreshold = 0.78;
    this.renderPipeline.bloomWeight = 0.22;
    this.renderPipeline.bloomKernel = 64;
    this.renderPipeline.sharpenEnabled = true;
    this.renderPipeline.sharpen.edgeAmount = 0.24;
    this.renderPipeline.sharpen.colorAmount = 0.18;
    this.renderPipeline.imageProcessing.vignetteEnabled = true;
    this.renderPipeline.imageProcessing.vignetteWeight = 1.1;
    this.renderPipeline.imageProcessingEnabled = true;
    this.renderPipeline.imageProcessing.toneMappingEnabled = true;
    this.renderPipeline.imageProcessing.exposure = 1.08;
    this.renderPipeline.imageProcessing.contrast = 1.12;

    this.snowCover = MeshBuilder.CreateGround("snow-accumulation", { width: 92, height: 76 }, this.scene);
    this.snowCover.position.set(0, 0.035, 3);
    this.snowMaterial = this.makePBR("fresh-snow", new Color3(0.82, 0.9, 0.96), 0.92);
    this.snowMaterial.alpha = 0.18;
    this.snowMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.snowCover.material = this.snowMaterial;
    this.snowCovers.push(this.snowCover);
    for(const [name,x,z,w,d] of [
      ["town-snow-cover",121,9,92,72],
      ["park-snow-cover",-120,3,92,76],
      ["city-snow-cover",510,-14,155,145]
    ] as Array<[string,number,number,number,number]>){
      const cover=MeshBuilder.CreateGround(name,{width:w,height:d},this.scene);
      cover.position.set(x,0.038,z);cover.material=this.snowMaterial;
      cover.isVisible=false;cover.receiveShadows=true;this.snowCovers.push(cover);
    }
    this.snowCover.isVisible = false;
    this.snowCover.receiveShadows = true;

    this.screwdriver = new TransformNode("lost-screwdriver", this.scene);
    this.createScrewdriver();
    this.waterNoise = this.createWaterNoise();
    this.buildSchool();
    this.buildTown();
    this.buildPark();
    this.createActors();
    this.createStreetProps();
    this.setupWater();
    this.city = new MegaCityBuilder(this.scene, this.shadowGenerator, this.roadMaterial);
    void this.city.build(this.waterMaterial).then(() => {
      this.colliders.push(...this.city.obstacles);
      // If Havok became ready while the city was being assembled, attach
      // static colliders now. If not, enableHavok() will discover them later.
      if (this.physicsReady) {
        for (const mesh of this.scene.meshes) {
          if (mesh instanceof Mesh && mesh.name.startsWith("city-building-")) {
            new PhysicsAggregate(
              mesh,
              PhysicsShapeType.BOX,
              { mass: 0, restitution: 0.02, friction: 0.92 },
              this.scene
            );
          }
        }
      }
    }).catch(error => {
      console.warn("The Malakla city district could not finish building.", error);
    });
    this.riggedCharacters = new RiggedCharacterSystem(this.scene, this.shadowGenerator);
    this.createWeatherDecals();
  }

  async initialize(): Promise<void> {
    // The procedural world is already built by the constructor. Physics and
    // imported models are enhancements, not prerequisites for entering play.
    this.updateLighting();

    const optionalSystems = [
      this.enableHavok(),
      this.loadSchoolAssets(),
      this.loadRiggedCharacters()
    ];
    void Promise.allSettled(optionalSystems).then(results => {
      const rejected = results.filter(result => result.status === "rejected");
      if (rejected.length) {
        console.warn("Some optional world systems did not load.", rejected);
      }
    });

    // Yield to the browser so the first frame and controls become available
    // before heavier WASM / glTF work finishes.
    await new Promise<void>(resolve => window.setTimeout(resolve, 80));
  }

  private bindCameraOrbit(): void {
    this.canvas.addEventListener("contextmenu", event => event.preventDefault());
    this.canvas.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.button !== 2) return;
      this.cameraPointerId = event.pointerId;
      this.lastCameraPointerX = event.clientX;
      this.lastCameraPointerY = event.clientY;
      try { this.canvas.setPointerCapture(event.pointerId); } catch { /* capture is optional */ }
    });
    this.canvas.addEventListener("pointermove", event => {
      if (this.cameraPointerId !== event.pointerId) return;
      const dx = event.clientX - this.lastCameraPointerX;
      const dy = event.clientY - this.lastCameraPointerY;
      this.lastCameraPointerX = event.clientX;
      this.lastCameraPointerY = event.clientY;
      this.cameraYawOffset -= dx * 0.006;
      this.cameraPitch = Math.max(0.12, Math.min(0.58, this.cameraPitch + dy * 0.003));
    });
    const release = (event: PointerEvent) => {
      if (this.cameraPointerId === event.pointerId) this.cameraPointerId = null;
    };
    this.canvas.addEventListener("pointerup", release);
    this.canvas.addEventListener("pointercancel", release);
    this.canvas.addEventListener("lostpointercapture", release);
    this.canvas.addEventListener("wheel", event => {
      this.cameraDistance = Math.max(6.5, Math.min(13, this.cameraDistance + event.deltaY * 0.008));
    }, { passive: true });
  }

  private updateThirdPersonCamera(dt: number): void {
    const target = this.player.position.add(new Vector3(0, 1.34, 0));
    const yaw = this.player.rotation.y + Math.PI + this.cameraYawOffset;
    const horizontalDistance = this.cameraDistance * Math.cos(this.cameraPitch);
    const desiredPosition = new Vector3(
      target.x + Math.sin(yaw) * horizontalDistance,
      target.y + 0.45 + this.cameraDistance * Math.sin(this.cameraPitch),
      target.z + Math.cos(yaw) * horizontalDistance
    );
    const blend = Math.min(1, Math.max(0, dt) * 7.5);
    this.camera.position.copyFrom(Vector3.Lerp(this.camera.position, desiredPosition, blend));
    this.camera.setTarget(target);
  }

  private makePBR(name: string, color: Color3, roughness = 0.8, metallic = 0): PBRMaterial {
    const material = new PBRMaterial(name, this.scene);
    material.albedoColor = color;
    material.roughness = roughness;
    material.metallic = metallic;
    material.environmentIntensity = 0.48;
    return material;
  }

  private box(name: string, position: Vector3, size: Vector3, material: PBRMaterial | StandardMaterial, shadows = true): Mesh {
    const mesh = MeshBuilder.CreateBox(name, { width: size.x, height: size.y, depth: size.z }, this.scene);
    mesh.position.copyFrom(position);
    mesh.material = material;
    mesh.receiveShadows = true;
    if (shadows) this.shadowGenerator.addShadowCaster(mesh);
    return mesh;
  }

  private createSign(text: string, position: Vector3, width: number, height: number, bg = "#143442"): Mesh {
    const texture = new DynamicTexture("sign-" + text, { width: 1024, height: 256 }, this.scene, true);
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = "#81d8d9";
    ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, 1000, 232);
    ctx.fillStyle = "#ecf6f5";
    ctx.font = "bold 92px Tahoma";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 512, 132);
    texture.update();
    const material = new StandardMaterial("sign-mat-" + text, this.scene);
    material.diffuseTexture = texture;
    material.emissiveColor = new Color3(0.2, 0.32, 0.34);
    material.specularColor = new Color3(0.05, 0.05, 0.05);
    const sign = MeshBuilder.CreatePlane("sign-" + text, { width, height }, this.scene);
    sign.position.copyFrom(position);
    sign.material = material;
    return sign;
  }

  private buildSchool(): void {
    const wall = this.makePBR("school-plaster", new Color3(0.66, 0.62, 0.52), 0.91);
    const trim = this.makePBR("dark-stone-trim", new Color3(0.19, 0.25, 0.29), 0.72);
    const concrete = this.makePBR("concrete", new Color3(0.43, 0.47, 0.47), 0.9);
    const glass = this.makePBR("blue-window-glass", new Color3(0.12, 0.28, 0.35), 0.16, 0.55);
    glass.alpha = 0.8;
    glass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    const roof = this.makePBR("school-roof", new Color3(0.22, 0.27, 0.3), 0.7);

    const main = this.box("school-main-building", new Vector3(0, 5.2, -26), new Vector3(48, 10.4, 25), wall);
    this.box("school-base-course", new Vector3(0, 0.5, -13.35), new Vector3(48.5, 1, 0.7), trim);
    this.box("school-roof-cap", new Vector3(0, 10.6, -26), new Vector3(49.5, 0.8, 26), roof);
    this.box("school-front-band", new Vector3(0, 6.25, -13.2), new Vector3(48, 0.35, 0.28), trim);
    for (let x = -20; x <= 20; x += 5) {
      this.box("window-frame-" + x, new Vector3(x, 7.7, -13.15), new Vector3(2.6, 2.7, 0.22), trim);
      this.box("window-glass-" + x, new Vector3(x, 7.7, -13.01), new Vector3(2.32, 2.42, 0.08), glass, false);
      this.box("window-frame-low-" + x, new Vector3(x, 3.2, -13.15), new Vector3(2.6, 2.4, 0.22), trim);
      this.box("window-glass-low-" + x, new Vector3(x, 3.2, -13.01), new Vector3(2.32, 2.12, 0.08), glass, false);
    }
    for (const x of [-14, 14]) {
      this.box("entry-column-" + x, new Vector3(x, 3.2, -11.9), new Vector3(0.75, 6.4, 0.75), concrete);
      this.box("entry-base-" + x, new Vector3(x, 0.28, -11.9), new Vector3(1.2, 0.5, 1.2), trim);
    }
    this.box("entry-portal", new Vector3(0, 3, -13.05), new Vector3(5.2, 6, 0.35), trim);
    this.box("entry-door-left", new Vector3(-1.16, 2.7, -12.82), new Vector3(2.15, 5.1, 0.12), glass, false);
    this.box("entry-door-right", new Vector3(1.16, 2.7, -12.82), new Vector3(2.15, 5.1, 0.12), glass, false);
    this.box("school-stair-1", new Vector3(0, 0.18, -10.6), new Vector3(12, 0.36, 1.1), concrete);
    this.box("school-stair-2", new Vector3(0, 0.36, -11.55), new Vector3(10, 0.36, 0.85), concrete);
    this.createSign("مدرسه نمونه دولتی نخبگان", new Vector3(0, 8.95, -12.72), 18, 2.4, "#153a47");

    // Open-sided teaching pavilion: desks and imported furniture remain visible to the player.
    this.box("classroom-floor", new Vector3(-27, 0.18, -1), new Vector3(22, 0.36, 13), concrete);
    this.box("classroom-back-wall", new Vector3(-27, 2.4, -7.25), new Vector3(22, 4.8, 0.4), wall);
    this.box("classroom-side-left", new Vector3(-37.8, 2.4, -1), new Vector3(0.4, 4.8, 13), wall);
    this.box("classroom-side-right", new Vector3(-16.2, 2.4, -1), new Vector3(0.4, 4.8, 13), wall);
    this.box("classroom-roof", new Vector3(-27, 5, -1), new Vector3(22.8, 0.45, 13.8), roof);
    const board = this.makePBR("chalkboard", new Color3(0.035, 0.12, 0.12), 0.48);
    this.box("classroom-board", new Vector3(-27, 2.8, -7.0), new Vector3(8, 2.2, 0.18), board);
    this.box("teacher-desk-top", new Vector3(-27, 1.05, -5.3), new Vector3(3.2, 0.18, 1.2), trim);
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const x = -34.3 + col * 4.8;
        const z = -3.6 + row * 3.1;
        this.box("student-desk-top-" + row + "-" + col, new Vector3(x, 0.88, z), new Vector3(1.8, 0.13, 1.15), this.makePBR("desk-top-" + row + "-" + col, new Color3(0.35, 0.24, 0.15), 0.62));
        for (const dx of [-0.72, 0.72]) for (const dz of [-0.42, 0.42]) {
          this.box("desk-leg", new Vector3(x + dx, 0.42, z + dz), new Vector3(0.08, 0.84, 0.08), trim, false);
        }
      }
    }
    for (let x = -37; x <= -17; x += 4) {
      this.box("pavilion-light", new Vector3(x, 4.7, -1), new Vector3(1.6, 0.08, 0.35), glass, false);
    }

    // Technology workshop wing and sports court.
    this.box("technology-wing", new Vector3(27, 3.4, -15), new Vector3(19, 6.8, 20), wall);
    this.box("technology-roof", new Vector3(27, 6.95, -15), new Vector3(20, 0.4, 21), roof);
    for (let x = 20; x <= 34; x += 7) {
      this.box("technology-window-frame", new Vector3(x, 3.8, -4.85), new Vector3(3.2, 2.5, 0.18), trim);
      this.box("technology-window-glass", new Vector3(x, 3.8, -4.73), new Vector3(2.9, 2.2, 0.08), glass, false);
    }
    this.createSign("کارگاه کار و فناوری", new Vector3(27, 5.7, -4.72), 10, 1.4);
    const courtMat = this.makePBR("sports-court", new Color3(0.19, 0.31, 0.3), 0.82);
    const court = MeshBuilder.CreateGround("volleyball-court", { width: 38, height: 25 }, this.scene);
    court.position.set(0, 0.035, 45);
    court.material = courtMat;
    court.receiveShadows = true;
    const lineMat = this.makePBR("court-lines", new Color3(0.88, 0.84, 0.68), 0.85);
    for (const x of [-19, 19]) this.box("court-side-line", new Vector3(x, 0.06, 45), new Vector3(0.12, 0.02, 25), lineMat, false);
    for (const z of [32.5, 57.5, 45]) this.box("court-line", new Vector3(0, 0.06, z), new Vector3(z === 45 ? 38 : 38, 0.02, 0.12), lineMat, false);
    this.box("volleyball-net-top", new Vector3(0, 2.35, 45), new Vector3(0.14, 0.12, 25), this.makePBR("net-top", new Color3(0.88, 0.88, 0.82), 0.4), false);
    for (const x of [-0.15, 0.15]) this.box("net-post", new Vector3(x, 1.2, 45), new Vector3(0.12, 2.4, 0.12), trim, false);
    this.colliders.push({ x: 0, z: -26, w: 48, d: 25 });
    this.colliders.push({ x: 27, z: -15, w: 19, d: 20 });
    void main;
  }

  private buildTown(): void {
    const sidewalk = this.makePBR("town-sidewalk", new Color3(0.48, 0.49, 0.46), 0.93);
    const brick = this.makePBR("town-brick", new Color3(0.45, 0.31, 0.25), 0.87);
    const stucco = this.makePBR("town-stucco", new Color3(0.72, 0.65, 0.53), 0.9);
    const window = this.makePBR("town-glass", new Color3(0.1, 0.24, 0.3), 0.13, 0.4);
    const road = MeshBuilder.CreateGround("town-main-road", { width: 78, height: 22 }, this.scene);
    road.position.set(121, 0.025, 9);
    road.material = this.roadMaterial;
    road.receiveShadows = true;
    const pavement = MeshBuilder.CreateGround("town-plaza", { width: 80, height: 62 }, this.scene);
    pavement.position.set(121, 0.018, 9);
    pavement.material = sidewalk;
    pavement.receiveShadows = true;
    const stripe = this.makePBR("road-marking", new Color3(0.82, 0.79, 0.62), 0.85);
    for (let x = 88; x < 155; x += 10) this.box("road-dash", new Vector3(x, 0.06, 9), new Vector3(4, 0.025, 0.16), stripe, false);
    const buildings = [
      { x: 92, z: -9, h: 12, w: 15, d: 12, m: brick },
      { x: 112, z: -11, h: 16, w: 17, d: 14, m: stucco },
      { x: 138, z: -8, h: 13, w: 18, d: 13, m: brick },
      { x: 153, z: 24, h: 10, w: 16, d: 15, m: stucco },
      { x: 126, z: 30, h: 14, w: 18, d: 16, m: brick },
      { x: 100, z: 27, h: 11, w: 16, d: 14, m: stucco }
    ];
    buildings.forEach((b, idx) => {
      this.box("town-building-" + idx, new Vector3(b.x, b.h / 2, b.z), new Vector3(b.w, b.h, b.d), b.m);
      this.colliders.push({x:b.x,z:b.z,w:b.w,d:b.d});
      this.box("town-roof-" + idx, new Vector3(b.x, b.h + 0.15, b.z), new Vector3(b.w + 0.6, 0.3, b.d + 0.6), this.makePBR("roof-" + idx, new Color3(0.18, 0.22, 0.24), 0.76));
      for (let y = 2.6; y < b.h - 1; y += 3) {
        for (let x = b.x - b.w / 2 + 2.5; x < b.x + b.w / 2 - 1; x += 4.5) {
          this.box("town-window-frame", new Vector3(x, y, b.z + b.d / 2 + 0.09), new Vector3(1.8, 1.5, 0.18), this.makePBR("frame-" + idx + "-" + y + "-" + x, new Color3(0.19,0.22,0.23),0.7));
          this.box("town-window-glass", new Vector3(x, y, b.z + b.d / 2 + 0.2), new Vector3(1.55, 1.26, 0.08), window, false);
        }
      }
    });
    this.box("market-awning", new Vector3(92, 3.7, -1.5), new Vector3(12, 0.35, 4), this.makePBR("market-awning", new Color3(0.62, 0.24, 0.17), 0.72));
    this.createSign("بازار محله", new Vector3(92, 5.1, -2.1), 8, 1.2, "#5a3024");
    this.createSign("پایانهٔ شهر", new Vector3(125, 4.2, 16.8), 11, 1.6, "#173d4b");
    this.box("station-platform", new Vector3(125, 0.2, 12.5), new Vector3(19, 0.4, 7), sidewalk);
    this.box("station-bench-seat", new Vector3(130, 0.82, 14), new Vector3(3.8, 0.16, 0.65), brick);
    for (const x of [128.5, 131.5]) this.box("station-bench-leg", new Vector3(x, 0.42, 14), new Vector3(0.12, 0.8, 0.12), this.makePBR("bench-metal", new Color3(0.12,0.17,0.19),0.45,0.65));
    this.createStreetLamp(86, 3, 17);
    this.createStreetLamp(145, 3, 18);
    this.createStreetLamp(110, 3, -4);
  }

  private buildPark(): void {
    const grass = this.makePBR("park-grass", new Color3(0.13, 0.25, 0.16), 0.96);
    const path = this.makePBR("park-path", new Color3(0.48, 0.42, 0.32), 0.92);
    const park = MeshBuilder.CreateGround("riverside-park", { width: 80, height: 68 }, this.scene);
    park.position.set(-120, 0.02, 3);
    park.material = grass;
    park.receiveShadows = true;
    const walking = MeshBuilder.CreateGround("park-path-main", { width: 55, height: 4.5 }, this.scene);
    walking.position.set(-120, 0.04, 4);
    walking.material = path;
    const pondEdge = MeshBuilder.CreateGround("pond-edge", { width: 31, height: 25 }, this.scene);
    pondEdge.position.set(-120, 0.065, -10);
    pondEdge.material = this.makePBR("pond-sand", new Color3(0.33,0.37,0.32),0.9);
    const treePositions: Array<[number,number]> = [
      [-151,-22],[-144,-2],[-150,20],[-137,28],[-109,-25],[-95,-13],[-91,12],[-111,31],[-129,22],[-135,-20]
    ];
    treePositions.forEach(([x,z],i)=>this.createTree(x,z, 0.9 + (i%3)*0.18));
    this.createParkBench(-106, 6);
    this.createParkBench(-137, 8);
    this.createStreetLamp(-116, 3, 14);
    this.createSign("پارک رودخانه", new Vector3(-120, 4.5, 32), 11, 1.5, "#214337");
    this.box("park-pier", new Vector3(-120, 0.25, -10), new Vector3(9, 0.5, 3), this.makePBR("pier-wood", new Color3(0.3,0.22,0.15),0.72));
  }

  private createTree(x: number, z: number, scale = 1): void {
    const trunk = this.makePBR("tree-bark-" + x + "-" + z, new Color3(0.2, 0.13, 0.08), 0.98);
    const leaves = this.makePBR("tree-leaves-" + x + "-" + z, new Color3(0.12, 0.28, 0.17), 0.92);
    const stem = MeshBuilder.CreateCylinder("tree-trunk", { height: 4.4 * scale, diameterTop: 0.45 * scale, diameterBottom: 0.72 * scale, tessellation: 8 }, this.scene);
    stem.position.set(x, 2.2 * scale, z);
    stem.material = trunk;
    this.shadowGenerator.addShadowCaster(stem);
    const crown = MeshBuilder.CreateSphere("tree-crown", { diameter: 4.2 * scale, segments: 8 }, this.scene);
    crown.position.set(x, 4.8 * scale, z);
    crown.scaling.y = 1.3;
    crown.material = leaves;
    crown.receiveShadows = true;
    this.shadowGenerator.addShadowCaster(crown);
  }

  private createParkBench(x: number, z: number): void {
    const wood = this.makePBR("bench-wood-" + x, new Color3(0.32,0.21,0.13),0.72);
    const iron = this.makePBR("bench-iron-" + x, new Color3(0.11,0.16,0.18),0.45,0.7);
    this.box("bench-seat", new Vector3(x,0.62,z), new Vector3(2.8,0.16,0.65),wood);
    this.box("bench-back", new Vector3(x,1.15,z-0.24), new Vector3(2.8,0.82,0.14),wood);
    for (const dx of [-1,1]) this.box("bench-leg",new Vector3(x+dx,0.34,z),new Vector3(0.13,0.68,0.72),iron);
  }

  private createStreetLamp(x: number, y: number, z: number): void {
    const dark = this.makePBR("streetlamp-metal", new Color3(0.07,0.1,0.11),0.36,0.75);
    const pole = MeshBuilder.CreateCylinder("streetlamp-pole", {height:5.8,diameter:0.16},this.scene);
    pole.position.set(x,y+2.9,z);
    pole.material=dark;
    const arm = this.box("streetlamp-arm",new Vector3(x+0.65,y+5.4,z),new Vector3(1.4,0.12,0.12),dark,false);
    const lamp = MeshBuilder.CreateSphere("streetlamp-head",{diameter:0.45},this.scene);
    lamp.position.set(x+1.25,y+5.35,z);
    const m = new StandardMaterial("lamp-emission",this.scene);
    m.emissiveColor=new Color3(0.95,0.78,0.45);
    lamp.material=m;
    void arm;
  }

  private createActors(): void {
    const akbari = this.makeCharacter("akbari","دبیر اکبری",new Color3(0.34,0.12,0.1),new Color3(0.72,0.51,0.39),1.04,true);
    akbari.position.set(-25,0,4);
    this.actors.set("akbari",{id:"akbari",name:"دبیر اکبری",root:akbari,start:akbari.position.clone(),pace:0.7});

    const khoei = this.makeCharacter("khoei","دبیر خوئی",new Color3(0.12,0.35,0.45),new Color3(0.82,0.64,0.48),0.93,false);
    khoei.position.set(0,0,12);
    this.actors.set("khoei",{id:"khoei",name:"دبیر خوئی",root:khoei,start:khoei.position.clone(),pace:0.25});

    const rahmani = this.makeCharacter("rahmani","دبیر رحمانی",new Color3(0.18,0.37,0.28),new Color3(0.72,0.52,0.38),0.91,false);
    rahmani.position.set(27,0,-1);
    this.actors.set("rahmani",{id:"rahmani",name:"دبیر رحمانی",root:rahmani,start:rahmani.position.clone(),pace:0.3});

    const zakeri = this.makeCharacter("zakeri","مدیر ذاکری",new Color3(0.23,0.25,0.29),new Color3(0.71,0.5,0.38),1.16,true);
    zakeri.position.set(8,0,18);
    this.actors.set("zakeri",{id:"zakeri",name:"مدیر ذاکری",root:zakeri,start:zakeri.position.clone(),pace:0.9});

    const tavakoli = this.makeCharacter("tavakoli","معاون توکلی",new Color3(0.34,0.37,0.42),new Color3(0.74,0.56,0.43),0.78,false);
    tavakoli.position.set(12,0,4);
    this.actors.set("tavakoli",{id:"tavakoli",name:"معاون توکلی",root:tavakoli,start:tavakoli.position.clone(),pace:0.45});

    const writing = this.makeCharacter("writing","دبیر نگارش",new Color3(0.43,0.27,0.18),new Color3(0.79,0.6,0.45),0.9,false);
    writing.position.set(-13,0,11);
    this.actors.set("writing",{id:"writing",name:"دبیر نگارش",root:writing,start:writing.position.clone(),pace:0.22});
  }

  private makeCharacter(id: string, name: string, shirt: Color3, skin: Color3, bodyScale: number, intimidating: boolean): TransformNode {
    const root = new TransformNode(id + "-root", this.scene);
    const torso = MeshBuilder.CreateCylinder(id + "-torso", {height:1.28*bodyScale,diameterTop:0.55*bodyScale,diameterBottom:0.78*bodyScale,tessellation:12},this.scene);
    torso.position.y=1.05*bodyScale;
    torso.parent=root;
    torso.material=this.makePBR(id+"-shirt",shirt,0.75);
    const head=MeshBuilder.CreateSphere(id+"-head",{diameter:0.68*bodyScale,segments:16},this.scene);
    head.position.y=1.96*bodyScale;
    head.scaling.y=1.12;
    head.parent=root;
    head.material=this.makePBR(id+"-skin",skin,0.83);
    const hair=MeshBuilder.CreateSphere(id+"-hair",{diameter:0.72*bodyScale,segments:12},this.scene);
    hair.position.y=2.19*bodyScale;
    hair.scaling.y=0.52;
    hair.parent=root;
    hair.material=this.makePBR(id+"-hairmat",id==="zakeri"?new Color3(0.79,0.8,0.76):new Color3(0.12,0.11,0.1),0.96);
    const trousers=this.makePBR(id+"-trousers",new Color3(0.12,0.16,0.2),0.82);
    for(const side of [-1,1]){
      const leg=MeshBuilder.CreateCylinder(id+"-leg",{height:0.82*bodyScale,diameter:0.23*bodyScale,tessellation:10},this.scene);
      leg.position.set(side*0.2*bodyScale,0.4*bodyScale,0);
      leg.parent=root; leg.material=trousers;
      const arm=MeshBuilder.CreateCylinder(id+"-arm",{height:1.05*bodyScale,diameter:0.19*bodyScale,tessellation:10},this.scene);
      arm.position.set(side*0.43*bodyScale,1.12*bodyScale,0.02);
      arm.rotation.z=side*0.15;
      arm.parent=root; arm.material=this.makePBR(id+"-sleeve-"+side,shirt,0.8);
      const hand=MeshBuilder.CreateSphere(id+"-hand",{diameter:0.19*bodyScale},this.scene);
      hand.position.set(side*0.44*bodyScale,0.62*bodyScale,0.03);
      hand.parent=root; hand.material=this.makePBR(id+"-hand-"+side,skin,0.9);
    }
    const faceMat=this.makePBR(id+"-eyes",new Color3(0.035,0.045,0.05),0.32);
    for(const side of [-1,1]){
      const eye=MeshBuilder.CreateSphere(id+"-eye",{diameter:0.075*bodyScale},this.scene);
      eye.position.set(side*0.13*bodyScale,1.98*bodyScale,0.285*bodyScale);
      eye.parent=root; eye.material=faceMat;
    }
    if(id==="tavakoli"){
      const eyeColor=this.makePBR("tavakoli-light-eyes",new Color3(0.22,0.58,0.66),0.26,0.25);
      for(const side of [-1,1]){
        const iris=MeshBuilder.CreateSphere("tavakoli-iris",{diameter:0.055},this.scene);
        iris.position.set(side*0.13,1.98,0.33); iris.parent=root; iris.material=eyeColor;
      }
    }
    if(id==="zakeri"){
      const stick=this.makePBR("principal-stick",new Color3(0.29,0.17,0.08),0.6);
      const rod=MeshBuilder.CreateCylinder("principal-wooden-stick",{height:1.35,diameter:0.075},this.scene);
      rod.position.set(0.62,1.1,0.05); rod.rotation.z=-0.16; rod.parent=root; rod.material=stick;
      const belly=MeshBuilder.CreateSphere("principal-belly",{diameter:0.72},this.scene);
      belly.position.set(0,0.98,0.05); belly.scaling.set(1.12,0.75,0.95); belly.parent=root;
      belly.material=this.makePBR("principal-coat",new Color3(0.23,0.25,0.28),0.82);
    }
    root.metadata={npcId:id,npcName:name};
    for(const mesh of root.getChildMeshes()){
      mesh.receiveShadows=true;
      this.shadowGenerator.addShadowCaster(mesh);
    }
    return root;
  }

  private createScrewdriver(): void {
    const handle = MeshBuilder.CreateCylinder("lost-tool-handle",{height:0.48,diameter:0.17},this.scene);
    handle.rotation.z=Math.PI/2;
    handle.position.set(20,0.14,-7);
    handle.material=this.makePBR("tool-handle",new Color3(0.83,0.42,0.09),0.65);
    const shaft=MeshBuilder.CreateCylinder("lost-tool-shaft",{height:0.55,diameter:0.055},this.scene);
    shaft.rotation.z=Math.PI/2; shaft.position.set(20.47,0.14,-7);
    shaft.material=this.makePBR("tool-steel",new Color3(0.55,0.63,0.66),0.24,0.78);
    handle.parent=this.screwdriver;
    shaft.parent=this.screwdriver;
    this.screwdriver.position.set(0,0,0);
  }

  private createStreetProps(): void {
    const crateMat=this.makePBR("physics-crate-wood",new Color3(0.36,0.23,0.13),0.85);
    const crate=MeshBuilder.CreateBox("movable-physics-crate",{size:1.1},this.scene);
    crate.position.set(16,0.7,23);
    crate.material=crateMat;
    crate.receiveShadows=true;
    this.shadowGenerator.addShadowCaster(crate);
    const ball=MeshBuilder.CreateSphere("school-volleyball",{diameter:0.48,segments:16},this.scene);
    ball.position.set(5,0.35,42);
    ball.material=this.makePBR("volleyball-mat",new Color3(0.86,0.78,0.53),0.43);
    this.shadowGenerator.addShadowCaster(ball);
  }

  private createWaterNoise(): DynamicTexture {
    const texture=new DynamicTexture("water-normal-noise",{width:256,height:256},this.scene,false);
    const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle="#8080ff"; ctx.fillRect(0,0,256,256);
    for(let i=0;i<620;i++){
      const x=Math.random()*256, y=Math.random()*256;
      const r=2+Math.random()*9;
      ctx.fillStyle=`rgba(${90+Math.floor(Math.random()*90)},${90+Math.floor(Math.random()*90)},255,0.55)`;
      ctx.beginPath(); ctx.ellipse(x,y,r,r*0.45,Math.random()*Math.PI,0,Math.PI*2); ctx.fill();
    }
    texture.update();
    texture.wrapU=Texture.WRAP_ADDRESSMODE;
    texture.wrapV=Texture.WRAP_ADDRESSMODE;
    return texture;
  }

  private setupWater(): void {
    const water=MeshBuilder.CreateGround("riverside-water",{width:27,height:21,subdivisions:24},this.scene);
    water.position.set(-120,0.11,-10);
    this.waterMaterial=new WaterMaterial("riverside-water-pbr",this.scene,new Vector2(1024,1024));
    this.waterMaterial.bumpTexture=this.waterNoise;
    this.waterMaterial.windForce=5;
    this.waterMaterial.waveHeight=0.32;
    this.waterMaterial.waveLength=0.12;
    this.waterMaterial.bumpHeight=0.42;
    this.waterMaterial.colorBlendFactor=0.18;
    this.waterMaterial.waterColor=new Color3(0.035,0.19,0.24);
    this.waterMaterial.windDirection=new Vector2(0.72,0.34);
    this.waterMaterial.addToRenderList(this.scene.meshes.find(m=>m.name==="sky-dome")!);
    for(const mesh of this.scene.meshes){
      if(mesh===water||mesh.name==="sky-dome") continue;
      const p=mesh.getAbsolutePosition();
      if(p.x>-165&&p.x<-78&&p.z>-40&&p.z<38&&p.y>0.08){
        this.waterMaterial.addToRenderList(mesh);
      }
    }
    water.material=this.waterMaterial;
    water.receiveShadows=true;
  }

  private async enableHavok(): Promise<void> {
    try {
      const havok = await HavokPhysics();
      const plugin = new HavokPlugin(true, havok);
      this.scene.enablePhysics(new Vector3(0,-9.81,0),plugin);

      const ground=this.scene.getMeshByName("world-ground");
      if(ground) new PhysicsAggregate(ground,PhysicsShapeType.BOX,{mass:0,restitution:0.02,friction:0.94},this.scene);

      const staticNames = (name:string) =>
        name === "school-main-building" ||
        name === "technology-wing" ||
        name === "classroom-back-wall" ||
        name === "classroom-side-left" ||
        name === "classroom-side-right" ||
        name === "classroom-roof" ||
        name.startsWith("city-building-") ||
        name.startsWith("town-building-") ||
        name.startsWith("entry-portal");
      for(const mesh of this.scene.meshes){
        if(mesh instanceof Mesh && staticNames(mesh.name)){
          new PhysicsAggregate(mesh,PhysicsShapeType.BOX,{mass:0,restitution:0.02,friction:0.92},this.scene);
        }
      }

      const crate=this.scene.getMeshByName("movable-physics-crate");
      if(crate) new PhysicsAggregate(crate,PhysicsShapeType.BOX,{mass:18,restitution:0.12,friction:0.78},this.scene);
      const ball=this.scene.getMeshByName("school-volleyball");
      if(ball) new PhysicsAggregate(ball,PhysicsShapeType.SPHERE,{mass:0.45,restitution:0.72,friction:0.28},this.scene);

      const physicsBalls = [
        {name:"city-football",position:new Vector3(12,1.8,43),diameter:0.42,mass:0.42,restitution:0.72},
        {name:"workshop-bearing",position:new Vector3(22,1.3,-4),diameter:0.24,mass:0.18,restitution:0.32},
        {name:"courtyard-basketball",position:new Vector3(-8,1.8,52),diameter:0.62,mass:0.62,restitution:0.78}
      ];
      for(const item of physicsBalls){
        const ballMesh=MeshBuilder.CreateSphere(item.name,{diameter:item.diameter,segments:18},this.scene);
        ballMesh.position.copyFrom(item.position);
        ballMesh.material=this.makePBR(item.name+"-material",new Color3(0.7,0.32,0.12),0.42,0.02);
        this.shadowGenerator.addShadowCaster(ballMesh);
        new PhysicsAggregate(ballMesh,PhysicsShapeType.SPHERE,{mass:item.mass,restitution:item.restitution,friction:0.3},this.scene);
      }

      this.characterController = new PhysicsCharacterController(
        this.player.position.add(new Vector3(0,0.9,0)),
        {capsuleHeight:1.8,capsuleRadius:0.36},
        this.scene
      );
      this.characterController.maxSlopeCosine=Math.cos(48*Math.PI/180);
      this.characterController.keepDistance=0.025;
      this.characterController.onTriggerCollisionObservable.add((event)=>{
        const name=event.collider?.transformNode?.name ?? "world";
        if(name.startsWith("city-building-")||name==="school-main-building"||name==="technology-wing"){
          this.velocity.scaleInPlace(0.28);
        }
      });
      this.physicsReady=true;
    } catch (error) {
      console.warn("Havok unavailable; using the built-in kinematic fallback.",error);
      this.characterController?.dispose();
      this.characterController=undefined;
      this.physicsReady=false;
    }
  }

  private async loadSchoolAssets(): Promise<void> {
    const load = async (folder: string, file: string, position: Vector3, yaw = 0, scale = 1) => {
      try {
        const result=await SceneLoader.ImportMeshAsync("",folder,file,this.scene);
        const root=result.meshes.find(mesh=>mesh.parent===null) ?? result.meshes[0];
        if(root){
          root.position.copyFrom(position);
          root.rotation.y=yaw;
          root.scaling.setAll(scale);
        }
        result.meshes.forEach(mesh=>{
          mesh.receiveShadows=true;
          if(mesh instanceof Mesh) this.shadowGenerator.addShadowCaster(mesh);
        });
        this.importedAssets.push(file);
      } catch(error) {
        console.warn("Could not load bundled model:",file,error);
      }
    };
    await Promise.all([
      load(import.meta.env.BASE_URL + "assets/models/school-chair/","SchoolChair_01.gltf",new Vector3(-27,0.2,0.2),Math.PI,1),
      load(import.meta.env.BASE_URL + "assets/models/school-desk/","SchoolDesk_01.gltf",new Vector3(-27,0,-2.5),Math.PI,1)
    ]);
  }

  private async loadRiggedCharacters(): Promise<void> {
    const roles = [
      { id: "player", root: this.player, height: 1.72, tint: new Color3(0.82,0.88,0.92), width: 0.96 },
      { id: "akbari", root: this.actors.get("akbari")!.root, height: 1.79, tint: new Color3(0.32,0.21,0.18), width: 1.02 },
      { id: "khoei", root: this.actors.get("khoei")!.root, height: 1.76, tint: new Color3(0.22,0.43,0.51), width: 0.98 },
      { id: "rahmani", root: this.actors.get("rahmani")!.root, height: 1.73, tint: new Color3(0.2,0.42,0.3), width: 0.98 },
      { id: "zakeri", root: this.actors.get("zakeri")!.root, height: 1.77, tint: new Color3(0.39,0.4,0.42), width: 1.17 },
      { id: "tavakoli", root: this.actors.get("tavakoli")!.root, height: 1.78, tint: new Color3(0.4,0.47,0.52), width: 0.9 },
      { id: "writing", root: this.actors.get("writing")!.root, height: 1.74, tint: new Color3(0.48,0.32,0.22), width: 0.98 }
    ];
    await Promise.all(roles.map(async role => {
      await this.riggedCharacters.attach(role.id, role.root, role.height, role.tint, role.width);
      if (this.riggedCharacters.has(role.id)) {
        this.importedAssets.push("Quaternius humanoid rig: " + role.id);
      }
    }));
  }

  private createWeatherDecals(): void {
    this.puddleMaterial = this.makePBR("dynamic-puddle-material", new Color3(0.055,0.12,0.16), 0.08, 0.2);
    this.puddleMaterial.alpha = 0.08;
    this.puddleMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    const puddleLocations: Array<[number,number,number]> = [
      [-12,8,2.8],[-8,2,1.8],[5,18,2.5],[20,5,2.2],[32,-12,2.7],
      [103,8,3.8],[119,18,3.1],[145,3,2.7],[95,-4,2.4],
      [-118,-10,4.1],[-130,11,3.4],[-102,23,2.8],
      [495,-42,5.2],[525,-32,4.4],[550,0,3.6],[480,15,3.8],
      [765,-40,4.3],[820,10,3.6]
    ];
    for (const [x,z,radius] of puddleLocations) {
      const puddle=MeshBuilder.CreateDisc("rain-puddle",{radius,tessellation:32},this.scene);
      puddle.rotation.x=Math.PI/2;
      puddle.position.set(x,0.065,z);
      puddle.material=this.puddleMaterial;
      puddle.isVisible=false;
      puddle.receiveShadows=true;
      this.puddles.push(puddle);
    }

    this.cloudMaterial=new StandardMaterial("soft-cumulus-material",this.scene);
    this.cloudMaterial.diffuseColor=new Color3(0.83,0.88,0.92);
    this.cloudMaterial.emissiveColor=new Color3(0.18,0.21,0.24);
    this.cloudMaterial.alpha=0.12;
    this.cloudMaterial.disableLighting=true;
    this.cloudMaterial.backFaceCulling=false;
    for(let i=0;i<11;i++){
      const root=new TransformNode("weather-cloud-"+i,this.scene);
      root.position.set(-850+(i%4)*560,145+(i%3)*18,-500+Math.floor(i/4)*340);
      root.rotation.y=(i%3)*0.45;
      for(let j=0;j<4;j++){
        const cloud=MeshBuilder.CreateSphere("cloud-puff",{diameter:1,segments:8},this.scene);
        cloud.scaling.set(45+(j%2)*18,9+(j%3)*2,22+(j%2)*8);
        cloud.position.set((j-1.5)*22,Math.sin(j*2)*4,(j%2)*13);
        cloud.material=this.cloudMaterial;
        cloud.parent=root;
        cloud.isPickable=false;
      }
      this.clouds.push(root);
    }
  }

  private triggerLightning(): void {
    this.lightning?.dispose();
    this.lightningBolt?.dispose();
    this.lightning=new PointLight("storm-lightning",new Vector3(
      this.player.position.x+70+(Math.random()-0.5)*180,
      145,
      this.player.position.z-80+(Math.random()-0.5)*180
    ),this.scene);
    this.lightning.diffuse=new Color3(0.72,0.83,1);
    this.lightning.intensity=18;
    this.lightning.range=520;
    const x=this.lightning.position.x,z=this.lightning.position.z;
    const points=[
      new Vector3(x,145,z),
      new Vector3(x-9,108,z+6),
      new Vector3(x+4,84,z+11),
      new Vector3(x-11,48,z+19),
      new Vector3(x-5,0.8,z+22)
    ];
    this.lightningBolt=MeshBuilder.CreateLines("lightning-bolt",{points},this.scene);
    this.lightningFlash=0.18;
    this.nextLightning=this.elapsed+8+Math.random()*18;
  }

  update(dtRaw: number, input: MovementInput): void {
    const dt=Math.min(Math.max(dtRaw,0),0.05);
    this.elapsed+=dt;
    this.dayTime=(this.dayTime+dt/180)%24;
    this.city.update(dt,this.elapsed,this.windSpeed/5);
    const moveX=(input.right?1:0)-(input.left?1:0);
    const moveZ=(input.forward?1:0)-(input.back?1:0);
    const magnitude=Math.hypot(moveX,moveZ);
    const direction=magnitude>0?new Vector3(moveX/magnitude,0,moveZ/magnitude):Vector3.Zero();
    const speed=input.sprint?9.1:5.1;
    this.riggedCharacters.update("player",magnitude>0.08?(input.sprint?"run":"walk"):"idle",this.elapsed,1);
    const previousX=this.player.position.x;
    const previousZ=this.player.position.z;
    this.velocity.x+=(direction.x*speed-this.velocity.x)*Math.min(1,dt*9.5);
    this.velocity.z+=(direction.z*speed-this.velocity.z)*Math.min(1,dt*9.5);
    if(magnitude===0){
      this.velocity.x*=Math.max(0,1-dt*5);
      this.velocity.z*=Math.max(0,1-dt*5);
    }
    if(input.jump&&this.grounded){
      this.verticalVelocity=8.3;
      this.grounded=false;
    }
    this.verticalVelocity-=22.5*dt;
    const displacement=new Vector3(this.velocity.x*dt,this.verticalVelocity*dt,this.velocity.z*dt);
    if(this.characterController){
      this.characterController.moveWithCollisions(displacement);
      const resolved=this.characterController.getPosition();
      this.player.position.set(resolved.x,resolved.y-0.9,resolved.z);
    }else{
      this.player.position.x+=displacement.x;
      this.player.position.z+=displacement.z;
      for(const obstacle of this.colliders){
        const halfW=obstacle.w/2+0.48;
        const halfD=obstacle.d/2+0.48;
        const insideX=Math.abs(this.player.position.x-obstacle.x)<halfW;
        const insideZ=Math.abs(this.player.position.z-obstacle.z)<halfD;
        if(insideX&&insideZ){
          const prevInsideX=Math.abs(previousX-obstacle.x)<halfW;
          const prevInsideZ=Math.abs(previousZ-obstacle.z)<halfD;
          if(!prevInsideX) this.player.position.x=previousX;
          else if(!prevInsideZ) this.player.position.z=previousZ;
          else {
            const pushX=halfW-Math.abs(this.player.position.x-obstacle.x);
            const pushZ=halfD-Math.abs(this.player.position.z-obstacle.z);
            if(pushX<pushZ) this.player.position.x=obstacle.x+Math.sign(this.player.position.x-obstacle.x||1)*halfW;
            else this.player.position.z=obstacle.z+Math.sign(this.player.position.z-obstacle.z||1)*halfD;
          }
        }
      }
      this.player.position.y+=displacement.y;
    }
    if(this.player.position.y<=0){
      this.player.position.y=0;
      this.verticalVelocity=0;
      this.grounded=true;
    }
    this.player.position.x=Math.max(-1000,Math.min(1000,this.player.position.x));
    this.player.position.z=Math.max(-760,Math.min(760,this.player.position.z));
    if(magnitude>0.08) this.player.rotation.y=Math.atan2(this.velocity.x,this.velocity.z);
    this.updateThirdPersonCamera(dt);

    const principal=this.actors.get("zakeri");
    let principalDistance=999;
    if(principal){
      const dx=this.player.position.x-principal.root.position.x;
      const dz=this.player.position.z-principal.root.position.z;
      const dist=Math.hypot(dx,dz);
      principalDistance=dist;
      const insideSchool=this.player.position.x>-45&&this.player.position.x<45&&this.player.position.z>-10&&this.player.position.z<68;
      if(insideSchool&&input.sprint&&dist<17){
        const inv=1/Math.max(dist,0.001);
        principal.root.position.x+=dx*inv*2.7*dt;
        principal.root.position.z+=dz*inv*2.7*dt;
        if(dist<2.1&&this.principalCaughtCooldown<=0){
          this.principalCaughtCooldown=4;
          this.player.position.set(0,0,24);
          this.velocity.set(0,0,0);
          this.onCaught?.();
        }
      } else {
        const bob=Math.sin(this.elapsed*0.65)*0.35;
        principal.root.position.x=principal.start.x+bob;
        principal.root.position.z=principal.start.z+Math.sin(this.elapsed*0.42)*0.5;
      }
    }
    this.principalCaughtCooldown=Math.max(0,this.principalCaughtCooldown-dt);
    this.riggedCharacters.update("zakeri",principalDistance<17?"run":"idle",this.elapsed,principalDistance<17?1:0.6);

    for(const actor of this.actors.values()){
      if(actor.id==="zakeri") continue;
      actor.root.position.y=Math.sin(this.elapsed*1.6+actor.pace*7)*0.025;
      actor.root.rotation.y=Math.sin(this.elapsed*0.35+actor.pace*4)*0.08;
      const distance=Vector3.Distance(this.player.position,actor.root.position);
      this.riggedCharacters.update(actor.id,distance<7?"talk":"idle",this.elapsed,0.65);
    }

    if(this.weatherParticles)this.weatherParticles.emitter=this.player.position.clone();
    if(this.weather==="snow"){
      this.snowAccumulation=Math.min(1,this.snowAccumulation+dt*0.012*this.weatherIntensity);
    }else if(this.temperature>0){
      this.snowAccumulation=Math.max(0,this.snowAccumulation-dt*0.0015*(this.temperature/10));
    }
    this.snowMaterial.alpha=0.1+this.snowAccumulation*0.72;
    for(const cover of this.snowCovers)cover.isVisible=this.snowAccumulation>0.015;
    const wetWeather=this.weather==="rain"||this.weather==="storm";
    this.puddleMaterial.alpha=wetWeather?Math.min(0.7,0.12+this.weatherIntensity*0.56):Math.max(0,this.puddleMaterial.alpha-dt*0.04);
    this.puddles.forEach(puddle=>puddle.isVisible=this.puddleMaterial.alpha>0.16);
    this.clouds.forEach((cloud,index)=>{
      cloud.position.x+=dt*(0.6+this.windSpeed*0.08);
      if(cloud.position.x>1100)cloud.position.x=-1100;
      cloud.position.z+=Math.sin(this.elapsed*0.06+index)*dt*0.5;
    });
    if(this.waterMaterial){
      const storm=this.weather==="storm";
      this.waterMaterial.windForce=2.2+this.windSpeed*(storm?1.5:0.75);
      this.waterMaterial.waveHeight=storm?0.82:(wetWeather?0.48:0.25);
      this.waterMaterial.bumpHeight=storm?0.75:0.42;
      this.waterMaterial.windDirection.copyFrom(this.windDirection);
      this.waterNoise.uOffset=(this.waterNoise.uOffset+dt*0.012*this.windSpeed)%1;
      this.waterNoise.vOffset=(this.waterNoise.vOffset+dt*0.006*this.windSpeed)%1;
    }
    if(this.weather==="storm"){
      if(this.elapsed>=this.nextLightning)this.triggerLightning();
      if(this.lightningFlash>0){
        this.lightningFlash-=dt;
        if(this.lightning)this.lightning.intensity=Math.max(0,this.lightningFlash*95);
        if(this.lightningFlash<=0){
          this.lightning?.dispose();this.lightning=undefined;
          this.lightningBolt?.dispose();this.lightningBolt=undefined;
        }
      }
    }
    const lightingBucket=Math.floor(this.elapsed/5);
    if(lightingBucket!==this.lightingBucket){this.lightingBucket=lightingBucket;this.updateLighting();}
  }

  private updateLighting(): void {
    const hour=this.dayTime;
    const daylight=Math.max(0,Math.sin(((hour-6)/12)*Math.PI));
    this.sun.intensity=(0.3+1.9*daylight)*(this.weather==="storm"?0.58:1);
    this.sun.position=this.player.position.add(new Vector3(60,100,-40));
    this.sun.direction=new Vector3(-0.35,-1,0.22+Math.cos(hour/24*Math.PI*2)*0.25);
    this.sun.diffuse=Color3.Lerp(new Color3(0.95,0.52,0.32),new Color3(1,0.91,0.77),daylight);
    const nightColor=new Color3(0.045,0.075,0.12);
    const dayColor=this.temperature<0?new Color3(0.58,0.68,0.76):new Color3(0.55,0.67,0.73);
    this.scene.fogColor=Color3.Lerp(nightColor,dayColor,daylight);
    this.ambientLight.intensity=0.16+0.62*daylight;
    this.scene.fogDensity=this.weather==="fog"?0.009:(this.weather==="storm"?0.0045:(this.weather==="rain"?0.0026:0.0014));
    if(this.weather==="cloudy")this.sun.intensity*=0.78;
    this.sun.intensity*=Math.max(0.72,1-(this.temperature<0?0.08:0));
    const skyColor=Color3.Lerp(
      new Color3(0.025,0.055,0.11),
      new Color3(0.48,0.68,0.8),
      daylight
    );
    this.scene.clearColor=new Color4(skyColor.r,skyColor.g,skyColor.b,1);
    this.skyMaterial.emissiveColor=skyColor;
  }

  setWeather(type: WeatherType): void {
    this.weather=type;
    const wet=type==="rain"||type==="storm";
    const snow=type==="snow";
    const storm=type==="storm";

    this.weatherParticles?.stop();
    this.weatherParticles?.dispose();
    this.weatherParticles=undefined;

    this.roadMaterial.roughness=wet?0.2:(snow?0.7:0.93);
    this.roadMaterial.metallic=wet?0.18:0;
    this.roadMaterial.albedoColor=wet?new Color3(0.075,0.095,0.11):(snow?new Color3(0.22,0.26,0.29):new Color3(0.12,0.15,0.17));
    this.puddleMaterial.alpha=wet?0.15+this.weatherIntensity*0.48:Math.max(0.04,this.puddleMaterial.alpha);
    this.puddles.forEach(puddle=>puddle.isVisible=wet||this.puddleMaterial.alpha>0.2);
    if(this.cloudMaterial){
      const cloudAlpha:Record<WeatherType,number>={clear:0.07,cloudy:0.34,rain:0.54,storm:0.76,fog:0.62,snow:0.48};
      this.cloudMaterial.alpha=cloudAlpha[type];
      this.cloudMaterial.diffuseColor=storm?new Color3(0.32,0.38,0.48):snow?new Color3(0.78,0.84,0.91):new Color3(0.83,0.88,0.92);
      this.cloudMaterial.emissiveColor=storm?new Color3(0.035,0.045,0.07):new Color3(0.14,0.18,0.21);
    }

    if(this.waterMaterial){
      this.waterMaterial.windForce=2.2+this.windSpeed*(storm?1.5:wet?1.05:0.65);
      this.waterMaterial.waveHeight=storm?0.9:(wet?0.52:snow?0.26:0.22);
      this.waterMaterial.bumpHeight=storm?0.78:(wet?0.58:0.38);
      this.waterMaterial.windDirection.copyFrom(this.windDirection);
      this.waterMaterial.colorBlendFactor=storm?0.32:0.18;
      this.waterMaterial.waterColor=storm?new Color3(0.018,0.075,0.11):new Color3(0.035,0.19,0.24);
    }

    if(type==="clear"){
      this.scene.fogDensity=0.0012;
      if(this.temperature>0)this.snowAccumulation=Math.max(0,this.snowAccumulation-0.01);
    }else if(type==="cloudy"){
      this.scene.fogDensity=0.002;
    }else if(type==="fog"){
      this.scene.fogDensity=0.0095;
    }else if(wet||snow){
      const texture=this.makeParticleTexture(snow);
      const gpuSupported=GPUParticleSystem.IsSupported;
      const capacity=gpuSupported?(storm?48000:snow?22000:36000):(storm?3200:snow?2200:2800);
      const particles:ParticleSystem|GPUParticleSystem=gpuSupported
        ?new GPUParticleSystem("weather-"+type,{capacity,randomTextureSize:256},this.scene)
        :new ParticleSystem("weather-"+type,capacity,this.scene);
      particles.particleTexture=texture;
      particles.emitter=this.player.position.clone();
      const spread=snow?24:21;
      particles.minEmitBox=new Vector3(-spread,7,-spread);
      particles.maxEmitBox=new Vector3(spread,23,spread);
      particles.minLifeTime=snow?4.5:0.38;
      particles.maxLifeTime=snow?9:1.05;
      particles.minSize=snow?0.028:0.012;
      particles.maxSize=snow?0.115:0.045;
      particles.emitRate=(storm?2400:snow?850:1750)*this.weatherIntensity;
      particles.direction1=snow
        ?new Vector3(-0.3-this.windDirection.x*0.45,-1,-0.2-this.windDirection.y*0.45)
        :new Vector3(-0.12-this.windDirection.x*0.25,-1,-0.08-this.windDirection.y*0.25);
      particles.direction2=snow
        ?new Vector3(0.45+this.windDirection.x*0.55,-0.22,0.42+this.windDirection.y*0.55)
        :new Vector3(0.18+this.windDirection.x*0.25,-1,0.18+this.windDirection.y*0.25);
      particles.gravity=snow?new Vector3(0,-0.28,0):new Vector3(0,-11,0);
      particles.minAngularSpeed=0;
      particles.maxAngularSpeed=snow?2.8:0.32;
      particles.color1=snow?new Color4(0.9,0.96,1,0.96):new Color4(0.52,0.71,0.84,0.68);
      particles.color2=snow?new Color4(1,1,1,0.96):new Color4(0.8,0.9,1,0.55);
      particles.colorDead=new Color4(0.7,0.82,0.9,0);
      particles.start();
      this.weatherParticles=particles;
      this.scene.fogDensity=storm?0.0048:wet?0.0028:0.0022;
      if(snow)this.snowAccumulation=Math.max(this.snowAccumulation,0.08);
    }

    if(this.lightning){
      this.lightning.dispose();this.lightning=undefined;
      this.lightningBolt?.dispose();this.lightningBolt=undefined;
      this.lightningFlash=0;
    }
    this.nextLightning=this.elapsed+5+Math.random()*10;
    this.snowCovers.forEach(cover=>cover.isVisible=this.snowAccumulation>0.015);
    this.updateLighting();
  }

  setWeatherIntensity(value:number):void{
    this.weatherIntensity=Math.max(0.05,Math.min(1,Number.isFinite(value)?value:0.72));
    this.setWeather(this.weather);
  }

  setWindSpeed(value:number):void{
    this.windSpeed=Math.max(0,Math.min(20,Number.isFinite(value)?value:2.8));
    const angle=Math.PI*0.32+(this.windSpeed*0.017);
    this.windDirection.set(Math.cos(angle),Math.sin(angle));
    if(this.waterMaterial){
      this.waterMaterial.windForce=2+this.windSpeed*(this.weather==="storm"?1.5:0.7);
      this.waterMaterial.windDirection.copyFrom(this.windDirection);
    }
    if(this.weather==="rain"||this.weather==="storm"||this.weather==="snow")this.setWeather(this.weather);
  }

  setTemperature(value:number):void{
    this.temperature=Math.max(-20,Math.min(40,Number.isFinite(value)?value:14));
    if(this.temperature>0&&this.weather!=="snow"){
      this.snowAccumulation=Math.max(0,this.snowAccumulation-0.025*(this.temperature/10));
    }
    this.snowMaterial.albedoColor=this.temperature<0?new Color3(0.91,0.96,1):new Color3(0.82,0.9,0.96);
  }

  private makeParticleTexture(snow: boolean): DynamicTexture {
    const texture=new DynamicTexture(snow?"snow-flake":"rain-streak",{width:64,height:64},this.scene,true);
    const ctx=texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0,0,64,64);
    ctx.fillStyle="rgba(255,255,255,0.95)";
    if(snow){
      ctx.beginPath();ctx.arc(32,32,14,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle="rgba(255,255,255,0.85)";ctx.lineWidth=3;
      for(let a=0;a<6;a++){const angle=a*Math.PI/3;ctx.beginPath();ctx.moveTo(32,32);ctx.lineTo(32+Math.cos(angle)*22,32+Math.sin(angle)*22);ctx.stroke();}
    }else{
      ctx.fillRect(28,5,8,54);
    }
    texture.update();
    return texture;
  }

  moveToZone(zone: ZoneId): void {
    const positions:Record<ZoneId,Vector3>={
      school:new Vector3(0,0,24),
      town:new Vector3(118,0,7),
      park:new Vector3(-120,0,26),
      city:new Vector3(510,0,35),
      residential:new Vector3(180,0,190),
      industrial:new Vector3(850,0,0),
      waterfront:new Vector3(510,0,-420)
    };
    this.player.position.copyFrom(positions[zone]);
    this.characterController?.setPosition(this.player.position.add(new Vector3(0,0.9,0)));
    this.velocity.set(0,0,0);
    this.verticalVelocity=0;
  }

  getZone(): ZoneId {
    const x=this.player.position.x,z=this.player.position.z;
    if(x>=760&&x<=1000)return "industrial";
    if(x>260&&z<-330&&z>-500)return "waterfront";
    if(x>=300&&x<760)return "city";
    if(x>=150&&x<300&&z>90)return "residential";
    if(x>70&&x<190)return "town";
    if(x< -70)return "park";
    return "school";
  }

  getZoneName(): string {
    const names:Record<ZoneId,string>={
      school:"محوطهٔ مدرسه",
      town:"بازار قدیمی",
      park:"پارک رودخانه",
      city:"مرکز شهر ملاکلا",
      residential:"محلهٔ مسکونی",
      industrial:"ناحیهٔ صنعتی",
      waterfront:"ساحل رودخانه"
    };
    return names[this.getZone()];
  }

  getNearestTarget(): InteractionTarget {
    let best: InteractionTarget=null;
    let bestDistance=5.1;
    for(const actor of this.actors.values()){
      const distance=Vector3.Distance(this.player.position,actor.root.position);
      if(distance<bestDistance){
        bestDistance=distance;
        best={kind:"npc",id:actor.id,name:actor.name,distance};
      }
    }
    if(!this.screwdriverCollected && this.screwdriver.getChildMeshes().length){
      const toolPosition=this.screwdriver.getChildMeshes()[0].getAbsolutePosition();
      const distance=Vector3.Distance(this.player.position,toolPosition);
      if(distance<2.7&&distance<bestDistance){
        best={kind:"screwdriver",name:"پیچ‌گوشتی گمشده",distance};
        bestDistance=distance;
      }
    }
    const stationDistance=Vector3.Distance(this.player.position,this.stationTarget);
    if(stationDistance<4.2&&stationDistance<bestDistance){
      best={kind:"station",name:"پایانهٔ شهر",distance:stationDistance};
    }
    return best;
  }

  hideScrewdriver(): void {
    this.screwdriverCollected = true;
    this.screwdriver.getChildMeshes().forEach(mesh=>mesh.setEnabled(false));
  }

  setQuality(mode: "high"|"ultra"|"balanced"|"performance"): void {
    if(mode==="ultra"){
      this.engine.setHardwareScalingLevel(0.75);
      this.renderPipeline.samples=4;
      this.renderPipeline.bloomEnabled=true;
      this.renderPipeline.bloomWeight=0.32;
      this.renderPipeline.bloomKernel=72;
      this.renderPipeline.depthOfFieldEnabled=true;
      this.renderPipeline.chromaticAberrationEnabled=true;
      this.renderPipeline.chromaticAberration.aberrationAmount=18;
      this.renderPipeline.sharpenEnabled=true;
      this.renderPipeline.sharpen.edgeAmount=0.32;
      this.renderPipeline.imageProcessing.vignetteEnabled=true;
      this.scene.imageProcessingConfiguration.contrast=1.2;
      this.scene.imageProcessingConfiguration.exposure=1.12;
    }else if(mode==="balanced"){
      this.engine.setHardwareScalingLevel(1.05);
      this.renderPipeline.samples=2;
      this.renderPipeline.bloomEnabled=true;
      this.renderPipeline.bloomWeight=0.2;
      this.renderPipeline.depthOfFieldEnabled=false;
      this.renderPipeline.chromaticAberrationEnabled=false;
      this.renderPipeline.sharpenEnabled=true;
      this.renderPipeline.imageProcessing.vignetteEnabled=true;
      this.scene.imageProcessingConfiguration.contrast=1.08;
      this.scene.imageProcessingConfiguration.exposure=1;
    }else if(mode==="performance"){
      this.engine.setHardwareScalingLevel(1.5);
      this.renderPipeline.samples=1;
      this.renderPipeline.bloomEnabled=false;
      this.renderPipeline.depthOfFieldEnabled=false;
      this.renderPipeline.chromaticAberrationEnabled=false;
      this.renderPipeline.sharpenEnabled=false;
      this.renderPipeline.imageProcessing.vignetteEnabled=false;
      this.scene.imageProcessingConfiguration.contrast=1.02;
      this.scene.imageProcessingConfiguration.exposure=1;
    }else{
      this.engine.setHardwareScalingLevel(1);
      this.renderPipeline.samples=2;
      this.renderPipeline.bloomEnabled=true;
      this.renderPipeline.bloomWeight=0.22;
      this.renderPipeline.depthOfFieldEnabled=false;
      this.renderPipeline.chromaticAberrationEnabled=false;
      this.renderPipeline.sharpenEnabled=true;
      this.renderPipeline.imageProcessing.vignetteEnabled=true;
      this.scene.imageProcessingConfiguration.contrast=1.12;
      this.scene.imageProcessingConfiguration.exposure=1.04;
    }
    this.scene.materials.forEach(material=>{
      if(material instanceof PBRMaterial)material.environmentIntensity=mode==="ultra"?0.78:mode==="performance"?0.34:0.55;
    });
    this.engine.resize();
  }

  hasHavok(): boolean { return this.physicsReady; }
  hasImportedModels(): boolean { return this.importedAssets.length>0; }
  getImportedModels(): string[] { return [...this.importedAssets]; }
  getTimeText(): string {
    const h=Math.floor(this.dayTime);
    const m=Math.floor((this.dayTime-h)*60);
    return [h,m].map(v=>String(v).padStart(2,"0")).join(":");
  }
}