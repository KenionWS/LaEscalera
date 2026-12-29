// Contenido editable desde /admin. Se guarda en un archivo: no hace falta base de datos.
const fs = require('fs'), path = require('path');

// tipo: texto = 'frase' | opciones = ['pregunta', 'correcta', 'otra'...] | numero = ['pregunta', número]
//       refran = ['comienzo', 'lo que falta', 'otra válida'...] | par = ['emoji', 'nombre'] | letras = 'ABC'
const LISTAS = {
  encuesta: { juego: 'encuesta', titulo: 'Preguntas de la encuesta', tipo: 'texto', min: 5, ayuda: 'Al entrar, todos contestan 5 de estas. Después hay que adivinar qué dijo más la familia. Mejor si se contestan con una o dos palabras.' },
  telepatia: { juego: 'telepatia', titulo: 'Consignas', tipo: 'texto', ayuda: 'Cada uno escribe su respuesta. Mejor si hay algunas respuestas muy obvias.' },
  oveja: { juego: 'oveja', titulo: 'Consignas', tipo: 'texto', ayuda: 'Mejor si hay pocas respuestas posibles, así se repiten.' },
  probable: { juego: 'probable', titulo: 'Situaciones', tipo: 'texto', antes: '¿Quién es más probable que', ayuda: 'Escribí cómo sigue la frase, sin el signo de pregunta.' },
  quien: { juego: 'quien', titulo: 'Consignas', tipo: 'texto', ayuda: 'Cada uno contesta y después hay que adivinar de quién es.' },
  preguntasFamilia: { juego: 'pregunta', titulo: 'De la familia', tipo: 'opciones', ayuda: 'Salen antes que las generales.' },
  preguntas: { juego: 'pregunta', titulo: 'Generales', tipo: 'opciones', min: 1 },
  numerosFamilia: { juego: 'numero', titulo: 'De la familia', tipo: 'numero', ayuda: 'Salen antes que las generales. Para una hora, preguntá por los minutos: 14:02 no funciona bien como número.' },
  numeros: { juego: 'numero', titulo: 'Generales', tipo: 'numero', min: 1, ayuda: 'También se usan en la final.' },
  refranes: { juego: 'refranes', titulo: 'Refranes', tipo: 'refran' },
  emojisPeliculas: { juego: 'emojis', titulo: 'Películas', tipo: 'par', ayuda: 'Hacen falta 4 o más.' },
  emojisCanciones: { juego: 'emojis', titulo: 'Canciones', tipo: 'par', ayuda: 'Hacen falta 4 o más.' },
  tuttiCategorias: { juego: 'tutti', titulo: 'Categorías', tipo: 'texto' },
  tuttiLetras: { juego: 'tutti', titulo: 'Letras que pueden salir', tipo: 'letras' },
  dibujos: { juego: 'foto', titulo: 'Dibujos', tipo: 'par', ayuda: 'Se usan solo si hay menos de 4 fotos.' },
  mesa: { juego: 'memoria', titulo: 'Cosas de la mesa', tipo: 'par', ayuda: 'Hacen falta 15 o más.' },
};
const txt = (s, n, que) => {
  if (typeof s !== 'string') throw new Error(`Falta ${que}`);
  const t = s.replace(/\s+/g, ' ').trim();
  if (!t) throw new Error(`Falta ${que}`);
  if (t.length > n) throw new Error(`Muy largo: ${que} puede tener hasta ${n} letras`);
  return t;
};
const distintas = a => { if (new Set(a.map(x => x.toLowerCase())).size < a.length) throw new Error('Hay respuestas repetidas'); return a; };
const TIPOS = {
  texto: x => txt(x, 160, 'el texto'),
  opciones: x => { if (!Array.isArray(x) || x.length < 3 || x.length > 5) throw new Error('Hacen falta la respuesta correcta y entre 1 y 3 incorrectas'); return [txt(x[0], 200, 'la pregunta'), ...distintas(x.slice(1).map(o => txt(o, 70, 'una respuesta')))]; },
  numero: x => { if (!Array.isArray(x) || typeof x[1] !== 'number' || !Number.isFinite(x[1])) throw new Error('La respuesta tiene que ser un número'); return [txt(x[0], 200, 'la pregunta'), x[1]]; },
  refran: x => { if (!Array.isArray(x) || x.length < 2 || x.length > 8) throw new Error('Falta la respuesta'); return [txt(x[0], 160, 'el comienzo'), ...x.slice(1).map(o => txt(o, 40, 'la respuesta'))]; },
  par: x => { if (!Array.isArray(x) || x.length !== 2) throw new Error('Falta un dato'); return [txt(x[0], 40, 'el emoji'), txt(x[1], 70, 'el nombre')]; },
};
function validar(clave, v, juegos) {
  if (clave === 'orden' || clave === 'apagados') {
    if (!Array.isArray(v) || v.length > 100 || v.some(t => !juegos.includes(t))) throw new Error('Hay un juego que no existe');
    if (clave === 'apagados' && new Set(v).size >= juegos.length) throw new Error('Tiene que quedar al menos un juego prendido');
    return clave === 'apagados' ? [...new Set(v)] : [...v];
  }
  if (clave === 'clips') return v === true;
  const L = Object.hasOwn(LISTAS, clave) && LISTAS[clave];
  if (!L) throw new Error('Esa lista no existe');
  if (L.tipo === 'letras') {
    const s = [...new Set(String(v).toUpperCase().replace(/[^A-ZÑ]/g, ''))].join('');
    if (!s) throw new Error('Tiene que quedar al menos una letra');
    return s;
  }
  if (!Array.isArray(v) || v.length > 1000) throw new Error('La lista no es válida');
  if (v.length < (L.min || 0)) throw new Error(L.min > 1 ? `Tienen que quedar al menos ${L.min}` : 'Tiene que quedar al menos una');
  return v.map(TIPOS[L.tipo]);
}

