import { S } from './state';

// ============ 页签与顶栏 ============

const renderers: Record<string, () => void> = {};
export let currentTab = 'jobs';

export function registerPage(id: string, fn: () => void): void {
  renderers[id] = fn;
}

export function switchTab(id: string): void {
  currentTab = id;
  document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
  document.getElementById('page-' + id)?.classList.add('active');
  document.querySelectorAll('#tabs .tab').forEach((t) => {
    t.classList.toggle('active', (t as HTMLElement).dataset.tab === id);
  });
  renderers[id]?.();
  refreshTopbar();
}

export function refreshTopbar(): void {
  const bar = document.getElementById('topbar');
  if (!bar) return;
  const jobTxt = S.active
    ? `${S.active.villager}（第${S.active.deadline}天交活）`
    : '无';
  const overdue = S.active && S.day > S.active.deadline;
  bar.innerHTML = `
    <span class="brand">胶东苫匠</span>
    <span class="stat">钱 <b>${fmtMoney(S.money)}</b></span>
    <span class="stat">声望 <b>${Math.round(S.rep)}</b></span>
    <span class="stat">第 <b>${S.day}</b> 天</span>
    <span class="stat">今日工时 <b>${S.workLeft}</b></span>
    <span class="stat ${overdue ? 'warn' : ''}">手上的活 <b>${jobTxt}</b></span>
  `;
}

// ============ 3D 画布挂载 ============

export const canvas = document.createElement('canvas');
const canvasWrap = document.createElement('div');
canvasWrap.style.cssText = 'position:absolute;inset:0;';
canvas.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;';
canvasWrap.appendChild(canvas);

export function mountCanvas(slot: HTMLElement, resize: () => void): void {
  slot.appendChild(canvasWrap);
  // 等布局完成再 resize
  requestAnimationFrame(() => resize());
}

// ============ 小工具 ============

export function fmtMoney(n: number): string {
  return n.toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' 元';
}

export function el(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
}

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
