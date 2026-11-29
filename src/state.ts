import { APPRENTICES, HOUSE_TYPES, MATERIALS, VILLAGERS, houseType } from './data';
import { createRoof, layersNeeded, totalCells } from './roof';
import { GameState, Job, LedgerEntry, MaterialId } from './types';

const SAVE_KEY = 'shanjiang-save-v1';
export const DAY_WORK = 10; // 每天工时

// 简单可播种随机（主线程用）
export function mulberry32(a: number): () => number {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let rng = mulberry32((Date.now() % 2147483647) | 1);
export function rand(): number { return rng(); }

function freshState(): GameState {
  const s: GameState = {
    money: 260,
    rep: 55,
    day: 1,
    workLeft: DAY_WORK,
    inv: { straw: 120, grass3: 40, grass2: 30, grass1: 10 },
    offers: [],
    active: null,
    done: [],
    ledger: [],
    hired: [],
    apprWorked: [],
    layOpts: { mat: 'grass2', dir: 'slope', stagger: true, press: 'mid', apprMat: 'grass2' },
  };
  s.ledger.push({ day: 1, text: '开张：师傅传下的苫耙、压板和一船晒干的海草', delta: 0, balance: s.money });
  s.offers = [genJob(s), genJob(s), genJob(s)];
  return s;
}

export let S: GameState = load() ?? freshState();

/** 运行时标记（不入存档）：风雨检验进行中时锁住苫顶操作 */
export const flags = { testing: false };

function load(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as GameState;
    if (!s || typeof s.money !== 'number') return null;
    return s;
  } catch {
    return null;
  }
}

export function save(): void {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch { /* 忽略 */ }
}

export function resetGame(): void {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* 忽略 */ }
  location.reload();
}

// ============ 账本 ============

export function addLedger(text: string, delta: number): LedgerEntry {
  S.money = Math.round((S.money + delta) * 100) / 100;
  const e: LedgerEntry = { day: S.day, text, delta, balance: S.money };
  S.ledger.push(e);
  save();
  return e;
}

// ============ 活计 ============

let jobSeq = 1;

export function genJob(s: GameState): Job {
  const ht = HOUSE_TYPES[Math.floor(rand() * HOUSE_TYPES.length)];
  const villager = VILLAGERS[Math.floor(rand() * VILLAGERS.length)];
  const roof = createRoof(ht.id);
  const cells = totalCells(roof);
  const need = layersNeeded(roof);
  const repMult = 0.85 + s.rep / 220;
  const pay = Math.round(need * 2.1 * ht.payMult * repMult);
  const advance = Math.round(pay * 0.3);
  const days = Math.ceil(need / 26) + 4;
  return {
    id: 'job-' + s.day + '-' + jobSeq++,
    villager,
    houseId: ht.id,
    cells,
    layersNeeded: need,
    pay,
    advance,
    deadline: s.day + days,
    status: 'offer',
  };
}

export function acceptJob(jobId: string): boolean {
  const i = S.offers.findIndex((j) => j.id === jobId);
  if (i < 0 || S.active) return false;
  const job = S.offers.splice(i, 1)[0];
  job.status = 'active';
  job.acceptedDay = S.day;
  job.roof = createRoof(job.houseId);
  S.active = job;
  addLedger(`接下${job.villager}的${houseType(job.houseId).name}，预付款`, job.advance);
  save();
  return true;
}

/** 收工：过一天，工时恢复，结徒弟工钱，补新活 */
export function endDay(): string[] {
  const notes: string[] = [];
  let wages = 0;
  for (const id of S.hired) {
    const a = APPRENTICES.find((x) => x.id === id);
    if (a) wages += a.wage;
  }
  if (wages > 0) {
    addLedger(`徒弟工钱（${S.hired.length}人）`, -wages);
    notes.push(`付徒弟工钱 ${wages} 元`);
  }
  S.day++;
  S.workLeft = DAY_WORK;
  S.apprWorked = [];
  if (S.offers.length < 4 && rand() < 0.7) {
    S.offers.push(genJob(S));
    notes.push('村里又有人来问苫顶的活');
  }
  if (S.active && S.day > S.active.deadline) {
    notes.push(`已经误了${S.active.villager}的工期，尾款要打折了`);
  }
  save();
  return notes;
}

export function buyMaterial(mat: MaterialId, count: number): boolean {
  const m = MATERIALS[mat];
  const cost = Math.round(m.price * count * 100) / 100;
  if (S.money < cost) return false;
  S.inv[mat] += count;
  addLedger(`买${m.name} ${count} 把`, -cost);
  return true;
}

export function hireAppr(id: string): void {
  if (!S.hired.includes(id)) { S.hired.push(id); save(); }
}
export function fireAppr(id: string): void {
  S.hired = S.hired.filter((x) => x !== id);
  save();
}
