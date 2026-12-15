// Add-on 50: translations, starting with Spanish. English is the source; a key
// missing in another language falls back to English, so a half-done language
// never shows a blank. Villager lines in demo mode stay English (they're written
// in English); in live mode the models are asked to answer in the player's language.

export const LANGS = { en: 'English', es: 'Español' };

const ES = {
  // start screen
  'start.title': 'Hamlet', 'start.lead': 'Veinte aldeanos. Cada uno pensando, cada pocos segundos. La charla trivial va a modelos rápidos y baratos; los giros de la trama, a otros más fuertes. El panel muestra quién usó qué modelo, cuánto tardó y cuánto costó.',
  'start.hint': 'Muévete con las flechas o WASD, o toca donde quieras ir. Pulsa E o toca a un aldeano para hablar. Tres días de juego, unos 18 minutos. La aldea vota en la asamblea del día 3.',
  'start.errand': 'Elige tu encargo', 'start.enter': 'Entrar en la aldea', 'start.continue': 'Continuar',
  'start.how': 'Cómo se juega', 'start.settings': 'Ajustes', 'start.daily': 'Aldea del día', 'start.coop': 'Dos jugadores en un teclado',
  'start.seed': 'Semilla', 'start.effort': 'Esfuerzo', 'start.models': 'Modelos',
  // hud
  'hud.pause': 'Pausa', 'hud.resume': 'Seguir', 'hud.zoomIn': 'Acercar', 'hud.whole': 'Todo el mapa', 'hud.feedback': 'Opinión', 'hud.install': 'Instalar',
  'hud.talkTo': 'Hablar con {name} (E)',
  'hud.clock': 'Día {day} · {time}', 'hud.vote': 'Voto ahora', 'hud.coins': 'Monedas', 'hud.harmony': 'Armonía', 'hud.reputation': 'Reputación', 'hud.tension': 'Tensión',
  'hud.voteTip': 'Cómo saldría la votación si fuera ahora', 'hud.harmonyTip': 'Cómo se llevan los aldeanos entre sí', 'hud.reputationTip': 'Lo que piensan de ti. Por debajo de -40 te echan.', 'hud.tensionTip': 'Rencores y acusaciones en el aire', 'hud.coinsTip': 'Tu bolsa',
  'hud.live': 'En vivo', 'hud.demo': 'Demo', 'hud.simCap': 'Simulado (tope)', 'hud.fast': '{pct}% rápido', 'hud.panel': 'Panel', 'hud.more': 'Más medidas',
  'tabs.nexus': 'Nexus', 'tabs.village': 'Aldea',
  'talk.grpQuest': 'Encargo', 'talk.grpTalk': 'Hablar', 'talk.grpSway': 'Convencer', 'talk.grpTrade': 'Dar y comprar',
  'start.moreOpts': 'Más opciones', 'end.report': 'Informe de Nexus', 'village.webTitle': 'Quién quiere a quién', 'village.webHint': 'Toca a un aldeano para elegirlo.',
  'set.feedback': 'Enviar opinión',
  // tabs
  'tab.models': 'Modelos', 'tab.router': 'Enrutador', 'tab.chronicle': 'Crónica', 'tab.talklog': 'Charla', 'tab.inspect': 'Aldeano',
  'tab.village': 'Aldea', 'tab.journal': 'Diario', 'tab.settings': 'Ajustes',
  // talk
  'act.chat': 'Charlar', 'act.ask_news': 'Pedir noticias', 'act.spread': 'Contarles…', 'act.plead': 'Pedir su apoyo',
  'act.gift': 'Dar 3 monedas', 'act.buy': 'Comprar {good}', 'act.say': 'Decir…', 'act.give': 'Dar {good}', 'act.deliver': 'Dar el mensaje de {name}',
  'talk.say': 'Decir', 'talk.speak': 'Hablar', 'talk.listening': 'Escuchando…', 'talk.placeholder': 'Di algo a {name}…',
  // toasts
  'toast.day': 'Empieza el día {day}.', 'toast.meeting': 'Ha empezado la asamblea. Mira cómo llegan los votos.',
  'toast.saved': 'Guardado. Puedes seguir desde aquí más tarde.', 'toast.learned': 'Has sabido: «{claim}»',
  // settings
  'set.speed': 'Velocidad del juego', 'set.textSize': 'Tamaño del texto', 'set.music': 'Música', 'set.sfx': 'Efectos de sonido',
  'set.voices': 'Voces de los aldeanos', 'set.art': 'Aspecto', 'set.colors': 'Colores', 'set.motion': 'Movimiento', 'set.markers': 'Marcas',
  'set.announce': 'Lector de pantalla', 'set.lang': 'Idioma', 'set.reset': 'Restablecer estos ajustes', 'set.keys': 'Teclas', 'set.tutorial': 'Enséñame a jugar',
  'set.langNote': 'En modo demo los aldeanos siguen hablando en inglés. En modo en vivo, los modelos responden en español.',
  'set.playing': 'Juego', 'set.seeing': 'Ver y oír', 'set.models': 'Modelos',
  // tutorial
  'tut.move': 'Camina con las flechas o WASD, o toca el mapa donde quieras ir.',
  'tut.talk': 'Acércate a un aldeano y pulsa E, o tócalo, para hablar.',
  'tut.news': 'Pide noticias. Lo que te cuentan va a tu Diario como pistas.',
  'tut.models': 'Cada respuesta vino de un modelo. Abre la pestaña Modelos: los círculos son el carril rápido y los rombos el fuerte.',
  'tut.timeline': 'La franja bajo el mapa es la línea del enrutador. Toca un punto para ver qué habría dicho el otro carril.',
  'tut.errand': 'Tu encargo está arriba. Gana la votación del día 3: pide apoyo, haz regalos y cuenta noticias. Abre el Diario para ver tus pistas.',
  'tut.finished': 'Eso es lo básico. La aldea sigue pensando la mires o no. Suerte.',
  'tut.step': 'Paso {n} de {total}', 'tut.skip': 'Saltar tutorial', 'tut.next': 'Siguiente', 'tut.close': 'Cerrar', 'tut.done': 'Hecho',
  // daily, end
  'daily.title': 'Aldea del día {date}', 'daily.name': 'Tu nombre para la tabla', 'daily.post': 'Publicar puntuación', 'daily.score': 'Puntuación: {score}',
  'daily.board': 'Mejores de hoy', 'daily.none': 'Aún no hay puntuaciones hoy.',
  'daily.how': 'Ganar vale 1000; luego suman posición, reputación y favores, y restan las mentiras descubiertas.',
  'daily.server': 'Tu nombre y tu puntuación van a la tabla de hoy de este servidor. Puedes usar un apodo.',
  'daily.local': 'No hay servidor de Hamlet aquí, así que la tabla se guarda solo en este navegador.',
  'daily.badName': 'Elige un nombre de 2 a 16 letras.', 'daily.refused': 'La tabla no aceptó esa puntuación.',
  'daily.kept': 'Tu puntuación anterior de hoy era mejor, así que la tabla guarda esa.', 'daily.rank': 'Hoy eres el número {rank}.',
  'daily.posted': 'Puntuación publicada.', 'daily.savedLocal': 'Guardada en la tabla de este navegador.', 'daily.loading': 'Cargando…',
  'talk.friend': '{role} · habla tu amigo',
  'ov.live': 'Nexus en vivo', 'ov.demo': 'Demo', 'ov.watching': 'Mirando a {name}, {why}', 'ov.watchingPlace': 'Mirando {why}',
  'ov.why.meeting': 'la asamblea', 'ov.why.strong': 'un pensamiento del carril fuerte', 'ov.why.talking': 'hablando', 'ov.why.about': 'de paseo',
  'end.again': 'Jugar otra vez', 'end.win': '{errand}: lo lograste', 'end.lose': '{errand}: esta vez no',
  'hud.map': 'Mapa',
  'map.title': 'Mapa del pueblo', 'map.aria': 'Mapa de Hamlet. Toca un lugar, un marcador o un aldeano para ir allí.', 'map.close': 'Volver al pueblo', 'map.clear': 'Quitar la marca',
  'map.hint': 'Toca un lugar, un marcador o un aldeano para ir allí. Las flechas eligen un lugar, Enter camina, M o Esc cierra.', 'map.hintWatch': 'Estás mirando, así que el mapa solo muestra dónde está cada cosa.',
  'map.places': 'Todos los lugares', 'map.opened': 'Mapa del pueblo abierto.', 'map.walking': 'Caminando a {place}.', 'map.marked': 'Marcado {place}; desde aquí no hay paso.',
  'map.arrived': 'Estás en {place}.', 'map.away': '{place} · {n} pasos',
  'map.pin.you': 'Tú', 'map.pin.friend': 'Tu amigo', 'map.pin.track': 'Marca', 'map.pin.errand': 'Encargo', 'map.pin.favour': 'Favor', 'map.pin.meeting': 'Reunión',
  'district.market': 'Plaza del Mercado', 'district.chapel': 'Colina de la Capilla', 'district.craft': 'Calle de los Oficios', 'district.tavern': 'Calle de la Taberna', 'district.cottage': 'Calle de las Casitas', 'district.riverside': 'La Ribera', 'district.millfields': 'Campos del Molino',
  'board.title': 'Tablón de anuncios', 'board.meeting': 'Reunión del pueblo en la plaza, día 3 a las 19:00', 'board.tonight': 'La reunión es esta noche a las 19:00. Cada voz cuenta.',
  'board.now': 'La reunión es ahora. Ven a la plaza.', 'board.result': 'El pueblo eligió {choice} ({n} votos).', 'board.done': 'La reunión ha terminado.',
  'board.market': 'Los puestos del mercado abren en la plaza desde el mediodía', 'board.theft': 'Han vaciado la caja de la colecta de la capilla. ¿Has visto algo? Dilo en la reunión.',
  'board.rain': 'Lluvia hoy: el mercado sigue bajo los toldos', 'board.festival': 'Fiesta del mercado hoy: música y puestos todo el día',
  'village.openMap': 'Abrir el mapa del pueblo',
  'endmap.title': 'Cómo votó el pueblo', 'endmap.note': 'Cada aldeano aparece en su lugar de trabajo.', 'endmap.none': 'Sin voto', 'endmap.aria': 'Mapa de cómo votó el pueblo: {list}.',
};

