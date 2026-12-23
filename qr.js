// Generador mínimo de QR (versiones 1 a 4, nivel L, máscara 0).
const CAP = [[19, 7], [34, 10], [55, 15], [80, 20]];
function mul(a, b) { let r = 0; for (; b; b >>= 1) { if (b & 1) r ^= a; a <<= 1; if (a & 256) a ^= 0x11d; } return r; }
function ecc(data, n) {
  let g = [1], root = 1;
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    g.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= mul(c, root); });
    g = next; root = mul(root, 2);
  }
  const rem = new Array(n).fill(0);
  for (const d of data) {
    const f = d ^ rem.shift(); rem.push(0);
    for (let i = 0; i < n; i++) rem[i] ^= mul(g[i + 1], f);
  }
  return rem;
}
module.exports = function qr(text) {
  const bytes = [...Buffer.from(text)];
  const v = CAP.findIndex(([d]) => bytes.length + 2 <= d) + 1;
  if (!v) throw new Error('texto largo para el QR');
  const [dn, en] = CAP[v - 1], size = 17 + 4 * v;
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  bits = bits.slice(0, dn * 8);
  const data = bits.padEnd(Math.ceil(bits.length / 8) * 8, '0').match(/.{8}/g).map(b => parseInt(b, 2));
  for (let p = 0xec; data.length < dn; p ^= 0xec ^ 0x11) data.push(p);
  const all = data.concat(ecc(data, en));
  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const set = (x, y, b) => { if (x >= 0 && y >= 0 && x < size && y < size) m[y][x] = !!b; };
  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4);
    }
  if (v > 1) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
    set(size - 7 + dx, size - 7 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  const F = 0x77c4, f = i => (F >> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, f(i));
  set(8, 7, f(6)); set(8, 8, f(7)); set(7, 8, f(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, f(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, f(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, f(i));
  set(8, size - 8, 1);
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
      if (m[y][x] !== null) continue;
      const bit = k < all.length * 8 ? (all[k >> 3] >> (7 - (k & 7))) & 1 : 0; k++;
      m[y][x] = !!(bit ^ ((x + y) % 2 === 0 ? 1 : 0));
    }
  }
  let path = '';
  m.forEach((row, y) => row.forEach((b, x) => { if (b) path += `M${x + 3} ${y + 3}h1v1h-1z`; }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size + 6} ${size + 6}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size + 6}v${size + 6}H0z"/><path d="${path}"/></svg>`;
};
