/* Game engines: Four in a Row, prompt games, Snatch the Fries, Chameleon. */
'use strict';

var content = require('./content');

/* ---------- shared helpers ---------- */

function bump(room, km) {
  var before = room.progress.km;
  room.progress.km = Math.min(content.routeMax, before + km);
  var unlocked = [];
  content.cities.forEach(function (c) {
    if (before < c.km && room.progress.km >= c.km) unlocked.push(c.name);
  });
  return unlocked;
}

function rand(n) {
  return Math.floor(Math.random() * n);
}

/* ---------- Four in a Row ---------- */

var C4_COLS = 7;
var C4_ROWS = 6;

function newC4() {
  return {
    type: 'c4',
    board: new Array(C4_COLS * C4_ROWS).fill(0), // 0 empty, 1 seat 0, 2 seat 1
    turn: 0,
    winner: null,
    line: [],
    moves: 0,
    log: 'Drop a disc. Four in a row wins.'
  };
}

function c4Drop(g, seat, col) {
  if (g.winner !== null) return { error: 'This round is over.' };
  if (g.turn !== seat) return { error: "It's not your turn." };
  col = Number(col);
  if (!(col >= 0 && col < C4_COLS)) return { error: 'Pick a column.' };
  var row = -1;
  for (var r = C4_ROWS - 1; r >= 0; r--) {
    if (g.board[r * C4_COLS + col] === 0) { row = r; break; }
  }
  if (row === -1) return { error: 'That column is full.' };
  var mark = seat + 1;
  g.board[row * C4_COLS + col] = mark;
  g.moves++;

  var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (var d = 0; d < dirs.length; d++) {
    var dr = dirs[d][0], dc = dirs[d][1];
    var cells = [[row, col]];
    for (var s = 1; s < 4; s++) {
      var rr = row + dr * s, cc = col + dc * s;
      if (rr < 0 || rr >= C4_ROWS || cc < 0 || cc >= C4_COLS) break;
      if (g.board[rr * C4_COLS + cc] !== mark) break;
      cells.push([rr, cc]);
    }
    for (var s2 = 1; s2 < 4; s2++) {
      var r2 = row - dr * s2, c2 = col - dc * s2;
      if (r2 < 0 || r2 >= C4_ROWS || c2 < 0 || c2 >= C4_COLS) break;
      if (g.board[r2 * C4_COLS + c2] !== mark) break;
      cells.unshift([r2, c2]);
    }
    if (cells.length >= 4) {
      g.winner = seat;
      g.line = cells.slice(0, 4).map(function (x) { return x[0] * C4_COLS + x[1]; });
      g.log = 'Four in a row!';
      return { ok: true, won: true };
    }
  }
  if (g.moves >= C4_COLS * C4_ROWS) {
    g.winner = 'draw';
    g.log = 'Board full — a draw.';
    return { ok: true, draw: true };
  }
  g.turn = 1 - g.turn;
  g.log = g.turn === 0 ? 'Your turn.' : "Partner's turn.";
  return { ok: true };
}

/* ---------- prompt games ---------- */

var PROMPT_TYPES = ['nhie', 'wmlt', 'pillow'];

function pickPrompt(type, deck, used) {
  var pool = content[type][deck] || content[type].silly;
  var avail = pool.filter(function (p) { return used.indexOf(p) === -1; });
  var src = avail.length ? avail : pool;
  return src[rand(src.length)];
}

function newPrompt(type, deck) {
  deck = deck === 'deep' ? 'deep' : 'silly';
  var prompt = pickPrompt(type, deck, []);
  return {
    type: type,
    deck: deck,
    round: 1,
    prompt: prompt,
    used: [prompt],
    answers: [null, null],
    revealed: false,
    sync: 0,
    twist: 0,
    rounds: 0
  };
}

function promptAnswer(g, seat, value) {
  if (g.revealed) return { error: 'Already revealed — next card.' };
  if (g.answers[seat] !== null) return { error: 'You already answered.' };
  if (g.type === 'pillow') {
    if (typeof value !== 'string') return { error: 'Type an answer.' };
    var t = value.trim().slice(0, 180);
    if (!t) return { error: 'Type something, even one word.' };
    g.answers[seat] = t;
  } else if (g.type === 'nhie') {
    if (value !== 'yes' && value !== 'no') return { error: 'Pick yes or no.' };
    g.answers[seat] = value;
  } else {
    if (value !== 'me' && value !== 'them') return { error: 'Pick me or them.' };
    g.answers[seat] = value;
  }
  if (g.answers[0] !== null && g.answers[1] !== null) {
    g.revealed = true;
    g.rounds++;
    if (g.type === 'wmlt') {
      var t0 = g.answers[0] === 'me' ? 0 : 1;
      var t1 = g.answers[1] === 'me' ? 1 : 0;
      if (t0 === t1) g.sync++;
      else g.twist++;
    }
  }
  return { ok: true, revealed: g.revealed };
}

