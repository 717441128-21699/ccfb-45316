import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, DynamicTexture, Engine,
  HemisphericLight, Mesh, MeshBuilder, ParticleSystem, PointerEventTypes,
  Quaternion, Scene, StandardMaterial, TransformNode, Vector3, VertexData,
} from '@babylonjs/core';
import { MATERIALS, houseType } from './data';
import { seamVulnerable, stackDepth } from './roof';
import { Cell, CellChange, HouseTypeDef, Job, SlopeGeom } from './types';

// ============ 坡面几何 ============

export interface SlopeDef {
  rows: number;
  cols: number;
  angleDeg: number;
  eave: [Vector3, Vector3];   // 檐口线（u: 0→1）
  ridge: [Vector3, Vector3];  // 屋脊线
}

const OV = 0.55; // 檐口挑出

export function computeSlopes(ht: HouseTypeDef): SlopeDef[] {
  const L = ht.length, W = ht.width;
  const rise = ht.ridgeH - ht.wallH;
  const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const defs: SlopeDef[] = [];

  if (ht.style === 'double' || ht.style === 'mono') {
    const run = W / 2 + OV;
    const angle = (Math.atan2(rise, run) * 180) / Math.PI;
    defs.push({
      rows: ht.rows, cols: ht.cols, angleDeg: angle,
      eave: [v(-L / 2 - OV, ht.wallH, W / 2 + OV), v(L / 2 + OV, ht.wallH, W / 2 + OV)],
      ridge: [v(-L / 2, ht.ridgeH, 0), v(L / 2, ht.ridgeH, 0)],
    });
    if (ht.style === 'double') {
      defs.push({
        rows: ht.rows, cols: ht.cols, angleDeg: angle,
        eave: [v(L / 2 + OV, ht.wallH, -W / 2 - OV), v(-L / 2 - OV, ht.wallH, -W / 2 - OV)],
        ridge: [v(L / 2, ht.ridgeH, 0), v(-L / 2, ht.ridgeH, 0)],
      });
    }
  } else {
    // 四坡（庑殿）：南北两坡 + 东西两个收尖的坡
    const run = W / 2 + OV;
    const angle = (Math.atan2(rise, run) * 180) / Math.PI;
    const ridgeHalf = Math.max(0.5, L / 2 - run);
    const hipCols = Math.max(6, Math.round((W + 2 * OV) / 0.55));
    defs.push({
      rows: ht.rows, cols: ht.cols, angleDeg: angle,
      eave: [v(-L / 2 - OV, ht.wallH, W / 2 + OV), v(L / 2 + OV, ht.wallH, W / 2 + OV)],
      ridge: [v(-ridgeHalf, ht.ridgeH, 0), v(ridgeHalf, ht.ridgeH, 0)],
    });
    defs.push({
      rows: ht.rows, cols: ht.cols, angleDeg: angle,
      eave: [v(L / 2 + OV, ht.wallH, -W / 2 - OV), v(-L / 2 - OV, ht.wallH, -W / 2 - OV)],
      ridge: [v(ridgeHalf, ht.ridgeH, 0), v(-ridgeHalf, ht.ridgeH, 0)],
    });
    // 东坡（屋脊收成一点）
    defs.push({
      rows: ht.rows, cols: hipCols, angleDeg: angle,
      eave: [v(L / 2 + OV, ht.wallH, -W / 2 - OV), v(L / 2 + OV, ht.wallH, W / 2 + OV)],
      ridge: [v(ridgeHalf, ht.ridgeH, 0), v(ridgeHalf, ht.ridgeH, 0)],
    });
    // 西坡
    defs.push({
      rows: ht.rows, cols: hipCols, angleDeg: angle,
      eave: [v(-L / 2 - OV, ht.wallH, W / 2 + OV), v(-L / 2 - OV, ht.wallH, -W / 2 - OV)],
      ridge: [v(-ridgeHalf, ht.ridgeH, 0), v(-ridgeHalf, ht.ridgeH, 0)],
    });
  }
  return defs;
}

