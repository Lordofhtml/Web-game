import * as THREE from 'three';
import { CarSpec } from '../types/game';

export interface VehicleRig {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Group[];
  frontWheelPivots: THREE.Group[];
  brakeLightMat: THREE.MeshStandardMaterial;
  steeringWheelPivot: THREE.Group;
  headlightBeam?: THREE.Mesh;
}

export interface TrafficLightRig {
  group: THREE.Group;
  redMat: THREE.MeshStandardMaterial;
  amberMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
}

/**
 * Builds a composite 10+ part procedural vehicle centered at bottom-center (y = 0)
 * facing -Z (forward direction in Three.js driving coordinates).
 */
export function createVehicleMesh(
  spec: CarSpec,
  contactShadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean,
  isPlayer: boolean
): VehicleRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const L = spec.length;
  const W = spec.width;
  const halfW = W * 0.5;
  const halfL = L * 0.5;
  const wheelRadius = spec.id === 'urban_suv' ? 0.38 : 0.34;
  const wheelWidth = 0.24;
  const groundClearance = spec.id === 'urban_suv' ? 0.26 : 0.19;

  // Soft radial contact shadow plane flush just above asphalt
  const shadowGeo = new THREE.PlaneGeometry(W * 1.35, L * 1.24);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const contactPlane = new THREE.Mesh(shadowGeo, shadowMat);
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.025;
  root.add(contactPlane);

  // Materials (varied roughness/metalness across adjacent parts)
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.colorHex,
    metalness: 0.55,
    roughness: 0.26,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x181c24,
    metalness: 0.2,
    roughness: 0.78,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe2ec,
    metalness: 0.92,
    roughness: 0.16,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0e1a29,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: isPlayer ? 0.62 : 0.85,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef08a,
    emissiveIntensity: 1.6,
    roughness: 0.15,
  });

  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });

  // 1. Primary Silhouette: Extruded Side-Profile Lower Chassis (beveled)
  const lowerShape = new THREE.Shape();
  lowerShape.moveTo(-halfL + 0.12, groundClearance);
  lowerShape.lineTo(halfL - 0.12, groundClearance);
  lowerShape.lineTo(halfL, groundClearance + 0.16);
  lowerShape.lineTo(halfL - 0.06, groundClearance + spec.bodyHeight * 0.92);
  lowerShape.lineTo(-halfL + 0.15, groundClearance + spec.bodyHeight);
  lowerShape.lineTo(-halfL, groundClearance + spec.bodyHeight * 0.52);
  lowerShape.lineTo(-halfL + 0.04, groundClearance + 0.14);
  lowerShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(lowerShape, {
    steps: 1,
    depth: W - 0.12,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  // Extrude is in XY plane along +Z. Rotate so profile length aligns with Z (-Z is front)
  bodyGeo.center();
  bodyGeo.rotateY(Math.PI / 2);
  const chassisMesh = new THREE.Mesh(bodyGeo, paintMat);
  chassisMesh.position.y = groundClearance + spec.bodyHeight * 0.5;
  chassisMesh.castShadow = !isSoftwareGl;
  chassisMesh.receiveShadow = true;
  bodyPivot.add(chassisMesh);

  // 2. Sculpted Cabin Greenhouse (Extruded beveled greenhouse)
  const cabinTopY = spec.bodyHeight * 0.72 * spec.cabinScale;
  const cabinStart = -halfL * 0.34;
  const cabinEnd = halfL * 0.54;
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(cabinStart, 0);
  cabinShape.lineTo(cabinEnd, 0);
  cabinShape.lineTo(cabinEnd - 0.48, cabinTopY);
  cabinShape.lineTo(cabinStart + 0.44, cabinTopY);
  cabinShape.closePath();

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    steps: 1,
    depth: W * 0.78,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  cabinGeo.center();
  cabinGeo.rotateY(Math.PI / 2);
  const cabinMesh = new THREE.Mesh(cabinGeo, paintMat);
  cabinMesh.position.set(0, groundClearance + spec.bodyHeight + cabinTopY * 0.42, halfL * 0.08);
  cabinMesh.castShadow = !isSoftwareGl;
  bodyPivot.add(cabinMesh);

  // 3. Wrap-around Tinted Windshield & Rear Window + Side Glass
  const glassGeo = new THREE.BoxGeometry(W * 0.81, cabinTopY * 0.72, (cabinEnd - cabinStart) * 0.78);
  const glassMesh = new THREE.Mesh(glassGeo, glassMat);
  glassMesh.position.set(0, groundClearance + spec.bodyHeight + cabinTopY * 0.42, halfL * 0.08);
  bodyPivot.add(glassMesh);

  // 4. Matte Lower Rocker Skirts & Front/Rear Bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.16, 0.18), trimMat);
  frontBumper.position.set(0, groundClearance + 0.08, -halfL + 0.02);
  bodyPivot.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.17, 0.18), trimMat);
  rearBumper.position.set(0, groundClearance + 0.09, halfL - 0.02);
  bodyPivot.add(rearBumper);

  // 5. Chrome Front Grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.48, 0.18, 0.08), chromeMat);
  grille.position.set(0, groundClearance + spec.bodyHeight * 0.42, -halfL - 0.02);
  bodyPivot.add(grille);

  // 6. Twin Headlights + Taillights
  const hlGeo = new THREE.BoxGeometry(0.28, 0.12, 0.08);
  const hlLeft = new THREE.Mesh(hlGeo, headlightMat);
  hlLeft.position.set(-halfW * 0.64, groundClearance + spec.bodyHeight * 0.48, -halfL - 0.01);
  const hlRight = new THREE.Mesh(hlGeo, headlightMat);
  hlRight.position.set(halfW * 0.64, groundClearance + spec.bodyHeight * 0.48, -halfL - 0.01);
  bodyPivot.add(hlLeft, hlRight);

  const tlGeo = new THREE.BoxGeometry(0.32, 0.12, 0.08);
  const tlLeft = new THREE.Mesh(tlGeo, brakeLightMat);
  tlLeft.position.set(-halfW * 0.62, groundClearance + spec.bodyHeight * 0.56, halfL + 0.01);
  const tlRight = new THREE.Mesh(tlGeo, brakeLightMat);
  tlRight.position.set(halfW * 0.62, groundClearance + spec.bodyHeight * 0.56, halfL + 0.01);
  bodyPivot.add(tlLeft, tlRight);

  // 7. Side Mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.16, 0.09, 0.12);
  const mirrorL = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorL.position.set(-halfW - 0.04, groundClearance + spec.bodyHeight + 0.06, -halfL * 0.22);
  const mirrorR = new THREE.Mesh(mirrorGeo, paintMat);
  mirrorR.position.set(halfW + 0.04, groundClearance + spec.bodyHeight + 0.06, -halfL * 0.22);
  bodyPivot.add(mirrorL, mirrorR);

  // 8. Dual Chrome Exhaust Tips
  const exhaustGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.16, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  const exL = new THREE.Mesh(exhaustGeo, chromeMat);
  exL.position.set(-halfW * 0.48, groundClearance + 0.05, halfL + 0.04);
  const exR = new THREE.Mesh(exhaustGeo, chromeMat);
  exR.position.set(halfW * 0.48, groundClearance + 0.05, halfL + 0.04);
  bodyPivot.add(exL, exR);

  // 9. Optional Vehicle Signature Accents (Spoiler / Taxi Sign / Roof Rails)
  if (spec.hasSpoiler) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.05, 0.24), trimMat);
    wing.position.set(0, groundClearance + spec.bodyHeight + 0.18, halfL - 0.18);
    const strutGeo = new THREE.BoxGeometry(0.05, 0.16, 0.1);
    const strutL = new THREE.Mesh(strutGeo, trimMat);
    strutL.position.set(-W * 0.28, groundClearance + spec.bodyHeight + 0.09, halfL - 0.18);
    const strutR = new THREE.Mesh(strutGeo, trimMat);
    strutR.position.set(W * 0.28, groundClearance + spec.bodyHeight + 0.09, halfL - 0.18);
    bodyPivot.add(wing, strutL, strutR);
  }

  if (spec.isTaxi) {
    const taxiSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.18, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.1,
        roughness: 0.25,
      })
    );
    taxiSign.position.set(0, groundClearance + spec.bodyHeight + cabinTopY + 0.04, halfL * 0.05);
    bodyPivot.add(taxiSign);
  }

  if (spec.hasRoofRails) {
    const railGeo = new THREE.BoxGeometry(0.06, 0.06, (cabinEnd - cabinStart) * 0.72);
    const railL = new THREE.Mesh(railGeo, chromeMat);
    railL.position.set(-W * 0.34, groundClearance + spec.bodyHeight + cabinTopY + 0.01, halfL * 0.08);
    const railR = new THREE.Mesh(railGeo, chromeMat);
    railR.position.set(W * 0.34, groundClearance + spec.bodyHeight + cabinTopY + 0.01, halfL * 0.08);
    bodyPivot.add(railL, railR);
  }

  // 10. Interior Dashboard + Turning Steering Wheel (visible in Cockpit View)
  const steeringWheelPivot = new THREE.Group();
  if (isPlayer) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.74, 0.22, 0.35), trimMat);
    dash.position.set(0, groundClearance + spec.bodyHeight + 0.04, -halfL * 0.18);
    bodyPivot.add(dash);

    steeringWheelPivot.position.set(-W * 0.19, groundClearance + spec.bodyHeight + 0.18, -halfL * 0.06);
    steeringWheelPivot.rotation.x = -0.35;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.022, 8, 20), trimMat);
    const swSpoke = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.032, 0.02), chromeMat);
    const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 12), trimMat);
    swHub.rotation.x = Math.PI / 2;
    steeringWheelPivot.add(swRim, swSpoke, swHub);
    bodyPivot.add(steeringWheelPivot);
  }

  // 11. Subtle Headlight Ground Cones (player only, additive faint beam)
  let headlightBeam: THREE.Mesh | undefined;
  if (isPlayer) {
    const beamGeo = new THREE.PlaneGeometry(W * 1.4, 10.5);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    headlightBeam = new THREE.Mesh(beamGeo, beamMat);
    headlightBeam.rotation.x = -Math.PI / 2;
    headlightBeam.position.set(0, 0.035, -halfL - 5.2);
    root.add(headlightBeam);
  }

  // 12. 4 Multi-Part Wheel Assemblies (Tire + Rim + 5 Spokes + Hub)
  const wheels: THREE.Group[] = [];
  const frontWheelPivots: THREE.Group[] = [];

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x14161a,
    roughness: 0.88,
    metalness: 0.04,
  });

  const rimGeo = new THREE.CylinderGeometry(wheelRadius * 0.62, wheelRadius * 0.62, wheelWidth + 0.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.025, wheelRadius * 1.1, 0.045);

  const wheelPositions: Array<{ x: number; z: number; isFront: boolean }> = [
    { x: -halfW + 0.06, z: -halfL * 0.62, isFront: true },
    { x: halfW - 0.06, z: -halfL * 0.62, isFront: true },
    { x: -halfW + 0.06, z: halfL * 0.62, isFront: false },
    { x: halfW - 0.06, z: halfL * 0.62, isFront: false },
  ];

  for (const wp of wheelPositions) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wp.x, wheelRadius, wp.z);
    root.add(steerPivot);

    const spinGroup = new THREE.Group();
    steerPivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = !isSoftwareGl;
    const rim = new THREE.Mesh(rimGeo, chromeMat);
    const spoke1 = new THREE.Mesh(spokeGeo, chromeMat);
    const spoke2 = new THREE.Mesh(spokeGeo, chromeMat);
    spoke2.rotation.x = Math.PI / 3;
    const spoke3 = new THREE.Mesh(spokeGeo, chromeMat);
    spoke3.rotation.x = (2 * Math.PI) / 3;

    spinGroup.add(tire, rim, spoke1, spoke2, spoke3);
    wheels.push(spinGroup);
    if (wp.isFront) {
      frontWheelPivots.push(steerPivot);
    }
  }

  return {
    group: root,
    bodyPivot,
    wheels,
    frontWheelPivots,
    brakeLightMat,
    steeringWheelPivot,
    headlightBeam,
  };
}

