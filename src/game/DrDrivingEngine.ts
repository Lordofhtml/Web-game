import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAR_SPECS,
  CameraMode,
  CarId,
  CarSpec,
  GamePhase,
  GearMode,
  HudSnapshot,
  MISSION_SPECS,
  MissionId,
} from '../types/game';
import { DrivingAudioEngine } from './audio';
import {
  TrafficLightRig,
  VehicleRig,
  createCoinMesh,
  createFuelCanMesh,
  createStreetLampMesh,
  createTrafficLightMesh,
  createTreeMesh,
  createVehicleMesh,
} from './models';
import { ProceduralTextureSet, createProceduralTextures } from './textures';

export interface ControlInputState {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (left) .. +1 (right)
  handbrake: boolean;
}

interface TrafficActor {
  rig: VehicleRig;
  spec: CarSpec;
  x: number;
  z: number;
  laneIndex: number; // 0,1 = oncoming (+Z), 2,3 = forward (-Z)
  speedMs: number;
  targetSpeedMs: number;
  nearMissAwarded: boolean;
}

interface CollectibleActor {
  mesh: THREE.Group;
  type: 'coin' | 'fuel';
  x: number;
  z: number;
  active: boolean;
  phaseOffset: number;
}

interface CityBlock {
  group: THREE.Group;
  zCenter: number;
  trafficLights: TrafficLightRig[];
}

const ROAD_WIDTH = 16;
const LANE_CENTERS = [-6.0, -2.0, 2.0, 6.0];
const BLOCK_LENGTH = 80;
const BLOCK_COUNT = 7; // 560m corridor
const ROAD_TILE_STEP = 40; // Exact 1-repeat length for 560m / 14 repeats

