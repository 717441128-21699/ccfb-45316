// Node 冒烟测试：好顶不漏、赖顶漏；檐口屋脊先挨风。
// 跑法：npx esbuild test/sim-test.ts --bundle --format=esm --platform=node --outfile=node_modules/.tmp/sim-test.mjs
//       node node_modules/.tmp/sim-test.mjs

import { YEAR_WEATHERS } from '../src/data';
import { createRoof, layHandful } from '../src/roof';
import { mulberry32, simulateYear } from '../src/sim-core';
import { Cell, RoofState, SlopeGeom } from '../src/types';

function fillRoof(roof: RoofState, mode: 'good' | 'bad' | 'loose' | 'mid'): void {
  const rand = mulberry32(42);
  for (const sl of roof.slopes) {
    for (const cell of sl.cells) {
      const layers = mode === 'bad' ? 3 : 6;
      for (let i = 0; i < layers; i++) {
        const mat = i % 2 === 0 ? 'straw' : mode === 'bad' ? 'grass3' : 'grass2';
        const tight = mode === 'loose' ? 0.35 : mode === 'bad' ? 0.45 : mode === 'mid' ? 0.6 : 0.9;
        const offset = mode === 'bad' ? 0 : ((i % 2) as 0 | 1); // 赖顶不错缝
        layHandful(cell, { mat, tight, dir: 'slope', offset, jitter: 0.2, rand });
      }
    }
  }
}

function geomsFor(roof: RoofState, angleDeg: number): SlopeGeom[] {
  return roof.slopes.map((s) => ({ rows: s.rows, cols: s.cols, angleDeg }));
}

function run(name: string, roof: RoofState, angle: number, yearIdx: number, seed: number) {
  const year = YEAR_WEATHERS[yearIdx];
  const sm = simulateYear(roof, geomsFor(roof, angle), year, seed, () => {}, () => {});
  console.log(
    `${name.padEnd(28)} 年景:${year.name}  漏:${String(sm.leakCells).padStart(3)} 掀:${String(sm.liftedCells).padStart(3)} 滑:${String(sm.slippedCells).padStart(3)} 评级:${sm.grade}`,
  );
  return sm;
}

let fails = 0;
const expect = (cond: boolean, what: string) => {
  if (!cond) { fails++; console.log('  ✗ 不符合预期：' + what); }
  else console.log('  ✓ ' + what);
};

// 渔家小屋 缓坡 ~27°
const goodCalm = createRoof('hut'); fillRoof(goodCalm, 'good');
const s1 = run('好顶(6层密实错缝)·缓坡·平常年', goodCalm, 27, 1, 7);
expect(s1.leakCells === 0 && s1.liftedCells === 0, '好顶平常年不该漏不该掀');

const badCalm = createRoof('hut'); fillRoof(badCalm, 'bad');
const s2 = run('赖顶(3层松·对缝)·缓坡·平常年', badCalm, 27, 1, 7);
expect(s2.leakCells > 0, '赖顶平常年必须漏');

const goodWet = createRoof('hut'); fillRoof(goodWet, 'good');
const s3 = run('好顶·缓坡·多雨年', goodWet, 27, 2, 7);
expect(s3.leakCells < s2.leakCells, '好顶多雨年也要比赖顶平常年漏得少');

// 檐口/屋脊受力：中等压实的顶（不至于全掀），比较每格掀起率
const midWind = createRoof('main3'); fillRoof(midWind, 'mid');
const sm4 = run('中等顶(压实0.6)·陡坡45°·大风年', midWind, 45, 3, 7);
let edgeLifts = 0, edgeTotal = 0, midLifts = 0, midTotal = 0;
for (const sl of midWind.slopes) {
  sl.cells.forEach((c: Cell, i: number) => {
    const r = Math.floor(i / sl.cols);
    const edge = r === 0 || r === sl.rows - 1;
    if (edge) edgeTotal++; else midTotal++;
    if (c.lifted) { if (edge) edgeLifts++; else midLifts++; }
  });
}
const edgeRate = edgeLifts / edgeTotal, midRate = midLifts / midTotal;
console.log(`  掀起率：檐口/屋脊 ${(edgeRate * 100).toFixed(0)}%，坡面中间 ${(midRate * 100).toFixed(0)}%`);
expect(sm4.liftedCells > 0, '中等顶大风年要有掀的');
expect(edgeRate > midRate * 1.5, '檐口屋脊掀起率要明显高于坡面中间');

// 松得厉害的顶，大风年就该大片掀
const looseWind = createRoof('main3'); fillRoof(looseWind, 'loose');
const sm4b = run('松顶(0.35)·陡坡45°·大风年', looseWind, 45, 3, 7);
expect(sm4b.liftedCells > sm4.liftedCells, '压得越松掀得越多');

// 单层接缝对齐 vs 错缝（比每格平均渗漏量）
const seamBad = createRoof('wing'); fillRoof(seamBad, 'bad');
const s5 = run('对缝赖顶·最缓坡24°·多雨年', seamBad, 24, 2, 7);
const perCell5 = s5.leakTotal / s5.totalCells, perCell2 = s2.leakTotal / s2.totalCells;
console.log(`  每格渗漏：缓坡对缝多雨年 ${perCell5.toFixed(0)}mm，平常年 ${perCell2.toFixed(0)}mm`);
expect(perCell5 > perCell2, '缓坡+对缝+多雨年每格渗得更凶');

console.log(fails === 0 ? '\n全部通过' : `\n${fails} 项不符合预期`);
process.exit(fails === 0 ? 0 : 1);
