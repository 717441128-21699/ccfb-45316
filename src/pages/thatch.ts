import { ALL_MAT_IDS, APPRENTICES, MATERIALS, TARGET_LAYERS, houseType } from '../data';
import {
  avgTight, layHandful, nextUnfinishedCell, roofProgress, seamVulnerable, stackDepth,
} from '../roof';
import {
  buildHouse, computeSlopes, onCellPicked, resizeScene, setSelected, updateCellMesh,
} from '../scene3d';
import {
  S, buyMaterial, endDay, fireAppr, flags, hireAppr, rand, save,
} from '../state';
import { LayDirection, MaterialId } from '../types';
import { esc, fmtMoney, mountCanvas, refreshTopbar, switchTab } from '../ui';

let sel: { s: number; idx: number } | null = null;
let pickBound = false;
let builtJobId: string | null = null;
let flash = '';

function msg(t: string): void {
  flash = t;
  const m = document.getElementById('thatch-flash');
  if (m) m.textContent = t;
}

const PRESS = {
  light: { name: '轻压', tight: 0.45, cost: 1 },
  mid: { name: '压实', tight: 0.65, cost: 1.5 },
  firm: { name: '反复压', tight: 0.9, cost: 2 },
} as const;

function doLay(): void {
  const job = S.active;
  if (!job?.roof || !sel || flags.testing) return;
  const opts = S.layOpts;
  if (S.inv[opts.mat] < 1) { msg(`${MATERIALS[opts.mat].name}没了，先去村里买几捆`); return; }
  const p = PRESS[opts.press];
  if (S.workLeft < p.cost) { msg('今天工时不够了，收工歇了吧'); return; }
  const cell = job.roof.slopes[sel.s].cells[sel.idx];
  const topOffset = cell.layers.length ? cell.layers[cell.layers.length - 1].offset : 1;
  const offset = opts.stagger ? ((topOffset === 1 ? 0 : 1) as 0 | 1) : (0 as const);
  layHandful(cell, {
    mat: opts.mat, tight: p.tight, dir: opts.dir, offset, jitter: 0.25, rand,
  });
  S.inv[opts.mat] -= 1;
  S.workLeft = Math.round((S.workLeft - p.cost) * 10) / 10;
  updateCellMesh(sel.s, sel.idx);
  save();
  refreshTopbar();
  renderSide();
}

function apprLay(id: string): void {
  const a = APPRENTICES.find((x) => x.id === id);
  const job = S.active;
  if (!a || !job?.roof || S.apprWorked.includes(id)) return;
  const roof = job.roof;
  const K = Math.round(8 * a.speed);
  let laid = 0;
  let cs = 0, ci = 0;
  for (let k = 0; k < K; k++) {
    const next = nextUnfinishedCell(roof, cs, ci);
    if (!next) break;
    cs = next.s; ci = next.idx + 1;
    const cell = roof.slopes[next.s].cells[next.idx];
    let mat: MaterialId | null = null;
    if (cell.layers.length === 0 && S.inv.straw > 0) mat = 'straw';
    else if (S.inv[S.layOpts.apprMat] > 0) mat = S.layOpts.apprMat;
    else mat = (ALL_MAT_IDS as MaterialId[]).find((m) => S.inv[m] > 0) ?? null;
    if (!mat) break;
    const tight = Math.min(1, a.skill * 0.95 + rand() * 0.15 + (a.id === 'laosun' ? 0.08 : 0));
    const topOffset = cell.layers.length ? cell.layers[cell.layers.length - 1].offset : 1;
    const offset = rand() < a.skill ? ((topOffset === 1 ? 0 : 1) as 0 | 1) : (0 as const);
    layHandful(cell, { mat, tight, dir: 'slope', offset, jitter: 1 - a.skill * 0.7, rand });
    S.inv[mat] -= 1;
    laid++;
    updateCellMesh(next.s, next.idx);
  }
  S.apprWorked.push(id);
  save();
  refreshTopbar();
  renderSide();
  msg(laid > 0 ? `${a.name} 今天铺了 ${laid} 把` : `${a.name} 没活干了——要么没料，要么顶苫够了`);
}