export function slopeGeoms(defs: SlopeDef[]): SlopeGeom[] {
  return defs.map((d) => ({ rows: d.rows, cols: d.cols, angleDeg: d.angleDeg }));
}

function slopePoint(d: SlopeDef, t: number, u: number): Vector3 {
  const e = Vector3.Lerp(d.eave[0], d.eave[1], u);
  const r = Vector3.Lerp(d.ridge[0], d.ridge[1], u);
  return Vector3.Lerp(e, r, t);
}

// ============ 场景 ============

let engine: Engine | null = null;
let scene: Scene | null = null;
let camera: ArcRotateCamera | null = null;
let roofRoot: TransformNode | null = null;
let cellMeshes: Mesh[][] = []; // [slope][r*C+c]
let cellBase: { center: Vector3; normal: Vector3 }[][] = [];
let currentJob: Job | null = null;
let selectedMesh: Mesh | null = null;
let markers: Mesh[] = [];
let rainPS: ParticleSystem | null = null;
const matCache = new Map<string, StandardMaterial>();

export function initScene(canvas: HTMLCanvasElement): void {
  engine = new Engine(canvas, true, { preserveDrawingBuffer: false });
  scene = new Scene(engine);
  scene.clearColor = new Color4(0.74, 0.84, 0.9, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.0035;
  scene.fogColor = new Color3(0.74, 0.84, 0.9);

  camera = new ArcRotateCamera('cam', -Math.PI / 2.4, 1.05, 26, new Vector3(0, 3, 0), scene);
  camera.attachControl(canvas, true);
  camera.lowerRadiusLimit = 8;
  camera.upperRadiusLimit = 70;
  camera.wheelDeltaPercentage = 0.01;

  const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, 0.3), scene);
  hemi.intensity = 0.95;
  hemi.groundColor = new Color3(0.72, 0.66, 0.5);
  const sun = new DirectionalLight('sun', new Vector3(-0.4, -1, 0.5), scene);
  sun.intensity = 0.55;

  // 地面（沙滩）与远处的海
  const ground = MeshBuilder.CreateGround('ground', { width: 500, height: 500 }, scene);
  const gm = new StandardMaterial('gm', scene);
  gm.diffuseColor = Color3.FromHexString('#c9b892');
  gm.specularColor = Color3.Black();
  ground.material = gm;

  const sea = MeshBuilder.CreateGround('sea', { width: 500, height: 220 }, scene);
  sea.position = new Vector3(0, -0.12, -160);
  const sm = new StandardMaterial('sm', scene);
  sm.diffuseColor = Color3.FromHexString('#2a6f8f');
  sm.emissiveColor = Color3.FromHexString('#1d4e66');
  sm.specularColor = new Color3(0.4, 0.5, 0.55);
  sea.material = sm;

  engine.runRenderLoop(() => { scene?.render(); });
  window.addEventListener('resize', () => engine?.resize());
}

export function resizeScene(): void { engine?.resize(); }

function material(hex: string): StandardMaterial {
  let m = matCache.get(hex);
  if (!m && scene) {
    m = new StandardMaterial('m' + hex, scene);
    m.diffuseColor = Color3.FromHexString(hex);
    m.specularColor = new Color3(0.05, 0.05, 0.05);
    matCache.set(hex, m);
  }
  return m!;
}

// ============ 山墙（三角墙） ============

function createGable(
  name: string, zHalf: number, yBase: number, yPeak: number, thick: number, mat: StandardMaterial,
): Mesh {
  const t = thick / 2;
  const A0 = [-t, yBase, -zHalf], B0 = [-t, yBase, zHalf], P0 = [-t, yPeak, 0];
  const A1 = [t, yBase, -zHalf], B1 = [t, yBase, zHalf], P1 = [t, yPeak, 0];
  const positions = [...A0, ...B0, ...P0, ...A1, ...B1, ...P1];
  const indices = [
    0, 2, 1, 3, 4, 5,       // 两个三角面
    0, 1, 4, 0, 4, 3,       // 底边侧面
    1, 2, 5, 1, 5, 4,       // 右斜边
    2, 0, 3, 2, 3, 5,       // 左斜边
  ];
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene!);
  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;
  vd.applyToMesh(mesh);
  mesh.material = mat;
  return mesh;
}