/**
 * Composite street lamp (base plinth + tapered pole + cantilevered arm + warm luminaire).
 * Bottom-center pivoted at y = 0.
 */
export function createStreetLampMesh(): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.8,
    roughness: 0.35,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde68a,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 8), poleMat);
  base.position.y = 0.225;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 6.2, 8), poleMat);
  pole.position.y = 3.1;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.08, 0.08), poleMat);
  arm.position.set(0.95, 6.1, 0);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.26), poleMat);
  head.position.set(1.8, 6.08, 0);
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.04, 0.2), glowMat);
  bulb.position.set(1.8, 6.02, 0);

  g.add(base, pole, arm, head, bulb);
  return g;
}

/**
 * Composite intersection traffic light (pole + mast arm + housing + 3 bulbs).
 */
export function createTrafficLightMesh(): TrafficLightRig {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.78,
    roughness: 0.34,
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 5.4, 8), metalMat);
  pole.position.y = 2.7;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.12), metalMat);
  arm.position.set(1.6, 5.2, 0);
  const housing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.18, 0.34), metalMat);
  housing.position.set(2.8, 4.95, 0);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xef4444,
    emissiveIntensity: 0.1,
    roughness: 0.25,
  });
  const amberMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.1,
    roughness: 0.25,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x052e16,
    emissive: 0x22c55e,
    emissiveIntensity: 1.5,
    roughness: 0.25,
  });

  const lensGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12);
  lensGeo.rotateX(Math.PI / 2);

  const redLens = new THREE.Mesh(lensGeo, redMat);
  redLens.position.set(2.8, 5.3, 0.16);
  const amberLens = new THREE.Mesh(lensGeo, amberMat);
  amberLens.position.set(2.8, 4.95, 0.16);
  const greenLens = new THREE.Mesh(lensGeo, greenMat);
  greenLens.position.set(2.8, 4.6, 0.16);

  g.add(pole, arm, housing, redLens, amberLens, greenLens);
  return { group: g, redMat, amberMat, greenMat };
}

