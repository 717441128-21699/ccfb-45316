import { YEAR_WEATHERS, houseType, pickYearWeather } from '../data';
import {
  clearMarkers, computeSlopes, ensureHouse, rainStart, rainStop,
  resizeScene, showChangeMarkers, slopeGeoms, updateCellMesh,
} from '../scene3d';
import { S, addLedger, flags, rand, save } from '../state';
import {
  Job, SimDoneMsg, SimEventMsg, SimOutMsg, SimSummary, YearWeather,
} from '../types';
import { esc, fmtMoney, mountCanvas, refreshTopbar, switchTab } from '../ui';

let pendingYear: { jobId: string; actual: YearWeather; hint: string } | null = null;
let running = false;
let builtJobId: string | null = null;

function slopeNames(job: Job): string[] {
  const style = houseType(job.houseId).style;
  if (style === 'mono') return ['坡面'];
  if (style === 'hip') return ['南坡', '北坡', '东坡', '西坡'];
  return ['南坡', '北坡'];
}

function logLine(html: string): void {
  const log = document.getElementById('weather-log');
  if (!log) return;
  log.innerHTML += html + '\n';
  log.scrollTop = log.scrollHeight;
}

function gradeOf(g: string): { mult: number; rep: number; word: string } {
  switch (g) {
    case '优': return { mult: 1.3, rep: 8, word: '百年好顶' };
    case '良': return { mult: 1.0, rep: 4, word: '结实' };
    case '合格': return { mult: 0.7, rep: 1, word: '将就能住' };
    default: return { mult: 0.2, rep: -8, word: '得返工' };
  }
}

function runTest(): void {
  const job = S.active;
  if (!job?.roof || !pendingYear || running) return;
  running = true;
  flags.testing = true;
  clearMarkers();
  const logEl = document.getElementById('weather-log');
  if (logEl) logEl.innerHTML = '';
  (document.getElementById('btn-test') as HTMLButtonElement | null)?.setAttribute('disabled', '1');
  logLine(`<span class="season">开检验收：${pendingYear.actual.name}。${esc(pendingYear.actual.desc)}</span>`);

  const ht = houseType(job.houseId);
  const geom = slopeGeoms(computeSlopes(ht));
  const names = slopeNames(job);
  const worker = new Worker(new URL('../sim.worker.ts', import.meta.url), { type: 'module' });
  worker.postMessage({
    type: 'run',
    roof: JSON.parse(JSON.stringify(job.roof)),
    geom,
    year: pendingYear.actual,
    seed: (Math.random() * 2 ** 31) | 0,
  });

  const queue: SimOutMsg[] = [];
  let summary: SimSummary | null = null;
  worker.onmessage = (e: MessageEvent) => queue.push(e.data as SimOutMsg);

  const timer = window.setInterval(() => {
    const m = queue.shift();
    if (!m) return;
    if (m.type === 'season') {
      logLine(`<span class="season">── ${esc(m.name)} ──</span>`);
      return;
    }
    if (m.type === 'event') {
      const ev = m as SimEventMsg;
      if (ev.kind === 'rain' || ev.kind === 'sleet') rainStart(); else rainStop();
      const what = ev.kind === 'wind' ? `风 ${ev.windMs}m/s` : `雨 ${ev.rainMm}mm`;
      logLine(`· ${esc(ev.name)}（${what}）`);
      for (const ch of ev.changes) {
        job.roof!.slopes[ch.s].cells[ch.r * job.roof!.slopes[ch.s].cols + ch.c] = ch.cell;
        updateCellMesh(ch.s, ch.r * job.roof!.slopes[ch.s].cols + ch.c);
      }
      showChangeMarkers(ev.changes);
      for (const code of ev.log) {
        const [kind, s, n] = code.split(':');
        const sn = names[Number(s)] ?? `坡${Number(s) + 1}`;
        if (kind === 'LEAK') logLine(`  <span class="leak">↳ ${sn} ${n} 格漏雨</span>`);
        if (kind === 'LIFT') logLine(`  <span class="wind">↳ ${sn} ${n} 格被风掀起</span>`);
        if (kind === 'SLIP') logLine(`  <span class="wind">↳ ${sn} ${n} 格海草下滑</span>`);
      }
      return;
    }
    if (m.type === 'done') {
      summary = (m as SimDoneMsg).summary;
      window.clearInterval(timer);
      worker.terminate();
      rainStop();
      finishTest(summary);
    }
  }, 1100);
}

