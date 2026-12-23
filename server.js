// La Escalera: juego de fin de año. Correr con: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const C = require('./contenido'), qr = require('./qr');
const PORT = +process.env.PORT || process.env.PORT || 3000;
// Dos modos. LOCAL=1: en la notebook, confía en esa máquina. Si no: online, exige CLAVE para la tele y código de sala para los celus.
const LOCAL = process.env.LOCAL === '1', CLAVE = process.env.CLAVE || '';
if (!LOCAL && CLAVE.length < 8) { console.error('\n  Falta la variable CLAVE (8 caracteres o más) para la pantalla de la tele.\n  Para jugar en esta computadora usá Jugar.bat.\n'); process.exit(1); }
const hash = s => crypto.createHash('sha256').update('escalera:' + s).digest();
const COOKIE = hash(CLAVE + ':tele').toString('hex');
const SAVE = process.env.GUARDAR || path.join(__dirname, 'partida.json');
let sala = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');
const SPEED = +process.env.SPEED || 1; // solo para simulaciones
const TOP = 8, FLOORS = [0, 3, 6];
const HOT = 10, LAST = 24; // desde la ronda HOT se sube 1 extra; después de la LAST gana quien esté más arriba
const ORDER = (process.env.ORDER || '').split(',').filter(Boolean); // solo para pruebas
let queue = [];
const FOTOS = path.join(__dirname, 'fotos');

// ---------- utilidades ----------
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const decks = {};
function draw(name, list) { // reparte sin repetir hasta agotar el mazo
  if (!decks[name] || !decks[name].length) decks[name] = shuffle(list);
  return decks[name].pop();
}
const lista = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' y ' + a.at(-1);
const plain = t => { // "Las Medialunas!" y "medialuna" cuentan como lo mismo
  const s = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
    .replace(/^(el|la|los|las|lo|un|una|unos|unas|mi|mis) (?=.)/, '');
  return s.split(' ').map(w => w.length > 4 ? w.replace(/s$/, '').replace(/e$/, '') : w).join(' ') || t.toLowerCase();
};
const fmt = n => Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2, useGrouping: Math.abs(n) >= 10000 });
const secs = ms => (ms / 1000).toFixed(2).replace('.', ',') + ' s';

// ---------- estado ----------
const AV = ['🦊', '🐼', '🦁', '🐸', '🐙', '🦄', '🐯', '🐨', '🐵', '🐷', '🐰', '🐔', '🐢', '🦉', '🐳', '🦋'];
const CARD = {
  banana: { icon: '🍌', name: 'Cáscara', text: 'Baja 1 escalón a alguien', manual: true, target: true },
  cambiazo: { icon: '🔄', name: 'Cambiazo', text: 'Cambiás de lugar con alguien a 3 escalones o menos', manual: true, target: true },
  doble: { icon: '✌️', name: 'Doble o nada', text: 'En la próxima ronda subís o bajás el doble', manual: true },
  escudo: { icon: '🛡️', name: 'Escudo', text: 'Te protege del próximo ataque. No hay que hacer nada' },
  espejo: { icon: '🪞', name: 'Espejo', text: 'Le rebota el próximo ataque a quien te lo tire. No hay que hacer nada' },
};
let players = []; // {id, token, name, av, pos, cards, truth, streams, played, attacked, doble}
let S = { phase: 'lobby', round: 0 };
let key = Date.now(), timer = null, onEnd = null, deadline = 0, total = 0, paused = null, bag = [], last = '', used = new Set();
const tvs = new Set();
const online = p => p.streams.size > 0 || Date.now() - p.seen < 7000;
const byId = id => players.find(p => p.id === id);
const hostId = () => { const h = players.find(online) || players[0]; return h && h.id; };

function setPhase(phase, ms, cb, extra = {}) {
  clearTimeout(timer); timer = null; paused = null; key++;
  S = { ...S, events: [], cardsOpen: false, manual: false, ...extra, phase };
  onEnd = cb; total = ms || 0; deadline = 0;
  if (ms) arm(ms);
  push();
}
function arm(ms) { clearTimeout(timer); deadline = Date.now() + ms; if (!S.manual) timer = setTimeout(advance, ms / SPEED); }
function advance() { clearTimeout(timer); timer = null; paused = null; const f = onEnd; onEnd = null; if (f) f(); }

// Baja respetando los pisos seguros; sube hasta el tope.
function move(p, d) {
  const from = p.pos;
  if (d > 0) p.pos = Math.min(TOP, p.pos + d);
  for (; d < 0 && !FLOORS.includes(p.pos); d++) p.pos--;
  return p.pos - from;
}

