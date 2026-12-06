/* Server-authoritative Ludo: dice, legality, captures, turn order. */
'use strict';

var B = require('../public/js/ludo-board.js');

// Seat -> board player (0 = top-left, 2 = bottom-right; diagonal opposition).
var BP = [0, 2];

function newGame() {
  return {
    type: 'ludo',
    turn: 0,
    dice: null,
    legal: [],
    mustPass: false,
    log: 'Roll the dice to begin. You need a 6 to leave the yard.',
    lastRoll: null,
    tokens: [[-1, -1, -1, -1], [-1, -1, -1, -1]],
    winner: null,
    moves: 0
  };
}

function legalMovesFor(g, seat, die) {
  var out = [];
  var t = g.tokens[seat];
  for (var i = 0; i < 4; i++) {
    var p = t[i];
    if (p === B.MAX_POS) continue;
    if (p === -1) {
      if (die === 6) out.push(i);
    } else if (p + die <= B.MAX_POS) {
      out.push(i);
    }
  }
  return out;
}

function roll(g, seat) {
  if (g.winner !== null) return { error: 'This game has already been won.' };
  if (g.turn !== seat) return { error: "It's not your turn." };
  if (g.dice !== null) return { error: 'Roll again after moving.' };
  var die = 1 + Math.floor(Math.random() * 6);
  g.dice = die;
  g.lastRoll = die;
  g.legal = legalMovesFor(g, seat, die);
  g.mustPass = g.legal.length === 0;
  if (g.mustPass) {
    g.log = 'Rolled ' + die + '. No legal move — pass it on.';
  } else if (die === 6) {
    g.log = 'A six! Move a token, then roll again.';
  } else {
    g.log = 'Rolled ' + die + '. Pick a highlighted token.';
  }
  return { ok: true };
}

function findTokenAt(g, boardPlayer, loopCell) {
  // Returns [{seat, index}] of tokens on a given loop cell.
  var hits = [];
  for (var seat = 0; seat < 2; seat++) {
    var t = g.tokens[seat];
    for (var i = 0; i < 4; i++) {
      var p = t[i];
      if (p >= 0 && p <= 50 && B.loopIndex(BP[seat], p) === loopCell) {
        hits.push({ seat: seat, index: i });
      }
    }
  }
  return hits;
}

function move(g, seat, tokenIndex) {
  if (g.winner !== null) return { error: 'This game has already been won.' };
  if (g.turn !== seat) return { error: "It's not your turn." };
  if (g.dice === null) return { error: 'Roll the dice first.' };
  tokenIndex = Number(tokenIndex);
  if (g.legal.indexOf(tokenIndex) === -1) return { error: 'That token cannot move.' };

  var bp = BP[seat];
  var die = g.dice;
  var from = g.tokens[seat][tokenIndex];
  var to = from === -1 ? 0 : from + die;
  var captured = 0;
  var homed = false;
  var extra = die === 6;

  g.tokens[seat][tokenIndex] = to;
  g.moves++;

  if (to <= 50) {
    var cell = B.loopIndex(bp, to);
    if (B.SAFE.indexOf(cell) === -1) {
      var hits = findTokenAt(g, 1 - seat, cell);
      for (var h = 0; h < hits.length; h++) {
        if (hits[h].seat !== seat) {
          g.tokens[hits[h].seat][hits[h].index] = -1;
          captured++;
        }
      }
    }
  } else if (to === B.MAX_POS) {
    homed = true;
    extra = true;
  }
  if (captured > 0) extra = true;

  var homeCount = g.tokens[seat].filter(function (p) { return p === B.MAX_POS; }).length;
  if (homeCount === 4) {
    g.winner = seat;
    g.dice = null;
    g.legal = [];
    g.mustPass = false;
    g.log = 'All four tokens home. What a game!';
    return { ok: true, captured: captured, homed: true, won: true };
  }

  if (extra) {
    g.dice = null;
    g.legal = [];
    g.mustPass = false;
    g.log = captured
      ? 'Captured! ' + (die === 6 ? 'Six means another roll.' : 'And you roll again.')
      : homed
        ? 'Token home, and you go again.'
        : 'A six! Roll again.';
  } else {
    g.turn = 1 - g.turn;
    g.dice = null;
    g.legal = [];
    g.mustPass = false;
    g.log = 'Your turn.';
  }
  return { ok: true, captured: captured, homed: homed };
}

function pass(g, seat) {
  if (g.winner !== null) return { error: 'Game over.' };
  if (g.turn !== seat) return { error: "It's not your turn." };
  if (!g.mustPass) return { error: 'You still have a move.' };
  g.turn = 1 - g.turn;
  g.dice = null;
  g.legal = [];
  g.mustPass = false;
  g.log = 'Turn passed.';
  return { ok: true };
}

module.exports = { newGame: newGame, roll: roll, move: move, pass: pass, BP: BP };