// ============ 建房 ============

export function buildHouse(job: Job): void {
  if (!scene) return;
  clearMarkers();
  selectedMesh = null;
  if (roofRoot) { roofRoot.dispose(false, true); }
  matCache.clear();
  rainStop();

  currentJob = job;
  const ht = houseType(job.houseId);
  const defs = computeSlopes(ht);
  roofRoot = new TransformNode('roof', scene);

  const L = ht.length, W = ht.width;

  // 石墙
  const wallMat = material('#8d8676');
  const walls = MeshBuilder.CreateBox('walls', { width: L, height: ht.wallH, depth: W }, scene);
  walls.position.y = ht.wallH / 2;
  walls.material = wallMat;
  walls.parent = roofRoot;
  walls.isPickable = false;

  // 山墙 / 后墙
  if (ht.style === 'double') {
    for (const sx of [-1, 1]) {
      const g = createGable('gable', W / 2, ht.wallH, ht.ridgeH, 0.26, wallMat);
      g.position.x = (sx * (L - 0.26)) / 2;
      g.parent = roofRoot;
      g.isPickable = false;
    }
  } else if (ht.style === 'mono') {
    const back = MeshBuilder.CreateBox('backwall', {
      width: L, height: ht.ridgeH - ht.wallH, depth: 0.24,
    }, scene);
    back.position = new Vector3(0, (ht.wallH + ht.ridgeH) / 2, -W / 2 + 0.12);
    back.material = wallMat;
    back.parent = roofRoot;
    back.isPickable = false;
    for (const sx of [-1, 1]) {
      const g = createGable('gable', W / 2, ht.wallH, ht.ridgeH, 0.26, wallMat);
      g.position.x = (sx * (L - 0.26)) / 2;
      g.parent = roofRoot;
      g.isPickable = false;
    }
  }

  // 门与窗（南面）
  const doorMat = material('#4a3524');
  const door = MeshBuilder.CreatePlane('door', { width: 1.1, height: 1.9 }, scene);
  door.position = new Vector3(0, 0.95, W / 2 + 0.01);
  door.material = doorMat;
  door.parent = roofRoot;
  door.isPickable = false;
  for (const dx of [-L / 4, L / 4]) {
    const win = MeshBuilder.CreatePlane('win', { width: 0.9, height: 0.8 }, scene);
    win.position = new Vector3(dx, 1.5, W / 2 + 0.01);
    win.material = material('#2e3a3a');
    win.parent = roofRoot;
    win.isPickable = false;
  }

  // 每个坡：屋笆底板 + 一格一格的草层
  cellMeshes = [];
  cellBase = [];
  const baseMat = material('#4a3b2a');
  defs.forEach((d, s) => {
    const slopeMeshes: Mesh[] = [];
    const slopeBase: { center: Vector3; normal: Vector3 }[] = [];

    const midC = slopePoint(d, 0.5, 0.5);
    const dirU = d.eave[1].subtract(d.eave[0]).normalize();
    const dirT = slopePoint(d, 1, 0.5).subtract(slopePoint(d, 0, 0.5)).normalize();
    let normal = Vector3.Cross(dirT, dirU);
    if (normal.y < 0) normal = Vector3.Cross(dirU, dirT);
    normal = normal.normalize();
    const rot = Quaternion.FromLookDirectionLH(dirT, normal);

    const eaveLen = Vector3.Distance(d.eave[0], d.eave[1]);
    const slopeLen = Vector3.Distance(slopePoint(d, 0, 0.5), slopePoint(d, 1, 0.5));

    // 屋笆底板
    const slab = MeshBuilder.CreateBox('slab' + s, {
      width: eaveLen, height: 0.12, depth: slopeLen,
    }, scene);
    slab.rotationQuaternion = rot;
    slab.position = midC.add(normal.scale(0.06));
    slab.material = baseMat;
    slab.parent = roofRoot;
    slab.isPickable = false;

    for (let r = 0; r < d.rows; r++) {
      for (let c = 0; c < d.cols; c++) {
        const u0 = c / d.cols, u1 = (c + 1) / d.cols;
        const tc = (r + 0.5) / d.rows;
        const uc = (c + 0.5) / d.cols;
        const center = slopePoint(d, tc, uc);
        const w = Vector3.Distance(slopePoint(d, tc, u0), slopePoint(d, tc, u1));
        const dep = slopeLen / d.rows;
        const cell = MeshBuilder.CreateBox(`cell_${s}_${r}_${c}`, {
          width: Math.max(0.08, w * 0.985), height: 1, depth: dep * 1.03,
        }, scene);
        cell.rotationQuaternion = rot;
        cell.parent = roofRoot;
        cell.metadata = { s, idx: r * d.cols + c };
        slopeMeshes.push(cell);
        slopeBase.push({ center, normal });
      }
    }
    cellMeshes.push(slopeMeshes);
    cellBase.push(slopeBase);
  });

  // 屋脊压条
  const ridgeMid = Vector3.Lerp(defs[0].ridge[0], defs[0].ridge[1], 0.5);
  const ridgeLen = Vector3.Distance(defs[0].ridge[0], defs[0].ridge[1]);
  const ridge = MeshBuilder.CreateBox('ridge', { width: ridgeLen + 0.3, height: 0.22, depth: 0.6 }, scene);
  ridge.position = ridgeMid.add(new Vector3(0, 0.16, 0));
  ridge.material = material('#33402c');
  ridge.parent = roofRoot;
  ridge.isPickable = false;

  // 相机对准
  if (camera) {
    camera.target = new Vector3(0, ht.wallH * 0.9, 0);
    camera.radius = Math.max(L, W) * 1.7 + 6;
  }

  refreshAllCells();
}