module.exports = function abrir(base, dir, fotosRepo) {
  const FILE = path.join(dir, 'contenido.json'), FOTOS = path.join(dir, 'fotos');
  fs.mkdirSync(FOTOS, { recursive: true });
  const escribir = (f, data) => { fs.writeFileSync(f + '.tmp', data); fs.renameSync(f + '.tmp', f); };
  const D = { C: { apagados: [], orden: [], clips: true, ...base }, LISTAS, rev: 1, propio: false };
  if (fs.existsSync(FILE)) {
    try { Object.assign(D.C, JSON.parse(fs.readFileSync(FILE, 'utf8'))); D.propio = true; } catch (e) {
      const roto = path.join(dir, `contenido-roto-${Date.now()}.json`); fs.copyFileSync(FILE, roto);
      console.error(`No se pudo leer ${FILE}. Uso el contenido inicial y guardé una copia en ${roto}`);
    }
  }
  const claves = [...Object.keys(LISTAS), 'orden', 'apagados', 'clips'];
  const guardar = () => { escribir(FILE, JSON.stringify(Object.fromEntries(claves.map(k => [k, D.C[k]])), null, 1)); D.propio = true; D.rev++; };
  D.guardar = (clave, v, juegos) => { const ok = validar(clave, v, juegos), antes = D.C[clave]; D.C[clave] = ok; try { guardar(); } catch (e) { D.C[clave] = antes; throw e; } };

  D.fotos = () => [FOTOS, fotosRepo].flatMap(d => { try { return fs.readdirSync(d).filter(f => /\.(jpe?g|png|webp)$/i.test(f)).map(f => ({ f, name: path.parse(f).name, full: path.join(d, f) })); } catch { return []; } })
    .filter((x, i, a) => a.findIndex(y => y.f === x.f) === i);
  const nombreFoto = s => {
    const n = txt(s, 60, 'el nombre').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/^\.+|\.+$/g, '').trim();
    if (!n || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) throw new Error('Ese nombre no se puede usar');
    return n;
  };
  const repetida = (n, menos) => { if (D.fotos().some(x => x.f !== menos && x.name.toLowerCase() === n.toLowerCase())) throw new Error('Ya hay una foto con ese nombre'); };
  const jpg = b64 => { const b = Buffer.from(String(b64 || ''), 'base64'); if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) throw new Error('No es una foto válida'); return b; };
  const buscar = f => { const x = D.fotos().find(y => y.f === f); if (!x) throw new Error('Esa foto ya no está'); return x; };
  D.fotoNueva = (nombre, b64) => { const n = nombreFoto(nombre), b = jpg(b64); repetida(n); escribir(path.join(FOTOS, n + '.jpg'), b); };
  D.fotoRenombrar = (f, nombre) => { const x = buscar(f), n = nombreFoto(nombre); repetida(n, f); fs.renameSync(x.full, path.join(path.dirname(x.full), n + path.extname(x.f))); };
  D.fotoBorrar = f => fs.unlinkSync(buscar(f).full);

  D.copia = () => ({ escalera: 1, contenido: Object.fromEntries(claves.map(k => [k, D.C[k]])), fotos: D.fotos().map(x => ({ archivo: x.f, data: fs.readFileSync(x.full).toString('base64') })) });
  D.restaurar = (c, juegos) => { // valida todo antes de tocar nada; las fotos que ya están no se borran
    if (!c || c.escalera !== 1 || typeof c.contenido !== 'object' || !Array.isArray(c.fotos)) throw new Error('Ese archivo no es una copia de La Escalera');
    const nuevo = {}, fotos = [];
    for (const k of claves) if (c.contenido[k] !== undefined) try { nuevo[k] = validar(k, c.contenido[k], juegos); } catch (e) { throw new Error(`En "${k}": ${e.message}`); }
    for (const x of c.fotos) {
      const b = Buffer.from(String(x.data || ''), 'base64'), ext = path.extname(String(x.archivo)).toLowerCase(), n = nombreFoto(path.parse(String(x.archivo)).name);
      const ok = ext === '.png' ? b[0] === 0x89 && b[1] === 0x50 : ext === '.webp' ? b.toString('latin1', 8, 12) === 'WEBP' : /^\.jpe?g$/.test(ext) && b[0] === 0xff && b[1] === 0xd8;
      if (!ok) throw new Error(`La foto "${n}" está dañada`);
      fotos.push([n + ext, b]);
    }
    if (fs.existsSync(FILE)) fs.copyFileSync(FILE, path.join(dir, 'contenido-anterior.json'));
    Object.assign(D.C, nuevo); guardar();
    for (const [f, b] of fotos) escribir(path.join(FOTOS, f), b);
  };
  return D;
};