// Pre-allocated scratch math helpers (zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class DrDrivingEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextIssue: (lost: boolean) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator;
  private envTexture: THREE.Texture;
  private textures: ProceduralTextureSet;
  public audio: DrivingAudioEngine;

  private sunLight: THREE.DirectionalLight;
  private roadMesh!: THREE.Mesh;
  private sidewalkLeft!: THREE.Mesh;
  private sidewalkRight!: THREE.Mesh;
  private curbLeft!: THREE.Mesh;
  private curbRight!: THREE.Mesh;
  private groundPlane!: THREE.Mesh;

  private blocks: CityBlock[] = [];
  private traffic: TrafficActor[] = [];
  private collectibles: CollectibleActor[] = [];

  private parkingZoneGroup: THREE.Group;
  private parkingBeaconLeft!: THREE.Mesh;
  private parkingBeaconRight!: THREE.Mesh;
  private parkedAheadRig: VehicleRig | null = null;
  private parkedBehindRig: VehicleRig | null = null;
  private readonly parkingBayPos = new THREE.Vector3(6.0, 0, -380);

  private playerRig: VehicleRig | null = null;
  private playerSpec: CarSpec = CAR_SPECS.metro_sedan;

  // Game & Physics State
  private phase: GamePhase = 'menu';
  private missionId: MissionId = 'speed_run';
  private carId: CarId = 'metro_sedan';
  private cameraMode: CameraMode = 'chase';
  private gear: GearMode = 'D';

  private px = 2.0;
  private pz = 0;
  private heading = 0; // 0 faces -Z
  private speedMs = 0;
  private steerAngle = 0; // -1..1 normalized wheel angle
  private prevSpeedMs = 0;
  private reverseHoldTimer = 0;
  private forwardHoldTimer = 0;
  private manualGear = false;

  private score = 0;
  private coins = 0;
  private distanceM = 0;
  private fuelPct = 100;
  private healthPct = 100;
  private timeRemainingSec = 75;
  private elapsedSec = 0;
  private nearMissCount = 0;
  private parkingProgress = 0;
  private parkingStatus: HudSnapshot['parkingStatus'] = 'none';
  private endReason = '';
  private eventBanner = '';
  private eventBannerTimer = 0;
  private collisionCooldown = 0;
  private cameraShake = 0;
  private menuOrbitAngle = 0.55;
  private trafficLightCycle = 0;

  // Camera smooth tracking state
  private camPos = new THREE.Vector3(2, 4.5, 9);
  private camLook = new THREE.Vector3(2, 1.2, -10);

  // Input state
  private input: ControlInputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
  };

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private hudEmitAccum = 0;
  private contextLost = false;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextIssue: (lost: boolean) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextIssue = onContextIssue;
    this.isSoftwareGl = detectSoftwareGl();
    this.audio = new DrivingAudioEngine();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    const skyColor = new THREE.Color(0x162235);
    this.scene.background = skyColor;
    this.scene.fog = new THREE.FogExp2(0x162235, 0.0085);

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.15, 340);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.pmremGenerator.dispose();

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Warm/cool balanced outdoor urban dusk rig
    const hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x334155, 0.85);
    this.scene.add(hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sunLight.position.set(24, 38, 18);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.parkingZoneGroup = new THREE.Group();
    this.scene.add(this.parkingZoneGroup);

    this.buildRoadEnvironment();
    this.buildCityBlocks();
    this.buildParkingBayZone();
    this.buildTrafficPool();
    this.buildCollectiblePool();
    this.spawnPlayerCar(this.carId);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.resetWorldState('menu');

    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.onContextIssue(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.onContextIssue(false);
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  };

  private buildRoadEnvironment(): void {
    const roadLen = 560;

    // Extended surrounding urban terrain (no void)
    const groundGeo = new THREE.PlaneGeometry(520, 680);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x1a222d,
      roughness: 0.95,
      metalness: 0.0,
    });
    this.groundPlane = new THREE.Mesh(groundGeo, groundMat);
    this.groundPlane.rotation.x = -Math.PI / 2;
    this.groundPlane.position.y = -0.04;
    this.groundPlane.receiveShadow = true;
    this.scene.add(this.groundPlane);

    // 4-lane asphalt road
    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, roadLen);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadAlbedo,
      roughnessMap: this.textures.roadRoughness,
      roughness: 0.88,
      metalness: 0.05,
    });
    this.roadMesh = new THREE.Mesh(roadGeo, roadMat);
    this.roadMesh.rotation.x = -Math.PI / 2;
    this.roadMesh.position.y = 0;
    this.roadMesh.receiveShadow = true;
    this.scene.add(this.roadMesh);

    // Concrete curbs (raised slightly above road)
    const curbGeo = new THREE.BoxGeometry(0.65, 0.16, roadLen);
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.85,
      metalness: 0.05,
    });
    this.curbLeft = new THREE.Mesh(curbGeo, curbMat);
    this.curbLeft.position.set(-ROAD_WIDTH * 0.5 - 0.325, 0.08, 0);
    this.curbLeft.receiveShadow = true;
    this.curbRight = new THREE.Mesh(curbGeo, curbMat);
    this.curbRight.position.set(ROAD_WIDTH * 0.5 + 0.325, 0.08, 0);
    this.curbRight.receiveShadow = true;
    this.scene.add(this.curbLeft, this.curbRight);

    // Sidewalks
    const swGeo = new THREE.PlaneGeometry(10, roadLen);
    const swMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkAlbedo,
      roughness: 0.85,
      metalness: 0.04,
    });
    this.sidewalkLeft = new THREE.Mesh(swGeo, swMat);
    this.sidewalkLeft.rotation.x = -Math.PI / 2;
    this.sidewalkLeft.position.set(-ROAD_WIDTH * 0.5 - 5.65, 0.14, 0);
    this.sidewalkLeft.receiveShadow = true;

    this.sidewalkRight = new THREE.Mesh(swGeo, swMat);
    this.sidewalkRight.rotation.x = -Math.PI / 2;
    this.sidewalkRight.position.set(ROAD_WIDTH * 0.5 + 5.65, 0.14, 0);
    this.sidewalkRight.receiveShadow = true;
    this.scene.add(this.sidewalkLeft, this.sidewalkRight);
  }

  private buildCityBlocks(): void {
    const facadeMats = this.textures.buildingFacades.map(
      (tex) =>
        new THREE.MeshStandardMaterial({
          map: tex,
          roughness: 0.52,
          metalness: 0.25,
        })
    );
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.8,
      metalness: 0.15,
    });
    const crosswalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.crosswalkAlbedo,
      transparent: true,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    for (let i = 0; i < BLOCK_COUNT; i++) {
      const blockGroup = new THREE.Group();
      const zCenter = (i - 4) * BLOCK_LENGTH;
      blockGroup.position.z = zCenter;
      const trafficLights: TrafficLightRig[] = [];

      // Buildings on both sides (3 per side per 80m block)
      for (const side of [-1, 1]) {
        for (let b = 0; b < 3; b++) {
          const bWidth = 14 + ((i * 5 + b * 3) % 7);
          const bDepth = 20 + ((i * 3 + b * 7) % 5);
          const bHeight = 16 + ((i * 11 + b * 13 + (side > 0 ? 7 : 0)) % 24);
          const mat = facadeMats[(i + b + (side > 0 ? 2 : 0)) % facadeMats.length];

          const buildingGroup = new THREE.Group();
          const bX = side * (ROAD_WIDTH * 0.5 + 11.5 + bWidth * 0.5);
          const bZ = -26 + b * 26;
          buildingGroup.position.set(bX, 0, bZ);

          const body = new THREE.Mesh(new THREE.BoxGeometry(bWidth, bHeight, bDepth), mat);
          body.position.y = bHeight * 0.5;
          body.receiveShadow = true;

          const parapet = new THREE.Mesh(new THREE.BoxGeometry(bWidth + 0.4, 0.7, bDepth + 0.4), roofMat);
          parapet.position.y = bHeight + 0.35;

          const hvac = new THREE.Mesh(new THREE.BoxGeometry(bWidth * 0.34, 1.4, bDepth * 0.28), roofMat);
          hvac.position.set(side * -1.2, bHeight + 1.0, 0);

          buildingGroup.add(body, parapet, hvac);
          blockGroup.add(buildingGroup);
        }

        // 2 street lamps per side per 80m block
        for (const lz of [-20, 20]) {
          const lamp = createStreetLampMesh();
          lamp.position.set(side * (ROAD_WIDTH * 0.5 + 1.15), 0.14, lz);
          if (side > 0) {
            lamp.rotation.y = Math.PI;
          }
          blockGroup.add(lamp);
        }

        // 2 urban trees per side per block
        for (const tz of [-35, 5]) {
          const tree = createTreeMesh(this.textures.contactShadow);
          tree.position.set(side * (ROAD_WIDTH * 0.5 + 3.2), 0.14, tz);
          const s = 0.88 + ((i + Math.abs(tz)) % 4) * 0.08;
          tree.scale.setScalar(s);
          blockGroup.add(tree);
        }
      }

      // Crosswalk & Traffic Light every 2nd block
      if (i % 2 === 0) {
        const cw = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH - 0.6, 3.6), crosswalkMat);
        cw.rotation.x = -Math.PI / 2;
        cw.position.set(0, 0.02, 0);
        blockGroup.add(cw);

        const tlRight = createTrafficLightMesh();
        tlRight.group.position.set(ROAD_WIDTH * 0.5 + 0.9, 0.14, -2.8);
        tlRight.group.rotation.y = Math.PI;
        blockGroup.add(tlRight.group);
        trafficLights.push(tlRight);

        const tlLeft = createTrafficLightMesh();
        tlLeft.group.position.set(-ROAD_WIDTH * 0.5 - 0.9, 0.14, 2.8);
        blockGroup.add(tlLeft.group);
        trafficLights.push(tlLeft);
      }

      this.scene.add(blockGroup);
      this.blocks.push({ group: blockGroup, zCenter, trafficLights });
    }
  }

  private buildParkingBayZone(): void {
    this.parkingZoneGroup.position.copy(this.parkingBayPos);

    const bayPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 7.6),
      new THREE.MeshBasicMaterial({
        map: this.textures.parkingAlbedo,
        transparent: true,
        depthWrite: false,
      })
    );
    bayPlane.rotation.x = -Math.PI / 2;
    bayPlane.position.y = 0.03;
    this.parkingZoneGroup.add(bayPlane);

    // Illuminated corner guide pylons
    const postGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.1, 10);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    this.parkingBeaconLeft = new THREE.Mesh(postGeo, postMat);
    this.parkingBeaconLeft.position.set(-1.75, 0.55, -3.9);
    this.parkingBeaconRight = new THREE.Mesh(postGeo, postMat);
    this.parkingBeaconRight.position.set(1.75, 0.55, -3.9);
    const rearL = new THREE.Mesh(postGeo, postMat);
    rearL.position.set(-1.75, 0.55, 3.9);
    const rearR = new THREE.Mesh(postGeo, postMat);
    rearR.position.set(1.75, 0.55, 3.9);
    this.parkingZoneGroup.add(this.parkingBeaconLeft, this.parkingBeaconRight, rearL, rearR);

    // Parked obstacle vehicles bounding the parking bay (classic Dr. Driving parallel/inline bay)
    this.parkedAheadRig = createVehicleMesh(CAR_SPECS.urban_suv, this.textures.contactShadow, this.isSoftwareGl, false);
    this.parkedAheadRig.group.position.set(0, 0, -9.8);
    this.parkingZoneGroup.add(this.parkedAheadRig.group);

    this.parkedBehindRig = createVehicleMesh(CAR_SPECS.city_cab, this.textures.contactShadow, this.isSoftwareGl, false);
    this.parkedBehindRig.group.position.set(0, 0, 9.8);
    this.parkingZoneGroup.add(this.parkedBehindRig.group);

    this.parkingZoneGroup.visible = false;
  }

  private buildTrafficPool(): void {
    const specList: CarSpec[] = [
      CAR_SPECS.metro_sedan,
      CAR_SPECS.city_cab,
      CAR_SPECS.urban_suv,
      CAR_SPECS.apex_coupe,
    ];
    const paletteColors = [0x64748b, 0xf59e0b, 0x0ea5e9, 0xe11d48, 0x10b981, 0xcbd5e1, 0x475569];

    for (let i = 0; i < 14; i++) {
      const base = specList[i % specList.length];
      const spec: CarSpec = {
        ...base,
        colorHex: base.isTaxi ? base.colorHex : paletteColors[i % paletteColors.length],
      };
      const rig = createVehicleMesh(spec, this.textures.contactShadow, this.isSoftwareGl, false);
      const laneIndex = i % 4;
      const isOncoming = laneIndex < 2;
      rig.group.rotation.y = isOncoming ? Math.PI : 0;

      const z = -45 - i * 24;
      const x = LANE_CENTERS[laneIndex];
      rig.group.position.set(x, 0, z);
      this.scene.add(rig.group);

      const targetSpeedMs = isOncoming ? 13 + (i % 4) * 2.2 : 11 + (i % 4) * 2.0;
      this.traffic.push({
        rig,
        spec,
        x,
        z,
        laneIndex,
        speedMs: targetSpeedMs,
        targetSpeedMs,
        nearMissAwarded: false,
      });
    }
  }

  private buildCollectiblePool(): void {
    for (let i = 0; i < 16; i++) {
      const mesh = createCoinMesh();
      this.scene.add(mesh);
      this.collectibles.push({
        mesh,
        type: 'coin',
        x: LANE_CENTERS[2 + (i % 2)],
        z: -32 - i * 22,
        active: true,
        phaseOffset: i * 0.7,
      });
    }
    for (let i = 0; i < 4; i++) {
      const mesh = createFuelCanMesh();
      this.scene.add(mesh);
      this.collectibles.push({
        mesh,
        type: 'fuel',
        x: LANE_CENTERS[i % 4],
        z: -90 - i * 115,
        active: true,
        phaseOffset: i * 1.1,
      });
    }
  }

  public spawnPlayerCar(carId: CarId): void {
    this.carId = carId;
    this.playerSpec = CAR_SPECS[carId];
    if (this.playerRig) {
      this.scene.remove(this.playerRig.group);
    }
    this.playerRig = createVehicleMesh(this.playerSpec, this.textures.contactShadow, this.isSoftwareGl, true);
    this.scene.add(this.playerRig.group);
    this.playerRig.group.position.set(this.px, 0, this.pz);
    this.playerRig.group.rotation.y = this.heading;
    this.emitHud();
  }

  public startMission(missionId: MissionId, carId: CarId): void {
    this.audio.unlock();
    if (carId !== this.carId || !this.playerRig) {
      this.spawnPlayerCar(carId);
    }
    this.missionId = missionId;
    this.resetWorldState('playing');
  }

  public restartMission(): void {
    this.audio.unlock();
    this.resetWorldState('playing');
  }

  public setPhase(nextPhase: GamePhase): void {
    this.phase = nextPhase;
    if (nextPhase === 'menu') {
      this.resetWorldState('menu');
    } else {
      this.emitHud();
    }
  }

  public setGear(gear: GearMode): void {
    this.gear = gear;
    this.manualGear = true;
    this.reverseHoldTimer = 0;
    this.forwardHoldTimer = 0;
    this.emitHud();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitHud();
  }

  public setInput(next: Partial<ControlInputState>): void {
    Object.assign(this.input, next);
  }

  private resetWorldState(targetPhase: GamePhase): void {
    const mission = MISSION_SPECS[this.missionId];
    this.phase = targetPhase;
    this.gear = 'D';
    this.px = 2.0;
    this.pz = 0;
    this.heading = 0;
    this.speedMs = 0;
    this.prevSpeedMs = 0;
    this.steerAngle = 0;
    this.reverseHoldTimer = 0;
    this.forwardHoldTimer = 0;
    this.manualGear = false;

    this.score = 0;
    this.coins = 0;
    this.distanceM = 0;
    this.fuelPct = mission.startingFuelPct;
    this.healthPct = 100;
    this.timeRemainingSec = mission.timeLimitSec;
    this.elapsedSec = 0;
    this.nearMissCount = 0;
    this.parkingProgress = 0;
    this.parkingStatus = mission.hasParkingGoal ? 'approaching' : 'none';
    this.endReason = '';
    this.eventBanner = '';
    this.eventBannerTimer = 0;
    this.collisionCooldown = 0;
    this.cameraShake = 0;

    // Reset player rig
    if (this.playerRig) {
      this.playerRig.group.position.set(this.px, 0, this.pz);
      this.playerRig.group.rotation.y = this.heading;
      this.playerRig.bodyPivot.rotation.set(0, 0, 0);
    }

    // Reset city block positions around z=0
    this.blocks.forEach((b, idx) => {
      b.zCenter = (idx - 4) * BLOCK_LENGTH;
      b.group.position.z = b.zCenter;
    });

    // Reset road & ground
    this.roadMesh.position.z = 0;
    this.sidewalkLeft.position.z = 0;
    this.sidewalkRight.position.z = 0;
    this.curbLeft.position.z = 0;
    this.curbRight.position.z = 0;
    this.groundPlane.position.z = 0;

    // Parking bay visibility
    this.parkingZoneGroup.visible = mission.hasParkingGoal;

    // Reset traffic
    const activeCount = Math.max(4, Math.round(this.traffic.length * mission.trafficDensity));
    this.traffic.forEach((t, i) => {
      const enabled = i < activeCount;
      t.rig.group.visible = enabled;
      const isOncoming = t.laneIndex < 2;
      t.x = LANE_CENTERS[t.laneIndex];
      // Keep parking bay area clear in parking_pro
      let z = -36 - i * 26;
      if (mission.hasParkingGoal && t.laneIndex === 3 && Math.abs(z - this.parkingBayPos.z) < 35) {
        z -= 65;
      }
      t.z = z;
      t.speedMs = t.targetSpeedMs;
      t.nearMissAwarded = false;
      t.rig.group.position.set(t.x, 0, t.z);
      t.rig.group.rotation.y = isOncoming ? Math.PI : 0;
    });

    // Reset collectibles
    this.collectibles.forEach((c, i) => {
      c.active = true;
      c.mesh.visible = true;
      if (c.type === 'coin') {
        c.x = LANE_CENTERS[2 + (i % 2)];
        c.z = -30 - i * 24;
      } else {
        c.x = LANE_CENTERS[i % 4];
        c.z = -85 - (i % 4) * 110;
      }
      if (mission.hasParkingGoal && Math.abs(c.z - this.parkingBayPos.z) < 25) {
        c.x = LANE_CENTERS[2];
      }
      c.mesh.position.set(c.x, 0.72, c.z);
    });

    this.camPos.set(this.px, 3.6, this.pz + 7.8);
    this.camLook.set(this.px, 1.2, this.pz - 12);
    this.emitHud();
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;

    if (!this.contextLost) {
      this.updateSimulation(dt, now * 0.001);
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextTick();
  };

  private updateSimulation(dt: number, elapsedTotal: number): void {
    const mission = MISSION_SPECS[this.missionId];

    // Traffic light cycle (6s green, 2s amber, 6s red)
    this.trafficLightCycle = (this.trafficLightCycle + dt) % 14;
    const lightState =
      this.trafficLightCycle < 6 ? 'green' : this.trafficLightCycle < 8 ? 'amber' : 'red';
    for (const block of this.blocks) {
      for (const tl of block.trafficLights) {
        tl.greenMat.emissiveIntensity = lightState === 'green' ? 1.8 : 0.08;
        tl.amberMat.emissiveIntensity = lightState === 'amber' ? 1.8 : 0.08;
        tl.redMat.emissiveIntensity = lightState === 'red' ? 1.8 : 0.08;
      }
    }

    if (this.phase === 'menu') {
      this.menuOrbitAngle += dt * 0.28;
      const radius = 6.2;
      _camDesiredPos.set(
        this.px + Math.sin(this.menuOrbitAngle) * radius,
        2.35,
        this.pz + Math.cos(this.menuOrbitAngle) * radius
      );
      _camDesiredLook.set(this.px, 0.85, this.pz - 0.3);
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camDesiredPos.x, 5, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camDesiredPos.y, 5, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camDesiredPos.z, 5, dt);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(_camDesiredLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 6, dt);
      this.camera.updateProjectionMatrix();
      this.audio.updateEngine(0, 0, false);
      return;
    }

    if (this.phase !== 'playing') {
      this.audio.updateEngine(0, 0, false);
      this.updateCamera(dt);
      return;
    }

    // Active Gameplay Simulation
    this.elapsedSec += dt;
    if (this.collisionCooldown > 0) this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 3.5);
    if (this.eventBannerTimer > 0) {
      this.eventBannerTimer -= dt;
      if (this.eventBannerTimer <= 0) this.eventBanner = '';
    }

    if (mission.timeLimitSec > 0) {
      this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
      if (this.timeRemainingSec <= 0) {
        this.finishGame('gameover', 'Time Expired');
        return;
      }
    }

    // Smooth steering input damping
    const steerTarget = this.input.steer;
    const steerRate = Math.abs(steerTarget) > 0.05 ? 9.5 : 11.0;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, steerTarget, steerRate, dt);

    // Auto-shift convenience when user hasn't manually locked D/R on the shifter
    if (!this.manualGear) {
      if (this.gear === 'D' && Math.abs(this.speedMs) < 0.35 && this.input.brake > 0.5 && this.input.throttle < 0.1) {
        this.reverseHoldTimer += dt;
        if (this.reverseHoldTimer > 0.32) {
          this.gear = 'R';
          this.reverseHoldTimer = 0;
        }
      } else {
        this.reverseHoldTimer = 0;
      }

      if (this.gear === 'R' && Math.abs(this.speedMs) < 0.35 && this.input.throttle > 0.5 && this.input.brake < 0.1) {
        this.forwardHoldTimer += dt;
        if (this.forwardHoldTimer > 0.32) {
          this.gear = 'D';
          this.forwardHoldTimer = 0;
        }
      } else {
        this.forwardHoldTimer = 0;
      }
    }

    // Longitudinal acceleration
    const topForwardMs = this.playerSpec.topSpeedKmh / 3.6;
    const topReverseMs = 11.5; // ~41 km/h reverse
    const accelForce = this.playerSpec.accel;
    const brakeForce = this.playerSpec.braking;

    if (this.gear === 'D') {
      if (this.input.throttle > 0) {
        const powerCurve = 1.0 - 0.38 * Math.min(1, Math.max(0, this.speedMs) / topForwardMs);
        this.speedMs += this.input.throttle * accelForce * powerCurve * dt;
      }
      if (this.input.brake > 0) {
        if (this.speedMs > 0) {
          this.speedMs = Math.max(0, this.speedMs - this.input.brake * brakeForce * dt);
        } else {
          this.speedMs = Math.min(0, this.speedMs + this.input.brake * brakeForce * dt);
        }
      }
    } else {
      // Gear R: brake pedal acts as gas in reverse OR gas pedal drives in reverse if user expects Gas = move in current gear!
      // In Dr. Driving, Gas pedal moves the car in the selected gear (D forward, R backward), while Brake pedal always slows/stops.
      if (this.input.throttle > 0) {
        this.speedMs -= this.input.throttle * accelForce * 0.65 * dt;
      } else if (this.input.brake > 0 && Math.abs(this.speedMs) < 0.2) {
        // Also allow holding Brake/Down to creep backward if user uses arrow down
        this.speedMs -= this.input.brake * accelForce * 0.55 * dt;
      } else if (this.input.brake > 0) {
        this.speedMs = Math.min(0, this.speedMs + this.input.brake * brakeForce * dt);
      }
    }

    if (this.input.handbrake) {
      const decel = brakeForce * 1.25 * dt;
      if (this.speedMs > 0) this.speedMs = Math.max(0, this.speedMs - decel);
      else if (this.speedMs < 0) this.speedMs = Math.min(0, this.speedMs + decel);
    }

    // Rolling resistance + aerodynamic drag
    const drag = 0.72 + 0.0085 * this.speedMs * this.speedMs;
    if (this.input.throttle < 0.05 && !(this.gear === 'R' && this.input.brake > 0.1)) {
      if (this.speedMs > 0) this.speedMs = Math.max(0, this.speedMs - drag * dt);
      else if (this.speedMs < 0) this.speedMs = Math.min(0, this.speedMs + drag * dt);
    }
    this.speedMs = THREE.MathUtils.clamp(this.speedMs, -topReverseMs, topForwardMs);

    // Ackermann-inspired steering kinematics
    const absSpeed = Math.abs(this.speedMs);
    const lowSpeedAuthority = Math.min(1, absSpeed / 4.2);
    const highSpeedStability = 1.0 / (1.0 + absSpeed * 0.024);
    const turnRate = -this.steerAngle * 2.15 * this.playerSpec.handling * lowSpeedAuthority * highSpeedStability;
    const speedSign = this.speedMs >= 0 ? 1 : -1;
    this.heading += turnRate * speedSign * dt;

    // Update position
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    this.px += fwdX * this.speedMs * dt;
    this.pz += fwdZ * this.speedMs * dt;

    // Curb boundaries (prevent leaving avenue)
    const maxRoadX = ROAD_WIDTH * 0.5 - this.playerSpec.width * 0.5 - 0.15;
    if (this.px < -maxRoadX) {
      this.px = -maxRoadX;
      this.heading = THREE.MathUtils.damp(this.heading, 0, 8, dt);
      this.speedMs *= 0.94;
    } else if (this.px > maxRoadX) {
      this.px = maxRoadX;
      this.heading = THREE.MathUtils.damp(this.heading, 0, 8, dt);
      this.speedMs *= 0.94;
    }

    // Distance & Fuel & Score
    this.distanceM = Math.max(0, -this.pz);
    if (absSpeed > 1.0) {
      this.score += absSpeed * dt * 1.8;
    }

    // Fuel consumption
    const fuelRate =
      (0.28 + this.input.throttle * 1.45 + (absSpeed / topForwardMs) * 0.85) /
      this.playerSpec.fuelEfficiency;
    const fuelMult = this.missionId === 'fuel_saver' ? 1.65 : 0.45;
    this.fuelPct = Math.max(0, this.fuelPct - fuelRate * fuelMult * dt);
    if (this.fuelPct <= 0) {
      this.finishGame('gameover', 'Out of Fuel');
      return;
    }

    // Update player 3D rig (wheels spin, front wheels turn, suspension roll/pitch, brake lights)
    if (this.playerRig) {
      this.playerRig.group.position.set(this.px, 0, this.pz);
      this.playerRig.group.rotation.y = this.heading;

      const accelG = (this.speedMs - this.prevSpeedMs) / Math.max(0.001, dt);
      this.prevSpeedMs = this.speedMs;
      const latG = turnRate * this.speedMs * 0.12;
      this.playerRig.bodyPivot.rotation.z = THREE.MathUtils.damp(
        this.playerRig.bodyPivot.rotation.z,
        THREE.MathUtils.clamp(-latG * 0.04, -0.09, 0.09),
        10,
        dt
      );
      this.playerRig.bodyPivot.rotation.x = THREE.MathUtils.damp(
        this.playerRig.bodyPivot.rotation.x,
        THREE.MathUtils.clamp(accelG * 0.004, -0.05, 0.05),
        10,
        dt
      );

      const wheelCircumference = 2 * Math.PI * 0.34;
      const wheelDeltaRot = (this.speedMs * dt) / wheelCircumference * Math.PI * 2;
      for (const w of this.playerRig.wheels) {
        w.rotation.x -= wheelDeltaRot;
      }
      for (const fp of this.playerRig.frontWheelPivots) {
        fp.rotation.y = -this.steerAngle * 0.44;
      }
      this.playerRig.steeringWheelPivot.rotation.z = -this.steerAngle * 2.1;

      const isBraking = this.input.brake > 0.1 || this.input.handbrake;
      this.playerRig.brakeLightMat.emissiveIntensity = isBraking ? 2.4 : 0.55;
    }

    // Update audio engine
    const speedKmh = absSpeed * 3.6;
    this.audio.updateEngine(speedKmh, this.input.throttle, true);

    // Recycle road, sidewalks, terrain, and city blocks around player Z
    this.updateCorridor();
    this.updateTraffic(dt, mission.hasParkingGoal);
    this.updateCollectibles(dt, elapsedTotal);
    this.checkParkingMission(dt, mission);

    // Check distance-based mission victory
    if (!mission.hasParkingGoal && mission.targetDistanceM > 0 && this.distanceM >= mission.targetDistanceM) {
      const timeBonus = Math.round(this.timeRemainingSec * 25);
      this.score += 1000 + timeBonus;
      this.finishGame('victory', `Destination Reached (+${timeBonus} Time Bonus)`);
      return;
    }

    // Move directional shadow frustum with player
    this.sunLight.position.set(this.px + 24, 38, this.pz + 18);
    this.sunLight.target.position.set(this.px, 0, this.pz - 12);

    this.updateCamera(dt);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateCorridor(): void {
    const snappedZ = Math.round(this.pz / ROAD_TILE_STEP) * ROAD_TILE_STEP;
    this.roadMesh.position.z = snappedZ;
    this.sidewalkLeft.position.z = snappedZ;
    this.sidewalkRight.position.z = snappedZ;
    this.curbLeft.position.z = snappedZ;
    this.curbRight.position.z = snappedZ;
    this.groundPlane.position.z = snappedZ;

    const totalSpan = BLOCK_LENGTH * BLOCK_COUNT;
    for (const block of this.blocks) {
      while (block.zCenter > this.pz + BLOCK_LENGTH * 2.2) {
        block.zCenter -= totalSpan;
        block.group.position.z = block.zCenter;
      }
      while (block.zCenter < this.pz - BLOCK_LENGTH * 4.8) {
        block.zCenter += totalSpan;
        block.group.position.z = block.zCenter;
      }
    }
  }

  private updateTraffic(dt: number, hasParkingGoal: boolean): void {
    const playerHalfW = this.playerSpec.width * 0.44;
    const playerHalfL = this.playerSpec.length * 0.45;

    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (!t.rig.group.visible) continue;

      const isOncoming = t.laneIndex < 2;
      const dir = isOncoming ? 1 : -1;

      // Simple headway check against other cars in same lane
      let desiredSpeed = t.targetSpeedMs;
      for (let j = 0; j < this.traffic.length; j++) {
        if (i === j) continue;
        const other = this.traffic[j];
        if (!other.rig.group.visible || other.laneIndex !== t.laneIndex) continue;
        const dz = (other.z - t.z) * dir;
        if (dz > 0 && dz < 16) {
          desiredSpeed = Math.min(desiredSpeed, other.speedMs * 0.9);
        }
      }

      // Avoid entering the parking bay obstacle cars
      if (hasParkingGoal && t.laneIndex === 3 && Math.abs(t.z - this.parkingBayPos.z) < 28) {
        t.z = this.parkingBayPos.z - 45;
      }

      t.speedMs = THREE.MathUtils.damp(t.speedMs, desiredSpeed, 3.5, dt);
      t.z += dir * t.speedMs * dt;

      // Recycle AI cars that go far behind or far ahead
      if (t.z > this.pz + 95 || t.z < this.pz - 270) {
        t.z = isOncoming ? this.pz - 230 - Math.random() * 60 : this.pz - 170 - Math.random() * 80;
        if (hasParkingGoal && t.laneIndex === 3 && Math.abs(t.z - this.parkingBayPos.z) < 34) {
          t.z = this.parkingBayPos.z - 50;
        }
        t.nearMissAwarded = false;
      }

      t.rig.group.position.set(t.x, 0, t.z);
      const wheelRot = (t.speedMs * dt) / (2 * Math.PI * 0.34) * Math.PI * 2;
      for (const w of t.rig.wheels) {
        w.rotation.x -= wheelRot;
      }

      // Collision & Near-miss detection with player
      const dx = Math.abs(this.px - t.x);
      const dz = Math.abs(this.pz - t.z);
      const hitW = playerHalfW + t.spec.width * 0.44;
      const hitL = playerHalfL + t.spec.length * 0.45;

      if (dx < hitW && dz < hitL) {
        if (this.collisionCooldown <= 0) {
          this.handleVehicleCollision(t.x, t.z);
        }
      } else if (
        !t.nearMissAwarded &&
        Math.abs(this.speedMs) > 12.5 &&
        dz < hitL + 0.6 &&
        dx < hitW + 1.05
      ) {
        t.nearMissAwarded = true;
        this.nearMissCount += 1;
        this.score += 150;
        this.showBanner('Near Miss +150');
      }
    }

    // Check parked cars around the parking bay
    if (hasParkingGoal) {
      const bayCarsZ = [this.parkingBayPos.z - 9.8, this.parkingBayPos.z + 9.8];
      for (const bz of bayCarsZ) {
        const dx = Math.abs(this.px - this.parkingBayPos.x);
        const dz = Math.abs(this.pz - bz);
        if (dx < playerHalfW + 0.88 && dz < playerHalfL + 2.0) {
          if (this.collisionCooldown <= 0) {
            this.handleVehicleCollision(this.parkingBayPos.x, bz);
          }
        }
      }
    }
  }

  private handleVehicleCollision(otherX: number, otherZ: number): void {
    this.collisionCooldown = 0.85;
    this.cameraShake = 1.0;
    this.audio.playCrash();

    const impactDmg = Math.min(42, Math.max(18, Math.round(Math.abs(this.speedMs) * 1.4)));
    this.healthPct = Math.max(0, this.healthPct - impactDmg);
    this.speedMs = -this.speedMs * 0.25;

    // Separate horizontally so vehicles don't stay stuck
    const pushX = this.px >= otherX ? 0.65 : -0.65;
    const pushZ = this.pz >= otherZ ? 0.8 : -0.8;
    this.px = THREE.MathUtils.clamp(this.px + pushX, -6.8, 6.8);
    this.pz += pushZ;

    this.showBanner(`Impact -${impactDmg}% Hull`);

    if (this.healthPct <= 0) {
      this.finishGame('gameover', 'Vehicle Disabled in Collision');
    }
  }

  private updateCollectibles(dt: number, elapsedTotal: number): void {
    for (const c of this.collectibles) {
      if (c.active) {
        c.mesh.rotation.y += dt * 2.2;
        c.mesh.position.y = 0.72 + Math.sin(elapsedTotal * 3.2 + c.phaseOffset) * 0.14;

        const dx = this.px - c.x;
        const dz = this.pz - c.z;
        if (dx * dx + dz * dz < 4.2) {
          c.active = false;
          c.mesh.visible = false;
          if (c.type === 'coin') {
            this.coins += 1;
            this.score += 100;
            this.audio.playCoin();
            this.showBanner('Coin +100');
          } else {
            this.fuelPct = Math.min(100, this.fuelPct + 28);
            this.score += 120;
            this.audio.playFuel();
            this.showBanner('Fuel +28%');
          }
        }
      }

      // Recycle collectibles ahead
      if (!c.active || c.z > this.pz + 30) {
        c.active = true;
        c.mesh.visible = true;
        c.z = this.pz - 220 - Math.random() * 140;
        c.x = c.type === 'coin' ? LANE_CENTERS[2 + Math.floor(Math.random() * 2)] : LANE_CENTERS[Math.floor(Math.random() * 4)];
        if (MISSION_SPECS[this.missionId].hasParkingGoal && Math.abs(c.z - this.parkingBayPos.z) < 25) {
          c.x = LANE_CENTERS[2];
        }
        c.mesh.position.set(c.x, 0.72, c.z);
      }
    }
  }

  private checkParkingMission(dt: number, mission: (typeof MISSION_SPECS)[MissionId]): void {
    if (!mission.hasParkingGoal) {
      this.parkingStatus = 'none';
      this.parkingProgress = 0;
      return;
    }

    const dx = Math.abs(this.px - this.parkingBayPos.x);
    const dz = Math.abs(this.pz - this.parkingBayPos.z);
    const dist = Math.hypot(dx, dz);

    // Check alignment (either forward 0 or reverse PI)
    const normHeading = Math.abs(((this.heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
    const forwardErr = Math.min(normHeading, Math.abs(normHeading - Math.PI * 2));
    const reverseErr = Math.abs(normHeading - Math.PI);
    const aligned = Math.min(forwardErr, reverseErr) < 0.28;

    const beaconPulse = 0.7 + 0.5 * Math.sin(this.elapsedSec * 5);
    (this.parkingBeaconLeft.material as THREE.MeshStandardMaterial).emissiveIntensity = beaconPulse;

    if (dx < 1.15 && dz < 2.25 && aligned) {
      if (Math.abs(this.speedMs) < 0.8) {
        this.parkingStatus = 'hold';
        this.parkingProgress = Math.min(1, this.parkingProgress + dt / 1.3);
        if (this.parkingProgress >= 1) {
          const bonus = Math.round(this.timeRemainingSec * 30);
          this.score += 1500 + bonus;
          this.finishGame('victory', `Parked Cleanly (+${bonus} Precision Bonus)`);
        }
      } else {
        this.parkingStatus = 'aligning';
        this.parkingProgress = Math.max(0, this.parkingProgress - dt * 0.8);
      }
    } else if (dist < 28) {
      this.parkingStatus = 'aligning';
      this.parkingProgress = Math.max(0, this.parkingProgress - dt * 1.2);
    } else {
      this.parkingStatus = 'approaching';
      this.parkingProgress = 0;
    }
  }

  private updateCamera(dt: number): void {
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    const speedRatio = Math.min(1, Math.abs(this.speedMs) / 45);
    let targetFov = 60;

    if (this.cameraMode === 'chase') {
      const distBack = 7.4 + speedRatio * 1.1;
      const height = 3.35 + speedRatio * 0.25;
      _camDesiredPos.set(this.px - fwdX * distBack, height, this.pz - fwdZ * distBack);
      _camDesiredLook.set(this.px + fwdX * 12, 1.25, this.pz + fwdZ * 12);
      targetFov = 60 + speedRatio * 11;
    } else if (this.cameraMode === 'hood') {
      _camDesiredPos.set(this.px + fwdX * 0.55, 1.46, this.pz + fwdZ * 0.55);
      _camDesiredLook.set(this.px + fwdX * 22, 1.15, this.pz + fwdZ * 22);
      targetFov = 66 + speedRatio * 9;
    } else {
      // Cockpit view behind steering wheel
      const seatLat = -this.playerSpec.width * 0.19;
      const seatY = 1.16 + (this.playerSpec.id === 'urban_suv' ? 0.16 : 0);
      _camDesiredPos.set(
        this.px + rightX * seatLat - fwdX * 0.08,
        seatY,
        this.pz + rightZ * seatLat - fwdZ * 0.08
      );
      _camDesiredLook.set(
        this.px + rightX * seatLat * 0.4 + fwdX * 20,
        seatY - 0.12,
        this.pz + rightZ * seatLat * 0.4 + fwdZ * 20
      );
      targetFov = 70 + speedRatio * 6;
    }

    if (this.cameraShake > 0) {
      _camDesiredPos.x += (Math.random() - 0.5) * this.cameraShake * 0.45;
      _camDesiredPos.y += (Math.random() - 0.5) * this.cameraShake * 0.35;
    }

    const posLambda = this.cameraMode === 'chase' ? 9.5 : 32;
    const lookLambda = this.cameraMode === 'chase' ? 12 : 34;

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camDesiredPos.x, posLambda, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camDesiredPos.y, posLambda, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camDesiredPos.z, posLambda, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _camDesiredLook.x, lookLambda, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _camDesiredLook.y, lookLambda, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _camDesiredLook.z, lookLambda, dt);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private showBanner(msg: string): void {
    this.eventBanner = msg;
    this.eventBannerTimer = 1.6;
  }

  private finishGame(result: 'victory' | 'gameover', reason: string): void {
    this.phase = result;
    this.endReason = reason;
    this.audio.updateEngine(0, 0, false);
    if (result === 'victory') {
      this.audio.playVictory();
    }
    this.emitHud();
  }

  private emitHud(): void {
    const mission = MISSION_SPECS[this.missionId];
    const speedKmh = Math.round(Math.abs(this.speedMs) * 3.6);
    const rpmRatio = Math.min(1, 0.14 + (speedKmh / this.playerSpec.topSpeedKmh) * 0.86);

    this.onHudUpdate({
      phase: this.phase,
      missionId: this.missionId,
      carId: this.carId,
      cameraMode: this.cameraMode,
      gear: this.gear,
      speedKmh,
      rpmRatio,
      steerNormalized: this.steerAngle,
      score: Math.round(this.score),
      coins: this.coins,
      distanceM: Math.round(this.distanceM),
      targetDistanceM: mission.targetDistanceM,
      fuelPct: Math.round(this.fuelPct),
      healthPct: Math.round(this.healthPct),
      timeRemainingSec: Math.ceil(this.timeRemainingSec),
      elapsedSec: Math.floor(this.elapsedSec),
      nearMissCount: this.nearMissCount,
      parkingProgress: this.parkingProgress,
      parkingStatus: this.parkingStatus,
      speedLimitKmh: mission.speedLimitKmh,
      endReason: this.endReason,
      eventBanner: this.eventBanner,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.dispose();
    this.textures.dispose();
    this.envTexture.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