/**
 * Composite 4-part urban tree (trunk + 3 layered foliage clusters + contact shadow).
 */
export function createTreeMesh(contactShadowTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3621,
    roughness: 0.92,
    metalness: 0.0,
  });
  const leafDarkMat = new THREE.MeshStandardMaterial({
    color: 0x166534,
    roughness: 0.76,
    metalness: 0.02,
  });
  const leafLightMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    roughness: 0.72,
    metalness: 0.02,
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 3.2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.2, 7), trunkMat);
  trunk.position.y = 1.1;

  const c1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), leafDarkMat);
  c1.position.set(0, 2.7, 0);
  const c2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.88, 1), leafLightMat);
  c2.position.set(0.45, 3.35, 0.25);
  const c3 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), leafLightMat);
  c3.position.set(-0.4, 3.25, -0.2);

  g.add(shadow, trunk, c1, c2, c3);
  return g;
}

/**
 * Composite golden coin collectible (ring rim + inner disc + star emblem).
 */
export function createCoinMesh(): THREE.Group {
  const g = new THREE.Group();
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.45,
    metalness: 0.88,
    roughness: 0.2,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    metalness: 0.75,
    roughness: 0.35,
  });

  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 8, 20), goldMat);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 20), innerMat);
  disc.rotation.x = Math.PI / 2;
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.14), goldMat);

  g.add(rim, disc, bar);
  return g;
}

/**
 * Composite fuel canister pickup (tank body + top handle + nozzle + stripe).
 */
export function createFuelCanMesh(): THREE.Group {
  const g = new THREE.Group();
  const redMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.3,
    roughness: 0.35,
    metalness: 0.25,
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.4,
    metalness: 0.3,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.84, 0.36), redMat);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.12), redMat);
  handle.position.set(0.08, 0.46, 0);
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.26, 8), capMat);
  nozzle.position.set(-0.22, 0.48, 0);
  nozzle.rotation.z = 0.45;
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.38), capMat);
  band.position.y = -0.05;

  g.add(body, handle, nozzle, band);
  return g;
}
