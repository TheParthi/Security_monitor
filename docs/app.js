import { encodeAggregate, decodeAggregate, classify, addrArg, uint } from './chain.js';

const $ = id => document.getElementById(id);
const SAMPLE = '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045'; // vitalik.eth, a well-known public address
const isAddr = s => /^0x[0-9a-fA-F]{40}$/.test(s);
const short = a => a.slice(0, 6) + '…' + a.slice(-4);
const reg = await fetch('registry.json').then(r => r.json());
$('nt').textContent = reg.tokens.length; $('ns').textContent = reg.spenders.length;

async function call(to, data) {
  let last;
  for (const url of reg.rpc) {
    try {
      const r = await fetch(url, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] })
      });
      const j = await r.json();
      if (j.result && j.result !== '0x') return j.result;
      last = new Error(j.error?.message || 'empty answer');
    } catch (e) { last = e; }
  }
  throw last;
}
const multi = async calls => decodeAggregate(await call(reg.multicall, encodeAggregate(calls)));

const text = hex => {                       // symbol() as string, or bytes32 on older tokens
  const h = hex.length > 64 ? hex.slice(128, 128 + 2 * Number(uint(hex.slice(64)))) : hex;
  const b = Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16));
  return new TextDecoder().decode(b).replace(/\0/g, '').slice(0, 16) || 'Token';
};
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in n ? n[k] = v : n.setAttribute(k, v);
  n.append(...kids); return n;
}
function amount(v, dec) {
  const n = Number(v) / 10 ** dec;
  if (v > 0n && n < 0.0001) return 'under 0.0001';
  return n.toLocaleString('en-US', { maximumFractionDigits: n < 1 ? 4 : 2, notation: n >= 1e9 ? 'compact' : 'standard' });
}
function drawMatrix(tokens, spenders, found) {
  const t = el('table'), head = el('tr', {}, el('th'));
  spenders.forEach(s => head.append(el('th', {}, s.name)));
  t.append(head);
  tokens.forEach((k, r) => {
    const row = el('tr', {}, el('th', {}, k.symbol));
    spenders.forEach((s, c) => {
      const f = found?.find(f => f.token === k && f.spender === s);
      const td = el('td', { className: f?.risk.level || '', title: f ? `${k.symbol}, ${s.name}: ${f.risk.why}` : '' });
      td.style.setProperty('--i', r + c); row.append(td);
    });
    t.append(row);
  });
  $('matrix').replaceChildren(t); $('matrix').classList.toggle('loading', !found);
}
function drawList(found) {
  if (!found.length) return $('findings').replaceChildren();
  const body = el('tbody');
  for (const f of found) {
    const link = a => el('a', { href: 'https://etherscan.io/address/' + a }, short(a));
    const take = f.allowance < f.balance ? f.allowance : f.balance;
    const cell = (l, v) => el('td', { className: 'n', 'data-l': l }, v);
    body.append(el('tr', {},
      el('td', {}, el('span', { className: 'tag ' + f.risk.level }, f.risk.level[0].toUpperCase() + f.risk.level.slice(1)), el('small', {}, f.risk.why)),
      el('td', {}, f.spender.name, el('small', {}, link(f.spender.address))),
      el('td', {}, f.token.symbol),
      cell('Allowed', f.risk.unlimited ? 'Unlimited' : amount(f.allowance, f.token.decimals)),
      cell('Balance', amount(f.balance, f.token.decimals)),
      cell('Could be taken now', amount(take, f.token.decimals))));
  }
  const h = (t, c = '') => el('th', { scope: 'col', className: c }, t);
  $('findings').replaceChildren(el('table', { className: 'list' },
    el('thead', {}, el('tr', {}, h('Rating'), h('App'), h('Token'), h('Allowed', 'n'), h('Balance', 'n'), h('Could be taken now', 'n'))), body));
}
function say(title, sub) { $('summary').replaceChildren(el('h2', {}, title), el('p', {}, sub)); }
function fail(msg, field) { $('err').textContent = msg; field?.setAttribute('aria-invalid', 'true'); field?.focus(); }

let run = 0;
async function scan(owner, xt, xs, isSample) {
  const id = ++run, tokens = [...reg.tokens], spenders = [...reg.spenders];
  $('go').disabled = true; $('go').textContent = 'Checking…'; $('findings').replaceChildren();
  say('Reading approvals from Ethereum', owner); drawMatrix(tokens, spenders);
  try {
    if (xs && !spenders.some(s => s.address.toLowerCase() === xs.toLowerCase())) spenders.push({ name: 'Your app', address: xs });
    if (xt && !tokens.some(t => t.address.toLowerCase() === xt.toLowerCase())) {
      const [sym, dec] = await multi([[xt, '95d89b41'], [xt, '313ce567']]);
      if (!sym.ok || !dec.ok || dec.data.length !== 64) throw Object.assign(new Error('That token contract did not answer like an ERC-20 token. Check the address.'), { user: true });
      tokens.push({ symbol: text(sym.data), decimals: Number(uint(dec.data)), address: xt });
    }
    const calls = tokens.flatMap(t => [[t.address, '70a08231' + addrArg(owner)], ...spenders.map(s => [t.address, 'dd62ed3e' + addrArg(owner) + addrArg(s.address)])]);
    const res = await multi(calls);
    if (id !== run) return;
    if (res.some(r => !r.ok || r.data.length < 64)) throw new Error('incomplete');
    const found = []; let i = 0;
    for (const token of tokens) {
      const balance = uint(res[i++].data);
      for (const spender of spenders) {
        const allowance = uint(res[i++].data);
        if (allowance > 0n) found.push({ token, spender, allowance, balance, risk: classify(allowance, balance) });
      }
    }
    const order = { high: 0, medium: 1, low: 2 };
    const held = f => Number(f.balance) / 10 ** f.token.decimals;
    found.sort((a, b) => order[a.risk.level] - order[b.risk.level] || (b.balance > 0n) - (a.balance > 0n) || held(b) - held(a));
    const high = found.filter(f => f.risk.level === 'high').length;
    say(found.length ? `${found.length} open ${found.length === 1 ? 'approval' : 'approvals'}, ${high} rated high` : 'No open approvals among the pairs checked',
      `${isSample ? 'Sample: vitalik.eth, a public address. ' : ''}${owner}. ${tokens.length * spenders.length} token and app pairs read just now.`);
    drawMatrix(tokens, spenders, found); drawList(found);
  } catch (e) {
    if (id !== run) return;
    $('matrix').replaceChildren();
    say('The check did not finish', e.user ? e.message : 'No public Ethereum node gave a complete answer. Wait a minute, then check the address again.');
  } finally { if (id === run) { $('go').disabled = false; $('go').textContent = 'Check address'; } }
}
$('form').addEventListener('submit', e => {
  e.preventDefault(); $('err').textContent = '';
  const f = ['owner', 'xtoken', 'xspender'].map($), v = f.map(i => { i.removeAttribute('aria-invalid'); return i.value.trim(); });
  if (!isAddr(v[0])) return fail(v[0].endsWith('.eth') ? 'ENS names are not supported yet. Paste the 0x address instead.' : 'Enter a full address: 0x followed by 40 characters.', f[0]);
  for (const k of [1, 2]) if (v[k] && !isAddr(v[k])) return fail('The extra contract must be 0x followed by 40 characters.', f[k]);
  scan(v[0], v[1], v[2], v[0].toLowerCase() === SAMPLE.toLowerCase());
});
$('sample').addEventListener('click', () => { $('owner').value = SAMPLE; $('form').requestSubmit(); });
$('owner').value = SAMPLE; scan(SAMPLE, '', '', true);