// ---------- reparto de escalones ----------
// errs: Map id -> error (menor es mejor)
function rank(errs) {
  const out = {}, list = [...errs.values()], best = Math.min(...list), worst = Math.max(...list), half = Math.ceil(list.length / 2);
  for (const [id, e] of errs) {
    const better = list.filter(x => x < e).length;
    out[id] = e === best ? 2 : better < half ? 1 : e === worst ? -1 : 0;
  }
  return out;
}
const counts = A => { const c = {}; for (const v of A.values()) c[v] = (c[v] || 0) + 1; return c; };
function majority(A) {
  const c = counts(A), max = Math.max(0, ...Object.values(c)), out = {};
  for (const [id, v] of A) out[id] = max < 2 ? 0 : c[v] === max ? 1 : c[v] === 1 ? -1 : 0;
  return out;
}
const right = (A, ok, bad = -1) => Object.fromEntries([...A].map(([id, v]) => [id, v === ok ? 1 : bad]));
const near = (A, target) => rank(new Map([...A].map(([id, v]) => [id, Math.abs(v - target)])));
function options(okText, others) { const o = shuffle([okText, ...others]); return { o, ok: o.indexOf(okText) }; }

// ---------- fotos ----------
function photos() {
  try { return fs.readdirSync(FOTOS).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).map(f => ({ f, name: path.parse(f).name })); } catch { return []; }
}
let photoFile = null;

