import { houseType } from '../data';
import { roofProgress } from '../roof';
import { acceptJob, S } from '../state';
import { Job } from '../types';
import { esc, fmtMoney, switchTab } from '../ui';

function slopeTag(j: Job): string {
  const ht = houseType(j.houseId);
  const angle = (Math.atan2(ht.ridgeH - ht.wallH, ht.width / 2 + 0.55) * 180) / Math.PI;
  const styleTag =
    ht.style === 'hip' ? '<span class="tag hip">四坡水</span>'
    : ht.style === 'mono' ? '<span class="tag gentle">单坡</span>'
    : '<span class="tag">双坡</span>';
  const slopeTag2 =
    angle >= 40 ? `<span class="tag steep">陡坡 ${angle.toFixed(0)}°·防溜草</span>`
    : angle <= 28 ? `<span class="tag gentle">缓坡 ${angle.toFixed(0)}°·防渗漏</span>`
    : `<span class="tag">坡 ${angle.toFixed(0)}°</span>`;
  return styleTag + slopeTag2;
}

function offerCard(j: Job, canAccept: boolean): string {
  const ht = houseType(j.houseId);
  return `
  <div class="card">
    <h4>${esc(j.villager)} · ${ht.name}</h4>
    <div>${slopeTag(j)}</div>
    <div class="meta">
      ${esc(ht.desc)}<br/>
      坡面 <b>${j.cells}</b> 格 · 约需 <b>${j.layersNeeded}</b> 把草<br/>
      工钱 <b>${fmtMoney(j.pay)}</b>（先付 ${fmtMoney(j.advance)}，尾款验收后结）<br/>
      期限：第 <b>${j.deadline}</b> 天前交活
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn" data-accept="${j.id}" ${canAccept ? '' : 'disabled'}>接下这活</button>
      ${canAccept ? '' : '<span class="muted">手上有活，苫完再说</span>'}
    </div>
  </div>`;
}

export function renderJobs(): void {
  const root = document.getElementById('page-jobs')!;
  let html = '';

  if (S.active) {
    const j = S.active;
    const ht = houseType(j.houseId);
    const pct = j.roof ? Math.round(roofProgress(j.roof) * 100) : 0;
    const left = j.deadline - S.day;
    html += `
    <div class="card" style="border-color:#1d4e5f">
      <h4>手上的活：${esc(j.villager)} · ${ht.name}</h4>
      <div class="meta">
        苫顶进度 <b>${pct}%</b> ·
        ${left >= 0 ? `还剩 <b>${left}</b> 天` : '<b class="bad">已误工期</b>'}
        · 尾款 ${fmtMoney(j.pay - j.advance)} 待验收
      </div>
      <div class="progress-outer" style="margin:8px 0"><div class="progress-inner" style="width:${pct}%"></div></div>
      <div class="row">
        <button class="btn" id="go-thatch">去苫顶</button>
        <button class="btn gold" id="go-weather">苫好了，请人验收</button>
      </div>
    </div>`;
  } else {
    html += `<div class="hint-bar">你是村里的苫匠。海草房的顶不是瓦，是一把一把晒干的海草，
    一层海草一层麦秸压出来的。挑个活接下，带着徒弟把顶苫好——
    铺得厚、压得实、错开缝，经住一年四季的风雨，才算好手艺。</div>`;
  }

  html += `<h3 style="color:#12333f">村里等着苫顶的人家</h3><div class="job-grid">`;
  html += S.offers.map((j) => offerCard(j, !S.active)).join('');
  html += '</div>';
  root.innerHTML = html;

  root.querySelectorAll('[data-accept]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.accept!;
      if (acceptJob(id)) switchTab('thatch');
    });
  });
  root.querySelector('#go-thatch')?.addEventListener('click', () => switchTab('thatch'));
  root.querySelector('#go-weather')?.addEventListener('click', () => switchTab('weather'));
}
