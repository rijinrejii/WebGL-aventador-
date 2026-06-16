// ============================================================
//  aventador_production.js  —  Production-Ready Aventador LP 700-4
//  ~4 800 lines of geometry, materials, lighting, animation
//  Author: Production upgrade pass
// ============================================================

import * as THREE from "three";

/* ==============================================================
 * CONSTANTS & TUNABLES
 * ============================================================*/
const CAR_LENGTH    = 4.78;
const CAR_WIDTH     = 2.00;
const CAR_HEIGHT    = 1.14;
const WHEEL_Y       = 0.40;
const FRONT_AXLE_X  = 1.55;
const REAR_AXLE_X   = -1.52;

/* ==============================================================
 * UTILITY — geometry helpers
 * ============================================================*/

/** Hermite-interpolated path → TubeGeometry */
function makeTube(points, radius = 0.02, seg = 20, radSeg = 8) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(...p))
  );
  return new THREE.TubeGeometry(curve, seg, radius, radSeg, false);
}

/** Rounded box via shape + extrude */
function roundedBoxGeo(w, h, d, r, segs = 3) {
  const shape = new THREE.Shape();
  const x = w / 2 - r, y = h / 2 - r;
  shape.moveTo(-x, -h / 2);
  shape.lineTo( x, -h / 2);
  shape.quadraticCurveTo( w / 2, -h / 2,  w / 2, -y);
  shape.lineTo( w / 2,  y);
  shape.quadraticCurveTo( w / 2,  h / 2,  x,  h / 2);
  shape.lineTo(-x,  h / 2);
  shape.quadraticCurveTo(-w / 2,  h / 2, -w / 2,  y);
  shape.lineTo(-w / 2, -y);
  shape.quadraticCurveTo(-w / 2, -h / 2, -x, -h / 2);
  return new THREE.ExtrudeGeometry(shape, {
    depth: d, bevelEnabled: false, steps: segs,
  });
}