function cellInfoHtml(): string {
  const job = S.active!;
  if (!sel) return '<div class="cellinfo">在左边屋顶上<b>点一格</b>，就能往那儿铺草。</div>';
  const ht = houseType(job.houseId);
  const angle = computeSlopes(ht)[sel.s].angleDeg;
  const cell = job.roof!.slopes[sel.s].cells[sel.idx];
  const r = Math.floor(sel.idx / job.roof!.slopes[sel.s].cols);
  const pos = r === 0 ? '檐口' : r === job.roof!.slopes[sel.s].rows - 1 ? '屋脊' : `第${r + 1}层`;
  const seam = seamVulnerable(cell);
  return `
  <div class="cellinfo">
    <span class="k">位置</span> 坡${sel.s + 1} · ${pos} · 坡度 ${angle.toFixed(0)}°<br/>
    <span class="k">层数</span> ${cell.layers.length} / ${TARGET_LAYERS}
    <span class="k">厚度</span> ${stackDepth(cell).toFixed(1)} cm<br/>
    <span class="k">密实</span> ${(avgTight(cell) * 100).toFixed(0)}%
    <span class="k">接缝</span> ${cell.layers.length < 2 ? '—' : seam ? '<b class="bad">缝没压住！</b>' : '<span class="good">错开了</span>'}<br/>
    ${cell.lifted ? '<b class="bad">这格被风掀起过，得补草重压</b><br/>' : ''}
    ${(cell.leak ?? 0) > 5 ? `<span class="bad">漏过雨（${(cell.leak ?? 0).toFixed(0)}mm）</span><br/>` : ''}
    ${cell.slipped ? '<span class="warn">滑过草，坡陡处要横铺压实</span>' : ''}
  </div>`;
}