// ============ 格子外观 ============

function cellColor(cell: Cell): string {
  if (cell.lifted) return '#b23a2e';
  if (cell.layers.length === 0) return '#5a4a36';
  const top = cell.layers[cell.layers.length - 1];
  const base = Color3.FromHexString(MATERIALS[top.mat].color);
  let col = base.scale(1 - (1 - top.tight) * 0.3);
  if (seamVulnerable(cell)) {
    col = Color3.Lerp(col, Color3.FromHexString('#c97b2d'), 0.35);
  }
  if ((cell.leak ?? 0) > 5) {
    col = Color3.Lerp(col, Color3.FromHexString('#2f6fb8'), 0.4);
  }
  return col.toHexString();
}

export function updateCellMesh(s: number, idx: number): void {
  if (!currentJob?.roof) return;
  const mesh = cellMeshes[s]?.[idx];
  const base = cellBase[s]?.[idx];
  if (!mesh || !base) return;
  const cell = currentJob.roof.slopes[s].cells[idx];
  const h = Math.max(0.05, stackDepth(cell) / 100);
  mesh.scaling.y = h;
  mesh.position = base.center.add(base.normal.scale(0.12 + h / 2));
  mesh.material = material(cellColor(cell));
}

export function refreshAllCells(): void {
  if (!currentJob?.roof) return;
  currentJob.roof.slopes.forEach((sl, s) => {
    for (let i = 0; i < sl.cells.length; i++) updateCellMesh(s, i);
  });
}

// ============ 交互 ============

export function onCellPicked(cb: (s: number, idx: number) => void): void {
  if (!scene) return;
  scene.onPointerObservable.add((pi) => {
    if (pi.type !== PointerEventTypes.POINTERPICK) return;
    const mesh = pi.pickInfo?.pickedMesh;
    const md = mesh?.metadata as { s: number; idx: number } | undefined;
    if (md) cb(md.s, md.idx);
  });
}

export function setSelected(s: number, idx: number): void {
  if (selectedMesh) {
    selectedMesh.renderOutline = false;
    selectedMesh = null;
  }
  const mesh = cellMeshes[s]?.[idx];
  if (mesh) {
    mesh.renderOutline = true;
    mesh.outlineColor = Color3.FromHexString('#ffd97a');
    mesh.outlineWidth = 0.06;
    selectedMesh = mesh;
  }
}