// ---------- juegos ----------
// make() devuelve: input (cómo responde el celu), tv (qué se ve), prompt, ms, look (ms de solo mirar),
// solve(A) -> {d: deltas, big, note}, label(v)
const G = {
  ojo: { icon: '👀', name: 'A ojo', rules: 'Mirá bien la tele: ¿cuántos hay? Gana quien queda más cerca.', make() {
    const n = 25 + rnd(66), icon = pick(['🍾', '🎈', '🍒', '⭐', '🎁']);
    const cells = shuffle([...Array(15 * 8).keys()]).slice(0, n).map(c => [c % 15 + Math.random() * .4 - .2, Math.floor(c / 15) + Math.random() * .4 - .2]);
    return { prompt: '¿Cuántos había?', input: 'numero', look: 6000, ms: 40000, tv: { kind: 'dots', icon, cells },
      solve: A => ({ d: near(A, n), big: `Había ${n} ${icon}` }), label: fmt };
  } },
  reloj: { icon: '⏱️', name: 'Reloj mental', rules: 'Contá los segundos en tu cabeza y tocá el botón justo a tiempo.', make() {
    const t = 8 + rnd(8);
    return { prompt: `Tocá cuando creas que pasaron ${t} segundos`, input: 'reloj', ms: (t + 12) * 1000, hideTimer: true, tv: { kind: 'big', text: `${t} segundos` },
      solve: A => ({ d: near(A, t * 1000), big: `Había que frenar en ${t} segundos` }), label: secs };
  } },
  telepatia: { icon: '🔮', name: 'Telepatía', rules: 'Escribí lo que creas que van a escribir los demás. Suben los de la respuesta más repetida.', make() {
    return { prompt: draw('telepatia', C.telepatia), input: 'texto', ms: 60000, solve(A, g) {
      const c = counts(A), max = Math.max(0, ...Object.values(c)), w = g.groups.filter(x => c[x.id] === max).map(x => x.text);
      return { d: majority(A), big: max < 2 ? 'Cero telepatía: nadie coincidió' : lista(w), note: max < 2 ? '' : `${max} mentes conectadas${w.length > 1 ? ' en cada una' : ''}` };
    } };
  } },
  oveja: { icon: '🐑', name: 'La oveja negra', rules: 'Al revés: escribí algo que no escriba nadie más. Si te repetís, bajás.', make() {
    return { prompt: draw('oveja', C.oveja) + '... que no ponga nadie más', input: 'texto', ms: 60000, solve(A) {
      const c = counts(A), d = {}, solos = [...A.values()].filter(v => c[v] === 1).length;
      for (const [id, v] of A) d[id] = c[v] > 1 ? -1 : solos <= 3 ? 2 : 1; // si hay pocas, valen doble
      return { d, big: solos === 0 ? 'Ninguna oveja negra' : solos === 1 ? '¡Una sola oveja negra!' : `${solos} ovejas negras`, note: solos > 0 && solos <= 3 ? 'Fueron pocas: valen doble' : '' };
    } };
  } },
  probable: { icon: '🫵', name: '¿Quién es más probable?', rules: 'Votá a alguien de la familia. Suben quienes votan como la mayoría.', make() {
    const q = draw('probable', C.probable), ps = [...players];
    return { prompt: `¿Quién es más probable que ${q}?`, input: 'opciones', opts: ps.map(p => `${p.av} ${p.name}`), ms: 40000, solve(A) {
      const c = counts(A), max = Math.max(0, ...Object.values(c)), w = ps.filter((_, i) => c[i] === max);
      return { d: majority(A), big: max ? lista(w.map(p => `${p.av} ${p.name}`)) : 'Nadie votó', note: max ? `${max} ${max === 1 ? 'voto' : 'votos'}${w.length > 1 ? ' cada uno. ¡Que se defiendan!' : '. ¡Que se defienda!'}` : '' };
    } };
  } },
  mentiroso: { icon: '🤥', name: 'El mentiroso', rules: 'Dos cosas son verdad y una es mentira. Encontrá la mentira.', can: () => players.some(p => p.truth && !used.has(p.id)), make() {
    const a = pick(players.filter(p => p.truth && !used.has(p.id))); used.add(a.id);
    const { o, ok } = options(a.truth[2], a.truth.slice(0, 2));
    return { prompt: `¿Cuál es la mentira de ${a.name}?`, input: 'opciones', opts: o, ms: 45000, skip: a.id, skipText: 'Esta ronda es sobre vos. ¡Poné cara de póker!', solve(A) {
      const d = right(A, ok, 0), fooled = [...A.values()].filter(v => v !== ok).length, win = A.size > 0 && fooled > A.size / 2;
      d[a.id] = win ? 2 : 0;
      return { d, big: `Mentira: “${o[ok]}”`, note: win ? `${a.name} engañó a la mayoría y sube 2` : `${a.name} no pudo engañar a la mayoría` };
    }, label: v => o[v] };
  } },
  memoria: { icon: '🧠', name: 'Memoria', rules: 'Memorizá la mesa de la tele. Después va a faltar una cosa.', make() {
    const items = shuffle(C.mesa).slice(0, 12), gone = rnd(12);
    const others = shuffle(C.mesa.filter(x => !items.includes(x))).slice(0, 3); // las otras opciones tampoco están a la vista
    const { o, ok } = options(items[gone].join(' '), others.map(x => x.join(' ')));
    const icons = items.map(x => x[0]);
    return { prompt: '¿Qué desapareció de la mesa?', input: 'opciones', opts: o, look: 10000, ms: 35000, tv: { kind: 'table', items: shuffle(icons.filter((_, i) => i !== gone)) }, tvLook: { kind: 'table', items: icons },
      solve: A => ({ d: right(A, ok), big: `Faltaba: ${o[ok]}` }) };
  } },
  foto: { icon: '📷', name: 'Foto que se aclara', rules: 'La imagen arranca borrosa. Una sola respuesta: el primero que acierta sube 2.', make() {
    const ph = photos(); let ok, others, tv;
    if (ph.length >= 4) {
      const f = draw('fotos', ph); photoFile = f.f; ok = f.name;
      others = shuffle(ph.filter(x => x.name !== ok)).slice(0, 3).map(x => x.name); tv = { kind: 'photo', src: '/foto?' + (key + 1) };
    } else {
      const f = draw('dibujos', C.dibujos); ok = f[1];
      others = shuffle(C.dibujos.filter(x => x !== f)).slice(0, 3).map(x => x[1]); tv = { kind: 'photo', emoji: f[0] };
    }
    const q = options(ok, others);
    return { prompt: '¿Qué es o quién es?', input: 'opciones', opts: q.o, ms: 35000, tv, solve(A) {
      const d = right(A, q.ok), first = [...A].find(([, v]) => v === q.ok); // A guarda el orden de llegada
      if (first) d[first[0]] = 2;
      return { d, big: ok, note: first ? `Primero: ${byId(first[0])?.name || ''}` : 'Nadie acertó', tv: { ...tv, clear: true } };
    } };
  } },
  pregunta: { icon: '❓', name: 'Pregunta', rules: 'Una sola respuesta correcta. Si acertás subís, si no bajás.', make() {
    const fam = C.preguntasFamilia.filter(q => !used.has(q[0])), q = fam.length ? pick(fam) : draw('preguntas', C.preguntas);
    if (fam.length) used.add(q[0]);
    const { o, ok } = options(q[1], q.slice(2));
    return { prompt: q[0], input: 'opciones', opts: o, ms: 35000, solve: A => ({ d: right(A, ok), big: o[ok] }) };
  } },
  numero: { icon: '🎯', name: 'El más cercano', rules: 'La respuesta es un número. Gana quien queda más cerca.', make() {
    const [prompt, n] = number();
    return { prompt, input: 'numero', ms: 45000, solve: A => ({ d: near(A, n), big: fmt(n) }), label: fmt };
  } },
};
function number() {
  const fam = C.numerosFamilia.filter(q => !used.has(q[0]));
  if (!fam.length) return draw('numeros', C.numeros);
  const q = pick(fam); used.add(q[0]); return q;
}
const FINAL = { icon: '👑', name: 'La final', rules: 'Quien llegó arriba juega contra toda la familia.' };
// Duelos: winner(A) devuelve el id que gana un comodín
const low = A => { let b = null; for (const [id, v] of A) if (v >= 0 && (b === null || v < A.get(b))) b = id; return b; };
const DUELS = [
  { icon: '🟢', name: 'Duelo: ¡Verde!', rules: 'Cuando tu celu se ponga verde, tocá. Si te adelantás, perdés. Gana un comodín.', make() {
    const wait = 2500 + rnd(4500);
    return { prompt: 'Esperá el verde...', input: 'verde', auto: true, wait, ms: wait + 7000, hideTimer: true, tv: { kind: 'big', text: 'Ojos en el celu' }, winner: low, label: v => v < 0 ? 'Se adelantó' : secs(v) };
  } },
  { icon: '👆', name: 'Duelo: Dedos locos', rules: 'Tocá el botón todas las veces que puedas en 10 segundos. Gana un comodín.', make: () => (
    { prompt: '¡Tocá, tocá, tocá!', input: 'toques', auto: true, ms: 14000, tv: { kind: 'big', text: '¡Tocá, tocá, tocá!' }, winner: A => low(new Map([...A].map(([id, v]) => [id, 1000 - v]))), label: v => `${v} toques` }) },
  { icon: '🔢', name: 'Duelo: El más bajo', rules: 'Elegí un número. Gana el más bajo que no haya elegido nadie más.', make: () => (
    { prompt: 'Elegí el número más bajo que nadie más elija', input: 'opciones', opts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(String), ms: 30000,
      winner: A => { const c = counts(A); return low(new Map([...A].filter(([, v]) => c[v] === 1))); } }) },
];

