import { MATERIALS, TARGET_LAYERS, houseType } from './data';
import {
  Cell, Layer, MaterialId, RoofState, SlopeState,
} from './types';

// ============ 屋顶模型：建顶、铺草、查缝 ============

export function createRoof(houseTypeId: string): RoofState {
  const ht = houseType(houseTypeId);
  const mkSlope = (rows: number, cols: number): SlopeState => ({
    rows,
    cols,
    cells: Array.from({ length: rows * cols }, () => ({ layers: [] as Layer[], leak: 0 })),
  });
  let slopes: SlopeState[];
  if (ht.style === 'mono') {
    slopes = [mkSlope(ht.rows, ht.cols)];
  } else if (ht.style === 'hip') {
    const hipCols = Math.max(6, Math.round((ht.width + 1) / 0.55));
    slopes = [
      mkSlope(ht.rows, ht.cols), // 南坡
      mkSlope(ht.rows, ht.cols), // 北坡
      mkSlope(ht.rows, hipCols), // 东坡（三角形收尖）
      mkSlope(ht.rows, hipCols), // 西坡
    ];
  } else {
    slopes = [mkSlope(ht.rows, ht.cols), mkSlope(ht.rows, ht.cols)];
  }
  return { houseTypeId, slopes };
}

export function totalCells(roof: RoofState): number {
  return roof.slopes.reduce((a, s) => a + s.cells.length, 0);
}

/** 全屋顶需要的总把数 */
export function layersNeeded(roof: RoofState): number {
  return totalCells(roof) * TARGET_LAYERS;
}

export function stackDepth(cell: Cell): number {
  let d = 0;
  for (const l of cell.layers) d += l.thick;
  return d;
}

/** 接缝是否暴露：最上两层对缝没压开 */
export function seamVulnerable(cell: Cell): boolean {
  const n = cell.layers.length;
  if (n < 2) return false;
  return cell.layers[n - 1].offset === cell.layers[n - 2].offset;
}

/** 海草/麦秸交替层数（老工艺加成） */
export function altLayers(cell: Cell): number {
  let alt = 0;
  for (let i = 1; i < cell.layers.length; i++) {
    if (MATERIALS[cell.layers[i - 1].mat].isGrass !== MATERIALS[cell.layers[i].mat].isGrass) alt++;
  }
  return alt;
}

export function avgTight(cell: Cell): number {
  if (cell.layers.length === 0) return 0;
  let w = 0, t = 0;
  for (const l of cell.layers) { w += l.thick * l.tight; t += l.thick; }
  return t > 0 ? w / t : 0;
}

/** 苫顶完成度 0..1 */
export function roofProgress(roof: RoofState): number {
  let done = 0, total = 0;
  for (const s of roof.slopes) {
    for (const c of s.cells) {
      total++;
      if (c.layers.length >= TARGET_LAYERS) done++;
    }
  }
  return total > 0 ? done / total : 0;
}

export interface LayInput {
  mat: MaterialId;
  tight: number;       // 0..1
  dir: 'slope' | 'cross';
  offset: 0 | 1;
  jitter: number;      // 厚度浮动 0..1（手越生越飘）
  rand: () => number;
}

/** 往一格上铺一把草 */
export function layHandful(cell: Cell, inp: LayInput): Layer {
  const m = MATERIALS[inp.mat];
  const thick = m.thick * (1 + (inp.rand() - 0.5) * 0.36 * inp.jitter);
  const layer: Layer = {
    mat: inp.mat,
    thick: Math.max(0.3, thick),
    tight: Math.min(1, Math.max(0.05, inp.tight + (inp.rand() - 0.5) * 0.12 * inp.jitter)),
    dir: inp.dir,
    offset: inp.offset,
  };
  cell.layers.push(layer);
  return layer;
}

/** 找下一个没苫够层数的格子（按行扫描） */
export function nextUnfinishedCell(
  roof: RoofState, fromS: number, fromIdx: number,
): { s: number; idx: number } | null {
  for (let s = 0; s < roof.slopes.length; s++) {
    const cells = roof.slopes[s].cells;
    const start = s === fromS ? fromIdx : 0;
    for (let i = start; i < cells.length; i++) {
      if (cells[i].layers.length < TARGET_LAYERS) return { s, idx: i };
    }
  }
  return null;
}
