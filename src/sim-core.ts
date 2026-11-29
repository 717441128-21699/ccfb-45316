// 风雨推演核心：纯函数，不碰 DOM 也不碰 Worker API。
// 被 sim.worker.ts（游戏里）和测试脚本（Node 里）共用。

import { MATERIALS } from './data';
import {
  Cell, CellChange, RoofState, SlopeGeom, SlopeState, WeatherEvent, YearWeather,
} from './types';

export function mulberry32(a: number): () => number {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 草层性质 ----

export function stackDepth(cell: Cell): number {
  let d = 0;
  for (const l of cell.layers) d += l.thick;
  return d;
}

export function seamVulnerable(cell: Cell): boolean {
  const n = cell.layers.length;
  if (n < 2) return false;
  return cell.layers[n - 1].offset === cell.layers[n - 2].offset;
}

function altBonus(cell: Cell): number {
  let alt = 0;
  for (let i = 1; i < cell.layers.length; i++) {
    if (MATERIALS[cell.layers[i - 1].mat].isGrass !== MATERIALS[cell.layers[i].mat].isGrass) alt++;
  }
  return 1 + Math.min(5, alt) * 0.05; // 一层海草一层麦秸，交替越齐越密
}

function densityOf(cell: Cell): number {
  let w = 0, t = 0;
  for (const l of cell.layers) {
    const m = MATERIALS[l.mat];
    w += l.thick * m.density * (0.55 + 0.5 * l.tight);
    t += l.thick;
  }
  return t > 0 ? w / t : 0;
}

/**
 * 一格草层在这场雨里能"含住"的水量（mm）。
 * 越厚越密容量越大；接缝暴露处优先漏；掀过的顶草都散了。
 */
function capacity(cell: Cell): number {
  let cap = stackDepth(cell) * densityOf(cell) * 24 * altBonus(cell);
  if (cell.lifted) cap *= 0.15;
  if (seamVulnerable(cell)) cap *= 0.4;
  return cap;
}

// ---- 降雨事件 ----

function runRain(
  sIdx: number, slope: SlopeState, angleDeg: number, ev: WeatherEvent,
  rand: () => number, changes: Map<string, CellChange>, log: string[],
): void {
  const R = slope.rows, C = slope.cols;
  const sinT = Math.sin((angleDeg * Math.PI) / 180);
  // 坡缓：水停得久，渗得深；坡陡：水跑得快，大部分直接流走
  const seepFactor = 1.35 - sinT;
  const shedFrac = 0.55 + 0.25 * sinT;
  const LINGER = 0.06; // 流过的水有一小部分趁机往下渗
  const inflow = new Float64Array(R * C);
  let leakCells = 0;
  let slipped = 0;

  const mark = (r: number, c: number, cell: Cell, leakAdd: number, slippedNow = false) => {
    const key = `${sIdx},${r},${c}`;
    const prev = changes.get(key);
    changes.set(key, {
      s: sIdx, r, c, cell,
      leakAdd: (prev?.leakAdd ?? 0) + leakAdd,
      slippedNow: slippedNow || prev?.slippedNow,
      liftedNow: prev?.liftedNow,
    });
  };

  // 从屋脊往檐口逐行推
  for (let r = R - 1; r >= 0; r--) {
    for (let c = 0; c < C; c++) {
      const idx = r * C + c;
      const cell = slope.cells[idx];
      const water = ev.rainMm + inflow[idx];
      if (water <= 0) continue;

      // 陡坡 + 大雨 + 顺坡铺 + 压得松 → 海草往下滑
      if (sinT > 0.58 && ev.rainMm >= 40 && cell.layers.length > 0) {
        const top = cell.layers[cell.layers.length - 1];
        if (top.dir === 'slope' && top.tight < 0.5 && rand() < 0.22) {
          top.thick *= 0.6;
          cell.slipped = true;
          slipped++;
          if (r > 0) {
            const below = slope.cells[(r - 1) * C + c];
            if (below.layers.length > 0) {
              below.layers[below.layers.length - 1].thick += 0.3;
            }
          }
          mark(r, c, cell, 0, true);
        }
      }

      const cap = capacity(cell);
      // 想往下渗的水：落在本格的雨 + 上流水里的一小部分
      const demand = ev.rainMm * seepFactor + inflow[idx] * LINGER;
      const excess = Math.max(0, demand - cap);
      if (excess > 0) {
        const leak = excess * 0.6; // 渗到底的成了漏雨
        if (leak > 2) {
          cell.leak = (cell.leak ?? 0) + leak;
          if (leak > 5) leakCells++;
          mark(r, c, cell, leak);
        }
      }

      // 大部分水从草面上流走，往下一行（靠檐口方向）分配；薄的地方汇水，冲成一股
      const runoff = water * shedFrac;
      if (r > 0 && runoff > 0) {
        let wsum = 0;
        const ws: number[] = [];
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= C) { ws.push(0); continue; }
          const th = Math.max(0.2, stackDepth(slope.cells[(r - 1) * C + cc]));
          const w = 0.4 + 1.2 / th;
          ws.push(w);
          wsum += w;
        }
        for (let dc = -1; dc <= 1; dc++) {
          const cc = c + dc;
          if (cc < 0 || cc >= C) continue;
          inflow[(r - 1) * C + cc] += (runoff * ws[dc + 1]) / wsum;
        }
      }
    }
  }

  if (leakCells > 0) log.push(`LEAK:${sIdx}:${leakCells}`);
  if (slipped > 0) log.push(`SLIP:${sIdx}:${slipped}`);
}