// ---------- flujo ----------
function newGame() {
  used = new Set(); bag = []; last = '';
  queue = (ORDER.length ? ORDER : C.orden || []).filter(t => G[t] || console.log(`Ojo: en "orden" no existe el juego "${t}"`));
  for (const p of players) Object.assign(p, { pos: 0, cards: [pick(['banana', 'cambiazo']), pick(['doble', 'escudo', 'espejo'])], played: false, attacked: false, doble: false });
  S = { phase: 'lobby', round: 0 };
}
function nextType() {
  while (queue.length) { const t = queue.shift(); if (!G[t].can || G[t].can()) return t; }
  if (!last) return 'telepatia';
  for (let tries = 0; tries < 2; tries++) {
    const i = bag.findIndex(t => t !== last && (!G[t].can || G[t].can()));
    if (i >= 0) return bag.splice(i, 1)[0];
    bag = shuffle(['ojo', 'reloj', 'telepatia', 'oveja', 'probable', 'mentiroso', 'mentiroso', 'memoria', 'foto', 'pregunta', 'pregunta', 'numero']);
  }
  return 'pregunta';
}
function nextRound() {
  if (S.round >= LAST) return end();
  const t = nextType(); last = t;
  for (const p of players) { p.played = false; p.attacked = false; }
  S.round++;
  play(G[t], G[t].make(), solveRound);
}
function play(meta, game, done, skipIds = []) {
  const A = new Map();
  if (game.skip) skipIds = [game.skip];
  const g = { icon: meta.icon, name: meta.name, rules: meta.rules, ...game, skipIds };
  const start = () => setPhase('play', game.ms, () => game.input === 'texto' ? judge(g, A, done) : done(g, A), { manual: !game.auto }); // manual: cierra quien maneja
  setPhase('intro', 7000, () => game.look ? setPhase('look', game.look, start) : start(), { g, A, reveal: null });
}
// Respuestas escritas: se agrupan solas y quien maneja junta o anula lo que haga falta.
function regroup(g) {
  g.groups = [];
  for (const [id, t] of g.raw) {
    const k = plain(t), same = g.groups.find(x => x.k === k);
    if (same) same.ids.push(id); else g.groups.push({ id: g.groups.length, k, text: t, ids: [id], ok: true });
  }
}
function judge(g, A, done) {
  g.raw = new Map(A); regroup(g);
  const finish = () => {
    A.clear();
    for (const x of g.groups) if (x.ok) for (const id of x.ids) A.set(id, x.id);
    done(g, A);
  };
  if (g.groups.length < 2) return finish();
  setPhase('judge', 0, finish);
}
const label = (g, v, id) => g.raw ? (g.raw.has(id) ? g.raw.get(id) + (v === undefined ? ' (no vale)' : '') : 'No respondió') : v === undefined ? 'No respondió' : g.label ? g.label(v) : g.opts ? g.opts[v] : String(v);
function solveRound(g, A) {
  const r = g.solve(A, g), rows = [];
  for (const p of players) {
    const skipped = g.skipIds.includes(p.id);
    let d = r.d[p.id] ?? (skipped || !online(p) ? 0 : -1);
    if (d > 0 && S.round >= HOT) d++;
    if (p.doble) d *= 2;
    const got = move(p, d);
    rows.push({ id: p.id, text: skipped ? 'Protagonista' : label(g, A.get(p.id), p.id), d: got, safe: d < 0 && got === 0, doble: p.doble });
    p.doble = false;
  }
  showReveal(g, r, rows, ladder);
}
function showReveal(g, r, rows, next) {
  rows.sort((a, b) => b.d - a.d || (b.win ? 1 : 0) - (a.win ? 1 : 0));
  setPhase('reveal', 0, next, { reveal: { big: r.big, note: r.note || '', rows, tv: r.tv } });
}
const usable = p => online(p) && !p.played && p.cards.some(c => CARD[c].manual);
function ladder() {
  const fin = players.filter(p => p.pos === TOP);
  if (fin.length) return setPhase('ladder', 0, () => final(fin));
  const next = () => S.round % 4 === 0 && S.duel !== S.round ? duel() : nextRound();
  setPhase('ladder', 0, next, { cardsOpen: true });
}
function playCard(p, card, targetId) {
  if (S.phase !== 'ladder' || !S.cardsOpen || paused || p.played) return 'Ahora no se puede';
  if (card === null) { p.played = true; return cardsCheck(); }
  const def = CARD[card], i = p.cards.indexOf(card), t = byId(targetId);
  if (!def || !def.manual || i < 0) return 'No tenés ese comodín';
  if (def.target) {
    if (!t || t === p) return 'Elegí a alguien';
    if (t.attacked) return `A ${t.name} ya le tiraron algo en esta ronda`;
    if (card === 'cambiazo' && Math.abs(t.pos - p.pos) > 3) return `${t.name} está demasiado lejos`;
    if (card === 'cambiazo' && t.pos === p.pos) return `${t.name} está en tu mismo escalón`;
    if (card === 'banana' && FLOORS.includes(t.pos)) return `${t.name} está en un piso seguro`;
  }
  p.cards.splice(i, 1); p.played = true;
  let text;
  if (card === 'doble') { p.doble = true; text = `${p.name} juega a doble o nada`; }
  else {
    t.attacked = true;
    const sh = t.cards.findIndex(c => c === 'escudo' || c === 'espejo');
    if (sh >= 0) {
      const def2 = t.cards.splice(sh, 1)[0];
      if (def2 === 'escudo') text = `${p.name} atacó a ${t.name}, ¡pero tenía escudo!`;
      else text = `${p.name} atacó a ${t.name}, ¡y el espejo se lo devolvió!${move(p, -1) ? '' : ' Pero el piso seguro frenó la caída.'}`;
      S.events.push({ icon: CARD[def2].icon, text }); return cardsCheck();
    }
    if (card === 'banana') { move(t, -1); text = `¡${p.name} le tiró una cáscara a ${t.name}!`; }
    else { [p.pos, t.pos] = [t.pos, p.pos]; text = `¡${p.name} le cambió el lugar a ${t.name}!`; }
  }
  S.events.push({ icon: def.icon, text });
  cardsCheck();
}
function cardsCheck() { push(); }