/** Lofted surface between two THREE.CatmullRomCurve3 */
function loftGeometry(curveA, curveB, segU = 40, segV = 10) {
  const positions = [];
  const indices   = [];
  const uvs       = [];

  for (let i = 0; i <= segU; i++) {
    const t = i / segU;
    const pA = curveA.getPoint(t);
    const pB = curveB.getPoint(t);
    for (let j = 0; j <= segV; j++) {
      const s = j / segV;
      positions.push(
        THREE.MathUtils.lerp(pA.x, pB.x, s),
        THREE.MathUtils.lerp(pA.y, pB.y, s),
        THREE.MathUtils.lerp(pA.z, pB.z, s)
      );
      uvs.push(t, s);
    }
  }

  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j;
      const b = a + 1;
      const c = a + (segV + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute("uv",       new THREE.BufferAttribute(new Float32Array(uvs),       2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth hull from vertex grid (rows × cols) */
function gridHullGeo(rows) {
  // rows: array of arrays of [x,y,z]
  const positions = [];
  const indices   = [];
  const numRows   = rows.length;
  const numCols   = rows[0].length;

  for (const row of rows)
    for (const v of row)
      positions.push(...v);

  for (let r = 0; r < numRows - 1; r++) {
    for (let c = 0; c < numCols - 1; c++) {
      const a = r * numCols + c;
      const b = a + 1;
      const c0 = a + numCols;
      const d0 = c0 + 1;
      indices.push(a, c0, b, b, c0, d0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Flat polygon from 2-D point array, extruded along Y */
function extrudedPolygon(pts2d, depth, mat) {
  const shape = new THREE.Shape(pts2d.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo   = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: false,
  });
  return new THREE.Mesh(geo, mat);
}

/* ==============================================================
 * MAIN EXPORT
 * ============================================================*/

/**
 * createCar — production-quality Aventador LP 700-4 replica
 *
 * @param {THREE.Scene|THREE.Object3D} parent
 * @param {object}  opts
 * @param {THREE.Texture}  [opts.envMap]
 * @param {THREE.Texture}  [opts.normalMap]      body normal map
 * @param {THREE.Texture}  [opts.carbonNormal]   carbon-fibre normal
 * @param {THREE.Texture}  [opts.tireNormal]     tire sidewall normal
 * @param {number}         [opts.bodyColor=0xff6a00]
 * @param {number}         [opts.accentColor=0xffa500]
 * @param {boolean}        [opts.rightHandDrive=false]
 * @param {boolean}        [opts.lightsOn=true]
 * @returns {{ car, wheels, tires, headlights, taillights,
 *             underLight, materials, update, dispose }}
 */
export function createCar(parent, {
  envMap        = null,
  normalMap     = null,
  carbonNormal  = null,
  tireNormal    = null,
  bodyColor     = 0xff6a00,
  accentColor   = 0xffa500,
  rightHandDrive = false,
  lightsOn       = true,
} = {}) {

  /* ============================================================
   * SECTION 1 — MATERIALS  (25 distinct PBR materials)
   * ==========================================================*/

  const em = (hex, i = 1) => ({ emissive: new THREE.Color(hex), emissiveIntensity: i });

  // 1.1  Primary body paint — multi-layer clearcoat
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color:              bodyColor,
    metalness:          0.90,
    roughness:          0.12,
    clearcoat:          1.00,
    clearcoatRoughness: 0.03,
    reflectivity:       1.00,
    envMapIntensity:    1.60,
    ...(normalMap ? { normalMap, normalScale: new THREE.Vector2(0.4, 0.4) } : {}),
  });

  // 1.2  Dark body panels (sills, lower bumpers)
  const bodyDarkMat = new THREE.MeshPhysicalMaterial({
    color:              0x0d0d0d,
    metalness:          0.70,
    roughness:          0.28,
    clearcoat:          0.90,
    clearcoatRoughness: 0.12,
    envMapIntensity:    1.00,
  });

  // 1.3  Exposed carbon-fibre weave
  const carbonMat = new THREE.MeshPhysicalMaterial({
    color:              0x080808,
    metalness:          0.30,
    roughness:          0.40,
    clearcoat:          1.00,
    clearcoatRoughness: 0.15,
    sheen:              0.60,
    sheenColor:         new THREE.Color(0x1a1a2e),
    envMapIntensity:    0.80,
    ...(carbonNormal ? { normalMap: carbonNormal, normalScale: new THREE.Vector2(1.2, 1.2) } : {}),
  });

  // 1.4  Lambo-style tinted windshield / glass
  const glassMat = new THREE.MeshPhysicalMaterial({
    color:           0x080c10,
    metalness:       0.00,
    roughness:       0.02,
    transmission:    0.72,
    transparent:     true,
    opacity:         0.60,
    ior:             1.52,
    thickness:       0.40,
    attenuationColor: new THREE.Color(0x0a1020),
    attenuationDistance: 0.35,
    side:            THREE.DoubleSide,
    envMapIntensity: 1.50,
  });

  // 1.5  Polished chrome trim
  const chromeMat = new THREE.MeshStandardMaterial({
    color:     0xf0f0f0,
    metalness: 1.00,
    roughness: 0.04,
    envMapIntensity: 2.00,
  });

  // 1.6  Brushed-aluminium panels
  const aluminiumMat = new THREE.MeshStandardMaterial({
    color:     0xb0b8c0,
    metalness: 0.95,
    roughness: 0.30,
    envMapIntensity: 1.20,
  });

  // 1.7  Tyre rubber — outer tread
  const tireMat = new THREE.MeshStandardMaterial({
    color:     0x080808,
    roughness: 0.97,
    metalness: 0.00,
    ...(tireNormal ? { normalMap: tireNormal, normalScale: new THREE.Vector2(1.5, 1.5) } : {}),
  });

  // 1.8  Tyre sidewall (slightly lighter, different texture)
  const tireSideMat = new THREE.MeshStandardMaterial({
    color:     0x0c0c0c,
    roughness: 0.88,
    metalness: 0.00,
  });

  // 1.9  Forged alloy rim — dark with polish
  const rimMat = new THREE.MeshPhysicalMaterial({
    color:              0x181818,
    metalness:          0.92,
    roughness:          0.18,
    clearcoat:          0.70,
    clearcoatRoughness: 0.10,
    envMapIntensity:    1.40,
  });

  // 1.10  Rim orange accent inserts
  const rimAccentMat = new THREE.MeshStandardMaterial({
    color:            accentColor,
    metalness:        0.50,
    roughness:        0.30,
    ...em(0x331200, 0.5),
  });

  // 1.11  Drilled brake disc
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color:     0x666666,
    metalness: 0.98,
    roughness: 0.35,
    envMapIntensity: 1.00,
  });

  // 1.12  Brembo caliper — orange
  const caliperMat = new THREE.MeshStandardMaterial({
    color:     0xff9900,
    metalness: 0.20,
    roughness: 0.55,
    ...em(0x120600, 0.3),
  });

  // 1.13  Headlight projector lens
  const headlightLensMat = new THREE.MeshPhysicalMaterial({
    color:        0xffffff,
    metalness:    0.00,
    roughness:    0.00,
    transmission: 0.95,
    transparent:  true,
    opacity:      0.55,
    ior:          1.58,
    envMapIntensity: 1.00,
  });

  // 1.14  Headlight LED emitter surface
  const headlightEmitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...em(0xfff6e0, 6.0),
  });

  // 1.15  DRL strip (blue-white)
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xeef5ff,
    ...em(0xb0d0ff, 8.0),
  });

  // 1.16  Main taillight emitter
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0x2a0000,
    ...em(0xff1000, 5.0),
  });

  // 1.17  Outer taillight dim lens
  const taillightLensMat = new THREE.MeshPhysicalMaterial({
    color:        0x1a0000,
    metalness:    0.00,
    roughness:    0.05,
    transmission: 0.40,
    transparent:  true,
    opacity:      0.80,
    ior:          1.50,
    ...em(0x440000, 0.8),
  });

  // 1.18  Exhaust pipe outer (blackened titanium)
  const exhaustOuterMat = new THREE.MeshStandardMaterial({
    color:     0x1a1a1a,
    metalness: 1.00,
    roughness: 0.38,
    envMapIntensity: 1.20,
  });

  // 1.19  Exhaust inner (dark, hint of heat glow)
  const exhaustInnerMat = new THREE.MeshStandardMaterial({
    color:     0x040404,
    roughness: 0.92,
    ...em(0x1a0600, 0.6),
  });

  // 1.20  Alcantara interior surfaces
  const alcantaraMat = new THREE.MeshStandardMaterial({
    color:     0x100808,
    roughness: 0.90,
    metalness: 0.00,
  });

  // 1.21  Leather seat
  const seatMat = new THREE.MeshPhysicalMaterial({
    color:     0x1a0505,
    roughness: 0.55,
    metalness: 0.00,
    sheen:     0.60,
    sheenColor: new THREE.Color(0x2a1010),
  });

  // 1.22  Contrast stitching
  const stitchMat = new THREE.MeshStandardMaterial({
    color:     accentColor,
    roughness: 0.80,
    ...em(new THREE.Color(accentColor).multiplyScalar(0.3).getHex(), 0.4),
  });

  // 1.23  Engine components
  const engineMat = new THREE.MeshStandardMaterial({
    color:     0x1c1c1c,
    metalness: 0.85,
    roughness: 0.30,
  });

  // 1.24  Underbody / floor pan
  const underbodyMat = new THREE.MeshStandardMaterial({
    color:     0x080808,
    metalness: 0.50,
    roughness: 0.70,
  });

  // 1.25  Rubber gasket / trim strips
  const rubberMat = new THREE.MeshStandardMaterial({
    color:     0x050505,
    roughness: 0.95,
    metalness: 0.00,
  });

  // Apply envMap to every material that benefits from it
  if (envMap) {
    [bodyMat, bodyDarkMat, carbonMat, glassMat, chromeMat,
     aluminiumMat, rimMat, brakeDiscMat, headlightLensMat,
     exhaustOuterMat, engineMat].forEach((m) => {
      m.envMap = envMap;
    });
  }

  const materials = {
    body: bodyMat, bodyDark: bodyDarkMat, carbon: carbonMat,
    glass: glassMat, chrome: chromeMat, aluminium: aluminiumMat,
    tire: tireMat, tireSide: tireSideMat,
    rim: rimMat, rimAccent: rimAccentMat,
    brakeDisc: brakeDiscMat, caliper: caliperMat,
    headlightLens: headlightLensMat,
    headlightEmit: headlightEmitMat, drl: drlMat,
    taillight: taillightMat, taillightLens: taillightLensMat,
    exhaustOuter: exhaustOuterMat, exhaustInner: exhaustInnerMat,
    alcantara: alcantaraMat, seat: seatMat, stitch: stitchMat,
    engine: engineMat, underbody: underbodyMat, rubber: rubberMat,
  };

  /* ============================================================
   * SECTION 2 — SCENE GRAPH SETUP
   * ==========================================================*/

  const car = new THREE.Group();
  car.name = "Aventador_LP700";
  parent.add(car);

  // Convenience adder — auto shadow
  const adopt = (mesh, group = car) => {
    mesh.castShadow    = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const mesh = (geo, mat, group = car) => adopt(new THREE.Mesh(geo, mat), group);

  // Quick box helper
  const bx = (w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0, group = car) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), mat, group);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  };

  // Quick cylinder helper
  const cyl = (rt, rb, h, segs, mat, x, y, z, rx = 0, ry = 0, rz = 0, group = car) => {
    const m = mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat, group);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    return m;
  };

  /* ============================================================
   * SECTION 3 — CHASSIS & UNDERBODY STRUCTURE
   *   Real carbon-fibre monocoque reference dimensions
   * ==========================================================*/

  const chassisGroup = new THREE.Group();
  chassisGroup.name = "chassis";
  car.add(chassisGroup);

  // 3.1  Main floor pan — lofted with subtle curvature
  {
    const rowCount = 12;
    const colPts   = [
      [-1.00, 0.00],  // half-widths at each row (mirrored)
      [-0.95, 0.00],
      [-0.90, 0.00],
      [-0.88, 0.00],
      [-0.88, 0.00],
      [-0.90, 0.00],
      [-0.92, 0.00],
      [-0.93, 0.00],
      [-0.94, 0.00],
      [-0.93, 0.00],
      [-0.92, 0.00],
      [-0.90, 0.00],
    ];
    const xPositions = [
      -2.35, -2.10, -1.60, -0.90, -0.20,
       0.50,  1.00,  1.40,  1.80,  2.10,  2.30, 2.42
    ];
    const rows = xPositions.map((x, i) => {
      const halfW = Math.abs(colPts[i][0]);
      return [
        [x, 0.02, -halfW],
        [x, 0.02,  0.00],
        [x, 0.02,  halfW],
      ];
    });
    const g = gridHullGeo(rows);
    mesh(g, underbodyMat, chassisGroup);

    // Side skirt panels — left and right
    [-1, 1].forEach((side) => {
      const sillRows = xPositions.map((x, i) => {
        const hw = Math.abs(colPts[i][0]);
        return [
          [x, 0.02,  side * hw],
          [x, 0.20,  side * hw],
          [x, 0.28,  side * (hw - 0.04)],
        ];
      });
      mesh(gridHullGeo(sillRows), bodyDarkMat, chassisGroup);
    });
  }

  // 3.2  Structural roll-cage pillars (A, B, C posts, barely visible)
  const pillars = [
    // A-pillar left / right
    { x: 1.05, zMag: 0.72, yBot: 0.45, yTop: 1.08, tilt: 0.45 },
    { x: 1.05, zMag: 0.72, yBot: 0.45, yTop: 1.08, tilt: 0.45 },
    // B-pillar
    { x: -0.38, zMag: 0.76, yBot: 0.45, yTop: 1.05, tilt: 0.05 },
    // C / engine surround
    { x: -1.25, zMag: 0.75, yBot: 0.48, yTop: 0.95, tilt: -0.18 },
  ];

  [-1, 1].forEach((side) => {
    // A-pillar
    const aPlr = new THREE.Mesh(
      makeTube([
        [1.05, 0.50, side * 0.70],
        [0.90, 0.78, side * 0.72],
        [0.55, 1.02, side * 0.62],
        [0.20, 1.08, side * 0.55],
      ], 0.022, 12, 6),
      carbonMat
    );
    adopt(aPlr, chassisGroup);

    // B-pillar
    const bPlr = new THREE.Mesh(
      makeTube([
        [-0.38, 0.48, side * 0.76],
        [-0.38, 0.75, side * 0.72],
        [-0.38, 1.04, side * 0.60],
      ], 0.020, 8, 6),
      carbonMat
    );
    adopt(bPlr, chassisGroup);

    // C-pillar
    const cPlr = new THREE.Mesh(
      makeTube([
        [-1.15, 0.52, side * 0.74],
        [-1.25, 0.80, side * 0.68],
        [-1.35, 0.98, side * 0.55],
      ], 0.022, 8, 6),
      carbonMat
    );
    adopt(cPlr, chassisGroup);
  });

  // 3.3  Door sills (structural carbon tubes)
  [-1, 1].forEach((side) => {
    const sill = new THREE.Mesh(
      makeTube([
        [ 0.90, 0.22, side * 0.90],
        [ 0.40, 0.22, side * 0.92],
        [-0.10, 0.22, side * 0.93],
        [-0.60, 0.22, side * 0.93],
        [-1.05, 0.22, side * 0.90],
      ], 0.030, 16, 8),
      carbonMat
    );
    adopt(sill, chassisGroup);

    // Sill cover panel
    const sillCover = bx(1.98, 0.18, 0.06, bodyDarkMat,
      -0.05, 0.22, side * 0.97, 0, 0, 0, chassisGroup);
  });

  /* ============================================================
   * SECTION 4 — LOWER BODY PANELS
   * ==========================================================*/

  const lowerBodyGroup = new THREE.Group();
  lowerBodyGroup.name = "lowerBody";
  car.add(lowerBodyGroup);

  // 4.1  Front splitter with three-tier carbon canards
  {
    // Main splitter plate
    const splitter = mesh(
      new THREE.BoxGeometry(0.62, 0.038, 2.10),
      carbonMat,
      lowerBodyGroup
    );
    splitter.position.set(2.20, 0.065, 0);

    // Splitter undertray (hollow underneath visible)
    const undertray = mesh(
      new THREE.BoxGeometry(0.60, 0.028, 2.06),
      underbodyMat,
      lowerBodyGroup
    );
    undertray.position.set(2.20, 0.048, 0);

    // Front canards — left and right (three-piece each)
    [-1, 1].forEach((side) => {
      const canardPts = [
        [2.05, 0.10, side * 0.62],
        [2.28, 0.08, side * 0.68],
        [2.38, 0.06, side * 0.80],
        [2.42, 0.06, side * 0.92],
      ];
      const canard = new THREE.Mesh(makeTube(canardPts, 0.018, 10, 5), carbonMat);
      adopt(canard, lowerBodyGroup);

      // Canard fin planes
      for (let f = 0; f < 3; f++) {
        const canardFin = extrudedPolygon(
          [[0, 0], [0.28, 0.04], [0.28, 0.00]],
          0.012,
          carbonMat
        );
        canardFin.position.set(2.06 + f * 0.12, 0.08, side * (0.64 + f * 0.10));
        canardFin.rotation.y = side * 0.20;
        adopt(canardFin, lowerBodyGroup);
      }
    });

    // Front splitter side fins (vertical flaps)
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 4; i++) {
        const fin = bx(0.28, 0.09, 0.018, carbonMat,
          2.14 - i * 0.12, 0.085, side * 0.88, 0, 0, 0, lowerBodyGroup);
      }
    });

    // Splitter end diffuser vents (5-channel)
    for (let i = 0; i < 5; i++) {
      const vent = bx(0.46, 0.028, 0.024, underbodyMat,
        2.22, 0.065, -0.64 + i * 0.32, 0, 0, 0, lowerBodyGroup);
    }
  }

  // 4.2  Side skirts (body-colour, sculpted profile)
  [-1, 1].forEach((side) => {
    const skirtRows = [
      [ 1.00, 0.12, side * 0.94],
      [ 0.60, 0.14, side * 0.95],
      [ 0.20, 0.15, side * 0.96],
      [-0.20, 0.15, side * 0.96],
      [-0.60, 0.14, side * 0.95],
      [-1.00, 0.13, side * 0.94],
    ].map((v) => [
      [v[0], 0.04,  v[2]],
      [v[0], v[1],  v[2]],
      [v[0], v[1],  v[2] - side * 0.06],
    ]);
    mesh(gridHullGeo(skirtRows), bodyMat, lowerBodyGroup);

    // Skirt lower trim strip (carbon)
    const trim = new THREE.Mesh(
      makeTube([
        [ 0.92, 0.04, side * 0.945],
        [ 0.20, 0.04, side * 0.962],
        [-0.60, 0.04, side * 0.952],
        [-1.00, 0.04, side * 0.942],
      ], 0.010, 14, 5),
      carbonMat
    );
    adopt(trim, lowerBodyGroup);
  });

  // 4.3  Rocker diffuser channels under rear sills
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 3; i++) {
      bx(0.50, 0.06, 0.026, carbonMat,
        -1.10 + i * 0.22, 0.06, side * 0.88, 0, 0, 0, lowerBodyGroup);
    }
  });

  /* ============================================================
   * SECTION 5 — UPPER BODY — precisely lofted panels
   * ==========================================================*/

  const upperBodyGroup = new THREE.Group();
  upperBodyGroup.name = "upperBody";
  car.add(upperBodyGroup);

  // 5.1  Front clamshell (nose–bonnet in one piece, like Aventador)
  {
    // Bonnet surface — lofted from nose tip to A-pillar
    const noseProfile = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.42, 0.22,  0.00),
      new THREE.Vector3(2.20, 0.35,  0.00),
      new THREE.Vector3(1.80, 0.55,  0.00),
      new THREE.Vector3(1.30, 0.70,  0.00),
      new THREE.Vector3(0.80, 0.72,  0.00),
    ]);
    const noseEdge = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.42, 0.20,  0.76),
      new THREE.Vector3(2.20, 0.32,  0.80),
      new THREE.Vector3(1.80, 0.52,  0.88),
      new THREE.Vector3(1.30, 0.64,  0.90),
      new THREE.Vector3(0.80, 0.66,  0.86),
    ]);
    mesh(loftGeometry(noseProfile, noseEdge, 40, 14), bodyMat, upperBodyGroup);

    // Mirror for the other half
    const bonnHalf2 = new THREE.Mesh(
      loftGeometry(noseProfile, noseEdge, 40, 14),
      bodyMat
    );
    bonnHalf2.scale.z = -1;
    bonnHalf2.castShadow = true;
    upperBodyGroup.add(bonnHalf2);

    // Central bonnet crease / spine ridge
    const spine = new THREE.Mesh(
      makeTube([
        [2.40, 0.22, 0],
        [2.10, 0.38, 0],
        [1.70, 0.58, 0],
        [1.20, 0.72, 0],
        [0.75, 0.74, 0],
      ], 0.012, 18, 6),
      carbonMat
    );
    adopt(spine, upperBodyGroup);

    // Bonnet vents — Y-shaped hexagonal grilles
    [-1, 1].forEach((side) => {
      for (let v = 0; v < 2; v++) {
        const ventBox = bx(0.26, 0.018, 0.22, bodyDarkMat,
          1.50 - v * 0.28, 0.598, side * 0.40, 0, 0, 0, upperBodyGroup);
        // Vent slats
        for (let s = 0; s < 5; s++) {
          bx(0.22, 0.012, 0.018, chromeMat,
            1.50 - v * 0.28, 0.596, side * (0.30 + s * 0.04),
            0, 0, 0, upperBodyGroup);
        }
      }
    });
  }

  // 5.2  Front fenders — heavily sculpted
  [-1, 1].forEach((side) => {
    // Fender top surface rows
    const fRows = [
      [ [2.10, 0.48, side * 0.56], [2.10, 0.58, side * 0.72], [2.10, 0.62, side * 0.88], [2.10, 0.54, side * 1.00] ],
      [ [1.80, 0.56, side * 0.58], [1.80, 0.68, side * 0.76], [1.80, 0.72, side * 0.92], [1.80, 0.60, side * 1.02] ],
      [ [1.50, 0.60, side * 0.58], [1.50, 0.72, side * 0.78], [1.50, 0.74, side * 0.94], [1.50, 0.62, side * 1.04] ],
      [ [1.20, 0.62, side * 0.56], [1.20, 0.72, side * 0.78], [1.20, 0.74, side * 0.92], [1.20, 0.62, side * 1.02] ],
      [ [0.90, 0.62, side * 0.54], [0.90, 0.70, side * 0.76], [0.90, 0.72, side * 0.92], [0.90, 0.60, side * 1.00] ],
    ];
    mesh(gridHullGeo(fRows), bodyMat, upperBodyGroup);

    // Wheel arch lip (rubber trim)
    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.05, 0.40, side * 0.96),
      new THREE.Vector3(1.85, 0.60, side * 1.06),
      new THREE.Vector3(1.55, 0.75, side * 1.08),
      new THREE.Vector3(1.25, 0.76, side * 1.06),
      new THREE.Vector3(0.95, 0.72, side * 1.04),
      new THREE.Vector3(0.80, 0.52, side * 0.98),
    ]);
    const archTube = new THREE.Mesh(
      new THREE.TubeGeometry(archCurve, 28, 0.018, 8, false),
      rubberMat
    );
    adopt(archTube, upperBodyGroup);

    // Fender vent (side-facing louvre cluster)
    const ventG = new THREE.Group();
    ventG.position.set(1.65, 0.55, side * 0.98);
    upperBodyGroup.add(ventG);
    for (let i = 0; i < 5; i++) {
      const vSlat = bx(0.10, 0.030, 0.006, carbonMat,
        -i * 0.05, i * 0.022, 0, 0, 0, -side * 0.20, ventG);
    }
    const ventMesh = bx(0.35, 0.12, 0.015, bodyDarkMat,
      -0.10, 0.02, 0, 0, 0, 0, ventG);
  });

  // 5.3  Front nose / bumper unit
  {
    const noseRows = [
      [ [2.42, 0.20,  0.00], [2.42, 0.14,  0.36], [2.42, 0.08,  0.62], [2.40, 0.04,  0.78] ],
      [ [2.38, 0.24,  0.00], [2.38, 0.18,  0.38], [2.36, 0.10,  0.64], [2.32, 0.04,  0.80] ],
      [ [2.30, 0.30,  0.00], [2.28, 0.22,  0.40], [2.24, 0.13,  0.66], [2.18, 0.04,  0.82] ],
      [ [2.18, 0.38,  0.00], [2.16, 0.28,  0.42], [2.10, 0.16,  0.68], [2.02, 0.04,  0.84] ],
    ];
    mesh(gridHullGeo(noseRows), bodyMat, upperBodyGroup);
    const noseRowsMirror = noseRows.map((row) =>
      row.map(([x, y, z]) => [x, y, -z])
    );
    const noseMirrorMesh = new THREE.Mesh(
      gridHullGeo(noseRowsMirror),
      bodyMat
    );
    noseMirrorMesh.castShadow = true;
    upperBodyGroup.add(noseMirrorMesh);

    // Central lower intake opening (mega-triangular)
    const intakeShape = new THREE.Shape([
      new THREE.Vector2(-0.62, 0.00),
      new THREE.Vector2( 0.62, 0.00),
      new THREE.Vector2( 0.45, 0.19),
      new THREE.Vector2(-0.45, 0.19),
    ]);
    const intakeGeo = new THREE.ShapeGeometry(intakeShape);
    const intakeMesh = new THREE.Mesh(intakeGeo, bodyDarkMat);
    intakeMesh.position.set(2.40, 0.10, 0);
    intakeMesh.rotation.y = Math.PI / 2;
    upperBodyGroup.add(intakeMesh);

    // Intake horizontal splitter bar
    bx(0.02, 0.012, 1.20, chromeMat, 2.38, 0.13, 0, 0, 0, 0, upperBodyGroup);

    // Bumper lower air dam mesh-grille (horizontal slats)
    for (let i = 0; i < 8; i++) {
      bx(0.025, 0.008, 1.18, bodyDarkMat,
        2.36, 0.04 + i * 0.025, 0, 0, 0, 0, upperBodyGroup);
    }

    // Outer fog-lamp / DRL housings
    [-1, 1].forEach((side) => {
      bx(0.06, 0.08, 0.18, bodyDarkMat,
        2.32, 0.10, side * 0.78, 0, 0, 0, upperBodyGroup);
      // Fog lamp reflector
      const fogRefl = mesh(
        new THREE.CircleGeometry(0.050, 12),
        headlightEmitMat,
        upperBodyGroup
      );
      fogRefl.position.set(2.34, 0.10, side * 0.78);
      fogRefl.rotation.y = Math.PI / 2;
    });
  }

  // 5.4  Rear haunches / rear fenders
  [-1, 1].forEach((side) => {
    const rRows = [
      [ [-0.90, 0.62, side * 0.56], [-0.90, 0.72, side * 0.76], [-0.90, 0.74, side * 0.95], [-0.90, 0.60, side * 1.04] ],
      [ [-1.20, 0.60, side * 0.56], [-1.20, 0.70, side * 0.78], [-1.20, 0.72, side * 0.96], [-1.20, 0.58, side * 1.05] ],
      [ [-1.50, 0.58, side * 0.55], [-1.50, 0.68, side * 0.78], [-1.50, 0.70, side * 0.95], [-1.50, 0.54, side * 1.04] ],
      [ [-1.80, 0.52, side * 0.54], [-1.80, 0.62, side * 0.76], [-1.80, 0.64, side * 0.92], [-1.80, 0.48, side * 1.00] ],
      [ [-2.10, 0.44, side * 0.52], [-2.10, 0.54, side * 0.72], [-2.10, 0.56, side * 0.88], [-2.10, 0.42, side * 0.96] ],
    ];
    mesh(gridHullGeo(rRows), bodyMat, upperBodyGroup);

    // Rear wheel arch lip
    const rArchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.85, 0.42, side * 0.98),
      new THREE.Vector3(-1.10, 0.62, side * 1.06),
      new THREE.Vector3(-1.45, 0.76, side * 1.08),
      new THREE.Vector3(-1.75, 0.74, side * 1.05),
      new THREE.Vector3(-2.05, 0.56, side * 0.98),
    ]);
    adopt(
      new THREE.Mesh(new THREE.TubeGeometry(rArchCurve, 26, 0.018, 8), rubberMat),
      upperBodyGroup
    );
  });

  // 5.5  Central body spine (roofline ridge)
  {
    const roofSpine = new THREE.Mesh(
      makeTube([
        [ 0.75, 0.74, 0],
        [ 0.40, 1.08, 0],
        [ 0.00, 1.12, 0],
        [-0.40, 1.10, 0],
        [-0.80, 1.06, 0],
        [-1.20, 0.98, 0],
        [-1.60, 0.84, 0],
        [-1.90, 0.76, 0],
      ], 0.015, 22, 6),
      carbonMat
    );
    adopt(roofSpine, upperBodyGroup);
  }

  // 5.6  Roof panel (proper shaped panel between pillars)
  {
    const roofRows = [
      [ [0.80, 0.72, -0.70], [0.80, 0.76,  0.00], [0.80, 0.72,  0.70] ],
      [ [0.40, 1.06, -0.60], [0.40, 1.10,  0.00], [0.40, 1.06,  0.60] ],
      [ [0.00, 1.10, -0.58], [0.00, 1.14,  0.00], [0.00, 1.10,  0.58] ],
      [ [-0.40, 1.08, -0.58], [-0.40, 1.12, 0.00], [-0.40, 1.08, 0.58] ],
      [ [-0.80, 1.04, -0.60], [-0.80, 1.08, 0.00], [-0.80, 1.04, 0.60] ],
      [ [-1.20, 0.96, -0.62], [-1.20, 1.00, 0.00], [-1.20, 0.96, 0.62] ],
    ];
    mesh(gridHullGeo(roofRows), bodyMat, upperBodyGroup);

    // Roof scoop / vent (Aventador centre vent on roof)
    const roofVent = bx(0.32, 0.03, 0.48, carbonMat,
      -0.20, 1.115, 0, 0, 0, 0, upperBodyGroup);
    for (let s = 0; s < 6; s++) {
      bx(0.28, 0.025, 0.014, bodyDarkMat,
        -0.20, 1.118, -0.20 + s * 0.08, 0, 0, 0, upperBodyGroup);
    }
  }

  // 5.7  Rear deck + engine cover
  {
    const deckRows = [
      [ [-1.55, 0.96, -0.80], [-1.55, 1.00, 0.00], [-1.55, 0.96,  0.80] ],
      [ [-1.75, 0.90, -0.82], [-1.75, 0.94, 0.00], [-1.75, 0.90,  0.82] ],
      [ [-1.95, 0.84, -0.84], [-1.95, 0.88, 0.00], [-1.95, 0.84,  0.84] ],
      [ [-2.15, 0.76, -0.80], [-2.15, 0.80, 0.00], [-2.15, 0.76,  0.80] ],
      [ [-2.30, 0.65, -0.78], [-2.30, 0.68, 0.00], [-2.30, 0.65,  0.78] ],
    ];
    mesh(gridHullGeo(deckRows), bodyMat, upperBodyGroup);

    // Engine bay louver array (12 louvers)
    for (let i = 0; i < 12; i++) {
      const louver = bx(0.09, 0.028, 1.08, carbonMat,
        -1.58 + i * 0.075, 0.975 - i * 0.005, 0,
        -0.12, 0, 0, upperBodyGroup);
    }

    // Rear glass surround frame
    const rFrameRows = [
      [ [-1.18, 0.82, -0.68], [-1.18, 0.82, 0.00], [-1.18, 0.82,  0.68] ],
      [ [-1.25, 0.95, -0.64], [-1.25, 0.98, 0.00], [-1.25, 0.95,  0.64] ],
      [ [-1.40, 1.00, -0.60], [-1.40, 1.02, 0.00], [-1.40, 1.00,  0.60] ],
      [ [-1.55, 0.97, -0.62], [-1.55, 0.99, 0.00], [-1.55, 0.97,  0.62] ],
    ];
    mesh(gridHullGeo(rFrameRows), carbonMat, upperBodyGroup);
  }

  // 5.8  Rear bumper / diffuser housing
  {
    const rearRows = [
      [ [-2.30, 0.65, -0.78], [-2.32, 0.38, -0.80], [-2.34, 0.12, -0.78] ],
      [ [-2.32, 0.65,  0.00], [-2.34, 0.38,  0.00], [-2.36, 0.12,  0.00] ],
      [ [-2.30, 0.65,  0.78], [-2.32, 0.38,  0.80], [-2.34, 0.12,  0.78] ],
    ];
    mesh(gridHullGeo(rearRows), bodyMat, upperBodyGroup);

    // Rear bumper lower closing panel
    bx(0.18, 0.54, 1.95, bodyMat, -2.34, 0.40, 0, 0, 0, 0, upperBodyGroup);
  }

  /* ============================================================
   * SECTION 6 — GLAZING (windshield, side windows, rear)
   * ==========================================================*/

  const glazingGroup = new THREE.Group();
  glazingGroup.name = "glazing";
  car.add(glazingGroup);

  // 6.1  Windshield — curved quad
  {
    const wsRows = [
      [ [1.06, 0.48, -0.70], [1.06, 0.48,  0.70] ],
      [ [0.90, 0.80, -0.64], [0.90, 0.80,  0.64] ],
      [ [0.65, 1.00, -0.60], [0.65, 1.00,  0.60] ],
      [ [0.45, 1.07, -0.56], [0.45, 1.07,  0.56] ],
    ];
    mesh(gridHullGeo(wsRows), glassMat, glazingGroup);

    // Windshield rubber seal
    const wsSeals = [
      [ [1.06, 0.48, -0.70], [0.90, 0.80, -0.64], [0.65, 1.00, -0.60], [0.45, 1.07, -0.56] ],
      [ [1.06, 0.48,  0.70], [0.90, 0.80,  0.64], [0.65, 1.00,  0.60], [0.45, 1.07,  0.56] ],
    ];
    wsSeals.forEach((pts) => {
      const sealMesh = new THREE.Mesh(
        makeTube(pts, 0.012, 12, 5),
        rubberMat
      );
      glazingGroup.add(sealMesh);
    });
  }

  // 6.2  Side windows (left and right)
  [-1, 1].forEach((side) => {
    const swRows = [
      [ [0.88, 0.52, side * 0.78], [0.88, 0.52, side * 0.90] ],
      [ [0.65, 0.82, side * 0.72], [0.65, 0.82, side * 0.88] ],
      [ [0.30, 0.98, side * 0.68], [0.30, 0.98, side * 0.86] ],
      [ [-0.10, 1.02, side * 0.68], [-0.10, 1.02, side * 0.86] ],
      [ [-0.50, 1.00, side * 0.68], [-0.50, 1.00, side * 0.86] ],
      [ [-0.88, 0.90, side * 0.68], [-0.88, 0.90, side * 0.86] ],
    ];
    mesh(gridHullGeo(swRows), glassMat, glazingGroup);

    // Window surround rubber
    const wSeal = new THREE.Mesh(
      makeTube([
        [ 0.88, 0.52, side * 0.79],
        [ 0.65, 0.82, side * 0.72],
        [ 0.00, 1.02, side * 0.68],
        [-0.55, 1.00, side * 0.68],
        [-0.90, 0.90, side * 0.68],
        [-0.90, 0.50, side * 0.78],
      ], 0.010, 14, 5),
      rubberMat
    );
    glazingGroup.add(wSeal);
  });

  // 6.3  Rear engine glass (transparency shows V12)
  {
    const rgRows = [
      [ [-1.20, 0.84, -0.62], [-1.20, 0.84, 0.00], [-1.20, 0.84,  0.62] ],
      [ [-1.30, 0.96, -0.58], [-1.30, 0.99, 0.00], [-1.30, 0.96,  0.58] ],
      [ [-1.50, 1.00, -0.56], [-1.50, 1.02, 0.00], [-1.50, 1.00,  0.56] ],
      [ [-1.65, 0.97, -0.58], [-1.65, 0.99, 0.00], [-1.65, 0.97,  0.58] ],
    ];
    mesh(gridHullGeo(rgRows), glassMat, glazingGroup);
  }

  /* ============================================================
   * SECTION 7 — SIDE INTAKES & DUCTS (Aventador signature)
   * ==========================================================*/

  [-1, 1].forEach((side) => {
    const intakeGroup = new THREE.Group();
    intakeGroup.name = `intake_${side > 0 ? "R" : "L"}`;
    car.add(intakeGroup);

    // 7.1  Outer scoop bodywork
    const scoopRows = [
      [ [-0.20, 0.52, side * 0.88], [-0.20, 0.62, side * 0.90], [-0.20, 0.68, side * 0.98] ],
      [ [-0.50, 0.52, side * 0.88], [-0.50, 0.62, side * 0.90], [-0.50, 0.68, side * 0.98] ],
      [ [-0.80, 0.52, side * 0.88], [-0.80, 0.62, side * 0.90], [-0.80, 0.68, side * 0.98] ],
      [ [-1.10, 0.50, side * 0.86], [-1.10, 0.58, side * 0.88], [-1.10, 0.62, side * 0.96] ],
    ];
    mesh(gridHullGeo(scoopRows), bodyMat, intakeGroup);

    // 7.2  Inner intake mouth (black void with guiding vanes)
    const mouthBack = bx(0.85, 0.24, 0.04, bodyDarkMat,
      -0.62, 0.58, side * 0.96, 0, 0, 0, intakeGroup);

    // 7.3  Intake guide vanes (9 vanes for high-detail)
    for (let v = 0; v < 9; v++) {
      bx(0.70, 0.016, 0.030, aluminiumMat,
        -0.62, 0.48 + v * 0.026, side * 0.955,
        0, 0, 0, intakeGroup);
    }

    // 7.4  Vertical divider fin
    bx(0.80, 0.22, 0.016, carbonMat,
      -0.62, 0.58, side * 0.940, 0, 0, 0, intakeGroup);

    // 7.5  Intake trim lip (chrome)
    const lipCurve = new THREE.Mesh(
      makeTube([
        [-0.18, 0.48, side * 0.88],
        [-0.18, 0.70, side * 0.90],
        [-0.50, 0.72, side * 0.94],
        [-1.10, 0.68, side * 0.93],
        [-1.14, 0.48, side * 0.88],
      ], 0.010, 14, 5),
      chromeMat
    );
    adopt(lipCurve, intakeGroup);

    // 7.6  Supercharger / turbo inlet pipe (visible in engine bay)
    const inletPipe = new THREE.Mesh(
      makeTube([
        [-0.60, 0.55, side * 0.85],
        [-0.80, 0.52, side * 0.70],
        [-1.00, 0.50, side * 0.55],
      ], 0.048, 10, 8),
      aluminiumMat
    );
    adopt(inletPipe, intakeGroup);
  });

  /* ============================================================
   * SECTION 8 — DOORS (scissor-door bodywork detail)
   * ==========================================================*/

  [-1, 1].forEach((side) => {
    const doorGroup = new THREE.Group();
    doorGroup.name = `door_${side > 0 ? "R" : "L"}`;
    car.add(doorGroup);

    // 8.1  Outer door skin (lofted)
    const dRows = [
      [ [ 0.85, 0.30, side * 0.94], [ 0.85, 0.55, side * 0.94], [ 0.85, 0.80, side * 0.90], [ 0.85, 1.00, side * 0.82] ],
      [ [ 0.50, 0.28, side * 0.96], [ 0.50, 0.54, side * 0.96], [ 0.50, 0.82, side * 0.90], [ 0.50, 1.02, side * 0.82] ],
      [ [ 0.10, 0.26, side * 0.96], [ 0.10, 0.53, side * 0.96], [ 0.10, 0.82, side * 0.90], [ 0.10, 1.02, side * 0.82] ],
      [ [-0.30, 0.26, side * 0.96], [-0.30, 0.52, side * 0.96], [-0.30, 0.80, side * 0.90], [-0.30, 1.00, side * 0.82] ],
      [ [-0.65, 0.28, side * 0.94], [-0.65, 0.52, side * 0.94], [-0.65, 0.78, side * 0.90], [-0.65, 0.98, side * 0.82] ],
    ];
    mesh(gridHullGeo(dRows), bodyMat, doorGroup);

    // 8.2  Door crease line (character line)
    const creaseTube = new THREE.Mesh(
      makeTube([
        [ 0.82, 0.48, side * 0.962],
        [ 0.40, 0.46, side * 0.968],
        [ 0.00, 0.45, side * 0.968],
        [-0.40, 0.45, side * 0.965],
        [-0.68, 0.46, side * 0.956],
      ], 0.008, 14, 4),
      bodyDarkMat
    );
    adopt(creaseTube, doorGroup);

    // 8.3  Door handle (flush, body-colour with chrome accent)
    const handleG = new THREE.Group();
    handleG.position.set(0.08, 0.74, side * 0.975);
    doorGroup.add(handleG);

    bx(0.22, 0.038, 0.018, bodyMat,  0, 0, 0, 0, 0, 0, handleG);
    bx(0.18, 0.020, 0.025, chromeMat, 0, 0, 0, 0, 0, 0, handleG);

    // 8.4  Door gap seals (top and bottom)
    [0.95, 0.22].forEach((y) => {
      const seal = new THREE.Mesh(
        makeTube([
          [ 0.86, y, side * 0.93],
          [ 0.20, y, side * 0.95],
          [-0.40, y, side * 0.95],
          [-0.68, y, side * 0.93],
        ], 0.006, 12, 4),
        rubberMat
      );
      doorGroup.add(seal);
    });

    // 8.5  Scissor hinge (visible from front angle)
    const hingeG = new THREE.Group();
    hingeG.position.set(0.86, 0.60, side * 0.88);
    doorGroup.add(hingeG);
    cyl(0.022, 0.022, 0.05, 8, chromeMat, 0, 0, 0, Math.PI / 2, 0, 0, hingeG);
    bx(0.08, 0.018, 0.06, aluminiumMat, -0.04, 0.04, 0, 0, 0, 0.4, hingeG);
  });

  /* ============================================================
   * SECTION 9 — MIRRORS (aerodynamic, camera-style)
   * ==========================================================*/

  [-1, 1].forEach((side) => {
    const mirrorG = new THREE.Group();
    mirrorG.position.set(0.88, 1.00, side * 0.92);
    car.add(mirrorG);

    // 9.1  Carbon mirror stalk
    const stalkMesh = new THREE.Mesh(
      makeTube([
        [0.00, 0.00, side * 0.00],
        [0.04, 0.02, side * 0.06],
        [0.08, 0.02, side * 0.14],
        [0.10, 0.00, side * 0.20],
      ], 0.014, 8, 6),
      carbonMat
    );
    adopt(stalkMesh, mirrorG);

    // 9.2  Mirror housing
    const housingRows = [
      [ [0.00, -0.04, side * 0.16], [0.00, 0.06, side * 0.16], [0.00, 0.10, side * 0.20] ],
      [ [0.08, -0.04, side * 0.17], [0.08, 0.06, side * 0.17], [0.08, 0.10, side * 0.21] ],
      [ [0.16, -0.04, side * 0.16], [0.16, 0.06, side * 0.16], [0.16, 0.10, side * 0.20] ],
    ];
    mesh(gridHullGeo(housingRows), bodyMat, mirrorG);

    // 9.3  Mirror face (chrome reflector)
    const mirrorFace = mesh(
      new THREE.PlaneGeometry(0.15, 0.08),
      chromeMat,
      mirrorG
    );
    mirrorFace.position.set(0.162, 0.02, side * 0.18);
    mirrorFace.rotation.y = side < 0 ? 0 : Math.PI;
    mirrorFace.rotation.z = 0.06;

    // 9.4  Camera module (modern supercar has camera mirrors)
    cyl(0.012, 0.012, 0.04, 8, bodyDarkMat,
      0.18, 0.02, side * 0.18, 0, 0, Math.PI / 2, mirrorG);
    cyl(0.008, 0.008, 0.01, 8, chromeMat,
      0.19, 0.02, side * 0.18, 0, 0, Math.PI / 2, mirrorG);

    // 9.5  Turn signal in mirror
    const tsMesh = bx(0.05, 0.015, 0.06, drlMat,
      0.10, -0.032, side * 0.175, 0, 0, 0, mirrorG);
  });

  /* ============================================================
   * SECTION 10 — REAR WING (active, with actuator detail)
   * ==========================================================*/

  const wingGroup = new THREE.Group();
  wingGroup.name = "rearWing";
  wingGroup.position.set(-1.98, 1.02, 0);
  car.add(wingGroup);

  // 10.1  Main wing blade (aerofoil profile via loft)
  {
    const bladeTop = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.05, -0.88),
      new THREE.Vector3( 0.00, 0.07, -0.88),
      new THREE.Vector3( 0.14, 0.05, -0.88),
      new THREE.Vector3( 0.18, 0.00, -0.88),
    ]);
    const bladeBtm = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.22, 0.00, -0.88),
      new THREE.Vector3( 0.00, -0.03, -0.88),
      new THREE.Vector3( 0.14, -0.02, -0.88),
      new THREE.Vector3( 0.18,  0.00, -0.88),
    ]);
    // Extrude wing along Z axis
    for (let segment = 0; segment < 20; segment++) {
      const t   = segment / 20;
      const z   = -0.88 + t * 1.76;
      const chord = 0.92 + Math.sin(t * Math.PI) * 0.05; // slight taper
      const halfW = chord / 2;
      // Wing profile via box (simplified but clean)
    }
    // Clean wing via loft approach
    const wingBladeRows = [];
    for (let s = 0; s <= 20; s++) {
      const t = s / 20;
      const z = THREE.MathUtils.lerp(-0.87, 0.87, t);
      const chord = 0.95 + Math.sin(t * Math.PI) * 0.04;
      wingBladeRows.push([
        [-chord * 0.50, 0.055, z],
        [-chord * 0.10, 0.070, z],
        [ chord * 0.30, 0.035, z],
        [ chord * 0.50, 0.000, z],
        [ chord * 0.30, -0.030, z],
        [-chord * 0.10, -0.028, z],
        [-chord * 0.50,  0.000, z],
      ]);
    }
    mesh(gridHullGeo(wingBladeRows), carbonMat, wingGroup);
  }

  // 10.2  Wing end plates
  [-1, 1].forEach((side) => {
    const ep = extrudedPolygon(
      [
        [-0.26, -0.04], [-0.26, 0.08], [-0.10, 0.14],
        [ 0.12, 0.10],  [ 0.22, 0.04], [ 0.22, -0.04],
        [ 0.10, -0.08], [-0.10, -0.06],
      ],
      0.022,
      carbonMat
    );
    ep.position.set(0, 0, side * 0.89);
    ep.rotation.x = Math.PI / 2;
    adopt(ep, wingGroup);
  });

  // 10.3  Wing hydraulic actuators (2)
  [-1, 1].forEach((side) => {
    const actG = new THREE.Group();
    actG.position.set(-0.05, 0, side * 0.40);
    wingGroup.add(actG);

    // Cylinder
    cyl(0.018, 0.018, 0.30, 8, aluminiumMat,
      0, -0.16, 0, Math.PI / 2, 0, 0, actG);
    // Rod
    cyl(0.010, 0.010, 0.18, 6, chromeMat,
      0, -0.28, 0, Math.PI / 2, 0, 0, actG);
  });

  // 10.4  Secondary Gurney flap
  bx(0.015, 0.045, 1.78, carbonMat, 0.22, 0.02, 0, 0, 0, 0, wingGroup);

  /* ============================================================
   * SECTION 11 — REAR DIFFUSER (7-channel, highly detailed)
   * ==========================================================*/

  const diffuserGroup = new THREE.Group();
  diffuserGroup.name = "diffuser";
  car.add(diffuserGroup);

  // 11.1  Diffuser base plate
  {
    const diffRows = [
      [ [-1.70, 0.04, -0.84], [-1.70, 0.04, 0.00], [-1.70, 0.04,  0.84] ],
      [ [-1.90, 0.08, -0.84], [-1.90, 0.08, 0.00], [-1.90, 0.08,  0.84] ],
      [ [-2.10, 0.12, -0.82], [-2.10, 0.12, 0.00], [-2.10, 0.12,  0.82] ],
      [ [-2.25, 0.16, -0.78], [-2.25, 0.16, 0.00], [-2.25, 0.16,  0.78] ],
      [ [-2.36, 0.18, -0.72], [-2.36, 0.18, 0.00], [-2.36, 0.18,  0.72] ],
    ];
    mesh(gridHullGeo(diffRows), carbonMat, diffuserGroup);
  }

  // 11.2  Diffuser channels (7 fins)
  for (let i = 0; i < 7; i++) {
    const z = -0.72 + i * 0.24;
    const fin = bx(0.70, 0.13, 0.018, carbonMat,
      -2.03, 0.12, z, 0, 0, 0, diffuserGroup);
  }

  // 11.3  Side diffuser fences
  [-1, 1].forEach((side) => {
    bx(0.65, 0.15, 0.014, carbonMat,
      -2.03, 0.12, side * 0.78, 0, 0, 0, diffuserGroup);

    // Lower bumper under-edge
    const edge = new THREE.Mesh(
      makeTube([
        [-1.68, 0.04, side * 0.84],
        [-1.90, 0.06, side * 0.85],
        [-2.10, 0.10, side * 0.84],
        [-2.28, 0.15, side * 0.82],
        [-2.38, 0.18, side * 0.74],
      ], 0.016, 12, 6),
      carbonMat
    );
    adopt(edge, diffuserGroup);
  });

  // 11.4  Rear lower bumper lip
  bx(0.12, 0.06, 1.95, carbonMat, -2.38, 0.08, 0, 0, 0, 0, diffuserGroup);

  /* ============================================================
   * SECTION 12 — EXHAUST SYSTEM (quad hexagonal titanium)
   * ==========================================================*/

  const exhaustGroup = new THREE.Group();
  exhaustGroup.name = "exhaust";
  car.add(exhaustGroup);

  // Hexagonal exhaust tips (4 outlets)
  const exhaustPositions = [
    { z: -0.36, twin: true },
    { z:  0.36, twin: true },
  ];
  exhaustPositions.forEach(({ z }) => {
    [-0.10, 0.10].forEach((dz) => {
      const finalZ = z + dz;

      // Outer hex body
      const outerHex = cyl(0.082, 0.082, 0.24, 6,
        exhaustOuterMat, -2.43, 0.28, finalZ,
        Math.PI / 2, Math.PI / 6, 0, exhaustGroup);

      // Inner dark void
      const innerHex = cyl(0.062, 0.062, 0.26, 6,
        exhaustInnerMat, -2.438, 0.28, finalZ,
        Math.PI / 2, Math.PI / 6, 0, exhaustGroup);
      innerHex.castShadow = false;

      // Titanium heat-wrap look on pipe body
      const heatZone = cyl(0.084, 0.084, 0.12, 6,
        new THREE.MeshStandardMaterial({
          color: 0x4a3020, metalness: 0.9, roughness: 0.5,
          ...em(0x220800, 0.3),
        }),
        -2.36, 0.28, finalZ,
        Math.PI / 2, Math.PI / 6, 0, exhaustGroup);

      // Exhaust flow pipe (leading from engine)
      const pipe = new THREE.Mesh(
        makeTube([
          [-1.80, 0.28, finalZ],
          [-1.95, 0.26, finalZ * 0.9],
          [-2.15, 0.27, finalZ * 0.95],
          [-2.38, 0.28, finalZ],
        ], 0.065, 12, 8),
        exhaustOuterMat
      );
      adopt(pipe, exhaustGroup);
    });
  });

  // Heat shield above exhausts
  bx(0.60, 0.03, 0.86, aluminiumMat,
    -2.12, 0.40, 0, 0, 0, 0, exhaustGroup);

  /* ============================================================
   * SECTION 13 — HEADLIGHTS (Y-shaped LED matrix)
   * ==========================================================*/

  const headlights = [];
  const headlightGroups = [];

  [-1, 1].forEach((side) => {
    const hlGroup = new THREE.Group();
    hlGroup.name = `headlight_${side > 0 ? "R" : "L"}`;
    hlGroup.position.set(2.20, 0.38, side * 0.65);
    car.add(hlGroup);
    headlightGroups.push(hlGroup);

    // 13.1  Housing (stepped, angular — Aventador style)
    const houseRows = [
      [ [0.00, -0.09, side * -0.18], [0.00, -0.09, side * 0.18] ],
      [ [0.00,  0.09, side * -0.20], [0.00,  0.09, side * 0.20] ],
      [ [0.10,  0.09, side * -0.18], [0.10,  0.09, side * 0.18] ],
      [ [0.10, -0.09, side * -0.16], [0.10, -0.09, side * 0.16] ],
    ];
    mesh(gridHullGeo(houseRows), bodyDarkMat, hlGroup);

    // 13.2  Outer lens (full cluster cover)
    const lensRows = [
      [ [0.02, -0.088, side * -0.178], [0.02, -0.088, side * 0.178] ],
      [ [0.02,  0.088, side * -0.198], [0.02,  0.088, side * 0.198] ],
      [ [0.10,  0.088, side * -0.178], [0.10,  0.088, side * 0.178] ],
      [ [0.10, -0.088, side * -0.158], [0.10, -0.088, side * 0.158] ],
    ];
    mesh(gridHullGeo(lensRows), headlightLensMat, hlGroup);

    // 13.3  Y-shaped DRL (3 arms of the Y)
    // Vertical shaft
    const drlV = bx(0.04, 0.10, 0.018, drlMat,
      0.06, 0.00, side * -0.04, 0, 0, 0, hlGroup);
    // Upper-left arm
    const drlUL = new THREE.Mesh(
      makeTube([
        [0.06,  0.02, side * -0.04],
        [0.06,  0.05, side * -0.08],
        [0.06,  0.07, side * -0.13],
      ], 0.012, 6, 5),
      drlMat
    );
    hlGroup.add(drlUL);
    // Upper-right arm
    const drlUR = new THREE.Mesh(
      makeTube([
        [0.06,  0.02, side *  0.04],
        [0.06,  0.05, side *  0.08],
        [0.06,  0.07, side *  0.13],
      ], 0.012, 6, 5),
      drlMat
    );
    hlGroup.add(drlUR);

    // 13.4  LED matrix — main low/high beam projectors (2 units)
    [-0.06, 0.06].forEach((dz) => {
      // Projector housing
      cyl(0.035, 0.035, 0.06, 12, bodyDarkMat,
        0.04, -0.03, side * dz,
        Math.PI / 2, 0, 0, hlGroup);
      // Projector lens
      const projLens = mesh(
        new THREE.CircleGeometry(0.034, 16),
        headlightLensMat,
        hlGroup
      );
      projLens.position.set(0.075, -0.03, side * dz);
      projLens.rotation.y = Math.PI / 2;
      // LED emitter dot
      const emitter = mesh(
        new THREE.CircleGeometry(0.018, 12),
        headlightEmitMat,
        hlGroup
      );
      emitter.position.set(0.078, -0.03, side * dz);
      emitter.rotation.y = Math.PI / 2;
    });

    // 13.5  Chrome inner reflector bowl
    cyl(0.075, 0.055, 0.04, 16, chromeMat,
      0.055, -0.03, 0,
      Math.PI / 2, 0, 0, hlGroup);

    // 13.6  Main point light
    const ptLight = new THREE.PointLight(0xfff6e0, lightsOn ? 3.0 : 0, 8, 1.8);
    ptLight.position.set(0.25, 0, 0);
    hlGroup.add(ptLight);
    headlights.push(ptLight);

    // 13.7  Spot light for road cone
    const spot = new THREE.SpotLight(
      0xfff6e0, lightsOn ? 4.0 : 0, 22, Math.PI / 8, 0.35, 1.4
    );
    spot.position.set(0.18, 0, 0);
    spot.target.position.set(12, -1.5, side * 0.2);
    hlGroup.add(spot);
    hlGroup.add(spot.target);
    headlights.push(spot);
  });

  /* ============================================================
   * SECTION 14 — TAILLIGHTS (Y-shaped LED, like real Aventador)
   * ==========================================================*/

  const taillightMeshes = [];

  [-1, 1].forEach((side) => {
    const tlGroup = new THREE.Group();
    tlGroup.name = `taillight_${side > 0 ? "R" : "L"}`;
    tlGroup.position.set(-2.32, 0.52, side * 0.66);
    car.add(tlGroup);

    // 14.1  Housing
    bx(0.10, 0.22, 0.44, bodyDarkMat, 0, 0, 0, 0, 0, 0, tlGroup);

    // 14.2  Outer lens
    const tlLens = mesh(
      new THREE.BoxGeometry(0.025, 0.20, 0.42),
      taillightLensMat,
      tlGroup
    );
    tlLens.position.x = 0.062;

    // 14.3  Y-shaped inner elements
    // Bottom stem
    const stem = mesh(
      new THREE.BoxGeometry(0.035, 0.020, 0.18),
      taillightMat,
      tlGroup
    );
    stem.position.set(0.055, -0.06, 0);
    taillightMeshes.push(stem);

    // Top-left branch
    const branchL = new THREE.Mesh(
      makeTube([
        [0.055, -0.01, side *  0.01],
        [0.055,  0.04, side * -0.04],
        [0.055,  0.07, side * -0.12],
      ], 0.014, 6, 5),
      taillightMat
    );
    tlGroup.add(branchL);
    taillightMeshes.push(branchL);

    // Top-right branch
    const branchR = new THREE.Mesh(
      makeTube([
        [0.055, -0.01, side *  0.01],
        [0.055,  0.04, side *  0.04],
        [0.055,  0.07, side *  0.12],
      ], 0.014, 6, 5),
      taillightMat
    );
    tlGroup.add(branchR);
    taillightMeshes.push(branchR);

    // 14.4  Reverse light
    const revLight = mesh(
      new THREE.BoxGeometry(0.025, 0.05, 0.06),
      new THREE.MeshStandardMaterial({
        color: 0xffffff, ...em(0xffffff, lightsOn ? 2.0 : 0.0),
      }),
      tlGroup
    );
    revLight.position.set(0.055, -0.07, side * -0.16);

    // 14.5  Tail point light
    const tlPt = new THREE.PointLight(0xff1000, lightsOn ? 2.0 : 0, 4, 2);
    tlPt.position.set(0.3, 0, 0);
    tlGroup.add(tlPt);
  });

  /* ============================================================
   * SECTION 15 — INTERIOR (full cockpit)
   * ==========================================================*/

  const interiorGroup = new THREE.Group();
  interiorGroup.name = "interior";
  car.add(interiorGroup);

  // 15.1  Cockpit tub (alcantara-trimmed)
  {
    bx(2.10, 0.05, 1.52, alcantaraMat, 0.05, 0.48, 0, 0, 0, 0, interiorGroup); // floor
    bx(2.10, 0.55, 0.05, alcantaraMat, 0.05, 0.76, -0.74, 0, 0, 0, interiorGroup); // L wall
    bx(2.10, 0.55, 0.05, alcantaraMat, 0.05, 0.76,  0.74, 0, 0, 0, interiorGroup); // R wall

    // Transmission tunnel
    const tunnel = bx(1.80, 0.14, 0.32, alcantaraMat,
      0.10, 0.55, 0, 0, 0, 0, interiorGroup);
    // Shift paddles mount (on tunnel)
    bx(0.05, 0.06, 0.08, chromeMat, 0.30, 0.63, 0, 0, 0, 0, interiorGroup);
  }

  // 15.2  Dashboard (multi-zone)
  {
    const dashG = new THREE.Group();
    dashG.name = "dashboard";
    interiorGroup.add(dashG);

    // Main dash body
    const dashRows = [
      [ [0.68, 0.68, -0.70], [0.68, 0.70, 0.00], [0.68, 0.68,  0.70] ],
      [ [0.60, 0.76, -0.72], [0.60, 0.78, 0.00], [0.60, 0.76,  0.72] ],
      [ [0.48, 0.78, -0.72], [0.48, 0.80, 0.00], [0.48, 0.78,  0.72] ],
      [ [0.35, 0.76, -0.70], [0.35, 0.78, 0.00], [0.35, 0.76,  0.70] ],
    ];
    mesh(gridHullGeo(dashRows), alcantaraMat, dashG);

    // Instrument binnacle
    cyl(0.15, 0.13, 0.06, 20, alcantaraMat,
      0.54, 0.82, 0.38, Math.PI / 2, 0, 0, dashG);
    // Tachometer face
    mesh(new THREE.CircleGeometry(0.13, 24), interiorGroup.children[0]
      ? new THREE.MeshStandardMaterial({ color: 0x050505, ...em(0x003311, 0.4) })
      : alcantaraMat,
      dashG
    ).position.set(0.565, 0.82, 0.38), mesh.rotation;
    // Needle
    bx(0.010, 0.10, 0.004,
      new THREE.MeshStandardMaterial({ color: accentColor, ...em(accentColor, 2) }),
      0.565, 0.83, 0.38, 0, 0, -1.05, dashG);

    // Speedometer (right of tach)
    cyl(0.10, 0.09, 0.05, 20, alcantaraMat,
      0.54, 0.82, 0.18, Math.PI / 2, 0, 0, dashG);

    // Infotainment screen (central)
    bx(0.01, 0.16, 0.38, bodyDarkMat, 0.50, 0.76, -0.20, 0, 0, 0, dashG);
    // Screen glow
    mesh(new THREE.PlaneGeometry(0.36, 0.14),
      new THREE.MeshStandardMaterial({
        color: 0x001122, ...em(0x0033aa, 1.2),
      }), dashG
    ).position.set(0.506, 0.76, -0.20);

    // Air vents (6 round vents)
    for (let v = 0; v < 6; v++) {
      const vz = -0.54 + v * 0.22;
      cyl(0.028, 0.028, 0.04, 12, chromeMat,
        0.60, 0.70, vz, Math.PI / 2, 0, 0, dashG);
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        bx(0.025, 0.004, 0.015, bodyDarkMat,
          0.62, 0.70 + Math.sin(a) * 0.016, vz + Math.cos(a) * 0.016,
          0, 0, a, dashG);
      }
    }

    // Start button (flip-up red)
    const startG = new THREE.Group();
    startG.position.set(0.55, 0.78, -0.55);
    dashG.add(startG);
    bx(0.08, 0.03, 0.08, alcantaraMat, 0, 0, 0, 0, 0, 0, startG);
    bx(0.06, 0.008, 0.06,
      new THREE.MeshStandardMaterial({ color: 0xff0000, ...em(0xff0000, 2.0) }),
      0, 0.018, 0, 0, 0, 0, startG);
  }

  // 15.3  Steering wheel (flat-bottom, F1-style)
  {
    const swG = new THREE.Group();
    swG.name = "steeringWheel";
    // Driver side depends on RHD flag
    swG.position.set(0.50, 0.82, rightHandDrive ? 0.42 : -0.42);
    swG.rotation.set(0.40, rightHandDrive ? Math.PI : 0, 0);
    interiorGroup.add(swG);

    // Outer ring (flat-bottom — cut the bottom quarter)
    const rimShape = new THREE.Shape();
    rimShape.absarc(0, 0, 0.135, -Math.PI * 0.70, Math.PI * 1.70, false);
    rimShape.lineTo(0, 0);
    const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
      steps: 1, depth: 0.022, bevelEnabled: true,
      bevelThickness: 0.009, bevelSize: 0.009, bevelSegments: 4,
    });
    const swRim = new THREE.Mesh(rimGeo, alcantaraMat);
    swRim.position.z = -0.011;
    swG.add(swRim);

    // Flat bottom bar
    bx(0.27, 0.022, 0.022, alcantaraMat, 0, -0.135, 0, 0, 0, 0, swG);

    // Centre hub
    cyl(0.055, 0.055, 0.038, 16, carbonMat,
      0, 0, 0, 0, 0, Math.PI / 2, swG);

    // Lamborghini logo disc
    mesh(new THREE.CircleGeometry(0.038, 20),
      new THREE.MeshStandardMaterial({ color: accentColor, ...em(accentColor, 1.0) }),
      swG
    ).position.z = 0.022;

    // Shift paddles (behind wheel)
    [-1, 1].forEach((s) => {
      bx(0.14, 0.04, 0.018, carbonMat,
        s * 0.13, -0.02, -0.015, 0, 0, s * 0.35, swG);
    });

    // Thumb controls
    [-0.06, 0.06].forEach((z) => {
      cyl(0.010, 0.010, 0.015, 8, chromeMat,
        0.01, 0.03, z, 0, 0, Math.PI / 2, swG);
    });
  }

  // 15.4  Seats — bolstered racing buckets
  [rightHandDrive ? 0.42 : -0.42, rightHandDrive ? -0.42 : 0.42].forEach((z, i) => {
    const seatG = new THREE.Group();
    seatG.name = i === 0 ? "driverSeat" : "passengerSeat";
    seatG.position.set(0.05, 0.48, z);
    interiorGroup.add(seatG);

    // Seat base (sculpted)
    const baseRows = [
      [ [0.30, 0.04, -0.26], [0.30, 0.09, 0.00], [0.30, 0.04,  0.26] ],
      [ [0.00, 0.06, -0.26], [0.00, 0.10, 0.00], [0.00, 0.06,  0.26] ],
      [ [-0.28, 0.05, -0.24], [-0.28, 0.09, 0.00], [-0.28, 0.05, 0.24] ],
    ];
    mesh(gridHullGeo(baseRows), seatMat, seatG);

    // Seat back (bolstered)
    const backRows = [
      [ [-0.28, 0.09, -0.24], [-0.28, 0.09, 0.00], [-0.28, 0.09,  0.24] ],
      [ [-0.30, 0.40, -0.22], [-0.30, 0.44, 0.00], [-0.30, 0.40,  0.22] ],
      [ [-0.30, 0.72, -0.20], [-0.30, 0.76, 0.00], [-0.30, 0.72,  0.20] ],
      [ [-0.30, 0.88, -0.14], [-0.30, 0.92, 0.00], [-0.30, 0.88,  0.14] ],
    ];
    mesh(gridHullGeo(backRows), seatMat, seatG);

    // Side bolsters (2 per seat)
    [-1, 1].forEach((bs) => {
      const bolsterRows = [
        [ [0.22, 0.04, bs * 0.22], [0.22, 0.06, bs * 0.26] ],
        [ [-0.02, 0.06, bs * 0.23], [-0.02, 0.10, bs * 0.27] ],
        [ [-0.28, 0.08, bs * 0.22], [-0.28, 0.14, bs * 0.26] ],
        [ [-0.30, 0.40, bs * 0.20], [-0.30, 0.28, bs * 0.26] ],
      ];
      mesh(gridHullGeo(bolsterRows), seatMat, seatG);
    });

    // Head rest
    bx(0.14, 0.20, 0.32, seatMat,
      -0.30, 1.02, 0, 0, 0, 0, seatG);
    bx(0.16, 0.20, 0.34, seatMat,
      -0.31, 1.02, 0, 0, 0, 0, seatG); // outer wrap

    // Contrast stitching lines (3 vertical lines on back)
    for (let sl = 0; sl < 3; sl++) {
      bx(0.015, 0.76, 0.006, stitchMat,
        -0.295, 0.46, -0.10 + sl * 0.10, 0, 0, 0, seatG);
    }
    // Seat base stitching
    bx(0.006, 0.015, 0.46, stitchMat,
      0.15, 0.092, 0, 0, 0, 0, seatG);

    // 5-point harness guides
    [-1, 1].forEach((hs) => {
      bx(0.04, 0.28, 0.015, new THREE.MeshStandardMaterial({
        color: 0x880000, roughness: 0.8,
      }), -0.30, 0.55, hs * 0.08, 0, 0, 0, seatG);
    });
  });

  // 15.5  Centre console (full detail)
  {
    const conG = new THREE.Group();
    conG.name = "centreConsole";
    conG.position.set(0.10, 0.48, 0);
    interiorGroup.add(conG);

    // Main console body
    const conRows = [
      [ [0.45, 0.14, -0.10], [0.45, 0.18, 0.00], [0.45, 0.14,  0.10] ],
      [ [0.00, 0.16, -0.10], [0.00, 0.20, 0.00], [0.00, 0.16,  0.10] ],
      [ [-0.40, 0.14, -0.10], [-0.40, 0.18, 0.00], [-0.40, 0.14, 0.10] ],
    ];
    mesh(gridHullGeo(conRows), alcantaraMat, conG);

    // Gear selector (exposed gate)
    bx(0.06, 0.12, 0.06, chromeMat,  0.15, 0.20, 0, 0, 0, 0, conG);
    bx(0.02, 0.05, 0.02, carbonMat,  0.15, 0.28, 0, 0, 0, 0, conG); // lever knob

    // ANIMA dial (driving mode — Lambo trademark)
    const animaDial = cyl(0.045, 0.045, 0.022, 16, carbonMat,
      -0.10, 0.20, 0, Math.PI / 2, 0, 0, conG);
    // Mode positions (3 dots)
    for (let dm = 0; dm < 3; dm++) {
      const a = (dm / 3) * Math.PI * 2 - Math.PI / 2;
      mesh(new THREE.CircleGeometry(0.008, 8),
        new THREE.MeshStandardMaterial({
          color: dm === 0 ? accentColor : 0x333333,
          ...em(dm === 0 ? accentColor : 0x111111, dm === 0 ? 2 : 0.2),
        }), conG
      ).position.set(-0.10, 0.212,
        Math.cos(a) * 0.032);

    }

    // Window switches
    [-1, 1].forEach((s) => {
      bx(0.04, 0.012, 0.06, bodyDarkMat,
        0.35, 0.192, s * 0.065, 0, 0, 0, conG);
    });

    // USB / charging ports
    bx(0.02, 0.02, 0.04, bodyDarkMat, -0.30, 0.195, 0, 0, 0, 0, conG);
  }

  // 15.6  Roll cage hints (visible above seats)
  {
    const cageG = new THREE.Group();
    interiorGroup.add(cageG);

    // Main hoop behind seats
    const mainHoop = new THREE.Mesh(
      makeTube([
        [-0.35, 0.92, -0.60],
        [-0.38, 1.00, -0.30],
        [-0.40, 1.04,  0.00],
        [-0.38, 1.00,  0.30],
        [-0.35, 0.92,  0.60],
      ], 0.022, 12, 7),
      chromeMat
    );
    cageG.add(mainHoop);

    // Diagonal braces
    [-1, 1].forEach((s) => {
      const brace = new THREE.Mesh(
        makeTube([
          [-0.35, 0.90, s * 0.58],
          [-0.55, 0.75, s * 0.45],
          [-0.70, 0.58, s * 0.35],
        ], 0.016, 8, 6),
        chromeMat
      );
      cageG.add(brace);
    });
  }

  /* ============================================================
   * SECTION 16 — ENGINE BAY (V12, visible through rear glass)
   * ==========================================================*/

  const engineGroup = new THREE.Group();
  engineGroup.name = "engine";
  car.add(engineGroup);

  // 16.1  V12 engine block (simplified but proportionally correct)
  {
    // Block centre
    bx(0.72, 0.28, 0.52, engineMat,
      -1.40, 0.62, 0, 0, 0, 0, engineGroup);

    // V-bank cylinder heads (angled)
    [-1, 1].forEach((side) => {
      const headRows = [
        [ [-1.15, 0.65, side * 0.06], [-1.15, 0.80, side * 0.14], [-1.15, 0.88, side * 0.22] ],
        [ [-1.42, 0.65, side * 0.06], [-1.42, 0.80, side * 0.14], [-1.42, 0.88, side * 0.22] ],
        [ [-1.68, 0.64, side * 0.06], [-1.68, 0.78, side * 0.14], [-1.68, 0.86, side * 0.22] ],
      ];
      mesh(gridHullGeo(headRows), engineMat, engineGroup);

      // Cam covers (brushed aluminium)
      bx(0.56, 0.04, 0.18, aluminiumMat,
        -1.42, 0.84, side * 0.14, 0, 0, side * 0.38, engineGroup);

      // Spark plug covers (6 per bank)
      for (let p = 0; p < 6; p++) {
        cyl(0.010, 0.010, 0.05, 6, chromeMat,
          -1.18 + p * 0.10, 0.89, side * 0.18,
          0, 0, 0, engineGroup);
      }

      // Intake runners
      for (let r = 0; r < 6; r++) {
        const runner = new THREE.Mesh(
          makeTube([
            [-1.18 + r * 0.10, 0.86, side * 0.20],
            [-1.18 + r * 0.10, 0.92, side * 0.16],
            [-1.18 + r * 0.10, 0.95, side * 0.08],
          ], 0.024, 6, 8),
          aluminiumMat
        );
        adopt(runner, engineGroup);
      }
    });

    // Central intake plenum (V-shaped)
    bx(0.70, 0.08, 0.40, carbonMat,
      -1.42, 0.95, 0, 0, 0, 0, engineGroup);
    bx(0.65, 0.05, 0.38, aluminiumMat,
      -1.42, 0.99, 0, 0, 0, 0, engineGroup);

    // Throttle body
    cyl(0.045, 0.045, 0.12, 12, aluminiumMat,
      -1.42, 0.99, 0, 0, 0, Math.PI / 2, engineGroup);

    // Coil packs
    [-1, 1].forEach((s) => {
      for (let c = 0; c < 3; c++) {
        bx(0.06, 0.06, 0.04,
          new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 }),
          -1.20 + c * 0.22, 0.91, s * 0.12, 0, 0, 0, engineGroup);
      }
    });
  }

  // 16.2  Engine ancillaries
  {
    // Oil filler cap
    cyl(0.030, 0.030, 0.03, 12, aluminiumMat,
      -1.22, 0.96, 0.22, 0, 0, 0, engineGroup);

    // Coolant reservoir
    bx(0.14, 0.12, 0.10, new THREE.MeshStandardMaterial({
      color: 0xaaccff, transmission: 0.6, transparent: true, opacity: 0.5,
    }), -1.65, 0.72, 0.35, 0, 0, 0, engineGroup);

    // Engine wiring harness tubes
    [-0.18, 0.18].forEach((z) => {
      const harness = new THREE.Mesh(
        makeTube([
          [-1.15, 0.66, z],
          [-1.30, 0.62, z * 1.2],
          [-1.60, 0.60, z * 1.4],
          [-1.75, 0.62, z * 1.3],
        ], 0.012, 10, 6),
        rubberMat
      );
      adopt(harness, engineGroup);
    });

    // Dry-sump oil tank
    cyl(0.08, 0.08, 0.28, 12, aluminiumMat,
      -1.75, 0.66, -0.38, 0, 0, 0, engineGroup);
  }

  /* ============================================================
   * SECTION 17 — WHEELS (20" front / 21" rear, 5-twin-spoke)
   * ==========================================================*/

  const wheels    = [];
  const tireMeshes = [];

  const wheelConfig = [
    { x: FRONT_AXLE_X,  z:  0.92, front: true,  label: "FR" },
    { x: FRONT_AXLE_X,  z: -0.92, front: true,  label: "FL" },
    { x: REAR_AXLE_X,   z:  0.96, front: false,  label: "RR" },
    { x: REAR_AXLE_X,   z: -0.96, front: false,  label: "RL" },
  ];

  wheelConfig.forEach(({ x, z, front, label }) => {
    const wGroup = new THREE.Group();
    wGroup.name = `wheel_${label}`;
    wGroup.position.set(x, WHEEL_Y, z);
    car.add(wGroup);
    wheels.push(wGroup);

    const TR  = front ? 0.420 : 0.465;   // tyre radius
    const TW  = front ? 0.260 : 0.330;   // tyre width
    const RR  = TR - 0.095;              // rim radius
    const outSide = z > 0 ? 1 : -1;     // which side faces out

    // ------ 17.1  Tyre body (segmented for realism) ---------------

    // Outer tread ring
    const tyreTread = new THREE.Mesh(
      new THREE.CylinderGeometry(TR, TR, TW, 48, 1, false),
      tireMat
    );
    tyreTread.rotation.x = Math.PI / 2;
    tyreTread.castShadow = true;
    wGroup.add(tyreTread);
    tireMeshes.push(tyreTread);

    // Tread groove rings (3)
    for (let g = 0; g < 3; g++) {
      const groove = new THREE.Mesh(
        new THREE.TorusGeometry(TR + 0.001, 0.006, 8, 48),
        rubberMat
      );
      groove.position.z = -TW / 4 + g * (TW / 4);
      groove.rotation.x = Math.PI / 2;
      wGroup.add(groove);
    }

    // Sidewalls
    [-1, 1].forEach((dir) => {
      // Flat face
      const swMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(TR - 0.003, RR + 0.005,
          0.010, 48, 1, false),
        tireSideMat
      );
      swMesh.rotation.x = Math.PI / 2;
      swMesh.position.z = dir * (TW / 2 - 0.005);
      wGroup.add(swMesh);

      // Tyre sidewall text ring (bump detail)
      const textRing = new THREE.Mesh(
        new THREE.TorusGeometry(TR - 0.030, 0.004, 6, 60),
        tireSideMat
      );
      textRing.rotation.x = Math.PI / 2;
      textRing.position.z = dir * (TW / 2 - 0.008);
      wGroup.add(textRing);
    });

    // ------ 17.2  Brake disc (drilled + slotted) ------------------

    const discZ = outSide * -(TW / 2 - 0.055);
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(RR - 0.018, RR - 0.018, 0.032, 32),
      brakeDiscMat
    );
    disc.rotation.x = Math.PI / 2;
    disc.position.z  = discZ;
    wGroup.add(disc);

    // Drilled holes (10 holes per disc)
    for (let h = 0; h < 10; h++) {
      const ang = (h / 10) * Math.PI * 2;
      const hr  = RR - 0.088;
      const hole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.014, 0.014, 0.038, 8),
        bodyDarkMat
      );
      hole.rotation.x = Math.PI / 2;
      hole.position.set(
        Math.cos(ang) * hr,
        Math.sin(ang) * hr,
        discZ
      );
      wGroup.add(hole);
    }

    // Slotted channels (8 radial slots)
    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2;
      const slotMesh = new THREE.Mesh(
        new THREE.BoxGeometry(RR * 0.62, 0.038, 0.008),
        bodyDarkMat
      );
      slotMesh.position.z  = discZ;
      slotMesh.rotation.z  = ang;
      wGroup.add(slotMesh);
    }

    // Disc bell (hat)
    cyl(RR - 0.10, RR - 0.10, 0.065, 16, brakeDiscMat,
      0, 0, discZ - outSide * 0.035,
      Math.PI / 2, 0, 0, wGroup);

    // ------ 17.3  Brembo caliper (6-piston) ----------------------

    const calG = new THREE.Group();
    calG.position.set(0, RR - 0.05, discZ + outSide * 0.035);
    wGroup.add(calG);

    // Main caliper body
    bx(0.11, 0.18, 0.068, caliperMat, 0, 0, 0, 0, 0, 0, calG);
    // Piston faces (6)
    for (let p = 0; p < 6; p++) {
      const angle = (p / 6) * Math.PI - Math.PI / 2;
      const px = Math.cos(angle) * 0.042;
      const py = Math.sin(angle) * 0.042;
      cyl(0.010, 0.010, 0.014, 8, chromeMat,
        px, py, outSide * 0.035,
        Math.PI / 2, 0, 0, calG);
    }
    // Caliper bleed nipple
    cyl(0.006, 0.006, 0.015, 6, chromeMat,
      0.06, 0.06, 0, 0, 0, 0, calG);
    // "BREMBO" text indicator (coloured stripe)
    bx(0.10, 0.018, 0.068, new THREE.MeshStandardMaterial({
      color: accentColor, roughness: 0.3, ...em(accentColor, 0.6),
    }), -0.002, 0.065, 0, 0, 0, 0, calG);

    // ------ 17.4  Rim (5-twin-spoke forged alloy) -----------------

    const rimZ = outSide * (TW / 2 - 0.040);

    // Rim outer barrel
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(RR, RR - 0.015, TW - 0.02, 36, 1, true),
      rimMat
    );
    barrel.rotation.x = Math.PI / 2;
    wGroup.add(barrel);

    // Outer bead seat
    [-1, 1].forEach((dir) => {
      const bead = new THREE.Mesh(
        new THREE.CylinderGeometry(RR + 0.004, RR + 0.004, 0.022, 36),
        rimMat
      );
      bead.rotation.x = Math.PI / 2;
      bead.position.z  = dir * (TW / 2 - 0.012);
      wGroup.add(bead);
    });

    // Spoke face disc (solid inner)
    const rimFace = new THREE.Mesh(
      new THREE.CylinderGeometry(RR - 0.015, RR - 0.015, 0.025, 36),
      rimMat
    );
    rimFace.rotation.x = Math.PI / 2;
    rimFace.position.z  = rimZ;
    wGroup.add(rimFace);

    // 5-twin-spoke design (10 individual spoke arms)
    const SPOKES = 5;
    for (let i = 0; i < SPOKES; i++) {
      const ang = (i / SPOKES) * Math.PI * 2;
      [-0.052, 0.052].forEach((off) => {
        // Each spoke arm — tapered from hub to rim
        const spokeGeo = new THREE.BufferGeometry();
        const spokeVerts = [];
        const STEPS = 10;
        for (let s = 0; s <= STEPS; s++) {
          const t   = s / STEPS;
          const r   = 0.065 + t * (RR - 0.085);
          const w   = 0.040 - t * 0.016;  // taper
          const th  = 0.025 - t * 0.010;  // taper in depth

          const baseAng = ang + off / r;
          const perpX   = Math.cos(baseAng + Math.PI / 2) * w;
          const perpY   = Math.sin(baseAng + Math.PI / 2) * w;

          const cx = Math.cos(ang) * r;
          const cy = Math.sin(ang) * r;

          // 4 verts per step (quad cross-section)
          spokeVerts.push(
            cx + perpX, cy + perpY,  th,
            cx - perpX, cy - perpY,  th,
            cx - perpX, cy - perpY, -th,
            cx + perpX, cy + perpY, -th,
          );
        }
        const spokeFaces = [];
        for (let s = 0; s < STEPS; s++) {
          const base = s * 4;
          const top  = base + 4;
          // Front face
          spokeFaces.push(base, top + 1, top,   base, base + 1, top + 1);
          // Back face
          spokeFaces.push(base + 2, top + 2, top + 3, base + 2, top + 3, base + 3);
          // Sides
          spokeFaces.push(base, top, top + 3,   base, top + 3, base + 3);
          spokeFaces.push(base + 1, base + 2, top + 2, base + 1, top + 2, top + 1);
        }
        spokeGeo.setAttribute("position",
          new THREE.BufferAttribute(new Float32Array(spokeVerts), 3));
        spokeGeo.setIndex(spokeFaces);
        spokeGeo.computeVertexNormals();
        const spokeMesh = new THREE.Mesh(spokeGeo, rimMat);
        spokeMesh.rotation.x = Math.PI / 2;
        spokeMesh.position.z  = rimZ;
        wGroup.add(spokeMesh);
      });
    }

    // Spoke tip accent rings
    for (let i = 0; i < SPOKES; i++) {
      const ang = (i / SPOKES) * Math.PI * 2;
      const tip = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.028, 0.020),
        rimAccentMat
      );
      tip.position.set(
        Math.cos(ang) * (RR - 0.040),
        Math.sin(ang) * (RR - 0.040),
        rimZ
      );
      tip.rotation.z = ang;
      wGroup.add(tip);
    }

    // Centre cap
    const capMesh = cyl(0.058, 0.058, 0.032, 16, rimAccentMat,
      0, 0, rimZ + outSide * 0.016, Math.PI / 2, 0, 0, wGroup);

    // Lamborghini bull logo on cap (simplified)
    mesh(new THREE.CircleGeometry(0.042, 16),
      new THREE.MeshStandardMaterial({ color: 0xffd700, ...em(0xffaa00, 1.0) }),
      wGroup
    ).position.set(0, 0, rimZ + outSide * 0.033);

    // Valve stem
    cyl(0.005, 0.005, 0.032, 6, chromeMat,
      0, -(RR + 0.002), rimZ,
      0, 0, 0, wGroup);

    // ------ 17.5  Wheel spacers / hub bolts -----------------------
    for (let b = 0; b < 5; b++) {
      const bang = (b / 5) * Math.PI * 2;
      const boltR = 0.06;
      cyl(0.009, 0.009, 0.025, 6, chromeMat,
        Math.cos(bang) * boltR, Math.sin(bang) * boltR,
        rimZ + outSide * 0.012,
        Math.PI / 2, 0, 0, wGroup);
    }
  });

  /* ============================================================
   * SECTION 18 — AMBIENT & ACCENT LIGHTING
   * ==========================================================*/

  // 18.1  Under-glow (colour-matched to body)
  const underLight = new THREE.PointLight(bodyColor, lightsOn ? 1.2 : 0, 7, 2.2);
  underLight.position.set(0, -0.12, 0);
  car.add(underLight);

  // 18.2  Rear under-glow (static red)
  const rearGlow = new THREE.PointLight(0xff1500, lightsOn ? 0.8 : 0, 3, 2.5);
  rearGlow.position.set(-2.0, 0.08, 0);
  car.add(rearGlow);

  // 18.3  Cabin ambient fill
  const cabinFill = new THREE.PointLight(accentColor, 0.30, 2.8, 2.5);
  cabinFill.position.set(0.20, 0.85, 0);
  car.add(cabinFill);

  // 18.4  Engine bay glow (heat orange)
  const engineGlow = new THREE.PointLight(0xff6600, 0.50, 2.5, 2.0);
  engineGlow.position.set(-1.42, 0.75, 0);
  car.add(engineGlow);

  // 18.5  Exhaust heat shimmer light
  const exhaustGlow = new THREE.PointLight(0xff3300, lightsOn ? 0.6 : 0.1, 1.8, 2.5);
  exhaustGlow.position.set(-2.50, 0.28, 0);
  car.add(exhaustGlow);

  /* ============================================================
   * SECTION 19 — CONTACT SHADOW & GROUND PLANE
   * ==========================================================*/

  {
    // Soft contact shadow blob
    const shadowGeo = new THREE.PlaneGeometry(5.8, 2.50, 2, 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color:       0x000000,
      transparent: true,
      opacity:     0.40,
      depthWrite:  false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.y  =  0.002;
    shadowMesh.receiveShadow = false;
    car.add(shadowMesh);

    // Tyre contact patches (small, per wheel)
    wheelConfig.forEach(({ x, z }) => {
      const patch = new THREE.Mesh(
        new THREE.PlaneGeometry(0.56, 0.32),
        new THREE.MeshBasicMaterial({
          color: 0x000000, transparent: true,
          opacity: 0.55, depthWrite: false,
        })
      );
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(x, 0.001, z);
      car.add(patch);
    });
  }

  /* ============================================================
   * SECTION 20 — ANTENNA & MISC EXTERNAL DETAILS
   * ==========================================================*/

  {
    // Rear shark-fin antenna
    const antennaShape = new THREE.Shape([
      new THREE.Vector2(-0.16,  0.00),
      new THREE.Vector2( 0.02,  0.00),
      new THREE.Vector2( 0.02,  0.20),
      new THREE.Vector2(-0.16,  0.20),
    ]);
    const antennaGeo = new THREE.ExtrudeGeometry(antennaShape, {
      depth: 0.010, bevelEnabled: true,
      bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2,
    });
    const antennaMesh = new THREE.Mesh(antennaGeo, bodyDarkMat);
    antennaMesh.position.set(-1.70, 1.05, -0.005);
    antennaMesh.rotation.y = Math.PI / 2;
    car.add(antennaMesh);

    // Front tow hook cover
    bx(0.09, 0.05, 0.05, bodyMat,
      2.39, 0.12, 0.60, 0, 0, 0);

    // Rear tow hook
    const towHook = mesh(
      new THREE.TorusGeometry(0.025, 0.007, 6, 12, Math.PI),
      chromeMat
    );
    towHook.position.set(-2.38, 0.18, 0);
    towHook.rotation.y = Math.PI / 2;

    // Front number plate recess
    bx(0.018, 0.145, 0.52, bodyDarkMat,
      2.395, 0.24, 0, 0, 0, 0);
    // Plate
    bx(0.010, 0.130, 0.50, new THREE.MeshStandardMaterial({
      color: 0xf0f0d0, roughness: 0.9,
    }), 2.397, 0.24, 0, 0, 0, 0);

    // Rear number plate
    bx(0.018, 0.145, 0.52, bodyDarkMat,
      -2.385, 0.38, 0, 0, 0, 0);
    bx(0.010, 0.130, 0.50, new THREE.MeshStandardMaterial({
      color: 0xf0f0d0, roughness: 0.9,
    }), -2.387, 0.38, 0, 0, 0, 0);

    // Fuel filler cap (left rear quarter)
    const fuelCapG = new THREE.Group();
    fuelCapG.position.set(-1.65, 0.58, -0.99);
    car.add(fuelCapG);
    cyl(0.045, 0.045, 0.018, 20, bodyMat,
      0, 0, 0, Math.PI / 2, 0, 0, fuelCapG);
    cyl(0.035, 0.035, 0.012, 20, chromeMat,
      0, 0, 0, Math.PI / 2, 0, 0, fuelCapG);
  }

  /* ============================================================
   * SECTION 21 — SUSPENSION GEOMETRY (visible lower arms)
   * ==========================================================*/

  wheelConfig.forEach(({ x, z, front }) => {
    const suspG = new THREE.Group();
    suspG.name = `susp_${front ? "F" : "R"}_${z > 0 ? "R" : "L"}`;
    car.add(suspG);

    const outSide = z > 0 ? 1 : -1;
    const TR      = front ? 0.420 : 0.465;

    // Lower control arm (wishbone)
    const lcaFront = new THREE.Mesh(
      makeTube([
        [x,       0.22, z * 0.62],
        [x - 0.12, 0.20, z * 0.80],
        [x,       0.20, z * 0.92],
      ], 0.016, 8, 6),
      aluminiumMat
    );
    adopt(lcaFront, suspG);

    const lcaRear = new THREE.Mesh(
      makeTube([
        [x - 0.28, 0.22, z * 0.62],
        [x - 0.18, 0.20, z * 0.82],
        [x,        0.20, z * 0.92],
      ], 0.016, 8, 6),
      aluminiumMat
    );
    adopt(lcaRear, suspG);

    // Upper control arm
    const ucaFront = new THREE.Mesh(
      makeTube([
        [x,        0.38, z * 0.68],
        [x - 0.05, 0.36, z * 0.82],
        [x,        0.36, z * 0.90],
      ], 0.013, 8, 6),
      aluminiumMat
    );
    adopt(ucaFront, suspG);

    // Pushrod
    const pushrod = new THREE.Mesh(
      makeTube([
        [x,        0.38, z * 0.84],
        [x - 0.10, 0.32, z * 0.70],
        [x - 0.20, 0.28, z * 0.58],
      ], 0.010, 6, 5),
      chromeMat
    );
    adopt(pushrod, suspG);

    // Coilover spring (visible behind pushrod)
    const springCurve = new THREE.CatmullRomCurve3(
      Array.from({ length: 16 }, (_, i) => {
        const t = i / 15;
        const a = t * Math.PI * 10;
        return new THREE.Vector3(
          x - 0.20 + t * 0.05,
          0.24 + t * 0.16 + Math.sin(a) * 0.020,
          z * 0.55 + Math.cos(a) * 0.020,
        );
      })
    );
    const spring = new THREE.Mesh(
      new THREE.TubeGeometry(springCurve, 80, 0.008, 6, false),
      chromeMat
    );
    adopt(spring, suspG);

    // Knuckle / upright
    bx(0.06, 0.22, 0.04, aluminiumMat,
      x, 0.28, z * 0.93, 0, 0, 0, suspG);
  });

  /* ============================================================
   * SECTION 22 — UPDATE LOOP & DISPOSE
   * ==========================================================*/

  let time = 0;

  // Per-wheel spin rate (can be overridden externally)
  const wheelSpinRate = { FL: 0, FR: 0, RL: 0, RR: 0 };

  /**
   * Call each frame with delta-time in seconds.
   * @param {number} dt
   * @param {object} [state]   Optional external state
   * @param {number} [state.speed]        m/s — drives wheel spin
   * @param {number} [state.steerAngle]   radians — front wheel steer
   * @param {boolean}[state.lightsOn]
   * @param {boolean}[state.braking]      brakes applied → red glow
   */
  const update = (dt = 0.016, state = {}) => {
    time += dt;

    const speed = state.speed ?? 8;              // default idle drift

    // --- 22.1  Wheel rotation ---
    const spinPerSec = speed / (Math.PI * 2 * 0.43); // ω = v / r
    wheels.forEach((wg) => {
      wg.rotation.z -= spinPerSec * dt * Math.PI * 2;
    });

    // --- 22.2  Steering input (front wheels) ---
    if (state.steerAngle !== undefined) {
      wheels[0].rotation.y = state.steerAngle;  // FR
      wheels[1].rotation.y = state.steerAngle;  // FL
    }

    // --- 22.3  Headlight toggle ---
    const lOn = state.lightsOn ?? lightsOn;
    headlights.forEach((l) => {
      if (l instanceof THREE.PointLight) l.intensity = lOn ? 3.0 : 0;
      if (l instanceof THREE.SpotLight)  l.intensity = lOn ? 4.0 : 0;
    });

    // --- 22.4  Brake glow ---
    if (state.braking) {
      taillightMeshes.forEach((m) => {
        m.material.emissiveIntensity = 8.0;
      });
      exhaustGlow.intensity = 0.2;
    } else {
      taillightMeshes.forEach((m) => {
        m.material.emissiveIntensity = 5.0;
      });
    }

    // --- 22.5  Under-glow pulse (subtle) ---
    underLight.intensity = (lOn ? 1.2 : 0) + Math.sin(time * 1.8) * 0.15;

    // --- 22.6  Exhaust heat flicker ---
    exhaustGlow.intensity = 0.5 + Math.sin(time * 14.0) * 0.15
      + Math.sin(time * 7.3) * 0.10;

    // --- 22.7  Engine bay breathing light (simulates valve timing) ---
    engineGlow.intensity = 0.45 + Math.sin(time * 26.0) * 0.12;

    // --- 22.8  Active wing deploy simulation ---
    // (speed > 30 m/s ≈ 108 km/h → wing raises)
    const wingDeploy = THREE.MathUtils.clamp((speed - 20) / 20, 0, 1);
    wingGroup.rotation.x = wingDeploy * 0.18;  // max ~10° AoA
  };

  const dispose = () => {
    car.traverse((obj) => {
      if (obj.isMesh) {
        obj.geometry?.dispose();
      }
    });
    Object.values(materials).forEach((m) => m?.dispose());
    parent.remove(car);
  };

  /* ============================================================
   * SECTION 23 — PUBLIC API
   * ==========================================================*/

  return {
    car,
    wheels,
    tires:       tireMeshes,
    headlights,
    taillights:  taillightMeshes,
    underLight,
    materials,
    // Convenience refs
    groups: {
      chassis:    chassisGroup,
      lowerBody:  lowerBodyGroup,
      upperBody:  upperBodyGroup,
      glazing:    glazingGroup,
      diffuser:   diffuserGroup,
      exhaust:    exhaustGroup,
      wing:       wingGroup,
      interior:   interiorGroup,
      engine:     engineGroup,
    },
    update,
    dispose,
  };
}