// ---- 大风事件 ----

function runWind(
  sIdx: number, slope: SlopeState, ev: WeatherEvent,
  rand: () => number, changes: Map<string, CellChange>, log: string[],
): void {
  const R = slope.rows, C = slope.cols;
  let lifted = 0;
  for (let r = 0; r < R; r++) {
    for (let c = 0; c < C; c++) {
      const cell = slope.cells[r * C + c];
      if (cell.layers.length === 0 || cell.lifted) continue;

      // 檐口和屋脊受力最大，山墙边次之
      let exposure = 1;
      if (r === 0) exposure = 2.2;          // 檐口
      else if (r === R - 1) exposure = 1.9; // 屋脊
      if (c === 0 || c === C - 1) exposure *= 1.25;

      // 抓附力：看顶上两层的密实与材质，层数够厚也压茬
      let hold = 0;
      const n = cell.layers.length;
      for (let i = Math.max(0, n - 2); i < n; i++) {
        const l = cell.layers[i];
        hold += l.tight * MATERIALS[l.mat].hold * Math.min(1.5, l.thick);
      }
      hold += n >= 4 ? 0.4 : n * 0.1;

      const p = Math.min(
        0.9,
        ev.windMs * ev.windMs * 0.0005 * exposure * Math.max(0, 1.45 - Math.min(1.45, hold)),
      );
      if (rand() < p) {
        const remove = 1 + (rand() < 0.4 ? 1 : 0);
        for (let k = 0; k < remove && cell.layers.length > 0; k++) cell.layers.pop();
        cell.lifted = true;
        lifted++;
        const key = `${sIdx},${r},${c}`;
        const prev = changes.get(key);
        changes.set(key, {
          s: sIdx, r, c, cell,
          leakAdd: prev?.leakAdd ?? 0,
          liftedNow: true,
          slippedNow: prev?.slippedNow,
        });
      }
    }
  }
  if (lifted > 0) log.push(`LIFT:${sIdx}:${lifted}`);
}

// ---- 整年推演 ----

export interface SimEventOut {
  seasonIdx: number;
  seasonName: string;
  eventIdx: number;
  name: string;
  kind: WeatherEvent['kind'];
  rainMm: number;
  windMs: number;
  changes: CellChange[];
  log: string[];
}

export interface SimSummaryOut {
  totalCells: number;
  leakCells: number;
  liftedCells: number;
  slippedCells: number;
  avgThick: number;
  leakTotal: number;
  grade: string;
}

export function simulateYear(
  roof: RoofState,
  geom: SlopeGeom[],
  year: YearWeather,
  seed: number,
  onSeason: (idx: number, name: string) => void,
  onEvent: (ev: SimEventOut) => void,
): SimSummaryOut {
  const rand = mulberry32(seed | 1);

  year.seasons.forEach((season, si) => {
    onSeason(si, season.season);
    season.events.forEach((ev, ei) => {
      const changes = new Map<string, CellChange>();
      const log: string[] = [];
      for (let s = 0; s < roof.slopes.length; s++) {
        const g = geom[s];
        if (ev.kind === 'rain' || ev.kind === 'sleet') {
          runRain(s, roof.slopes[s], g.angleDeg, ev, rand, changes, log);
        }
        if (ev.kind === 'wind' || ev.kind === 'sleet') {
          runWind(s, roof.slopes[s], ev, rand, changes, log);
        }
      }
      onEvent({
        seasonIdx: si, seasonName: season.season, eventIdx: ei,
        name: ev.name, kind: ev.kind, rainMm: ev.rainMm, windMs: ev.windMs,
        changes: [...changes.values()], log,
      });
    });
  });

  let total = 0, leakCells = 0, liftedCells = 0, slippedCells = 0, thickSum = 0, leakTotal = 0;
  for (const s of roof.slopes) {
    for (const cell of s.cells) {
      total++;
      thickSum += stackDepth(cell);
      leakTotal += cell.leak ?? 0;
      if ((cell.leak ?? 0) > 5) leakCells++;
      if (cell.lifted) liftedCells++;
      if (cell.slipped) slippedCells++;
    }
  }
  const bad = leakCells + liftedCells;
  const pct = total > 0 ? bad / total : 0;
  let grade = '返工';
  if (bad === 0) grade = '优';
  else if (pct <= 0.02) grade = '良';
  else if (pct <= 0.08) grade = '合格';

  return {
    totalCells: total, leakCells, liftedCells, slippedCells,
    avgThick: total > 0 ? thickSum / total : 0,
    leakTotal: Math.round(leakTotal), grade,
  };
}