function duel() {
  S.duel = S.round;
  const D = draw('duelos', DUELS);
  play(D, D.make(), (g, A) => {
    const w = byId(g.winner(A)); let note = '';
    if (w) { const c = pick(Object.keys(CARD)); w.cards.push(c); note = 'Se lleva un comodín secreto'; }
    showReveal(g, { big: w ? `${w.av} ${w.name}` : 'No ganó nadie', note }, players.filter(p => A.has(p.id)).map(p => ({ id: p.id, text: label(g, A.get(p.id)), d: 0, win: p === w })), () => setPhase('ladder', 0, nextRound));
  });
}
function final(fin) {
  const [prompt, n] = number(), names = lista(fin.map(p => p.name));
  const g = { prompt, input: 'numero', ms: 50000, label: fmt, finalists: fin.map(p => p.id) };
  play({ ...FINAL, rules: `${names} contra toda la familia. Para ganar hay que quedar más cerca que la mitad de los demás.` }, g, (g, A) => {
    const err = p => Math.abs(A.get(p.id) - n), inA = players.filter(p => A.has(p.id));
    const fam = inA.filter(p => !fin.includes(p)).map(err).sort((a, b) => a - b);
    const med = fam.length ? (fam[(fam.length - 1) >> 1] + fam[fam.length >> 1]) / 2 : Infinity;
    const champ = fin.filter(p => A.has(p.id) && players.includes(p) && err(p) <= med).sort((a, b) => err(a) - err(b))[0];
    const rows = players.map(p => {
      const d = fin.includes(p) && p !== champ ? -2 : 0; if (d) p.pos = TOP - 2;
      return { id: p.id, text: label(g, A.get(p.id)), d, win: p === champ };
    });
    showReveal(g, { big: fmt(n), note: champ ? `¡${champ.name} le ganó a la familia!` : `La familia resistió: ${names} ${fin.length > 1 ? 'bajan' : 'baja'} 2` }, rows, champ ? () => end([champ]) : ladder);
  });
}
function end(champs) {
  if (!champs) { const m = Math.max(...players.map(p => p.pos)); champs = players.filter(p => p.pos === m); }
  setPhase('end', 0, null, { champs: champs.map(p => p.id) });
}