function renderSide(): void {
  const side = document.getElementById('thatch-side');
  const job = S.active;
  if (!side || !job?.roof) return;
  const opts = S.layOpts;
  const pct = Math.round(roofProgress(job.roof) * 100);
  const left = job.deadline - S.day;

  const matRadios = ALL_MAT_IDS.map((id) => {
    const m = MATERIALS[id];
    return `<label title="${esc(m.desc)}">
      <input type="radio" name="laymat" value="${id}" ${opts.mat === id ? 'checked' : ''}/>
      <span class="mat-swatch" style="background:${m.color}"></span>${m.name}（剩${S.inv[id]}）
    </label>`;
  }).join('');

  const shopRows = ALL_MAT_IDS.map((id) => {
    const m = MATERIALS[id];
    return `<div class="mat-row">
      <span class="mat-swatch" style="background:${m.color}"></span>
      <span class="name" title="${esc(m.desc)}">${m.name}</span>
      <span class="cnt">${S.inv[id]} 把</span>
      <button class="btn small ghost" data-buy="${id}:10">+10</button>
      <button class="btn small ghost" data-buy="${id}:50">+50</button>
      <span class="muted">${m.price}/把</span>
    </div>`;
  }).join('');

  const apprRows = APPRENTICES.map((a) => {
    const hired = S.hired.includes(a.id);
    const worked = S.apprWorked.includes(a.id);
    return `<div class="card" style="padding:8px 10px;margin-bottom:8px">
      <div class="row spread">
        <b>${a.name}</b>
        <span class="muted">工钱 ${a.wage}/天</span>
      </div>
      <div class="muted">${esc(a.trait)}</div>
      <div class="row" style="margin-top:5px">
        ${hired
          ? `<button class="btn small" data-appr-lay="${a.id}" ${worked ? 'disabled' : ''}>${worked ? '今天铺过了' : '帮铺一天'}</button>
             <button class="btn small ghost" data-appr-fire="${a.id}">辞退</button>`
          : `<button class="btn small" data-appr-hire="${a.id}">雇他</button>`}
      </div>
    </div>`;
  }).join('');

  side.innerHTML = `
    <h3>苫顶 · ${esc(job.villager)} ${houseType(job.houseId).name}</h3>
    ${flags.testing ? '<div class="hint-bar">正在风雨检验，先别动手。</div>' : ''}
    <div class="row spread">
      <span>进度 <b>${pct}%</b></span>
      <span class="${left < 0 ? 'bad' : 'muted'}">${left >= 0 ? `第 ${job.deadline} 天交活，还剩 ${left} 天` : '已误工期！'}</span>
    </div>
    <div class="progress-outer" style="margin:6px 0"><div class="progress-inner" style="width:${pct}%"></div></div>
    <div class="row spread">
      <span class="muted">今日工时剩 <b>${S.workLeft}</b></span>
      <button class="btn small" id="btn-endday">收工（过一天）</button>
    </div>
    <div id="thatch-flash" class="muted" style="min-height:18px;margin:4px 0">${esc(flash)}</div>

    <h3>选中的格子</h3>
    ${cellInfoHtml()}

    <h3>铺一把（1 把 = 1 格 1 层）</h3>
    <fieldset><legend>用料</legend>${matRadios}</fieldset>
    <fieldset><legend>铺法</legend>
      <label><input type="radio" name="laydir" value="slope" ${opts.dir === 'slope' ? 'checked' : ''}/>顺坡铺（沥水快）</label>
      <label><input type="radio" name="laydir" value="cross" ${opts.dir === 'cross' ? 'checked' : ''}/>横铺（陡坡防滑）</label>
      <label><input type="checkbox" id="laystagger" ${opts.stagger ? 'checked' : ''}/>错缝铺（盖住下层的缝）</label>
    </fieldset>
    <fieldset><legend>压实</legend>
      ${(Object.keys(PRESS) as (keyof typeof PRESS)[]).map((k) =>
        `<label><input type="radio" name="laypress" value="${k}" ${opts.press === k ? 'checked' : ''}/>${PRESS[k].name}（${PRESS[k].cost}工时）</label>`).join('')}
    </fieldset>
    <button class="btn" id="btn-lay" style="width:100%" ${flags.testing ? 'disabled' : ''}>铺一把</button>

    <h3>徒弟</h3>
    <fieldset><legend>徒弟用料（基层自动用麦秸）</legend>
      ${(['grass3', 'grass2', 'grass1'] as MaterialId[]).map((id) =>
        `<label><input type="radio" name="apprmat" value="${id}" ${opts.apprMat === id ? 'checked' : ''}/>${MATERIALS[id].name}</label>`).join('')}
    </fieldset>
    ${apprRows}

    <h3>村里买料</h3>
    ${shopRows}

    <div class="row" style="margin:14px 0 30px">
      <button class="btn gold" id="btn-finish" style="flex:1">苫好了，去风雨检验 →</button>
    </div>
  `;

  // 绑定
  side.querySelectorAll('input[name=laymat]').forEach((i) =>
    i.addEventListener('change', () => { S.layOpts.mat = (i as HTMLInputElement).value as MaterialId; save(); }));
  side.querySelectorAll('input[name=laydir]').forEach((i) =>
    i.addEventListener('change', () => { S.layOpts.dir = (i as HTMLInputElement).value as LayDirection; save(); }));
  side.querySelector('#laystagger')?.addEventListener('change', (e) => {
    S.layOpts.stagger = (e.target as HTMLInputElement).checked; save();
  });
  side.querySelectorAll('input[name=laypress]').forEach((i) =>
    i.addEventListener('change', () => { S.layOpts.press = (i as HTMLInputElement).value as typeof S.layOpts.press; save(); }));
  side.querySelectorAll('input[name=apprmat]').forEach((i) =>
    i.addEventListener('change', () => { S.layOpts.apprMat = (i as HTMLInputElement).value as MaterialId; save(); }));
  side.querySelector('#btn-lay')?.addEventListener('click', doLay);
  side.querySelector('#btn-endday')?.addEventListener('click', () => {
    const notes = endDay();
    refreshTopbar();
    renderSide();
    msg(notes.join('；') || '歇了一天，海草又晒透了几分');
  });
  side.querySelector('#btn-finish')?.addEventListener('click', () => switchTab('weather'));
  side.querySelectorAll('[data-buy]').forEach((b) =>
    b.addEventListener('click', () => {
      const [mat, n] = (b as HTMLElement).dataset.buy!.split(':');
      if (buyMaterial(mat as MaterialId, Number(n))) {
        refreshTopbar(); renderSide(); msg(`买了 ${n} 把${MATERIALS[mat as MaterialId].name}`);
      } else msg('钱不够了');
    }));
  side.querySelectorAll('[data-appr-hire]').forEach((b) =>
    b.addEventListener('click', () => { hireAppr((b as HTMLElement).dataset.apprHire!); renderSide(); }));
  side.querySelectorAll('[data-appr-fire]').forEach((b) =>
    b.addEventListener('click', () => { fireAppr((b as HTMLElement).dataset.apprFire!); renderSide(); }));
  side.querySelectorAll('[data-appr-lay]').forEach((b) =>
    b.addEventListener('click', () => apprLay((b as HTMLElement).dataset.apprLay!)));
}

export function renderThatch(): void {
  const root = document.getElementById('page-thatch')!;
  const job = S.active;
  if (!job?.roof) {
    root.innerHTML = '<div class="hint-bar" style="margin:20px">手上没活。先去「接活」页挑一户人家。</div>';
    return;
  }
  root.innerHTML = `
    <div class="split">
      <div class="canvas-slot" id="thatch-slot"></div>
      <div class="side" id="thatch-side"></div>
    </div>`;
  mountCanvas(document.getElementById('thatch-slot')!, resizeScene);
  if (builtJobId !== job.id) {
    buildHouse(job);
    builtJobId = job.id;
    sel = null;
  }
  if (!pickBound) {
    pickBound = true;
    onCellPicked((s, idx) => {
      sel = { s, idx };
      setSelected(s, idx);
      renderSide();
    });
  }
  renderSide();
}
