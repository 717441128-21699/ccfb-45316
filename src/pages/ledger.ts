import { houseType } from '../data';
import { S, resetGame } from '../state';
import { esc, fmtMoney } from '../ui';

let confirmReset = false;

export function renderLedger(): void {
  const root = document.getElementById('page-ledger')!;
  const income = S.ledger.filter((e) => e.delta > 0).reduce((a, e) => a + e.delta, 0);
  const expense = S.ledger.filter((e) => e.delta < 0).reduce((a, e) => a - e.delta, 0);

  const rows = [...S.ledger].reverse().map((e) => `
    <tr>
      <td>第${e.day}天</td>
      <td>${esc(e.text)}</td>
      <td class="num ${e.delta >= 0 ? 'pos' : 'neg'}">${e.delta >= 0 ? '+' : ''}${fmtMoney(e.delta)}</td>
      <td class="num">${fmtMoney(e.balance)}</td>
    </tr>`).join('');

  const doneRows = S.done.map((j) => {
    const ht = houseType(j.houseId);
    const r = j.result!;
    return `<tr>
      <td>${esc(j.villager)}</td>
      <td>${ht.name}</td>
      <td>${r.yearName}</td>
      <td>漏${r.leakCells} / 掀${r.liftedCells}</td>
      <td><b>${r.grade}</b></td>
      <td class="num pos">+${fmtMoney(j.advance + r.finalPay)}</td>
    </tr>`;
  }).join('');

  root.innerHTML = `
    <div class="row" style="align-items:stretch">
      <div class="card" style="flex:1;min-width:150px"><h4>现钱</h4><div style="font-size:22px"><b>${fmtMoney(S.money)}</b></div></div>
      <div class="card" style="flex:1;min-width:150px"><h4>声望</h4><div style="font-size:22px"><b>${Math.round(S.rep)}</b> / 100</div></div>
      <div class="card" style="flex:1;min-width:150px"><h4>累计进 / 出</h4>
        <div class="pos">+${fmtMoney(income)}</div><div class="neg">−${fmtMoney(expense)}</div></div>
      <div class="card" style="flex:1;min-width:150px"><h4>苫过的顶</h4><div style="font-size:22px"><b>${S.done.length}</b> 座</div></div>
    </div>

    <h3 style="color:#12333f">交过的活</h3>
    ${S.done.length === 0 ? '<div class="muted">还没交过活。</div>' : `
    <table class="ledger">
      <tr><th>主家</th><th>房型</th><th>年景</th><th>漏/掀</th><th>评级</th><th style="text-align:right">工钱</th></tr>
      ${doneRows}
    </table>`}

    <h3 style="color:#12333f">流水账</h3>
    <table class="ledger">
      <tr><th>日子</th><th>事项</th><th style="text-align:right">收支</th><th style="text-align:right">结余</th></tr>
      ${rows}
    </table>

    <div style="margin:18px 0 30px">
      <button class="btn danger" id="btn-reset">${confirmReset ? '再点一次，真重开' : '重新开张（清档）'}</button>
    </div>
  `;

  root.querySelector('#btn-reset')?.addEventListener('click', () => {
    if (confirmReset) { resetGame(); return; }
    confirmReset = true;
    renderLedger();
  });
  confirmReset = false;
}