// ---------- vistas ----------
function ips() {
  const out = [];
  for (const [n, l] of Object.entries(os.networkInterfaces())) for (const a of l || [])
    if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ a: a.address, bad: /vEthernet|WSL|Virtual|VMware|Docker|VPN|Tailscale/i.test(n) ? 1 : 0 });
  return out.sort((x, y) => x.bad - y.bad).map(x => x.a);
}
function view(p) {
  const g = S.g, tv = !p, h = hostId();
  const left = paused !== null ? paused : deadline ? Math.max(0, deadline - Date.now()) : 0;
  const v = { key, phase: S.phase, round: S.round, left, total, paused: paused !== null, host: h, top: TOP, hot: S.round >= HOT, last: S.round === LAST,
    players: players.map(q => ({ id: q.id, name: q.name, av: q.av, pos: q.pos, on: online(q), n: q.cards.length, done: !!(S.A && S.A.has(q.id)), truth: !!q.truth, doble: q.doble, attacked: q.attacked })),
    events: S.events || [], cardsOpen: !!S.cardsOpen && S.phase === 'ladder', manual: !!S.manual, deciding: S.phase === 'ladder' && S.cardsOpen ? players.filter(usable).length : 0, reveal: S.reveal, champs: S.champs };
  if (g && ['intro', 'look', 'play', 'judge', 'reveal'].includes(S.phase)) {
    v.g = { icon: g.icon, name: g.name, rules: g.rules, skipIds: g.skipIds, finalists: g.finalists };
    if (S.phase !== 'intro') Object.assign(v.g, { input: g.input, hideTimer: g.hideTimer });
    if (S.phase === 'judge') v.groups = g.groups.map(x => ({ id: x.id, text: x.text, n: x.ids.length, ok: x.ok }));
    if (['play', 'judge', 'reveal'].includes(S.phase)) Object.assign(v.g, { prompt: g.prompt, opts: g.opts, wait: g.wait });
    if (tv && S.phase === 'look') v.g.tv = g.tvLook || g.tv;
    if (tv && S.phase === 'play' && g.tv?.kind !== 'dots') v.g.tv = g.tv;
  }
  if (tv) { const l = ips(); if (LOCAL) v.urls = (l.length ? l : ['localhost']).map(a => `http://${a}:${PORT}`); else v.sala = sala; }
  else {
    v.reveal = S.reveal && { ...S.reveal, tv: undefined };
    v.me = { id: p.id, name: p.name, av: p.av, pos: p.pos, host: p.id === h, played: p.played, answered: !!(S.A && S.A.has(p.id)),
      skip: g && g.skipIds.includes(p.id) ? g.skipText : '', truth: p.truth, cards: p.cards.map(c => ({ id: c, ...CARD[c] })) };
  }
  return v;
}
const send = (res, v) => res.write(`data: ${JSON.stringify(v)}\n\n`);
let saving = null;
function save() { // para no perder la partida si el servidor se reinicia
  if (saving) return;
  saving = setTimeout(() => {
    saving = null;
    const data = { at: Date.now(), sala, round: S.round, duel: S.duel, phase: S.phase, last, bag, queue, used: [...used], players: players.map(({ streams, seen, ...p }) => p) };
    fs.writeFile(SAVE + '.tmp', JSON.stringify(data), e => e ? console.error('No se pudo guardar la partida:', e.message) : fs.rename(SAVE + '.tmp', SAVE, () => {}));
  }, 400);
}
function restore() {
  let d; try { d = JSON.parse(fs.readFileSync(SAVE, 'utf8')); } catch { return; }
  if (Date.now() - d.at > 6 * 3600e3 || !d.players.length) return;
  sala = d.sala; last = d.last; bag = d.bag; queue = d.queue || []; used = new Set(d.used);
  players = d.players.map(p => ({ ...p, streams: new Set(), seen: 0 }));
  if (d.phase === 'lobby' || d.phase === 'end') return;
  S = { phase: 'ladder', round: d.round, duel: d.duel };
  ladder(); // vuelve a la escalera y espera a quien maneja
}
function push() {
  save();
  for (const r of tvs) send(r, view(null));
  for (const p of players) for (const r of p.streams) send(r, view(p));
}
setInterval(() => { for (const r of tvs) r.write(':\n\n'); for (const p of players) for (const r of p.streams) r.write(':\n\n'); }, 8000).unref();
let wasOn = '';
setInterval(() => { const s = players.map(p => +online(p)).join(''); if (s !== wasOn) { wasOn = s; push(); checkAll(); } }, 1500).unref();

