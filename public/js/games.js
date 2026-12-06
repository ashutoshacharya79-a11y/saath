/* Saath game screens: render + actions. Reads a room state snapshot. */
(function () {
  var B = window.LudoBoard;

  var LIST = [
    { id: 'ludo', name: 'Ludo', emoji: '🎲', tag: 'Four tokens, one die, zero mercy' },
    { id: 'c4', name: 'Four in a Row', emoji: '🔴', tag: 'Drop, block, gloat' },
    { id: 'nhie', name: 'Never Have I Ever', emoji: '🙈', tag: 'Answer in secret, reveal together' },
    { id: 'wmlt', name: "Who's More Likely To", emoji: '🫵', tag: 'Point at each other' },
    { id: 'pillow', name: 'Pillow Talk', emoji: '🌙', tag: 'One prompt, two secrets' },
    { id: 'fries', name: 'Snatch the Fries', emoji: '🍟', tag: 'First tap wins. Jump early, lose.' },
    { id: 'chameleon', name: 'Chameleon', emoji: '🦎', tag: 'Hide in plain sight. Three taps.', wide: true }
  ];

  var TITLES = {
    ludo: 'Ludo',
    c4: 'Four in a Row',
    nhie: 'Never Have I Ever',
    wmlt: "Who's More Likely To",
    pillow: 'Pillow Talk',
    fries: 'Snatch the Fries',
    chameleon: 'Chameleon'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function other(st) { return st.you === 0 ? 1 : 0; }
  function pname(st, seat) {
    var p = st.players[seat];
    return p && p.joined ? esc(p.name) : 'Player ' + (seat + 1);
  }
  function avatar(st, seat) {
    var p = st.players[seat];
    return p && p.avatar ? p.avatar : '🙂';
  }
  function pcolor(st, seat) {
    var p = st.players[seat];
    return p && p.accent ? p.accent : (seat === 0 ? '#f0a35e' : '#7fc8b8');
  }

  /* ---------------- Ludo ---------------- */

  function diceHTML(value, style) {
    var pips = {
      1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8]
    };
    if (value == null) return '<span class="idle">Roll</span>';
    if (style === 'numbers') return '<span class="num">' + value + '</span>';
    var out = '';
    var on = pips[value] || [];
    for (var i = 0; i < 9; i++) out += '<span class="pip" style="opacity:' + (on.indexOf(i) !== -1 ? 1 : 0) + '"></span>';
    return out;
  }

  function ludoBoard(st) {
    var g = st.game;
    var me = st.you;
    var cols = [pcolor(st, 0), pcolor(st, 1)];
    var html = '<div class="ludo-board skin-' + esc(st.settings.boardSkin) + '" style="--lc0:' +
      esc(cols[0]) + ';--lc1:' + esc(cols[1]) + '">';

    // yards
    html += '<div class="yard y0" style="grid-area:1 / 1 / span 6 / span 6">' +
      '<div class="slot"></div><div class="slot"></div><div class="slot"></div><div class="slot"></div></div>';
    html += '<div class="yard y1" style="grid-area:10 / 10 / span 6 / span 6">' +
      '<div class="slot"></div><div class="slot"></div><div class="slot"></div><div class="slot"></div></div>';

    // loop cells
    for (var i = 0; i < B.PATH.length; i++) {
      var rc = B.PATH[i];
      var cls = 'lc';
      if (B.SAFE.indexOf(i) !== -1) cls += ' safe';
      if (i === B.STARTS[0]) cls += ' start s0';
      if (i === B.STARTS[2]) cls += ' start s1';
      html += '<div class="' + cls + '" style="grid-area:' + (rc[0] + 1) + ' / ' + (rc[1] + 1) + '"></div>';
    }

    // home columns for the two board players
    var bp = [0, 2];
    for (var s = 0; s < 2; s++) {
      var col = B.HOME_COL[bp[s]];
      for (var k = 0; k < col.length; k++) {
        html += '<div class="lc tint-' + s + '" style="grid-area:' + (col[k][0] + 1) + ' / ' + (col[k][1] + 1) + '"></div>';
      }
    }

    // the two unused home lanes, drawn so every arm reads as a full three-wide cross
    [1, 3].forEach(function (p) {
      B.HOME_COL[p].forEach(function (rc2) {
        html += '<div class="lc blank-arm" style="grid-area:' + (rc2[0] + 1) + ' / ' + (rc2[1] + 1) + '"></div>';
      });
    });

    // centre
    html += '<div class="home-center" style="grid-area:7 / 7 / span 3 / span 3"><span>❤</span></div>';

    // tokens
    html += '<div class="token-layer">';
    for (var seat = 0; seat < 2; seat++) {
      for (var t = 0; t < 4; t++) {
        var pos = g.tokens[seat][t];
        var pt = B.pointFor(bp[seat], t, pos);
        var legal = g.turn === me && seat === me && g.legal.indexOf(t) !== -1 && g.dice !== null;
        var cls2 = 'token t' + seat + (legal ? ' legal' : '') + (pos === B.MAX_POS ? ' home' : '');
        var size = pos === -1 ? 6.4 : 7;
        var left = (pt[1] / 15) * 100;
        var top = (pt[0] / 15) * 100;
        html += '<button class="' + cls2 + '" style="left:' + left.toFixed(3) + '%;top:' + top.toFixed(3) +
          '%;width:' + size + '%' + (legal ? ';pointer-events:auto' : ';pointer-events:none') + '"' +
          (legal ? ' data-act="ludo-move" data-token="' + t + '" aria-label="Move token ' + (t + 1) + '"' : '') +
          '></button>';
      }
    }
    html += '</div></div>';
    return html;
  }

  function ludoHTML(st) {
    var g = st.game, me = st.you, myTurn = g.turn === me;
    var h = '<div class="ludo-wrap">';
    h += ludoBoard(st);

    var homeCounts = [0, 1].map(function (s) {
      return g.tokens[s].filter(function (p) { return p === B.MAX_POS; }).length;
    });

    h += '<div class="mini-status">';
    [0, 1].forEach(function (s) {
      h += '<div class="mini-player" style="--pc:' + esc(pcolor(st, s)) + '">' +
        '<span class="mp-dot"></span><span class="mp-name">' + pname(st, s) + (s === me ? ' (you)' : '') + '</span>' +
        '<span class="mp-home">' + homeCounts[s] + '/4 home</span></div>';
    });
    h += '</div>';

    if (g.winner !== null) {
      h += '<div class="verdict">' + (g.winner === me ? '🏆 All four home. You win!' : '🏆 ' + pname(st, g.winner) + ' got all four home.') + '</div>';
      h += '<div class="answer-row"><button class="answer-btn" data-act="rematch">Rematch</button>' +
        '<button class="answer-btn" data-act="leave-game">Lobby</button></div>';
      return h + '</div>';
    }

    h += '<div class="dice-row">';
    var canRoll = myTurn && g.dice === null;
    h += '<button class="dice-btn' + (g.dice !== null ? ' rolling' : '') + '" data-act="ludo-roll"' +
      (canRoll ? '' : ' disabled') + ' aria-label="Roll the dice">' + diceHTML(g.dice, st.settings.diceStyle) + '</button>';
    h += '<div class="dice-hint">' +
      '<div class="turn-badge ' + (myTurn ? 'mine' : '') + '" style="--tc:' + esc(pcolor(st, g.turn)) + '">' +
      '<span class="d"></span>' + (myTurn ? 'Your turn' : pname(st, g.turn) + "'s turn") + '</div>' +
      '<div style="margin-top:7px">' + (g.dice === null
        ? (myTurn ? 'Roll the die. A six gets a token out.' : 'Waiting for them to roll…')
        : (g.legal.length ? (myTurn ? 'Tap a glowing token to move it.' : 'Watching their move…') : 'No legal move.')) +
      '</div></div>';
    h += '</div>';

    h += '<div class="game-log">' + esc(g.log) + '</div>';
    if (g.mustPass && myTurn) {
      h += '<button class="btn btn-primary" data-act="ludo-pass">No moves — pass the dice</button>';
    }
    return h + '</div>';
  }

  /* ---------------- Four in a Row ---------------- */

  function c4HTML(st) {
    var g = st.game, me = st.you;
    var h = '<div class="c4-wrap">';
    h += '<div class="mini-status">';
    [0, 1].forEach(function (s) {
      h += '<div class="mini-player" style="--pc:' + esc(pcolor(st, s)) + '">' +
        '<span class="mp-dot"></span><span class="mp-name">' + pname(st, s) + (s === me ? ' (you)' : '') + '</span>' +
        (g.turn === s && g.winner === null ? '<span class="mp-home">turn</span>' : '') + '</div>';
    });
    h += '</div>';

    var over = g.winner !== null;
    var myTurn = g.turn === me && !over;
    h += '<div class="c4-cols">';
    for (var c = 0; c < 7; c++) {
      var full = g.board[c] !== 0; // top row occupied
      h += '<button class="c4-drop' + (myTurn && !full ? ' mine' : '') + '" data-act="c4-drop" data-col="' + c + '"' +
        (myTurn && !full ? '' : ' disabled') + ' aria-label="Drop in column ' + (c + 1) + '">↓</button>';
    }
    h += '</div>';

    h += '<div class="c4-board">';
    for (var i = 0; i < 42; i++) {
      var v = g.board[i];
      var win = g.line && g.line.indexOf(i) !== -1;
      h += '<div class="c4-cell' + (win ? ' win' : '') + '">' +
        (v ? '<span class="disc p' + (v - 1) + '"></span>' : '') + '</div>';
    }
    h += '</div>';

    if (over) {
      var msg = g.winner === 'draw' ? "It's a draw. Suspiciously well matched." :
        (g.winner === me ? '🏆 Four in a row. You win!' : '🏆 ' + pname(st, g.winner) + ' wins this one.');
      h += '<div class="verdict">' + msg + '</div>';
      h += '<div class="answer-row"><button class="answer-btn" data-act="rematch">Rematch</button>' +
        '<button class="answer-btn" data-act="leave-game">Lobby</button></div>';
    } else {
      h += '<div class="game-log">' + (myTurn ? 'Pick a column. Four in a row wins.' : 'Their turn — watch the top row.') + '</div>';
    }
    return h + '</div>';
  }

  /* ---------------- prompt games ---------------- */

  var PROMPT_COPY = {
    nhie: { kicker: 'Never have I ever', yes: 'I have', no: 'Never', mid: 'Answer honestly — they cannot see it yet.' },
    wmlt: { kicker: "Who's more likely to", yes: 'Me', no: 'Them', mid: 'Pick fast. No overthinking.' },
    pillow: { kicker: 'Pillow talk', yes: '', no: '', mid: 'Type it. They only see it when you both send.' }
  };

  function deckSwitch(st) {
    var g = st.game;
    return '<div class="seg" style="margin-bottom:2px">' +
      '<button class="' + (g.deck === 'silly' ? 'is-on' : '') + '" data-act="prompt-deck" data-deck="silly"><span class="i">😜</span>Silly</button>' +
      '<button class="' + (g.deck === 'deep' ? 'is-on' : '') + '" data-act="prompt-deck" data-deck="deep"><span class="i">🌊</span>Deep</button>' +
      '</div>';
  }

  function promptReveal(st) {
    var g = st.game, me = st.you, otherSeat = other(st);
    var h = '<div class="reveal"><div class="reveal-head">Both answers, out in the open</div><div class="reveal-pair">';
    var vals = g.answers;
    [0, 1].forEach(function (s) {
      var raw = vals[s];
      var display = raw;
      var extraClass = '';
      if (g.type === 'nhie') {
        display = raw === 'yes' ? '🙋 I have' : '🙅 Never';
        extraClass = 'big-emoji';
      } else if (g.type === 'wmlt') {
        var target = raw === 'me' ? s : 1 - s;
        display = esc(st.players[target] && st.players[target].joined ? st.players[target].name : 'Player ' + (target + 1));
        display += '<div style="font-size:11px;color:var(--muted);font-weight:600">' + (raw === 'me' ? 'said me' : 'said them') + '</div>';
        extraClass = '';
      }
      var same = g.type === 'wmlt' && g.answers[0] !== null &&
        (g.answers[0] === 'me' ? 0 : 1) === (g.answers[1] === 'me' ? 1 : 0);
      h += '<div class="reveal-card' + (same ? ' match' : '') + '">' +
        '<div class="who">' + avatar(st, s) + ' ' + pname(st, s) + '</div>' +
        '<div class="val ' + extraClass + '">' + (g.type === 'nhie' ? display : g.type === 'wmlt' ? display : esc(display)) + '</div>' +
        '</div>';
    });
    h += '</div>';

    var verdict = '';
    if (g.type === 'nhie') {
      var yesCount = (vals[0] === 'yes' ? 1 : 0) + (vals[1] === 'yes' ? 1 : 0);
      verdict = yesCount === 2 ? 'Both guilty. No judgement.' : yesCount === 1 ? 'One saint, one sinner. Interesting.' : 'Two absolute saints. Sure.';
    } else if (g.type === 'wmlt') {
      var t0 = g.answers[0] === 'me' ? 0 : 1;
      var t1 = g.answers[1] === 'me' ? 1 : 0;
      verdict = t0 === t1
        ? 'In sync — you both pointed at ' + pname(st, t0) + '.'
        : 'You pointed at each other. Mutual chaos.';
    } else {
      verdict = 'No score. Just that.';
    }
    h += '<div class="verdict">' + verdict + '</div>';
    h += '<button class="btn btn-primary btn-big" data-act="prompt-next"><span>Next card</span><span>→</span></button>';
    h += '</div>';
    return h;
  }

  function promptHTML(st) {
    var g = st.game, me = st.you;
    var copy = PROMPT_COPY[g.type];
    var h = '<div class="stage">' + deckSwitch(st);
    h += '<div class="prompt-card"><div class="prompt-kicker">' + esc(copy.kicker) + ' · Round ' + g.round + '</div>' +
      '<div class="prompt-text">' + esc(g.prompt) + '</div></div>';

    if (g.revealed) return h + promptReveal(st) + '</div>';
    if (g.type === 'pillow') {
      var mine = g.mine;
      if (mine) {
        h += '<div class="answer-row"><div class="answer-btn is-mine"><span>Sent ✓</span><small>waiting for them…</small></div>' +
          '<div class="answer-btn" style="opacity:.6"><span>' + (g.answered[other(st)] ? 'They sent theirs' : 'Still typing') + '</span><small>reveal unlocks together</small></div></div>';
      } else {
        h += '<div class="type-box"><textarea id="pt-answer" maxlength="180" placeholder="A few honest words…" autocomplete="off"></textarea>' +
          '<div class="type-meta">180 characters max</div>' +
          '<button class="btn btn-primary btn-big" data-act="prompt-send"><span>Lock it in</span><span>→</span></button></div>';
      }
    } else {
      var picked = g.mine;
      h += '<div class="answer-row">' +
        '<button class="answer-btn yes' + (picked === (g.type === 'nhie' ? 'yes' : 'me') ? ' is-mine' : '') + '" data-act="prompt-answer" data-value="' + (g.type === 'nhie' ? 'yes' : 'me') + '">' +
        '<span>' + copy.yes + '</span><small>' + (g.type === 'nhie' ? "okay, guilty" : 'it is obviously me') + '</small></button>' +
        '<button class="answer-btn no' + (picked === (g.type === 'nhie' ? 'no' : 'them') ? ' is-mine' : '') + '" data-act="prompt-answer" data-value="' + (g.type === 'nhie' ? 'no' : 'them') + '">' +
        '<span>' + copy.no + '</span><small>' + (g.type === 'nhie' ? 'never, not once' : 'no, it is them') + '</small></button>' +
        '</div>';
      if (picked) {
        h += '<div class="verdict">' + (g.answered[other(st)] ? 'Revealing…' : 'Locked in. Waiting for them…') + '</div>';
      } else {
        h += '<p class="tiny-note">' + esc(copy.mid) + '</p>';
      }
    }
    h += '</div>';
    return h;
  }

  /* ---------------- Snatch the Fries ---------------- */

  function friesPips(st) {
    var g = st.game;
    var h = '<div class="fries-score">';
    [0, 1].forEach(function (s) {
      h += '<div style="display:flex;flex-direction:column;align-items:center;gap:4px">' +
        '<div style="display:flex;gap:3px">';
      for (var i = 0; i < 3; i++) h += '<div class="fries-pip' + (g.scores[s] > i ? ' on' : '') + '">🍟</div>';
      h += '</div><div style="font-size:10px;color:var(--muted);font-weight:700">' + pname(st, s) + '</div></div>';
      if (s === 0) h += '<div style="align-self:center;font-size:11px;color:var(--muted);font-weight:800">VS</div>';
    });
    h += '</div>';
    return h;
  }

  function friesHTML(st) {
    var g = st.game, me = st.you;
    var h = '<div class="stage">' + friesPips(st);
    var content = '';
    if (g.done) {
      var winner = g.scores[0] > g.scores[1] ? 0 : 1;
      content = '<div class="fries-emoji">🍟</div><div class="fries-big">' + (winner === me ? 'You win!' : pname(st, winner) + ' wins!') + '</div>' +
        '<div class="fries-small">' + pname(st, 0) + ' ' + g.scores[0] + ' — ' + g.scores[1] + ' ' + pname(st, 1) + '</div>' +
        '<div class="answer-row" style="margin-top:18px"><button class="answer-btn" data-act="rematch">Rematch</button>' +
        '<button class="answer-btn" data-act="leave-game">Lobby</button></div>';
    } else if (g.phase === 'countdown') {
      content = '<div class="fries-emoji">🍟</div><div class="fries-big" style="font-size:clamp(26px,8vw,40px)">wait for it…</div>' +
        '<div class="fries-small">Do not jump early. Tap the moment it says GO.</div>';
    } else if (g.phase === 'go') {
      content = '<div class="fries-big">GO!</div><div class="fries-small" style="font-size:18px;font-weight:800;margin-top:10px">SNATCH THEM</div>';
    } else {
      var line = g.winner === null ? 'Nobody tapped. The fries went cold.' :
        g.early !== null && g.early === me ? 'You jumped early. They get the fries.' :
        g.early !== null ? 'They jumped early. Free fries for you.' :
        g.winner === me ? 'Snatched! Those are yours.' : pname(st, g.winner) + ' got there first.';
      content = '<div class="fries-emoji">' + (g.winner === me ? '🥳' : g.winner === null ? '🥶' : '😤') + '</div>' +
        '<div class="fries-big" style="font-size:clamp(24px,7.4vw,34px)">' + esc(line) + '</div>' +
        '<div class="fries-small">Round ' + g.round + ' done</div>' +
        '<button class="btn btn-primary" style="margin-top:18px;min-width:180px" data-act="fries-next">Next round</button>';
    }
    var tappable = g.phase === 'go' || g.phase === 'countdown';
    h += '<div class="fries-stage ' + (tappable ? 'tap' : '') + ' ' + (g.phase === 'go' ? 'go' : g.phase === 'countdown' ? 'armed' : '') + '"' +
      (tappable ? ' data-act="fries-tap"' : '') + '>' +
      '<div>' + content + '</div></div>';
    h += '</div>';
    return h;
  }

  /* ---------------- Chameleon ---------------- */

  function chamHTML(st) {
    var g = st.game, me = st.you;
    var seeker = 1 - g.hider;
    var h = '<div class="stage">';

    h += '<div class="mini-status">';
    h += '<div class="mini-player" style="--pc:' + esc(pcolor(st, g.hider)) + '"><span class="mp-dot"></span>' +
      '<span class="mp-name">' + (g.iAmHider ? 'You are hiding' : pname(st, g.hider) + ' hides') + '</span></div>';
    h += '<div class="mini-player" style="--pc:' + esc(pcolor(st, seeker)) + '"><span class="mp-dot"></span>' +
      '<span class="mp-name">' + (!g.iAmHider ? 'You are seeking' : pname(st, seeker) + ' seeks') + '</span></div>';
    h += '</div>';

    var phase = g.phase;
    var tapMode = phase === 'seeking' && !g.iAmHider;
    var h2 = '<div class="scene" style="--scene-tint:' + esc(g.scene.tint) + '">';
    g.scene.spots.forEach(function (spot) {
      var searched = g.giggles.indexOf(spot.id) !== -1;
      var found = phase === 'revealed' && g.hiderSpot === spot.id;
      var mine = g.hiderSpot === spot.id && g.iAmHider;
      var pickable = phase === 'hiding' && g.iAmHider;
      var cls = 'hotspot' + (searched ? ' searched' : '') + (found ? ' found' : '') +
        (mine ? ' mine' : '') + (pickable || (tapMode && !searched) ? ' pickable' : '');
      var attr = '';
      if (pickable) attr = ' data-act="cham-pick" data-spot="' + spot.id + '" role="button" aria-label="Hide as ' + esc(spot.label) + '"';
      else if (tapMode && !searched) attr = ' data-act="cham-tap" data-spot="' + spot.id + '" role="button" aria-label="Search ' + esc(spot.label) + '"';
      h2 += '<button class="' + cls + '" style="left:' + spot.x + '%;top:' + spot.y + '%;--s:' + spot.s + '"' + attr + '>' + spot.emoji + '</button>';
      if (searched) h2 += '<span class="giggle" style="left:' + (spot.x + 5) + '%;top:' + (spot.y - 6) + '%">💨</span>';
    });
    if (phase === 'revealed' && g.hiderSpot) {
      var hs = g.scene.spots.filter(function (s) { return s.id === g.hiderSpot; })[0];
      if (hs) h2 += '<span class="giggle" style="left:' + (hs.x + 9) + '%;top:' + (hs.y - 9) + '%;font-size:22px">😂</span>';
    }
    var hint = phase === 'hiding'
      ? (g.iAmHider ? 'Pick where you will blend in. They cannot see this.' : 'They are choosing a hiding spot…')
      : phase === 'seeking'
        ? (g.iAmHider ? 'Stay very still. They have ' + g.guessesLeft + ' taps left.' : (g.guessesLeft + ' taps left · tap what looks suspicious'))
        : g.log;
    h2 += '</div>';
    h += h2;
    h += '<div class="scene-caption">' + esc(hint) + '</div>';

    h += '<div class="tap-count">';
    for (var i = 0; i < 3; i++) {
      h += '<span class="tc ' + (i < g.guessesLeft ? 'on' : 'used') + '">👀</span>';
    }
    h += '</div>';

    if (phase === 'revealed') {
      var msg = g.winner === me ? '🎉 You found them — ' + 'they were ' + (function () {
        var s = g.scene.spots.filter(function (x) { return x.id === g.hiderSpot; })[0];
        return s ? s.label : 'hidden';
      })() + '.' : g.winner === g.hider ? '🦎 They stayed hidden. Point for the chameleon.' : 'Round over.';
      h += '<div class="verdict">' + esc(msg) + '</div>';
      h += '<div class="game-log">' + esc(g.log) + ' · Score ' + g.scores[0] + '–' + g.scores[1] + '</div>';
      if (g.done) {
        var champ = g.scores[0] > g.scores[1] ? 0 : 1;
        h += '<div class="verdict">🏆 ' + (champ === me ? 'You win the match!' : pname(st, champ) + ' wins the match.') + '</div>';
        h += '<div class="answer-row"><button class="answer-btn" data-act="rematch">Play again</button>' +
          '<button class="answer-btn" data-act="leave-game">Lobby</button></div>';
      } else {
        h += '<button class="btn btn-primary btn-big" data-act="cham-next"><span>Swap roles</span><span>→</span></button>';
      }
    } else {
      h += '<div class="game-log">' + esc(g.log) + '</div>';
    }
    h += '</div>';
    return h;
  }

  /* ---------------- public API ---------------- */

  function meta(st) {
    for (var i = 0; i < LIST.length; i++) if (LIST[i].id === st.game.type) return LIST[i];
    return { name: st.game.type, emoji: '🎮', tag: '' };
  }

  function header(st) {
    var g = st.game, m = meta(st);
    var sub = '', score = '';
    if (g.type === 'ludo') {
      sub = 'You vs ' + pname(st, other(st));
      score = '<span class="score-pill">🏠 <b>' + g.tokens[st.you].filter(function (p) { return p === B.MAX_POS; }).length + '</b>/4</span>';
    } else if (g.type === 'c4') {
      sub = g.winner === null ? (g.turn === st.you ? 'Your turn' : pname(st, g.turn) + "'s turn") : 'Round over';
      score = '<span class="score-pill">' + avatar(st, st.you) + ' vs ' + avatar(st, other(st)) + '</span>';
    } else if (g.type === 'nhie' || g.type === 'pillow') {
      sub = 'Round ' + g.round + ' · ' + (g.deck === 'deep' ? 'Deep deck' : 'Silly deck');
      score = g.type === 'pillow' ? '' : '<span class="score-pill">🙈 <b>' + g.rounds + '</b></span>';
    } else if (g.type === 'wmlt') {
      sub = 'Round ' + g.round + ' · ' + (g.deck === 'deep' ? 'Deep deck' : 'Silly deck');
      score = '<span class="score-pill">🤝 <b>' + g.sync + '</b> · 🌀 <b>' + g.twist + '</b></span>';
    } else if (g.type === 'fries') {
      sub = 'Best of five · round ' + g.round;
      score = '<span class="score-pill">🍟 <b>' + g.scores[st.you] + '–' + g.scores[other(st)] + '</b></span>';
    } else if (g.type === 'chameleon') {
      sub = 'Round ' + g.round + ' · best of three';
      score = '<span class="score-pill">🦎 <b>' + g.scores[st.you] + '–' + g.scores[other(st)] + '</b></span>';
    }
    return { title: m.name, sub: sub, score: score };
  }

  function render(st) {
    var t = st.game.type;
    if (t === 'ludo') return ludoHTML(st);
    if (t === 'c4') return c4HTML(st);
    if (t === 'fries') return friesHTML(st);
    if (t === 'chameleon') return chamHTML(st);
    return promptHTML(st);
  }

  function action(act, el, st, api) {
    var g = st.game;
    if (act === 'ludo-roll') api.emit('ludo:roll');
    else if (act === 'ludo-move') api.emit('ludo:move', { token: Number(el.dataset.token) });
    else if (act === 'ludo-pass') api.emit('ludo:pass');
    else if (act === 'c4-drop') api.emit('c4:drop', { col: Number(el.dataset.col) });
    else if (act === 'prompt-answer') api.emit('prompt:answer', { value: el.dataset.value });
    else if (act === 'prompt-send') {
      var ta = document.getElementById('pt-answer');
      var val = ta ? ta.value.trim() : '';
      if (!val) { api.toast('Type something first'); return; }
      api.emit('prompt:answer', { value: val });
    } else if (act === 'prompt-next') api.emit('prompt:next');
    else if (act === 'prompt-deck') api.emit('prompt:deck', { deck: el.dataset.deck });
    else if (act === 'fries-tap') api.emit('fries:tap');
    else if (act === 'fries-next') api.emit('fries:next');
    else if (act === 'cham-pick') api.emit('cham:pick', { spotId: el.dataset.spot });
    else if (act === 'cham-tap') api.emit('cham:tap', { spotId: el.dataset.spot });
    else if (act === 'cham-next') api.emit('cham:next');
    else if (act === 'rematch') api.emit('game:start', { type: g.type });
    else if (act === 'leave-game') api.emit('game:leave');
  }

  window.Games = {
    list: LIST,
    render: render,
    header: header,
    action: action,
    meta: meta
  };
})();
