// Piso 8, by Kenion: juego para la familia. Correr con: node server.js
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const qr = require('./qr');
const PORT = +process.env.PORT || process.env.PORT || 3000;
// Dos modos. LOCAL=1: en la notebook, confía en esa máquina. Si no: online, exige CLAVE para la tele y código de sala para los celus.
// Algunos paneles guardan las variables con comillas o espacios alrededor: se ignoran.
const limpiar = s => String(s || '').trim().replace(/^(['"])(.*)\1$/s, '$2').trim();
const LOCAL = process.env.LOCAL === '1', CLAVE = limpiar(process.env.CLAVE);
if (!LOCAL && CLAVE.length < 8) { console.error('\n  Falta la variable CLAVE (8 caracteres o más) para la pantalla de la tele.\n  Para jugar en esta computadora usá Jugar.bat.\n'); process.exit(1); }
const hash = s => crypto.createHash('sha256').update('escalera:' + s).digest();
const COOKIE = hash(CLAVE + ':tele').toString('hex');
// DATOS: carpeta con lo que se carga en /admin. En un hosting tiene que quedar fuera de la carpeta del código.
const DATOS = path.resolve(__dirname, limpiar(process.env.DATOS) || 'datos');
const SAVE = process.env.GUARDAR || path.join(DATOS, 'partida.json');
let sala = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');
const SPEED = +process.env.SPEED || 1; // solo para simulaciones
const TOP = 8, FLOORS = [0, 3, 6];
const HOT = 10, LAST = 24; // desde la ronda HOT se sube 1 extra; después de la LAST gana quien esté más arriba
const ORDER = (process.env.ORDER || '').split(',').filter(Boolean); // solo para pruebas
let queue = [];
const db = require('./datos')(require('./contenido'), DATOS, path.join(__dirname, 'fotos')), C = db.C;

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
  banana: { icon: '✂️', name: 'Cortar el cable', text: 'Desafiás a alguien a un duelo: quien pierde cae hasta el último piso seguro', manual: true, target: true },
  cambiazo: { icon: '🔃', name: 'Tocar un piso', text: 'Desafiás a alguien que esté a 3 pisos o menos: quien gana se queda en el más alto y el otro va al más bajo', manual: true, target: true },
  parar: { icon: '🛑', name: 'Parar', text: 'Desafiás a alguien a un duelo: quien pierde no puede subir en la próxima ronda', manual: true, target: true },
  doble: { icon: '🚀', name: 'Turbo', text: 'En la próxima ronda subís o bajás el doble', manual: true },
  escudo: { icon: '🧯', name: 'Freno de emergencia', text: 'Si perdés un duelo contra alguien, no te pasa nada. Se usa solo' },
  espejo: { icon: '🪞', name: 'Espejo', text: 'Si perdés un duelo contra alguien, lo sufre el otro. Se usa solo' },
};
let players = []; // {id, token, name, av, pos, cards, enc: {pregunta: respuesta}, streams, played, attacked, doble, parado: quién lo paró}
let S = { phase: 'lobby', round: 0 };
let key = Date.now(), timer = null, onEnd = null, deadline = 0, total = 0, paused = null, bag = [], last = '', used = new Set();
const tvs = new Set();
const online = p => p.streams.size > 0 || Date.now() - p.seen < 7000;
const byId = id => players.find(p => p.id === id);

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

// ---------- reparto de pisos ----------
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
const photos = db.fotos;
let photoFile = null;

// ---------- caras: una foto y tres clips de 2 segundos que cada uno graba al entrar ----------
// Cada clip es una sola imagen .jpg con 12 cuadros (4 x 3). Los clips solo los ve la tele; la foto, también quienes juegan.
// Se borran tras 6 horas sin jugar.
const CARAS = ['foto', 'festejo', 'enojo', 'triste'], DIR_CARAS = path.join(DATOS, 'caras'), HORAS6 = 6 * 3600e3;
let ultimo = Date.now(); // última vez que alguien usó el juego
const archivoCara = (p, t) => path.join(DIR_CARAS, `${p.id}-${t}.jpg`);
function guardarCara(p, b) {
  if (!C.clips) return 'Los clips están apagados';
  if (S.phase !== 'lobby') return 'El juego ya arrancó';
  if (!CARAS.includes(b.tipo)) return 'Clip desconocido';
  const x = Buffer.from(String(b.data || ''), 'base64');
  if (x.length < 100 || x[0] !== 0xff || x[1] !== 0xd8 || x[2] !== 0xff) return 'No se pudo leer el clip';
  fs.mkdirSync(DIR_CARAS, { recursive: true });
  fs.writeFileSync(archivoCara(p, b.tipo), x);
  p.caras[b.tipo] = ultimo = Date.now(); push();
}
function borrarCaras(quienes) { // sin argumento: todas, incluso las que hayan quedado sueltas
  for (const p of quienes || players) { for (const t of CARAS) fs.rmSync(archivoCara(p, t), { force: true }); p.caras = {}; }
  if (!quienes) try { for (const f of fs.readdirSync(DIR_CARAS)) if (/^[\w]+-(foto|festejo|enojo|triste)\.jpg$/.test(f)) fs.rmSync(path.join(DIR_CARAS, f), { force: true }); } catch {}
}
const clip = (id, ...tipos) => { const p = byId(id), t = C.clips && p && tipos.find(x => p.caras[x]); return t ? { id, t, v: p.caras[t] } : null; };
const clipsDe = (g, rows) => rows.filter(x => x.win).map(x => clip(x.id, 'festejo')).filter(Boolean).slice(0, g.finalists ? 2 : 3); // junto a la respuesta: quienes ganaron

// ---------- caras en grande: lo que se ve después de que se mueven los ascensores ----------
// Cada cara: id, de y a (pisos), t (festejo, enojo o triste), txt, y corte o parado si le tocó.
const pisos = n => Math.abs(n) === 1 ? '1 piso' : Math.abs(n) + ' pisos';
const nombres = l => lista(l.map(x => byId(x.id).name));
const mal = () => pick(['enojo', 'triste']);
function escenaRonda(rows) {
  rows = rows.filter(x => byId(x.id));
  const suben = rows.filter(x => x.a > x.de), bajan = rows.filter(x => x.a < x.de), llegan = suben.filter(x => x.a === TOP);
  if (!suben.length && !bajan.length) return null;
  // Van 2 de cada lado: primero quien llegó arriba o más se movió, y a igualdad quien grabó su cara.
  const elegir = (l, t) => shuffle(l).sort((x, y) => (y.a === TOP) - (x.a === TOP) || Math.abs(y.a - y.de) - Math.abs(x.a - x.de) || !!clip(y.id, ...t) - !!clip(x.id, ...t)).slice(0, 2);
  const frase = (l, uno, varios, muchos) => l.length > 2 ? `${muchos} ${l.length}` : `${nombres(l)} ${l.length > 1 ? varios : uno}` + (l.every(x => x.a - x.de === l[0].a - l[0].de) ? ' ' + pisos(l[0].a - l[0].de) : '');
  const sube = suben.length && frase(suben, 'sube', 'suben', 'Subieron'), baja = bajan.length && frase(bajan, 'baja', 'bajan', 'Bajaron');
  return {
    titulo: llegan.length ? `¡${nombres(llegan)} ${llegan.length > 1 ? 'llegaron' : 'llegó'} al piso ${TOP}!` : `¡${sube || baja}!`,
    nota: llegan.length ? 'Ahora, la final contra toda la familia.' : sube && baja ? baja + '.' : '',
    caras: [...elegir(suben, ['festejo']).map(x => ({ id: x.id, de: x.de, a: x.a, t: 'festejo' })), ...elegir(bajan, ['enojo', 'triste']).map(x => ({ id: x.id, de: x.de, a: x.a, t: mal() }))],
  };
}

// ---------- encuesta del comienzo ----------
// Todos contestan las mismas preguntas al entrar. Después "La familia dice" las va usando.
let encuesta = [], hechas = new Set();
function armarEncuesta() { // conserva las que no salieron y completa hasta 5
  encuesta = encuesta.filter(q => C.encuesta.includes(q) && !hechas.has(q));
  let otras = C.encuesta.filter(q => !encuesta.includes(q) && !hechas.has(q));
  if (encuesta.length + otras.length < Math.min(5, C.encuesta.length)) { // ya salieron todas: vuelven a empezar
    for (const p of players) for (const q of hechas) delete p.enc[q];
    hechas = new Set(); otras = C.encuesta.filter(q => !encuesta.includes(q));
  }
  encuesta.push(...shuffle(otras).slice(0, 5 - encuesta.length));
}
const paraJugar = () => { // la que más respuestas tiene, si contestaron al menos 2
  const n = q => players.filter(p => p.enc[q]).length;
  return encuesta.filter(q => !hechas.has(q) && n(q) > 1).sort((a, b) => n(b) - n(a))[0];
};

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
  encuesta: { icon: '🗣️', name: 'La familia dice', rules: 'Escribí lo que más respondió la familia. No importa si es verdad.', can: () => !!paraJugar(), make() {
    const q = paraJugar(); hechas.add(q);
    const encuesta = new Map(players.filter(p => p.enc[q]).map(p => ['e:' + p.id, p.enc[q]])); // lo que cada uno puso al entrar
    return { prompt: q, input: 'texto', ms: 60000, encuesta, tip: 'Están mezcladas las de la encuesta y las de ahora. Juntá las que quieran decir lo mismo', solve(A, g) {
      const de = x => x.ids.filter(id => id.startsWith('e:')), tablero = g.groups.filter(x => x.ok && de(x).length).sort((a, b) => de(b).length - de(a).length);
      const max = tablero.length ? de(tablero[0]).length : 0, top = tablero.filter(x => de(x).length === max), d = {};
      for (const [id, v] of A) {
        const quienes = de(g.groups.find(x => x.id === v));
        d[id] = max > 1 && quienes.length === max ? 2 : quienes.some(e => e !== 'e:' + id) ? 1 : -1; // la propia sola no cuenta
      }
      return { d, big: max > 1 ? lista(top.map(x => x.text)) : 'Cada uno dijo algo distinto', board: tablero.slice(0, 6).map(x => ({ text: x.text, n: de(x).length })) };
    } };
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
      const f = draw('fotos', ph); photoFile = f.full; ok = f.name;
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
  tutti: { icon: '🍉', name: 'Tutti frutti', rules: 'Una categoría y una letra.', make() {
    const cat = draw('tuttiC', C.tuttiCategorias), letter = draw('tuttiL', [...C.tuttiLetras]);
    return { prompt: `${cat} con ${letter}`, input: 'texto', ms: 60000, valid: t => plain(t).startsWith(plain(letter)) || plain(t.split(' ').at(-1)).startsWith(plain(letter)), tip: `Tachamos solas las que no empiezan con ${letter}`, solve(A) {
      const c = counts(A), solos = [...A.values()].filter(v => c[v] === 1).length;
      return { d: Object.fromEntries([...A].map(([id, v]) => [id, c[v] === 1 ? 2 : 1])), big: !A.size ? 'No quedó ninguna' : solos === 1 ? 'Una sola sin repetir' : `${solos} sin repetir` };
    } };
  } },
  refranes: { icon: '📜', name: 'Refranes', rules: 'Completá el refrán.', make() {
    const [prompt, ...ok] = draw('refranes', C.refranes), good = ok.map(plain);
    return { prompt, input: 'texto', ms: 60000, valid: t => good.includes(plain(t)), tip: `Va: “${ok[0]}”. ¿Alguna tachada está bien igual?`,
      solve: A => ({ d: Object.fromEntries([...A.keys()].map(id => [id, 1])), big: ok[0], note: A.size ? '' : 'Nadie lo sabía' }) };
  } },
  quien: { icon: '🕵️', name: '¿Quién lo escribió?', rules: 'Todos escriben. Después, a adivinar de quién es.', make() {
    const cue = draw('quien', C.quien);
    return { prompt: cue, input: 'texto', maxLen: 80, noJudge: true, ms: 90000, after(g, A) {
      const list = shuffle([...A]).slice(0, 2); // se leen hasta 2 respuestas por ronda
      if (!list.length) return showReveal(g, { big: 'Nadie escribió nada' }, [], ladder);
      const ask = () => {
        const [aid, text] = list.shift() || [], a = byId(aid);
        if (!a) return list.length ? ask() : ladder();
        const ps = [...players], ok = ps.indexOf(a), votes = new Map();
        const q = { icon: g.icon, name: g.name, rules: g.rules, skipIds: [], author: aid, input: 'opciones', opts: ps.map(p => `${p.av} ${p.name}`), prompt: `${cue}: “${text}”. ¿De quién es?`, solve(V) {
          const others = new Map([...V].filter(([id]) => id !== aid)), fooled = [...others.values()].filter(v => v !== ok).length, win = others.size > 0 && fooled > others.size / 2;
          return { d: { ...right(others, ok, 0), [aid]: win ? 2 : 0 }, big: `${a.av} ${a.name}`, note: win ? 'Despistó a la mayoría y sube 2' : 'Lo descubrieron' };
        } };
        setPhase('play', 45000, () => solveRound(q, votes, ask), { g: q, A: votes, reveal: null, manual: true });
      };
      ask();
    } };
  } },
  emojis: { icon: '😎', name: 'Emojis', rules: '¿Qué película o canción es?', make() {
    const p4 = C.emojisPeliculas.length >= 4, peli = p4 && (C.emojisCanciones.length < 4 || Math.random() < .5), all = peli ? C.emojisPeliculas : C.emojisCanciones, q = draw(peli ? 'emoP' : 'emoC', all);
    const { o, ok } = options(q[1], shuffle(all.filter(x => x !== q)).slice(0, 3).map(x => x[1]));
    return { prompt: peli ? '¿Qué película es?' : '¿Qué canción es?', input: 'opciones', opts: o, ms: 40000, tv: { kind: 'big', text: q[0] }, solve: A => ({ d: right(A, ok), big: `${q[0]} ${o[ok]}` }) };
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
// Explicación que se lee antes de cada juego: pasos y qué se gana o se pierde.
const CERCA = 'El más cercano sube 2. El resto de la mejor mitad sube 1. El último baja 1.';
const HOW = {
  ojo: [['Durante 6 segundos la tele muestra un montón de dibujitos iguales.', 'Cuando desaparecen, cada uno escribe en el celu cuántos cree que había.'], CERCA],
  reloj: [['La tele dice una cantidad de segundos, por ejemplo 12.', 'Contá en silencio, sin mirar ningún reloj.', 'Cuando creas que ya pasaron, tocá el botón. Una sola vez.'], CERCA],
  telepatia: [['Aparece una consigna, por ejemplo "un gusto de helado".', 'Escribí lo que creas que van a poner los demás, no lo que más te guste a vos.', 'Al final vemos todas las respuestas y juntamos las que son iguales.'], 'La respuesta más repetida sube 1. Si nadie puso lo mismo que vos, bajás 1.'],
  oveja: [['Aparece una consigna, por ejemplo "un planeta".', 'Escribí una respuesta correcta que creas que no va a poner nadie más.', 'Al final vemos todas y anulamos las que no valen.'], 'Si nadie más la puso, subís 1, o 2 si hubo tres únicas o menos. Si se repite, bajás 1.'],
  probable: [['Aparece una situación, por ejemplo "¿quién es más probable que llegue tarde?".', 'Votá en el celu a la persona que creas que va a votar la mayoría.', 'También te podés votar a vos.'], 'Si votaste a la persona más votada, subís 1. Si nadie votó lo mismo que vos, bajás 1.'],
  encuesta: [['Al entrar, todos contestamos unas preguntas. Ahora vuelve una de esas.', 'Escribí lo que creas que más respondió la familia, aunque vos hayas puesto otra cosa.', 'Al final vemos el tablero con lo que dijeron todos.'], 'Si escribís la más repetida, subís 2. Si la dijo alguien más, subís 1. Si no la dijo nadie más, bajás 1.'],
  memoria: [['La tele muestra una mesa con 12 cosas durante 10 segundos.', 'Después aparece de nuevo, mezclada y con una cosa menos.', 'Elegí en el celu qué falta.'], 'Si acertás, subís 1. Si no, bajás 1.'],
  foto: [['La tele muestra una imagen muy borrosa, que se va aclarando.', 'Elegí en el celu qué es o quién es.', 'Tenés una sola respuesta: ¿arriesgás o esperás?'], 'El primero que acierta sube 2. Los demás que aciertan suben 1. Si te equivocás, bajás 1.'],
  pregunta: [['Aparece una pregunta con cuatro opciones.', 'Elegí una en el celu. No hay apuro: no importa quién contesta primero.'], 'Si acertás, subís 1. Si no, bajás 1.'],
  tutti: [['La tele muestra una categoría y una letra, por ejemplo "una comida con M".', 'Escribí una respuesta que empiece con esa letra.', 'Al final las vemos todas y decidimos cuáles valen.'], 'Si vale y nadie la repitió, subís 2. Si vale pero está repetida, subís 1. Si no vale, bajás 1.'],
  refranes: [['Aparece el comienzo de un refrán.', 'Escribí en el celu la palabra que falta.'], 'Si acertás, subís 1. Si no, bajás 1.'],
  quien: [['Cada uno contesta en su celu una consigna, por ejemplo "mi peor papelón". ¡Que no te vean!', 'Leemos dos respuestas en voz alta, de a una, sin decir de quién son.', 'Votá quién la escribió. Si es la tuya, votá a cualquiera para disimular.'], 'Cada vez que acertás, subís 1. Si te equivocás, no bajás. Quien despista a la mayoría sube 2.'],
  emojis: [['La tele muestra unos emojis que representan una película o una canción.', 'Elegí en el celu cuál es.'], 'Si acertás, subís 1. Si no, bajás 1.'],
  numero: [['Aparece una pregunta que se responde con un número.', 'Escribí el que te parezca. No hace falta acertar justo.'], CERCA],
};
const FINAL = { icon: '👑', name: 'La final', rules: 'Quien llegó arriba juega contra toda la familia.' };
// Duelos: orden(A) devuelve los id del mejor al peor, sin los que no cuentan.
const menor = pares => {
  const l = pares.filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]);
  return Object.assign(l.map(x => x[0]), { empate: l.length > 1 && l[0][1] === l[1][1] });
};
const DUELS = [
  { id: 'verde', icon: '🟢', name: '¡Verde!', rules: 'Gana el más rápido.', how: ['Tu celu va a mostrar un botón rojo. No lo toques.', 'En cualquier momento se pone verde: ahí tocalo lo más rápido que puedas.', 'Si tocás antes, quedás afuera del duelo.'], make() {
    const wait = 2500 + rnd(4500);
    return { prompt: 'Esperá el verde...', input: 'verde', auto: true, wait, ms: wait + 7000, hideTimer: true, tv: { kind: 'big', text: 'Ojos en el celu' }, orden: A => menor([...A]), label: v => v < 0 ? 'Se adelantó' : secs(v) };
  } },
  { id: 'toques', icon: '👆', name: 'Dedos locos', rules: 'Gana el que más toca.', how: ['Va a aparecer un botón grande en el celu.', 'Tocalo todas las veces que puedas durante 10 segundos.', 'Arranca enseguida: ¡dedos listos!'], make: () => (
    { prompt: '¡Tocá, tocá, tocá!', input: 'toques', auto: true, ms: 14000, tv: { kind: 'big', text: '¡Tocá, tocá, tocá!' }, orden: A => menor([...A].map(([id, v]) => [id, v ? 1000 - v : -1])), label: v => `${v} toques` }) },
  { id: 'reloj', icon: '⏱️', name: 'Reloj mental', rules: 'Gana quien frena más cerca del tiempo justo.', how: ['La tele dice una cantidad de segundos.', 'Contá en tu cabeza, sin mirar ningún reloj.', 'Tocá el botón del celu cuando creas que ya pasaron.'], make() {
    const t = 6 + rnd(6);
    return { prompt: `Tocá cuando creas que pasaron ${t} segundos`, input: 'reloj', ms: (t + 12) * 1000, hideTimer: true, tv: { kind: 'big', text: `${t} segundos` }, orden: A => menor([...A].map(([id, v]) => [id, Math.abs(v - t * 1000)])), label: secs };
  } },
  { id: 'bajo', icon: '🔢', name: 'El más bajo', rules: 'Gana el número más bajo sin repetir.', how: ['Elegí en secreto un número del 1 al 10.', 'Si otra persona elige el mismo, no cuenta para ninguno de los dos.', 'De los que quedan, gana el más bajo.'], make: () => (
    { prompt: 'Elegí el número más bajo que nadie más elija', input: 'opciones', opts: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(String), ms: 30000,
      orden: A => { const c = counts(A); return menor([...A].filter(([, v]) => c[v] === 1)); } }) },
  { id: 'cerca', icon: '🎯', name: 'El más cercano', rules: 'Gana quien queda más cerca del número.', how: ['Aparece una pregunta que se responde con un número.', 'Escribí el que te parezca. No hace falta acertar justo.'], make() {
    const [prompt, n] = draw('numeros', C.numeros);
    return { prompt, input: 'numero', ms: 50000, orden: A => menor([...A].map(([id, v]) => [id, Math.abs(v - n)])), label: fmt, dato: `Era ${fmt(n)}. ` };
  } },
];
// Cuáles sirven para cada momento: el inicial premia a 3, los de a dos no pueden trabarse en empates.
const DUELOS = { inicial: ['verde', 'toques', 'reloj'], comodin: ['verde', 'toques', 'reloj', 'bajo'], versus: ['verde', 'toques', 'reloj', 'cerca'] };
const sacarDuelo = tipo => { const id = draw('duelos-' + tipo, DUELOS[tipo]); return DUELS.find(d => d.id === id); };

// ---------- flujo ----------
function newGame() {
  used = new Set(); bag = []; last = '';
  queue = (ORDER.length ? ORDER : C.orden || []).filter(t => G[t] || console.log(`Ojo: en "orden" no existe el juego "${t}"`));
  for (const p of players) Object.assign(p, { pos: 0, cards: [], played: false, attacked: false, doble: false, parado: '' });
  S = { phase: 'lobby', round: 0 };
}
// Un juego se puede jugar si está prendido y tiene contenido suficiente.
const CONTENIDO = {
  telepatia: () => C.telepatia.length, oveja: () => C.oveja.length, probable: () => C.probable.length, quien: () => C.quien.length, refranes: () => C.refranes.length,
  tutti: () => C.tuttiCategorias.length && C.tuttiLetras.length, emojis: () => C.emojisPeliculas.length >= 4 || C.emojisCanciones.length >= 4,
  memoria: () => C.mesa.length >= 15, foto: () => photos().length >= 4 || C.dibujos.length >= 4,
};
const listo = t => !CONTENIDO[t] || !!CONTENIDO[t]();
const jugable = t => !C.apagados.includes(t) && listo(t) && (!G[t].can || G[t].can());
function nextType() {
  while (queue.length) { const t = queue.shift(); if (jugable(t)) return t; }
  if (!last && jugable('telepatia')) return 'telepatia';
  if (S.round % 3 === 1 && last !== 'encuesta' && jugable('encuesta')) return 'encuesta'; // rondas 2, 5, 8, 11 y 14: así salen las 5
  for (let tries = 0; tries < 2; tries++) {
    const i = bag.findIndex(t => t !== last && jugable(t));
    if (i >= 0) return bag.splice(i, 1)[0];
    bag = shuffle(['ojo', 'reloj', 'telepatia', 'oveja', 'probable', 'memoria', 'foto', 'pregunta', 'pregunta', 'numero', 'tutti', 'refranes', 'quien', 'emojis']);
  }
  return Object.keys(G).find(jugable) || 'pregunta';
}
function nextRound() {
  if (S.round >= LAST) return end();
  const t = nextType(); last = t;
  for (const p of players) { p.played = false; p.attacked = false; }
  S.round++;
  const game = G[t].make();
  play({ ...G[t], how: HOW[t][0], score: HOW[t][1] + ' Quien no responde baja 1.' + (S.round >= HOT ? ' ¡Y ahora se sube 1 extra!' : '') }, game, game.after || solveRound);
}
function play(meta, game, done, skipIds = []) {
  const A = new Map();
  if (game.skip) skipIds = [game.skip];
  const g = { icon: meta.icon, name: meta.name, rules: meta.rules, how: meta.how, score: meta.score, ...game, skipIds };
  const start = () => setPhase('play', game.ms, () => game.input === 'texto' && !game.noJudge ? judge(g, A, done) : done(g, A), { manual: !game.auto }); // manual: cierra quien maneja
  setPhase('intro', 0, () => game.look ? setPhase('look', game.look, start) : start(), { g, A, reveal: null });
}
// Respuestas escritas: se agrupan solas y desde la tele se junta o anula lo que haga falta.
function regroup(g) {
  g.groups = [];
  for (const [id, t] of [...(g.encuesta || []), ...g.raw]) {
    const k = plain(t), same = g.groups.find(x => x.k === k);
    if (same) same.ids.push(id); else g.groups.push({ id: g.groups.length, k, text: t, ids: [id], ok: !g.valid || !!g.valid(t) });
  }
}
function judge(g, A, done) {
  g.raw = new Map(A); regroup(g);
  const finish = () => {
    A.clear();
    for (const x of g.groups) if (x.ok) for (const id of x.ids) if (g.raw.has(id)) A.set(id, x.id);
    done(g, A);
  };
  if (g.groups.length < (g.valid ? 1 : 2)) return finish();
  setPhase('judge', 0, finish);
}
const label = (g, v, id) => g.raw ? (g.raw.has(id) ? g.raw.get(id) + (v === undefined ? ' (no vale)' : '') : 'No respondió') : v === undefined ? 'No respondió' : g.label ? g.label(v) : g.opts ? g.opts[v] : String(v);
function solveRound(g, A, next = ladder) {
  const r = g.solve(A, g), rows = [];
  for (const p of players) {
    const skipped = g.skipIds.includes(p.id);
    let d = r.d[p.id] ?? (skipped || !online(p) ? 0 : -1);
    if (d > 0 && S.round >= HOT) d++;
    if (p.doble) d *= 2;
    const frenado = !!p.parado && d > 0, de = p.pos;
    if (frenado) d = 0;
    const got = move(p, d);
    rows.push({ id: p.id, text: skipped ? 'Protagonista' : g.author === p.id ? 'Lo escribió' : label(g, A.get(p.id), p.id), d: got, de, a: p.pos, safe: d < 0 && got === 0, doble: p.doble, frenado });
    p.doble = false; p.parado = '';
  }
  showReveal(g, r, rows, next);
}
// Después de responder: la respuesta, los ascensores moviéndose y las caras en grande. En un duelo de a dos se va directo a los ascensores.
function showReveal(g, r, rows, next, escena) {
  rows.sort((a, b) => b.d - a.d || (b.win ? 1 : 0) - (a.win ? 1 : 0));
  const mueve = rows.some(x => x.de !== x.a);
  if (!escena && mueve) escena = escenaRonda(rows);
  const reveal = { big: r.big, note: r.note || '', rows, tv: r.tv, vs: r.vs, board: r.board, clips: clipsDe(g, rows), mueve, escena };
  const caras = () => escena ? setPhase('caras', 0, next, { reveal }) : next();
  const subida = () => mueve ? setPhase('subida', 4600, caras, { reveal }) : caras();
  if (r.vs) subida(); else setPhase('reveal', 0, subida, { reveal });
}
const mira = (g, p) => g.only ? !g.only.includes(p.id) : g.skipIds.includes(p.id); // no juega esta vez
const usable = p => online(p) && !p.played && p.cards.some(c => CARD[c].manual);
const arriba = () => players.filter(p => p.pos === TOP);
const seguir = () => S.round % 4 === 0 && S.duel !== S.round ? duel() : nextRound();
function tablero() { // los ascensores quietos: es el momento de tirar comodines
  const fin = arriba();
  if (fin.length) return setPhase('ladder', 0, () => final(arriba()));
  setPhase('ladder', 0, seguir, { cardsOpen: true });
}
function ladder() { // si nadie puede tirar nada, no hace falta parar en el tablero
  const fin = arriba();
  if (fin.length) return final(fin);
  players.some(usable) ? tablero() : seguir();
}
function playCard(p, card, targetId) {
  if (S.phase !== 'ladder' || !S.cardsOpen || paused || p.played) return 'Ahora no se puede';
  if (card === null) { p.played = true; return push(); }
  const def = CARD[card], i = p.cards.indexOf(card), t = byId(targetId);
  if (!def || !def.manual || i < 0) return 'No tenés ese comodín';
  if (def.target) {
    if (!t || t === p) return 'Elegí a alguien';
    if (!online(t)) return `${t.name} no está con el celu conectado`;
    if (t.attacked) return `A ${t.name} ya lo desafiaron en esta ronda`;
    if (card === 'cambiazo' && Math.abs(t.pos - p.pos) > 3) return `${t.name} está demasiado lejos`;
    if (card === 'cambiazo' && t.pos === p.pos) return `${t.name} está en tu mismo piso`;
    if (card === 'parar' && t.parado) return `${t.name} ya está parado`;
    if (card === 'banana' && FLOORS.includes(t.pos)) return `${t.name} está en un piso seguro`;
    return versus(p, t, card);
  }
  p.cards.splice(i, 1); p.played = true; p.doble = true;
  S.events.push({ icon: def.icon, text: `${p.name} puso el turbo: la próxima vale doble` });
  push();
}

// Duelo de todos: el inicial (ronda 0) premia a los 3 primeros; después, uno cada 4 rondas para el ganador.
function duel() {
  const inicial = S.round === 0, n = inicial ? Math.min(3, Math.max(1, players.length - 1)) : 1;
  const D = sacarDuelo(inicial ? 'inicial' : 'comodin');
  play({ ...D, name: 'Duelo: ' + D.name, score: (n > 1 ? `Los ${n} mejores ganan un comodín.` : 'Quien gana se lleva un comodín.') + ' Nadie sube ni baja.' }, D.make(), (g, A) => {
    S.duel = S.round;
    const w = g.orden(A).slice(0, n).map(byId).filter(Boolean);
    for (const p of w) p.cards.push(pick(inicial ? ['banana', 'cambiazo', 'parar'] : Object.keys(CARD)));
    showReveal(g, { big: w.length ? lista(w.map(p => `${p.av} ${p.name}`)) : 'No ganó nadie', note: w.length > 1 ? 'Se llevan un comodín secreto cada uno' : w.length ? 'Se lleva un comodín secreto' : '' },
      players.filter(p => A.has(p.id)).map(p => ({ id: p.id, text: label(g, A.get(p.id)), d: 0, de: p.pos, a: p.pos, win: w.includes(p) })), nextRound);
  });
}
// Un comodín contra alguien se define en un duelo entre los dos: lo sufre quien pierde.
const JUGADA = {
  banana: ['quiere cortarle el cable a', 'A quien pierde le cortan el cable: cae hasta el último piso seguro.'],
  cambiazo: ['le quiere tocar un piso a', 'Quien gana se queda en el piso más alto. Si ya lo tenía, quien pierde baja 1.'],
  parar: ['le quiere parar el ascensor a', 'Quien pierde no puede subir en la próxima ronda.'],
};
function versus(p, t, card) {
  const D = sacarDuelo('versus'), def = CARD[card];
  p.played = true; t.attacked = true;
  play({ ...D, icon: def.icon, name: `${p.name} contra ${t.name}`, rules: `${p.name} ${JUGADA[card][0]} ${t.name}. Se define en un duelo: ${D.name}`, how: D.how, score: JUGADA[card][1] },
  { ...D.make(), only: [p.id, t.id], skipText: `Duelo entre ${p.name} y ${t.name}. ¡A alentar!` }, (g, A) => {
    const both = players.includes(p) && players.includes(t), o = g.orden(A), txt = x => label(g, A.get(x.id));
    if (!both || !o.length || o.empate) { // el comodín vuelve a su dueño
      const l = [p, t].filter(x => players.includes(x)), big = both ? '¡Empate!' : 'Duelo suspendido', note = (g.dato || '') + 'No pasa nada, y el comodín vuelve a su dueño.';
      return showReveal(g, { big, note, vs: true }, l.map(x => ({ id: x.id, text: txt(x), d: 0, de: x.pos, a: x.pos })), ladder,
        { titulo: big, nota: note, caras: l.map(x => ({ id: x.id, de: x.pos, a: x.pos, t: 'enojo', txt: txt(x) })) });
    }
    const w = byId(o[0]), l = w === p ? t : p, antes = new Map([[w, w.pos], [l, l.pos]]);
    p.cards.splice(p.cards.indexOf(card), 1);
    let sufre = l, note = '', titulo = `¡Ganó ${w.name}!`, corte = false;
    const k = l.cards.findIndex(c => c === 'escudo' || c === 'espejo');
    if (k >= 0) {
      const c = l.cards.splice(k, 1)[0];
      if (c === 'escudo') { sufre = null; note = `🧯 ${l.name} tenía el freno de emergencia: no pasa nada.`; }
      else { sufre = w; note = `🪞 ${l.name} tenía un espejo y se lo devolvió. `; }
    }
    if (sufre) {
      const otro = sufre === w ? l : w, piso = sufre.pos;
      if (card === 'parar') { sufre.parado = otro.name; titulo = `¡${otro.name} le paró el ascensor a ${sufre.name}!`; note += `${sufre.name} no puede subir en la próxima ronda.`; }
      else if (card === 'cambiazo' && sufre.pos > otro.pos) { [sufre.pos, otro.pos] = [otro.pos, sufre.pos]; titulo = `¡${otro.name} le tocó un piso a ${sufre.name}!`; note += `${otro.name} sube al ${otro.pos} y ${sufre.name} baja al ${sufre.pos}.`; }
      else if (!move(sufre, card === 'banana' ? -TOP : -1)) note += `El piso seguro salvó a ${sufre.name}.`;
      else if (card === 'banana') { corte = true; titulo = `¡${otro.name} le cortó el cable a ${sufre.name}!`; note += `Cae del ${piso} al ${sufre.pos}, que es piso seguro.`; }
      else note += `${sufre.name} baja 1 piso.`;
    }
    note = (g.dato || '') + note;
    showReveal(g, { big: titulo, note, vs: true },
      [w, l].map(x => ({ id: x.id, text: txt(x), d: x.pos - antes.get(x), de: antes.get(x), a: x.pos, win: x === w })), ladder, // vuelve por si alguien más quiere tirar
      { titulo, nota: note, caras: [w, l].map(x => ({ id: x.id, de: antes.get(x), a: x.pos, t: x === (sufre || l) ? mal() : 'festejo', txt: txt(x), corte: corte && x === sufre, parado: card === 'parar' && x === sufre })) });
  });
}
function final(fin) {
  const [prompt, n] = number(), names = lista(fin.map(p => p.name));
  const g = { prompt, input: 'numero', ms: 50000, label: fmt, finalists: fin.map(p => p.id) };
  play({ ...FINAL, rules: `${names} contra toda la familia.`, how: ['Todos responden la misma pregunta, que es un número.', 'Para ganar, quien llegó arriba tiene que quedar más cerca que la mitad de la familia.', ...(fin.length > 1 ? ['Como son varios finalistas, gana el que quede más cerca de todos ellos.'] : [])], score: 'Si gana, se termina el juego. Si pierde, baja 2 y seguimos.' }, g, (g, A) => {
    const err = p => Math.abs(A.get(p.id) - n), inA = players.filter(p => A.has(p.id));
    const fam = inA.filter(p => !fin.includes(p)).map(err).sort((a, b) => a - b);
    const med = fam.length ? (fam[(fam.length - 1) >> 1] + fam[fam.length >> 1]) / 2 : Infinity;
    const beat = fin.filter(p => A.has(p.id) && players.includes(p) && err(p) <= med), best = Math.min(...beat.map(err));
    const champs = beat.filter(p => err(p) === best); // empate exacto: ganan los dos
    const rows = players.map(p => {
      const d = fin.includes(p) && !champs.includes(p) ? -2 : 0, de = p.pos;
      if (d && champs.length === 0) p.pos = TOP - 2;
      return { id: p.id, text: label(g, A.get(p.id)), d: p.pos - de, de, a: p.pos, win: champs.includes(p) };
    });
    showReveal(g, { big: fmt(n), note: champs.length ? `¡${lista(champs.map(p => p.name))} ${champs.length > 1 ? 'le ganaron' : 'le ganó'} a la familia!` : `La familia resistió: ${names} ${fin.length > 1 ? 'bajan' : 'baja'} 2` }, rows, champs.length ? () => end(champs) : ladder,
      champs.length ? null : { titulo: '¡La familia resistió!', nota: `${names} ${fin.length > 1 ? 'bajan' : 'baja'} 2 pisos y seguimos.`, caras: rows.filter(x => x.d).slice(0, 4).map(x => ({ id: x.id, de: x.de, a: x.a, t: mal(), txt: x.text })) });
  });
}
function end(champs) {
  if (!champs) { const m = Math.max(...players.map(p => p.pos)); champs = players.filter(p => p.pos === m); }
  setPhase('end', 0, null, { champs: champs.map(p => p.id) });
}

// ---------- vistas ----------
// Si se publica una versión nueva, la tele y los celus que quedaron abiertos se recargan solos.
const VER = hash(['tv', 'celu'].map(f => fs.readFileSync(path.join(__dirname, `public/${f}.html`), 'utf8')).join('')).toString('hex').slice(0, 12);
function ips() {
  const out = [];
  for (const [n, l] of Object.entries(os.networkInterfaces())) for (const a of l || [])
    if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) out.push({ a: a.address, bad: /vEthernet|WSL|Virtual|VMware|Docker|VPN|Tailscale/i.test(n) ? 1 : 0 });
  return out.sort((x, y) => x.bad - y.bad).map(x => x.a);
}
function view(p) {
  const g = S.g, tv = !p;
  const left = paused !== null ? paused : deadline ? Math.max(0, deadline - Date.now()) : 0;
  const v = { key, phase: S.phase, round: S.round, encN: encuesta.length, left, total, paused: paused !== null, top: TOP, hot: S.round >= HOT, last: S.round === LAST,
    players: players.map(q => ({ id: q.id, name: q.name, av: q.av, pos: q.pos, on: online(q), n: q.cards.length, done: !!(S.A && S.A.has(q.id)), enc: encuesta.filter(e => e in q.enc).length, caras: C.clips ? q.caras : {}, doble: q.doble, attacked: q.attacked, parado: !!q.parado })),
    events: S.events || [], cardsOpen: !!S.cardsOpen && S.phase === 'ladder', manual: !!S.manual, deciding: S.phase === 'ladder' && S.cardsOpen ? players.filter(usable).length : 0, reveal: S.reveal, champs: S.champs, caras: !!C.clips, ver: VER };
  if (g && ['intro', 'look', 'play', 'judge', 'reveal', 'subida', 'caras'].includes(S.phase)) {
    v.g = { icon: g.icon, name: g.name, rules: g.rules, skipIds: players.filter(q => mira(g, q)).map(q => q.id), finalists: g.finalists };
    if (S.phase === 'intro') Object.assign(v.g, { how: g.how, score: g.score });
    else Object.assign(v.g, { input: g.input, hideTimer: g.hideTimer });
    if (S.phase === 'judge') v.g.tip = g.tip;
    if (S.phase === 'judge') v.groups = g.groups.map(x => ({ id: x.id, text: x.text, n: g.encuesta ? 1 : x.ids.length, ok: x.ok }));
    if (['play', 'judge', 'reveal'].includes(S.phase)) Object.assign(v.g, { prompt: g.prompt, opts: g.opts, wait: g.wait, max: g.maxLen });
    if (tv && S.phase === 'look') v.g.tv = g.tvLook || g.tv;
    if (tv && S.phase === 'play' && g.tv?.kind !== 'dots') v.g.tv = g.tv;
  }
  if (tv) { const l = ips(); if (LOCAL) v.urls = (l.length ? l : ['localhost']).map(a => `http://${a}:${PORT}`); else v.sala = sala; }
  else {
    v.reveal = S.reveal && { ...S.reveal, tv: undefined };
    v.me = { id: p.id, name: p.name, av: p.av, pos: p.pos, played: p.played, parado: g && !g.orden && !g.finalists ? p.parado : '', answered: !!(S.A && S.A.has(p.id)),
      skip: g && mira(g, p) ? g.skipText : '', caras: Object.keys(p.caras), enc: S.phase === 'lobby' ? encuesta.map(q => ({ q, v: p.enc[q] })) : undefined, cards: p.cards.map(c => ({ id: c, ...CARD[c] })) };
  }
  return v;
}
const send = (res, v) => res.write(`data: ${JSON.stringify(v)}\n\n`);
let saving = null;
function save() { // para no perder la partida si el servidor se reinicia
  if (saving) return;
  saving = setTimeout(() => {
    saving = null;
    const data = { at: Date.now(), sala, round: S.round, duel: S.duel, phase: S.phase, last, bag, queue, used: [...used], encuesta, hechas: [...hechas], players: players.map(({ streams, seen, ...p }) => p) };
    fs.writeFile(SAVE + '.tmp', JSON.stringify(data), e => e ? console.error('No se pudo guardar la partida:', e.message) : fs.rename(SAVE + '.tmp', SAVE, () => {}));
  }, 400);
}
function restore() {
  let d; try { d = JSON.parse(fs.readFileSync(SAVE, 'utf8')); } catch { return; }
  if (Date.now() - d.at > HORAS6 || !d.players.length) return borrarCaras();
  ultimo = d.at;
  sala = d.sala; last = d.last; bag = d.bag.filter(t => G[t]); queue = (d.queue || []).filter(t => G[t]); used = new Set(d.used);
  encuesta = d.encuesta || encuesta; hechas = new Set(d.hechas);
  players = d.players.map(p => ({ ...p, enc: p.enc || {}, caras: Object.fromEntries(Object.entries(p.caras || {}).filter(([t]) => fs.existsSync(archivoCara(p, t)))), streams: new Set(), seen: 0 }));
  if (d.phase === 'lobby' || d.phase === 'end') return;
  S = { phase: 'ladder', round: d.round, duel: d.duel };
  tablero(); // vuelve al tablero y espera a quien maneja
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
  if (S.phase !== 'play' || paused !== null) return;
  // Se cierra solo cuando respondieron todos. Si a alguien se le bloqueó el celu, se lo espera (o se cierra desde la tele).
  const need = players.filter(p => (S.manual || online(p)) && !mira(S.g, p));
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
  const p = { id: crypto.randomBytes(4).toString('hex'), token: crypto.randomBytes(12).toString('hex'), name, av: AV.find(a => !players.some(q => q.av === a)), pos: 0, cards: [], caras: {}, enc: {}, streams: new Set(), seen: 0, played: false, attacked: false, doble: false, parado: '' };
  if (S.phase !== 'lobby') { // quien llega tarde arranca a la altura del último
    p.pos = players.length ? Math.min(...players.map(q => q.pos)) : 0;
  }
  players.push(p); push();
  return { token: p.token };
}
function answer(p, b) {
  const g = S.g;
  if (S.phase !== 'play' || b.key !== key || paused !== null || S.A.has(p.id) || mira(g, p)) return;
  let v = b.v;
  if (g.input === 'texto') { v = clean(v, g.maxLen || 40); if (!v) return { error: 'Escribí algo' }; S.A.set(p.id, v); push(); return checkAll(); }
  if (typeof v !== 'number' || !Number.isFinite(v)) return { error: 'Escribí un número' };
  if (g.input === 'opciones' && !(Number.isInteger(v) && v >= 0 && v < g.opts.length)) return { error: 'Opción inválida' };
  if (g.input === 'toques') v = Math.max(0, Math.min(200, Math.round(v)));
  S.A.set(p.id, v); push(); checkAll();
}
function hostAct(b) {
  ultimo = Date.now();
  if (b.act === 'start' && S.phase === 'lobby') {
    if (players.length < 2) return { error: 'Hacen falta al menos 2 jugadores' };
    newGame(); duel();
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
  else if (b.act === 'lobby') { newGame(); armarEncuesta(); setPhase('lobby', 0, null); }
  else if (b.act === 'kick') {
    const p = byId(b.id); if (!p) return;
    players = players.filter(q => q !== p); if (S.A) S.A.delete(p.id);
    borrarCaras([p]);
    for (const r of p.streams) { r.write('event: kicked\ndata: 1\n\n'); r.end(); }
    push(); checkAll();
  }
}

// ---------- servidor ----------
const mime = f => /png$/i.test(f) ? 'image/png' : /webp$/i.test(f) ? 'image/webp' : 'image/jpeg';
const file = (res, f, type, cache = 'no-store') => { res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache }); fs.createReadStream(f).on('error', () => res.end()).pipe(res); };
// ---------- admin ----------
const JUEGOS = Object.keys(G);
const sinViejos = c => { for (const k of ['orden', 'apagados']) if (Array.isArray(c?.[k])) c[k] = c[k].filter(t => G[t]); }; // juegos que ya no existen
sinViejos(C); armarEncuesta();
const ADMIN = {
  guardar: b => { if (b.rev !== db.rev) throw new Error('El contenido cambió en otra pestaña. Recargá la página.'); db.guardar(b.lista, b.items, JUEGOS); },
  foto: b => db.fotoNueva(b.nombre, b.data),
  'foto-renombrar': b => db.fotoRenombrar(b.archivo, b.nombre),
  'foto-borrar': b => db.fotoBorrar(b.archivo),
  'borrar-caras': () => { borrarCaras(); push(); },
  restaurar: b => { sinViejos(b.contenido); db.restaurar(b, JUEGOS); },
};
// Si la carpeta de datos está adentro del código, un despliegue la borra: el admin lo avisa.
const relDatos = path.relative(__dirname, DATOS), adentro = !path.isAbsolute(relDatos) && relDatos.split(path.sep)[0] !== '..';
const GUARDADO = { ruta: DATOS, riesgo: !LOCAL && adentro, variable: !!limpiar(process.env.DATOS), sugerida: path.join(require('os').homedir(), 'escalera-datos') };
const adminView = () => ({ caras: players.reduce((n, p) => n + Object.keys(p.caras).length, 0), guardado: GUARDADO, rev: db.rev, listas: db.LISTAS, contenido: C, fotos: db.fotos().map(x => ({ f: x.f, name: x.name })), juegos: JUEGOS.map(id => ({ id, icon: G[id].icon, name: G[id].name, rules: G[id].rules, listo: listo(id) })) });
function adminPost(accion, b) {
  if (!Object.hasOwn(ADMIN, accion)) return { error: 'Acción desconocida' };
  try { ADMIN[accion](b); } catch (e) { if (e.code) { console.error(e); return { error: 'No se pudo guardar en el servidor' }; } return { error: e.message }; }
  for (const k in decks) if (!k.startsWith('duelos')) delete decks[k]; // que lo nuevo entre ya en la próxima ronda
  if (S.phase === 'lobby') { armarEncuesta(); push(); }
  return adminView();
}
const login = (res, msg, to = '/tv') => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Piso 8</title><link rel="icon" href="/marca/icono.svg"><body style="background:linear-gradient(135deg,#07182b,#0d3550 60%,#0a5a63) fixed;color:#fff;font:22px 'Open Sans','Segoe UI',sans-serif;display:grid;place-items:center;min-height:95vh"><form method="post" action="${to}" style="display:grid;gap:14px;width:min(90vw,380px)"><img src="/marca/piso-8.svg" alt="Piso 8" style="width:260px"><h1 style="margin:0;font-size:30px">${to === '/tv' ? 'Pantalla de la tele' : 'Administrar'}</h1><label>Clave<input name="clave" type="password" autofocus style="font:inherit;width:100%;box-sizing:border-box;padding:10px;border-radius:10px;border:0"></label><button style="font:inherit;font-weight:700;padding:12px;border:0;border-radius:10px;background:#43edb4;color:#07182b">Entrar</button><p style="margin:0;color:#ff9b82">${msg}</p></form>`); };
const MARCA = ['piso-8', 'kenion', 'icono'].map(n => `/marca/${n}.svg`);
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), tele = LOCAL ? /^(::1|(::ffff:)?127\.)/.test(req.socket.remoteAddress || '') : (req.headers.cookie || '').split(/; */).includes('tele=' + COOKIE);
  res.setHeader('X-Robots-Tag', 'noindex'); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'GET') {
    if (MARCA.includes(u.pathname)) return file(res, path.join(__dirname, 'public', u.pathname), 'image/svg+xml');
    if (u.pathname === '/') return file(res, path.join(__dirname, 'public/celu.html'), 'text/html; charset=utf-8');
    if (u.pathname === '/tv' && !LOCAL && !tele) return login(res, '');
    if (u.pathname === '/tv') return file(res, path.join(__dirname, 'public/tv.html'), 'text/html; charset=utf-8');
    if (u.pathname.startsWith('/admin')) {
      if (!tele && LOCAL) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('El admin se abre desde la computadora donde corre el juego.'); }
      if (!tele) return u.pathname === '/admin' ? login(res, '', '/admin') : (res.writeHead(403), res.end());
      if (u.pathname === '/admin') return file(res, path.join(__dirname, 'public/admin.html'), 'text/html; charset=utf-8');
      const json = (o, h = {}) => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(o)); };
      if (u.pathname === '/admin/datos') return json(adminView());
      if (u.pathname === '/admin/copia') return json(db.copia(), { 'Content-Disposition': `attachment; filename="piso-8-copia-${new Date().toISOString().slice(0, 10)}.json"` });
      const x = u.pathname === '/admin/foto' && db.fotos().find(y => y.f === u.searchParams.get('f'));
      if (x) return file(res, x.full, mime(x.f));
    }
    if (u.pathname === '/foto' && photoFile && (LOCAL || tele)) return file(res, photoFile, mime(photoFile));
    if (u.pathname === '/cara') {
      const t = u.searchParams.get('t'), tk = u.searchParams.get('token');
      const p = (tele || (t === 'foto' && tk && players.some(q => q.token === tk))) && byId(u.searchParams.get('id'));
      if (p && CARAS.includes(t) && p.caras[t] && fs.existsSync(archivoCara(p, t))) return file(res, archivoCara(p, t), 'image/jpeg', 'private, max-age=604800'); // la dirección cambia si se graba de nuevo
    }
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
  if (req.headers['sec-fetch-site'] === 'cross-site') { res.writeHead(403); return res.end(); }
  const admin = u.pathname.startsWith('/admin/');
  if (admin && !tele) { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Volvé a entrar con la clave' })); }
  const max = u.pathname === '/cara' ? 900e3 : !admin ? 5000 : u.pathname === '/admin/restaurar' ? 150e6 : 12e6, chunks = []; let size = 0;
  req.on('data', d => { size += d.length; if (size > max) return req.destroy(); chunks.push(d); });
  req.on('end', () => {
    let out; const body = Buffer.concat(chunks).toString('utf8');
    if (u.pathname === '/tv' || u.pathname === '/admin') {
      if (LOCAL || tooMany()) return login(res, 'Esperá un minuto y probá de nuevo.', u.pathname);
      if (!crypto.timingSafeEqual(hash(limpiar(new URLSearchParams(body).get('clave'))), hash(CLAVE))) { fails.push(Date.now()); return login(res, 'Esa clave no es.', u.pathname); }
      const https = String(req.headers['x-forwarded-proto'] || '').startsWith('https') || req.socket.encrypted;
      res.writeHead(303, { Location: u.pathname, 'Set-Cookie': `tele=${COOKIE}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${https ? '; Secure' : ''}` }); return res.end();
    }
    try {
      const b = JSON.parse(body), p = b.token && players.find(q => q.token === b.token);
      if (admin) out = adminPost(u.pathname.slice(7), b);
      else if (u.pathname === '/join') out = join(b);
      else if (u.pathname === '/host') out = tele ? hostAct(b) : { error: 'El juego se maneja desde la tele' };
      else if (!p) out = { error: 'Volvé a entrar', kicked: true };
      else if (u.pathname === '/answer') out = answer(p, b);
      else if (u.pathname === '/card') { const e = playCard(p, b.card, b.target); if (e) out = { error: e }; }
      else if (u.pathname === '/cara') { const e = guardarCara(p, b); if (e) out = { error: e }; }
      else if (u.pathname === '/encuesta') { // vacío = pasó
        if (S.phase !== 'lobby') out = { error: 'El juego ya arrancó' };
        else if (!encuesta.includes(b.q)) out = { error: 'Esa pregunta cambió. Probá de nuevo.' };
        else { p.enc[b.q] = clean(b.v, 30); push(); }
      }
    } catch (e) { console.error(e); out = { error: 'Algo falló, probá de nuevo' }; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out || { ok: 1 }));
  });
});
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `\n  El juego ya está abierto en otra ventana (puerto ${PORT}).\n` : e); process.exit(1); });
restore();
setInterval(() => { if (Date.now() - ultimo > HORAS6 && players.some(p => Object.keys(p.caras).length)) { borrarCaras(); push(); } }, 600e3).unref();
server.listen(...(typeof PORT === 'number' ? [PORT, '0.0.0.0'] : [PORT]), () => {
  if (!LOCAL) return console.log(`Piso 8, modo online, puerto ${PORT}. Tele: tu dominio + /tv`);
  if (process.env.ABRIR) require('child_process').exec(`start "" http://localhost:${PORT}/tv`);
  console.log(`\n  PISO 8 está listo.\n\n  Tele:   http://localhost:${PORT}/tv\n  Celus:  ${ips().map(a => `http://${a}:${PORT}`).join('   o   ')}\n\n  No cierres esta ventana mientras juegan.\n`);
});