function checkAll() {
  if (S.phase !== 'play' || S.manual || paused !== null) return;
  const need = players.filter(p => online(p) && !S.g.skipIds.includes(p.id));
  if (need.length && need.every(p => S.A.has(p.id))) advance();
}

// ---------- acciones ----------
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
let fails = [];
const tooMany = () => { fails = fails.filter(t => Date.now() - t < 60000); return fails.length >= 40; };
function join(b) {
  if (!LOCAL) {
    if (tooMany()) return { error: 'Muchos intentos. Esperá un minuto.' };
    if (clean(b.sala, 10).toUpperCase() !== sala) { fails.push(Date.now()); return { error: 'El código de sala no es ese. Miralo en la tele.', sala: true }; }
  }
  const name = clean(b.name, 16);
  if (!name) return { error: 'Escribí tu nombre' };
  const same = players.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (same) { // vuelve con otro celu, o se le borró la sesión
    if (online(same)) return { error: 'Ya hay alguien con ese nombre' };
    return { token: same.token };
  }
  if (players.length >= 16) return { error: 'Ya están los 16 lugares ocupados' };
  const p = { id: crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(12).toString('hex'), name, av: AV.find(a => !players.some(q => q.av === a)), pos: 0, cards: [], truth: null, streams: new Set(), seen: 0, played: false, attacked: false, doble: false };
  if (S.phase !== 'lobby') { // quien llega tarde arranca a la altura del último
    p.pos = players.length ? Math.min(...players.map(q => q.pos)) : 0; p.cards = [pick(['banana', 'cambiazo'])];
  }
  players.push(p); push();
  return { token: p.token };
}
function answer(p, b) {
  const g = S.g;
  if (S.phase !== 'play' || b.key !== key || paused !== null || S.A.has(p.id) || g.skipIds.includes(p.id)) return;
  let v = b.v;
  if (g.input === 'texto') { v = clean(v, 40); if (!v) return { error: 'Escribí algo' }; S.A.set(p.id, v); push(); return checkAll(); }
  if (typeof v !== 'number' || !Number.isFinite(v)) return { error: 'Escribí un número' };
  if (g.input === 'opciones' && !(Number.isInteger(v) && v >= 0 && v < g.opts.length)) return { error: 'Opción inválida' };
  if (g.input === 'toques') v = Math.max(0, Math.min(200, Math.round(v)));
  S.A.set(p.id, v); push(); checkAll();
}
function hostAct(b) {
  if (b.act === 'start' && S.phase === 'lobby') {
    if (players.length < 2) return { error: 'Hacen falta al menos 2 jugadores' };
    newGame(); nextRound();
  } else if (b.act === 'next' && b.key === key && onEnd) advance();
  else if (b.act === 'pause' && (deadline || paused !== null)) {
    if (paused === null) { paused = Math.max(500, deadline - Date.now()); clearTimeout(timer); timer = null; deadline = 0; }
    else { const ms = paused; paused = null; arm(ms); }
    push(); checkAll();
  } else if (S.phase === 'judge' && b.key === key && ['merge', 'void', 'regroup'].includes(b.act)) {
    const G2 = S.g.groups, x = G2.find(q => q.id === b.a), y = G2.find(q => q.id === b.b);
    if (b.act === 'regroup') regroup(S.g);
    else if (b.act === 'void' && x) x.ok = !x.ok;
    else if (b.act === 'merge' && x && y && x !== y) { x.ids.push(...y.ids); x.ok = true; S.g.groups = G2.filter(q => q !== y); }
    push();
  } else if (b.act === 'end' && S.phase !== 'lobby') end();
  else if (b.act === 'lobby') { newGame(); setPhase('lobby', 0, null); }
  else if (b.act === 'kick') {
    const p = byId(b.id); if (!p) return;
    players = players.filter(q => q !== p); if (S.A) S.A.delete(p.id);
    for (const r of p.streams) { r.write('event: kicked\ndata: 1\n\n'); r.end(); }
    push(); checkAll();
  }
}