const EN = {
  'start.title': 'Hamlet', 'start.lead': 'Twenty villagers. Every one of them thinking, every few seconds. Small talk runs on fast cheap models; plot turns go to stronger ones. The panel shows who used which model, how long it took and what it cost.',
  'start.hint': 'Move with arrow keys or WASD, or tap where to walk. Press E or tap a villager to talk. Three in-game days, about 18 minutes. The village votes at the Day 3 meeting.',
  'start.errand': 'Pick your errand', 'start.enter': 'Enter the village', 'start.continue': 'Continue',
  'start.how': 'How to play', 'start.settings': 'Settings', 'start.daily': 'Today’s village', 'start.coop': 'Two players on one keyboard',
  'start.seed': 'Seed', 'start.effort': 'Effort', 'start.models': 'Models',
  'hud.pause': 'Pause', 'hud.resume': 'Resume', 'hud.zoomIn': 'Zoom in', 'hud.whole': 'Whole map', 'hud.feedback': 'Feedback', 'hud.install': 'Install',
  'hud.talkTo': 'Talk to {name} (E)',
  'hud.clock': 'Day {day} · {time}', 'hud.vote': 'Vote now', 'hud.coins': 'Coins', 'hud.harmony': 'Harmony', 'hud.reputation': 'Reputation', 'hud.tension': 'Tension',
  'hud.voteTip': 'How the vote would go if held now', 'hud.harmonyTip': 'How villagers feel about each other', 'hud.reputationTip': 'How villagers feel about you. Below -40 they send you away.', 'hud.tensionTip': 'Grudges and accusations in the air', 'hud.coinsTip': 'Your purse',
  'hud.live': 'Live', 'hud.demo': 'Demo', 'hud.simCap': 'Simulated (cap)', 'hud.fast': '{pct}% fast', 'hud.panel': 'Panel', 'hud.more': 'More measures',
  'tabs.nexus': 'Nexus', 'tabs.village': 'Village',
  'talk.grpQuest': 'Errand', 'talk.grpTalk': 'Talk', 'talk.grpSway': 'Sway', 'talk.grpTrade': 'Give and buy',
  'start.moreOpts': 'More options', 'end.report': 'Nexus report', 'village.webTitle': 'Who likes whom', 'village.webHint': 'Tap a villager to pick them.',
  'set.feedback': 'Send feedback',
  'tab.models': 'Models', 'tab.router': 'Router', 'tab.chronicle': 'Chronicle', 'tab.talklog': 'Talk', 'tab.inspect': 'Villager',
  'tab.village': 'Village', 'tab.journal': 'Journal', 'tab.settings': 'Settings',
  'act.chat': 'Chat', 'act.ask_news': 'Ask for news', 'act.spread': 'Tell them…', 'act.plead': 'Ask for support',
  'act.gift': 'Give 3 coins', 'act.buy': 'Buy {good}', 'act.say': 'Say…', 'act.give': 'Give {good}', 'act.deliver': 'Pass on {name}’s message',
  'talk.say': 'Say', 'talk.speak': 'Speak', 'talk.listening': 'Listening…', 'talk.placeholder': 'Say something to {name}…',
  'toast.day': 'Day {day} begins.', 'toast.meeting': 'The meeting has begun. Watch the votes come in.',
  'toast.saved': 'Saved. You can carry on from here later.', 'toast.learned': 'You learned: “{claim}”',
  'set.speed': 'Game speed', 'set.textSize': 'Text size', 'set.music': 'Music', 'set.sfx': 'Sound effects',
  'set.voices': 'Villager voices', 'set.art': 'Look', 'set.colors': 'Colours', 'set.motion': 'Motion', 'set.markers': 'Markers',
  'set.announce': 'Screen reader', 'set.lang': 'Language', 'set.reset': 'Reset these settings', 'set.keys': 'Keyboard keys', 'set.tutorial': 'Show me how to play',
  'set.langNote': 'In demo mode villagers still speak English. In live mode the models answer in Spanish.',
  'set.playing': 'Playing', 'set.seeing': 'Seeing and hearing', 'set.models': 'Models',
  'tut.step': 'Step {n} of {total}', 'tut.skip': 'Skip tutorial', 'tut.next': 'Next', 'tut.close': 'Close', 'tut.done': 'Done',
  'daily.title': 'Today’s village, {date}', 'daily.name': 'Your name for the board', 'daily.post': 'Post score', 'daily.score': 'Score: {score}',
  'daily.board': 'Today’s best', 'daily.none': 'No scores yet today.',
  'daily.how': 'Winning is worth 1000; then standing, reputation and favours, less any lies caught.',
  'daily.server': 'Your name and score go on this server’s board for today. Pick a name, not your real one if you’d rather not.',
  'daily.local': 'No Hamlet server here, so the board is kept in this browser only.',
  'daily.badName': 'Pick a name of 2 to 16 letters.', 'daily.refused': 'The board didn’t take that score.',
  'daily.kept': 'Your earlier score today was higher, so the board keeps that one.', 'daily.rank': 'You’re number {rank} today.',
  'daily.posted': 'Score posted.', 'daily.savedLocal': 'Saved on this browser’s board.', 'daily.loading': 'Loading…',
  'talk.friend': '{role} · your friend is talking',
  'ov.live': 'Live Nexus', 'ov.demo': 'Demo', 'ov.watching': 'Watching {name}, {why}', 'ov.watchingPlace': 'Watching {why}',
  'ov.why.meeting': 'the meeting', 'ov.why.strong': 'a strong-lane thought', 'ov.why.talking': 'talking', 'ov.why.about': 'out and about',
  'end.again': 'Play again', 'end.win': '{errand}: you did it', 'end.lose': '{errand}: not this time',
  'hud.map': 'Map',
  'map.title': 'Town map', 'map.aria': 'Map of Hamlet. Tap a place, a pin or a villager to walk there.', 'map.close': 'Back to the village', 'map.clear': 'Clear the marker',
  'map.hint': 'Tap a place, a pin or a villager to walk there. Arrow keys pick a place, Enter walks, M or Esc closes.', 'map.hintWatch': 'You are watching, so the map only shows where things are.',
  'map.places': 'All places', 'map.opened': 'Town map open.', 'map.walking': 'Walking to {place}.', 'map.marked': 'Marked {place}; the way there is blocked from here.',
  'map.arrived': 'You’re at {place}.', 'map.away': '{place} · {n} steps',
  'map.pin.you': 'You', 'map.pin.friend': 'Your friend', 'map.pin.track': 'Marker', 'map.pin.errand': 'Errand', 'map.pin.favour': 'Favour', 'map.pin.meeting': 'Meeting',
  'district.market': 'Market Square', 'district.chapel': 'Chapel Hill', 'district.craft': 'Craft Row', 'district.tavern': 'Tavern Row', 'district.cottage': 'Cottage Lane', 'district.riverside': 'Riverside', 'district.millfields': 'Millfields',
  'board.title': 'Notice board', 'board.meeting': 'Village meeting on the square, Day 3 at 7 PM', 'board.tonight': 'The meeting is tonight at 7 PM. Every voice counts.',
  'board.now': 'The meeting is on now. Come to the square.', 'board.result': 'The village chose {choice} ({n} votes).', 'board.done': 'The meeting is over.',
  'board.market': 'Market stalls open on the square from noon', 'board.theft': 'The chapel collection box was emptied. Seen something? Say so at the meeting.',
  'board.rain': 'Rain today: the market keeps under the awnings', 'board.festival': 'Market festival today: music and stalls all day',
  'village.openMap': 'Open the town map',
  'endmap.title': 'How the village voted', 'endmap.note': 'Each villager is shown at their workplace.', 'endmap.none': 'No vote', 'endmap.aria': 'Map of how the village voted: {list}.',
};

export const STRINGS = { en: EN, es: ES };

export function t(key, lang = 'en', vars = {}) {
  const raw = STRINGS[lang]?.[key] ?? EN[key] ?? key;
  return raw.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

// Fill every element marked data-i18n="key" with the text for `lang`.
export function applyStatic(root, lang) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n, lang);
  if (root.documentElement) root.documentElement.lang = lang;
}

// The line added to each villager's prompt in live mode.
export function promptLanguageLine(lang) {
  if (lang !== 'es') return '';
  return 'Language: write "say" and "claim" in Spanish (castellano). Keep JSON keys, action words and names as they are. In a vote, claim must be one of the options exactly as written.';
}

// Keys in English that a language hasn't translated yet (for tests and translators).
export function missingKeys(lang) { return Object.keys(EN).filter((k) => !(k in (STRINGS[lang] || {}))); }