function finishTest(sm: SimSummary): void {
  const job = S.active!;
  const g = gradeOf(sm.grade);
  const overdueDays = Math.max(0, S.day - job.deadline);
  const overdueMult = Math.max(0.7, 1 - overdueDays * 0.05);
  const finalPay = Math.round((job.pay - job.advance) * g.mult * overdueMult);
  logLine(`<span class="season">── 验收：${sm.grade}（${g.word}）──</span>`);

  const res = document.getElementById('weather-result');
  if (res) {
    res.innerHTML = `
    <div class="card result-card">
      <div class="row spread">
        <span>一年风雨下来：</span>
        <span class="grade ${sm.grade === '返工' ? 'bad' : 'good'}">${sm.grade}</span>
      </div>
      <div class="meta">
        漏雨 <b class="${sm.leakCells ? 'bad' : 'good'}">${sm.leakCells}</b> 格（共渗 ${sm.leakTotal}mm）·
        掀顶 <b class="${sm.liftedCells ? 'bad' : 'good'}">${sm.liftedCells}</b> 格 ·
        滑草 ${sm.slippedCells} 格 · 平均草厚 ${sm.avgThick.toFixed(1)}cm<br/>
        尾款 ${fmtMoney(job.pay - job.advance)} × 评级${g.mult} × 工期${overdueMult.toFixed(2)}
        ＝ <b>${fmtMoney(finalPay)}</b>　声望 ${g.rep >= 0 ? '+' : ''}${g.rep}
      </div>
      <button class="btn" id="btn-settle" style="margin-top:8px">结账交活</button>
    </div>`;
    res.querySelector('#btn-settle')?.addEventListener('click', () => {
      addLedger(`交活：${job.villager}（${sm.grade}）`, finalPay);
      S.rep = Math.max(0, Math.min(100, S.rep + g.rep));
      job.status = 'done';
      job.result = {
        leakCells: sm.leakCells, liftedCells: sm.liftedCells,
        slippedCells: sm.slippedCells, grade: sm.grade,
        finalPay, yearName: pendingYear?.actual.name ?? '',
      };
      S.done.push(job);
      S.active = null;
      pendingYear = null;
      running = false;
      flags.testing = false;
      save();
      refreshTopbar();
      switchTab('jobs');
    });
  }
  running = false;
  flags.testing = false;
  save();
}

export function renderWeather(): void {
  const root = document.getElementById('page-weather')!;
  const job = S.active;
  if (!job?.roof) {
    root.innerHTML = '<div class="hint-bar" style="margin:20px">手上没活，没得验。先去「接活」。</div>';
    return;
  }
  if (!pendingYear || pendingYear.jobId !== job.id) {
    const actual = pickYearWeather(rand);
    const hint = rand() < 0.7
      ? actual.hint
      : YEAR_WEATHERS[Math.floor(rand() * YEAR_WEATHERS.length)].hint;
    pendingYear = { jobId: job.id, actual, hint };
  }
  root.innerHTML = `
    <div class="split">
      <div class="canvas-slot" id="weather-slot"></div>
      <div class="side">
        <h3>风雨检验 · ${esc(job.villager)}</h3>
        <div class="hint-bar">苫好的顶要过一年四季才算数。雨水顺坡往下渗，
        大风专挑檐口屋脊下手。漏雨标<b style="color:#2f6fb8">蓝</b>，
        掀顶标<b style="color:#b23a2e">红</b>，滑草标<b style="color:#c98b1e">黄</b>。</div>
        <div class="card">
          <h4>看天</h4>
          <div class="meta">${esc(pendingYear.hint)}<br/>
          <span class="muted">（老辈人的口风，七成准）</span></div>
        </div>
        <button class="btn danger" id="btn-test" style="width:100%" ${running ? 'disabled' : ''}>
          ${running ? '检验中……' : '开检验收（过一年四季）'}
        </button>
        <h3>风雨记录</h3>
        <div id="weather-log"></div>
        <div id="weather-result"></div>
      </div>
    </div>`;
  mountCanvas(document.getElementById('weather-slot')!, resizeScene);
  if (builtJobId !== job.id) {
    ensureHouse(job);
    builtJobId = job.id;
  }
  document.getElementById('btn-test')?.addEventListener('click', runTest);
}