// ---------- servidor ----------
const file = (res, f, type) => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); fs.createReadStream(f).on('error', () => res.end()).pipe(res); };
const login = (res, msg) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>La Escalera</title><body style="background:#0c2b29;color:#fff4dc;font:24px 'Trebuchet MS',sans-serif;display:grid;place-items:center;min-height:95vh"><form method="post" action="/tv" style="display:grid;gap:14px;width:min(90vw,380px)"><h1 style="margin:0">Pantalla de la tele</h1><label>Clave<input name="clave" type="password" autofocus style="font:inherit;width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:0"></label><button style="font:inherit;font-weight:700;padding:12px;border:0;border-radius:10px;background:#ffc83d">Entrar</button><p style="margin:0;color:#ff9b82">${msg}</p></form>`); };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), tele = LOCAL ? /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress || '') : (req.headers.cookie || '').split(/; */).includes('tele=' + COOKIE);
  res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'GET') {
    if (u.pathname === '/') return file(res, path.join(__dirname, 'public/celu.html'), 'text/html; charset=utf-8');
    if (u.pathname === '/tv' && !LOCAL && !tele) return login(res, '');
    if (u.pathname === '/tv') return file(res, path.join(__dirname, 'public/tv.html'), 'text/html; charset=utf-8');
    if (u.pathname === '/foto' && photoFile && (LOCAL || tele)) return file(res, path.join(FOTOS, photoFile), /png$/i.test(photoFile) ? 'image/png' : /webp$/i.test(photoFile) ? 'image/webp' : 'image/jpeg');
    if (u.pathname === '/qr') { try { const s = qr(clean(u.searchParams.get('t'), 78)); res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(s); } catch { res.writeHead(400); return res.end(); } }
    if (u.pathname === '/events' || u.pathname === '/state') {
      const tk = u.searchParams.get('token'), p = tk && players.find(q => q.token === tk);
      if (!tk && !LOCAL && !tele) { res.writeHead(403); return res.end(); }
      if (u.pathname === '/state') { // plan B si el hosting no deja pasar los avisos en vivo
        if (p) p.seen = Date.now();
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(tk && !p ? { kicked: true } : view(p || null)));
      }
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
      if (tk && !p) { res.write('event: kicked\ndata: 1\n\n'); return res.end(); }
      const set = p ? p.streams : tvs; set.add(res);
      req.on('close', () => { set.delete(res); push(); checkAll(); });
      return push();
    }
    res.writeHead(404); return res.end();
  }
  if (req.method !== 'POST') { res.writeHead(405); return res.end(); }
  let body = '';
  req.on('data', d => { body += d; if (body.length > 5000) req.destroy(); });
  req.on('end', () => {
    let out;
    if (u.pathname === '/tv') {
      if (LOCAL || tooMany()) return login(res, 'Esperá un minuto y probá de nuevo.');
      if (!crypto.timingSafeEqual(hash(new URLSearchParams(body).get('clave') || ''), hash(CLAVE))) { fails.push(Date.now()); return login(res, 'Esa clave no es.'); }
      const https = String(req.headers['x-forwarded-proto'] || '').startsWith('https') || req.socket.encrypted;
      res.writeHead(303, { Location: '/tv', 'Set-Cookie': `tele=${COOKIE}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${https ? '; Secure' : ''}` }); return res.end();
    }
    try {
      const b = JSON.parse(body), p = b.token && players.find(q => q.token === b.token);
      if (u.pathname === '/join') out = join(b);
      else if (u.pathname === '/host') out = tele || (p && p.id === hostId()) ? hostAct(b) : { error: 'Solo quien maneja el juego' };
      else if (!p) out = { error: 'Volvé a entrar', kicked: true };
      else if (u.pathname === '/answer') out = answer(p, b);
      else if (u.pathname === '/card') { const e = playCard(p, b.card, b.target); if (e) out = { error: e }; }
      else if (u.pathname === '/truth') {
        const t = (Array.isArray(b.t) ? b.t : []).slice(0, 3).map(x => clean(x, 90));
        if (t.length < 3 || t.some(x => !x) || new Set(t).size < 3) out = { error: 'Completá las tres, todas distintas' };
        else { p.truth = t; push(); }
      }
    } catch (e) { console.error(e); out = { error: 'Algo falló, probá de nuevo' }; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out || { ok: 1 }));
  });
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `\n  El juego ya está abierto en otra ventana (puerto ${PORT}).\n` : e); process.exit(1); });
restore();
server.listen(...(typeof PORT === 'number' ? [PORT, '0.0.0.0'] : [PORT]), () => {
  if (!LOCAL) return console.log(`La Escalera, modo online, puerto ${PORT}. Tele: tu dominio + /tv`);
  if (process.env.ABRIR) require('child_process').exec(`start "" http://localhost:${PORT}/tv`);
  console.log(`\n  LA ESCALERA está lista.\n\n  Tele:   http://localhost:${PORT}/tv\n  Celus:  ${ips().map(a => `http://${a}:${PORT}`).join('   o   ')}\n\n  No cierres esta ventana mientras juegan.\n`);
});