// ============ 检验标记 ============

function textMarker(text: string, color: string, pos: Vector3): void {
  if (!scene) return;
  const plane = MeshBuilder.CreatePlane('mk', { size: 0.85 }, scene);
  const dt = new DynamicTexture('dt', { width: 128, height: 128 }, scene, true);
  dt.hasAlpha = true;
  dt.drawText(text, null, null, 'bold 88px sans-serif', color, 'transparent', true);
  const m = new StandardMaterial('mkm', scene);
  m.emissiveTexture = dt;
  m.opacityTexture = dt;
  m.disableLighting = true;
  plane.material = m;
  plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
  plane.position = pos;
  plane.isPickable = false;
  markers.push(plane);
}

export function showChangeMarkers(changes: CellChange[]): void {
  if (!currentJob?.roof) return;
  for (const ch of changes) {
    const base = cellBase[ch.s]?.[ch.r * (currentJob.roof.slopes[ch.s].cols) + ch.c];
    if (!base) continue;
    const h = Math.max(0.05, stackDepth(ch.cell) / 100);
    const top = base.center.add(base.normal.scale(0.12 + h + 0.55));
    if (ch.liftedNow) textMarker('掀', '#ff6b5e', top);
    else if (ch.slippedNow) textMarker('滑', '#ffb84d', top);
    else if (ch.leakAdd > 5) textMarker('漏', '#5ea8ff', top);
  }
}

export function clearMarkers(): void {
  for (const m of markers) m.dispose();
  markers = [];
}

// ============ 雨效 ============

function rainTexture(): DynamicTexture {
  const dt = new DynamicTexture('rain', { width: 16, height: 64 }, scene!, false);
  const ctx2 = dt.getContext();
  ctx2.strokeStyle = 'rgba(200,220,255,0.9)';
  ctx2.lineWidth = 3;
  ctx2.beginPath();
  ctx2.moveTo(8, 4);
  ctx2.lineTo(8, 60);
  ctx2.stroke();
  dt.update();
  return dt;
}

export function rainStart(): void {
  if (!scene || rainPS || !currentJob) return;
  const ht = houseType(currentJob.houseId);
  const emitter = MeshBuilder.CreateBox('emitter', {
    width: ht.length + 6, height: 0.1, depth: ht.width + 6,
  }, scene);
  emitter.position = new Vector3(0, ht.ridgeH + 7, 0);
  emitter.isVisible = false;
  rainPS = new ParticleSystem('rain', 3000, scene);
  rainPS.particleTexture = rainTexture();
  rainPS.emitter = emitter;
  rainPS.minEmitBox = new Vector3(-(ht.length + 6) / 2, 0, -(ht.width + 6) / 2);
  rainPS.maxEmitBox = new Vector3((ht.length + 6) / 2, 0, (ht.width + 6) / 2);
  rainPS.direction1 = new Vector3(-0.15, -1, 0);
  rainPS.direction2 = new Vector3(0.15, -1, 0);
  rainPS.minSize = 0.06;
  rainPS.maxSize = 0.16;
  rainPS.minLifeTime = 0.5;
  rainPS.maxLifeTime = 0.9;
  rainPS.emitRate = 2200;
  rainPS.gravity = new Vector3(0, -18, 0);
  rainPS.color1 = new Color4(0.7, 0.8, 0.95, 0.5);
  rainPS.color2 = new Color4(0.75, 0.85, 1, 0.6);
  rainPS.start();
}

export function rainStop(): void {
  if (rainPS) {
    rainPS.stop();
    rainPS.dispose();
    rainPS = null;
  }
  const em = scene?.getMeshByName('emitter');
  if (em) em.dispose();
}

export function disposeScene(): void {
  engine?.dispose();
  engine = null;
  scene = null;
}

/** 若当前 3D 场景不是这个活，重建房屋 */
export function ensureHouse(job: Job): void {
  if (currentJob?.id !== job.id) buildHouse(job);
}