function promptNext(g) {
  var deck = g.deck;
  var prompt = pickPrompt(g.type, deck, g.used);
  g.used.push(prompt);
  if (g.used.length > (content[g.type][deck] || []).length) g.used = [prompt];
  g.prompt = prompt;
  g.answers = [null, null];
  g.revealed = false;
  g.round++;
  return { ok: true };
}

function promptDeck(g, seat, deck) {
  if (deck !== 'silly' && deck !== 'deep') return { error: 'Unknown deck.' };
  g.deck = deck;
  var prompt = pickPrompt(g.type, deck, []);
  g.prompt = prompt;
  g.used = [prompt];
  g.answers = [null, null];
  g.revealed = false;
  g.round = 1;
  return { ok: true };
}

/* ---------- Snatch the Fries ---------- */

function newFries() {
  return {
    type: 'fries',
    round: 1,
    scores: [0, 0],
    phase: 'countdown',
    goAt: 0,
    taps: [null, null],
    winner: null,
    early: null,
    done: false,
    log: 'Wait for GO. Tap first. Do not jump early.'
  };
}

function friesArm(g, delayMs) {
  g.phase = 'countdown';
  g.goAt = Date.now() + delayMs;
  g.taps = [null, null];
  g.winner = null;
  g.early = null;
  g.log = 'Wait for it...';
}

function friesGo(g) {
  if (g.phase !== 'countdown') return false;
  g.phase = 'go';
  g.log = 'GO!';
  return true;
}

function friesTap(g, seat, now) {
  if (g.done) return { error: 'Best of five is over.' };
  if (g.phase === 'countdown') {
    g.early = seat;
    g.phase = 'result';
    g.winner = 1 - seat;
    g.log = 'Too early! That round goes to your partner.';
    g.scores[1 - seat]++;
  } else if (g.phase === 'go') {
    if (g.taps[seat] !== null) return { error: 'You already tapped.' };
    g.taps[seat] = now;
    if (g.taps[1 - seat] === null) {
      g.phase = 'result';
      g.winner = seat;
      g.scores[seat]++;
      g.log = 'Snatched it!';
    } else {
      g.phase = 'result';
      g.winner = g.taps[0] <= g.taps[1] ? 0 : 1;
      g.scores[g.winner]++;
      g.log = 'Too close to call... and it is called.';
    }
  } else {
    return { error: 'Next round is loading.' };
  }
  if (g.scores[0] >= 3 || g.scores[1] >= 3) g.done = true;
  return { ok: true };
}

function friesTimeout(g) {
  if (g.phase !== 'go') return false;
  g.phase = 'result';
  g.winner = null;
  g.log = 'Nobody tapped. Too stunned by the fries?';
  return true;
}

/* ---------- Chameleon ---------- */

function zoneOf(x, y) {
  var h = x < 34 ? 'left' : x < 67 ? 'centre' : 'right';
  var v = y < 34 ? 'top' : y < 67 ? 'middle' : 'bottom';
  return v + '-' + h;
}

function giggleLine(spot) {
  var z = zoneOf(spot.x, spot.y);
  var parts = z.split('-');
  var vert = parts[0] === 'middle' ? '' : parts[0] + ' ';
  return 'A tiny giggle from the ' + vert + parts[1] + ' side of the room...';
}

function newCham(room) {
  var scene = content.chameleonScenes[rand(content.chameleonScenes.length)];
  return {
    type: 'chameleon',
    round: 1,
    sceneId: scene.id,
    hider: rand(2),
    phase: 'hiding', // hiding | seeking | revealed
    hiderSpot: null,
    guessesLeft: 3,
    giggles: [],
    winner: null,
    scores: [0, 0],
    done: false,
    log: 'One of you hides. The other has three taps to find them.'
  };
}

function sceneById(id) {
  for (var i = 0; i < content.chameleonScenes.length; i++) {
    if (content.chameleonScenes[i].id === id) return content.chameleonScenes[i];
  }
  return content.chameleonScenes[0];
}

