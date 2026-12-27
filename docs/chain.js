// ABI encoding for Multicall3.aggregate3, plus the risk rules (same as agents/allowance_monitor.py).
const word = v => BigInt(v).toString(16).padStart(64, '0');
export const addrArg = a => a.slice(2).toLowerCase().padStart(64, '0');
export const uint = h => BigInt('0x' + h.slice(0, 64));

export function encodeAggregate(calls) {
  const parts = calls.map(([to, data]) => addrArg(to) + word(1) + word(96) + word(data.length / 2) + data.padEnd(Math.ceil(data.length / 64) * 64, '0'));
  let at = calls.length * 32, heads = '';
  for (const p of parts) { heads += word(at); at += p.length / 2; }
  return '0x82ad56cb' + word(32) + word(calls.length) + heads + parts.join('');
}
export function decodeAggregate(hex) {
  const h = hex.slice(2), num = byte => Number(BigInt('0x' + h.slice(byte * 2, byte * 2 + 64)));
  const start = num(0), n = num(start), base = start + 32;
  return Array.from({ length: n }, (_, i) => {
    const t = base + num(base + i * 32), d = t + num(t + 32), len = num(d);
    return { ok: num(t) === 1, data: h.slice((d + 32) * 2, (d + 32 + len) * 2) };
  });
}
/** approve(spender, 0): takes a permission away. It can never move tokens. */
export const cancelData = spender => '0x095ea7b3' + addrArg(spender) + word(0);
/** What changed between two scans. Each is a list of {key, token, app, allowance} with allowance as text. */
export function changes(before, after) {
  const old = new Map(before.map(f => [f.key, f])), now = new Map(after.map(f => [f.key, f]));
  return {
    opened: after.filter(f => !old.has(f.key)), closed: before.filter(f => !now.has(f.key)),
    raised: after.filter(f => old.has(f.key) && BigInt(f.allowance) > BigInt(old.get(f.key).allowance)),
  };
}
const UNLIMITED = 2n ** 95n;
export function classify(allowance, balance) {
  if (allowance >= UNLIMITED) return { level: 'high', unlimited: true, why: 'Unlimited approval' };
  if (balance > 0n && allowance >= balance) return { level: 'high', why: 'Covers the full balance' };
  if (allowance > 0n && balance === 0n) return { level: 'medium', why: 'Exposes future deposits' };
  return { level: 'low', why: 'Part of the balance' };
}
