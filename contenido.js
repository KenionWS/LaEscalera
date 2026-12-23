// ============================================================
//  ACÁ SE EDITAN LAS PREGUNTAS Y CONSIGNAS
//  Cuidado con las comillas y las comas. Después de cambiar algo,
//  cerrá el juego y volvelo a abrir.
// ============================================================
module.exports = {

  // ORDEN DE LOS JUEGOS. Vacío = al azar (el primero siempre es Telepatía).
  // Si ponés una lista, se juega en ese orden y, cuando se termina, sigue al azar.
  // Se pueden repetir. Los nombres posibles son:
  //   'telepatia', 'oveja', 'probable', 'mentiroso', 'ojo', 'reloj', 'memoria', 'foto', 'pregunta', 'numero'
  // Ejemplo: orden: ['telepatia', 'pregunta', 'ojo', 'mentiroso', 'pregunta', 'foto'],
  orden: [],

  // PREGUNTAS DE LA FAMILIA. Salen antes que las generales.
  // La respuesta CORRECTA va siempre primera (el juego las mezcla).
  // Sacale las // a los ejemplos y cambialos por los de ustedes.
  preguntasFamilia: [
    // ['¿A dónde fueron de luna de miel los abuelos?', 'Bariloche', 'Mar del Plata', 'Córdoba', 'Iguazú'],
    // ['¿Quién quemó el asado de Pascua?', 'Juan', 'Marta', 'Pedro', 'Nadie lo admite'],
  ],

  // NÚMEROS DE LA FAMILIA: ['pregunta', número]
  numerosFamilia: [
    // ['¿En qué año se casaron los abuelos?', 1958],
  ],

  // Preguntas generales. La correcta va primera.
  preguntas: [
    ['¿En qué año ganó Argentina su primer Mundial de fútbol?', '1978', '1986', '1974', '1982'],
    ['¿Quién escribió "El Aleph"?', 'Jorge Luis Borges', 'Julio Cortázar', 'Ernesto Sabato', 'Adolfo Bioy Casares'],
    ['¿En qué provincia queda Cafayate?', 'Salta', 'Jujuy', 'Tucumán', 'Catamarca'],
    ['¿Quién compuso "Adiós Nonino"?', 'Astor Piazzolla', 'Aníbal Troilo', 'Osvaldo Pugliese', "Juan D'Arienzo"],
    ['¿Cómo se llama el hermanito de Mafalda?', 'Guille', 'Felipe', 'Manolito', 'Miguelito'],
    ['¿Cuál fue la primera película argentina en ganar el Oscar?', 'La historia oficial', 'El secreto de sus ojos', 'Camila', 'La tregua'],
    ['¿Quién fue el conductor más recordado de "Feliz domingo"?', 'Silvio Soldán', 'Cacho Fontana', 'Berugo Carámbula', 'Juan Alberto Badía'],
    ['¿De qué país viene el vitel toné?', 'Italia', 'Francia', 'España', 'Alemania'],
    ['¿En qué ciudad nació el panettone, el abuelo del pan dulce?', 'Milán', 'Roma', 'Nápoles', 'Venecia'],
    ['¿Cuántas uvas se comen en España a la medianoche del 31?', '12', '7', '10', '24'],
    ['¿Cuál de estos países recibe primero el Año Nuevo?', 'Kiribati', 'Nueva Zelanda', 'Japón', 'Australia'],
    ['¿Qué gas forma las burbujas del champán?', 'Dióxido de carbono', 'Oxígeno', 'Nitrógeno', 'Helio'],
    ['¿Quién cantaba "La felicidad, ja, ja, ja, ja"?', 'Palito Ortega', 'Sandro', 'Leo Dan', 'Leonardo Favio'],
    ['¿Quién cantaba "Fuiste mía un verano"?', 'Leonardo Favio', 'Palito Ortega', 'Sandro', 'Cacho Castaña'],
    ['¿Qué banda grabó "Muchacha (ojos de papel)"?', 'Almendra', 'Sui Generis', 'Manal', 'Vox Dei'],
    ['¿Quién pintó el "Guernica"?', 'Pablo Picasso', 'Salvador Dalí', 'Joan Miró', 'Francisco de Goya'],
    ['¿En qué año llegó el hombre a la Luna?', '1969', '1965', '1972', '1959'],
    ['¿Cuál es la capital de Australia?', 'Canberra', 'Sídney', 'Melbourne', 'Perth'],
    ['¿Cuál es la capital de Santa Cruz?', 'Río Gallegos', 'El Calafate', 'Ushuaia', 'Rawson'],
    ['¿Qué río pasa por Rosario?', 'Paraná', 'Uruguay', 'Salado', 'Río de la Plata'],
    ['¿Cuál es el planeta más grande del sistema solar?', 'Júpiter', 'Saturno', 'Neptuno', 'La Tierra'],
    ['¿Cuántos corazones tiene un pulpo?', '3', '1', '2', '8'],
    ['¿Cuál es el hueso más largo del cuerpo?', 'El fémur', 'La tibia', 'El húmero', 'El peroné'],
    ['¿De qué elemento químico es el símbolo "Au"?', 'Oro', 'Plata', 'Aluminio', 'Cobre'],
  ],

  // Gana quien queda más cerca. También se usan en la final.
  numeros: [
    ['¿Cuántos metros mide el Obelisco de Buenos Aires?', 67.5],
    ['¿En qué año se inauguró la línea A del subte?', 1913],
    ['¿Cuántos metros mide el Aconcagua?', 6961],
    ['¿Cuántas teclas tiene un piano clásico?', 88],
    ['¿Cuántos huesos tiene una persona adulta?', 206],
    ['¿Cuántos meses dura el embarazo de una elefanta?', 22],
    ['¿En qué año se hundió el Titanic?', 1912],
    ['¿Cuántos escalones hay hasta la cima de la Torre Eiffel?', 1665],
    ['¿Cuántos metros mide la Torre Eiffel, con antenas?', 330],
    ['¿En qué año nació Diego Maradona?', 1960],
    ['¿En qué año fue la primera transmisión de la TV argentina?', 1951],
    ['¿Cuántos goles hizo Messi en el Mundial de Qatar 2022?', 7],
    ['¿En qué año fundó Juan de Garay Buenos Aires?', 1580],
    ['¿Cuántas cartas tiene un mazo español completo, con comodines?', 50],
    ['¿En qué año se estrenó "Lo que el viento se llevó"?', 1939],
    ['¿En qué año se inauguró el actual Teatro Colón?', 1908],
    ['¿Cuántos kilómetros tiene, más o menos, la Ruta Nacional 3?', 3079],
    ['¿Cuántos minutos tarda en llegarnos la luz del Sol?', 8],
  ],

  // Telepatía: cada uno ESCRIBE. Suben los que escribieron lo mismo que la mayoría.
  telepatia: [
    'Algo que no puede faltar en la mesa de fin de año',
    'Un gusto de helado',
    'Una factura',
    'Un corte de asado',
    'Un lugar para ir de vacaciones',
    'Lo primero que salvarías de un incendio',
    'Un deseo para el año que viene, en una palabra',
    'Un cantante argentino',
    'Un jugador de fútbol argentino',
    'Algo que siempre se pierde en casa',
    'Un animal de la selva',
    'Una bebida para brindar',
    'Algo que se dice siempre en esta familia',
  ],

  // Oveja negra: cada uno ESCRIBE. Suben los que escribieron algo que no puso nadie más.
  // Conviene que haya pocas respuestas posibles, así se pisan.
  oveja: [
    'Un planeta del sistema solar',
    'Un signo del zodíaco',
    'Un mes del año',
    'Un país de Sudamérica',
    'Una provincia argentina',
    'Un instrumento musical',
    'Una fruta',
    'Un color',
    'Un baile',
    'Un número del 1 al 15',
    'Un equipo de fútbol argentino',
    'Algo que se hace con papas',
    'Una parte de la cara',
  ],

  // Se completa solo con: ¿Quién es más probable que...?
  probable: [
    'se quede dormido antes del brindis',
    'llegue tarde a su propio cumpleaños',
    'se gane la lotería y pierda el boleto',
    'sobreviva solo en una isla desierta',
    'repita el plato tres veces',
    'se ponga a llorar con una publicidad',
    'cuente la misma anécdota otra vez',
    'termine bailando arriba de una silla',
    'se pierda usando el GPS',
    'adopte diez perros',
    'se haga famoso de golpe',
    'mande un mensaje al grupo equivocado',
    'diga "me voy" y se quede dos horas más',
    'gane un reality de cocina',
    'haga trampa en este juego',
  ],

  // Si no hay fotos en la carpeta "fotos", se usan estos dibujos.
  dibujos: [
    ['🦒', 'Jirafa'], ['🍍', 'Ananá'], ['🚜', 'Tractor'], ['🎻', 'Violín'], ['🦞', 'Langosta'], ['🧉', 'Mate'],
    ['🎡', 'Vuelta al mundo'], ['🦩', 'Flamenco'], ['🥑', 'Palta'], ['🪗', 'Acordeón'], ['🐙', 'Pulpo'], ['🧦', 'Medias'],
  ],

  // Objetos de la mesa para el juego de memoria.
  mesa: [
    ['🍾', 'Champán'], ['🥂', 'Copas'], ['🍇', 'Uvas'], ['🕯️', 'Vela'], ['🎁', 'Regalo'], ['🍞', 'Pan'], ['🧀', 'Queso'], ['🍰', 'Torta'],
    ['🍒', 'Cerezas'], ['🥗', 'Ensalada'], ['🍗', 'Pollo'], ['🔔', 'Campana'], ['🍫', 'Chocolate'], ['🥜', 'Maní'], ['🍉', 'Sandía'], ['🎆', 'Fuegos artificiales'],
    ['🧂', 'Sal'], ['🍋', 'Limón'], ['📸', 'Cámara'], ['👓', 'Anteojos'],
  ],
};