function chamPick(g, seat, spotId) {
  if (g.phase !== 'hiding') return { error: 'The hider is already hidden.' };
  if (g.hider !== seat) return { error: 'You are the seeker this round.' };
  var scene = sceneById(g.sceneId);
  var spot = scene.spots.filter(function (s) { return s.id === spotId; })[0];
  if (!spot) return { error: 'Pick a spot in the scene.' };
  g.hiderSpot = spotId;
  g.phase = 'seeking';
  g.guessesLeft = 3;
  g.log = 'They are hidden. Three taps. Make them count.';
  return { ok: true };
}

function chamTap(g, seat, spotId) {
  if (g.phase !== 'seeking') return { error: 'Not tapping time.' };
  if (seat === g.hider) return { error: 'You are hiding — no peeking.' };
  var scene = sceneById(g.sceneId);
  var spot = scene.spots.filter(function (s) { return s.id === spotId; })[0];
  if (!spot) return { error: 'Tap something in the room.' };
  if (g.giggles.indexOf(spotId) !== -1) return { error: 'You already searched there.' };
  if (spotId === g.hiderSpot) {
    g.phase = 'revealed';
    g.winner = seat;
    g.scores[seat]++;
    g.log = 'Found them! They were ' + spot.label + ' all along.';
  } else {
    g.giggles.push(spotId);
    g.guessesLeft--;
    if (g.guessesLeft <= 0) {
      g.phase = 'revealed';
      g.winner = g.hider;
      g.scores[g.hider]++;
      g.log = 'Out of taps. The chameleon wins this round.';
    } else {
      g.log = giggleLine(spot);
    }
  }
  if (g.scores[0] >= 2 || g.scores[1] >= 2) g.done = true;
  return { ok: true };
}

function chamNext(g) {
  var scene = content.chameleonScenes[rand(content.chameleonScenes.length)];
  g.round++;
  g.sceneId = scene.id;
  g.hider = 1 - g.hider;
  g.phase = 'hiding';
  g.hiderSpot = null;
  g.guessesLeft = 3;
  g.giggles = [];
  g.winner = null;
  g.log = 'Roles swapped. Hide well.';
  if (g.done) {
    g.scores = [0, 0];
    g.round = 1;
    g.done = false;
  }
  return { ok: true };
}

/* ---------- factory ---------- */

function createGame(room, type, opts) {
  opts = opts || {};
  if (type === 'ludo') return require('./ludo').newGame();
  if (type === 'c4') return newC4();
  if (PROMPT_TYPES.indexOf(type) !== -1) return newPrompt(type, opts.deck);
  if (type === 'fries') { var f = newFries(); friesArm(f, 2200 + rand(2800)); return f; }
  if (type === 'chameleon') return newCham(room);
  return null;
}

/* ---------- per-seat views (hide secret answers) ---------- */

function view(g, seat) {
  if (!g) return null;
  if (g.type === 'nhie' || g.type === 'wmlt' || g.type === 'pillow') {
    return {
      type: g.type,
      deck: g.deck,
      round: g.round,
      prompt: g.prompt,
      revealed: g.revealed,
      answered: [g.answers[0] !== null, g.answers[1] !== null],
      mine: g.answers[seat],
      answers: g.revealed ? g.answers : [null, null],
      sync: g.sync,
      twist: g.twist,
      rounds: g.rounds
    };
  }
  if (g.type === 'chameleon') {
    var scene = sceneById(g.sceneId);
    var shown = g.phase === 'revealed' || g.hider === seat;
    return {
      type: g.type,
      round: g.round,
      scene: {
        id: scene.id,
        name: scene.name,
        emoji: scene.emoji,
        tint: scene.tint,
        spots: scene.spots
      },
      hider: g.hider,
      iAmHider: g.hider === seat,
      phase: g.phase,
      hiderSpot: shown ? g.hiderSpot : null,
      guessesLeft: g.guessesLeft,
      giggles: g.giggles,
      winner: g.winner,
      scores: g.scores,
      done: g.done,
      log: g.log
    };
  }
  if (g.type === 'fries') {
    return {
      type: g.type,
      round: g.round,
      scores: g.scores,
      phase: g.phase,
      goAt: g.goAt,
      winner: g.winner,
      early: g.early,
      myTap: g.taps[seat] !== null,
      done: g.done,
      log: g.log
    };
  }
  return g;
}

module.exports = {
  bump: bump,
  createGame: createGame,
  view: view,
  c4: { drop: c4Drop, COLS: C4_COLS, ROWS: C4_ROWS },
  prompt: { answer: promptAnswer, next: promptNext, deck: promptDeck },
  fries: { arm: friesArm, go: friesGo, tap: friesTap, timeout: friesTimeout },
  cham: { pick: chamPick, tap: chamTap, next: chamNext, sceneById: sceneById }
};
