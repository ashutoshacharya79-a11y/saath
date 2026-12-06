/* Saath app shell: identity, room, lobby, settings, socket wiring, sound. */
(function () {
  var APP = 'Saath';
  var STORE_KEY = 'saath.v1';

  /* ---------- local prefs ---------- */

  function uid() {
    return 'c_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  }

  var prefs = (function () {
    var base = {
      deviceId: uid(),
      name: '',
      avatar: '🦊',
      accent: '#f0a35e',
      settings: null
    };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        var p = JSON.parse(raw);
        Object.keys(base).forEach(function (k) { if (p[k] != null) base[k] = p[k]; });
      }
    } catch (e) { /* private mode */ }
    if (!base.deviceId) base.deviceId = uid();
    return base;
  })();

  function savePrefs() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(prefs)); } catch (e) {}
  }

  var AVATARS = ['🦊', '🐼', '🐰', '🦁', '🐯', '🐨', '🦉', '🐸', '🦋', '🌻', '🍑', '🐙'];
  var ACCENTS = ['#f0a35e', '#e2764a', '#7fc8b8', '#b7a6f7', '#f5a3c7', '#8ecf6f'];
  var LUDO_PAIRS = [
    ['#e8845b', '#f2c14e'],
    ['#7fc8b8', '#b7a6f7'],
    ['#f5a3c7', '#8ecf6f'],
    ['#e2764a', '#6fa8dc']
  ];
  var GAME_ACTS = ['ludo-roll', 'ludo-move', 'ludo-pass', 'c4-drop', 'prompt-answer', 'prompt-send',
    'prompt-next', 'prompt-deck', 'fries-tap', 'fries-next', 'cham-pick', 'cham-tap', 'cham-next',
    'rematch', 'leave-game'];

  /* ---------- elements ---------- */

  var $ = function (id) { return document.getElementById(id); };
  var screens = { home: $('screen-home'), lobby: $('screen-lobby'), game: $('screen-game') };
  var lobbyBody = $('lobby-body');
  var gameBody = $('game-body');
  var connBanner = $('conn-banner');

  /* ---------- state ---------- */

  var state = null;
  var prevState = null;
  var seat = null;
  var roomCode = null;
  var joinedOnce = false;
  var socket = io({ transports: ['websocket', 'polling'] });

  var api = {
    emit: function (ev, data) { socket.emit(ev, data); },
    toast: toast
  };

  /* ---------- sound ---------- */

  var actx = null;
  function audio() {
    if (!actx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      actx = new AC();
    }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }

  function tone(freq, at, dur, type, vol) {
    var ctx = audio();
    if (!ctx) return;
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.value = freq;
    var t0 = ctx.currentTime + (at || 0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  var SOUNDS = {
    tap: function () { tone(520, 0, 0.06, 'sine', 0.05); },
    roll: function () { tone(300, 0, 0.05, 'square', 0.05); tone(390, 0.06, 0.05, 'square', 0.05); tone(470, 0.12, 0.07, 'square', 0.05); },
    move: function () { tone(620, 0, 0.08, 'triangle', 0.07); },
    capture: function () { tone(230, 0, 0.16, 'sawtooth', 0.07); tone(160, 0.09, 0.2, 'sawtooth', 0.06); },
    reveal: function () { tone(660, 0, 0.1, 'sine', 0.07); tone(880, 0.09, 0.14, 'sine', 0.06); },
    go: function () { tone(880, 0, 0.12, 'square', 0.07); },
    giggle: function () { tone(900, 0, 0.05, 'sine', 0.05); tone(1150, 0.06, 0.06, 'sine', 0.045); },
    win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, i * 0.1, 0.22, 'triangle', 0.07); }); },
    error: function () { tone(180, 0, 0.12, 'square', 0.05); }
  };

  function canSound() { return !!(state && state.settings.sound); }
  function sfx(name) {
    if (!canSound()) return;
    var fn = SOUNDS[name];
    if (fn) { try { fn(); } catch (e) {} }
  }
  function buzz(pattern) {
    if (!state || !state.settings.vibration) return;
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
  }

  /* ---------- ui helpers ---------- */

  function toast(msg, good) {
    var box = $('toasts');
    var el = document.createElement('div');
    el.className = 'toast' + (good ? ' good' : '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, 2900);
  }

  function showModal(html) {
    $('modal-card').innerHTML = html;
    $('modal').classList.remove('is-hidden');
    clearTimeout(showModal._t);
    showModal._t = setTimeout(hideModal, 4200);
  }
  function hideModal() { $('modal').classList.add('is-hidden'); }

  function showScreen(name) {
    Object.keys(screens).forEach(function (k) {
      screens[k].classList.toggle('is-hidden', k !== name);
    });
  }

  function snapshotInputs() {
    var map = {};
    document.querySelectorAll('input, textarea').forEach(function (el) {
      if (!el.id) return;
      map[el.id] = {
        v: el.value,
        start: el.selectionStart,
        end: el.selectionEnd,
        focus: document.activeElement === el
      };
    });
    return map;
  }
  function restoreInputs(map) {
    Object.keys(map).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var m = map[id];
      if (el.value !== m.v) el.value = m.v;
      if (m.focus) {
        el.focus({ preventScroll: true });
        try { el.setSelectionRange(m.start, m.end); } catch (e) {}
      }
    });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- identity screen ---------- */

  function buildIdentity() {
    var nameInput = $('my-name');
    nameInput.value = prefs.name || '';
    nameInput.addEventListener('input', function () {
      prefs.name = nameInput.value.slice(0, 18);
      savePrefs();
    });

    $('avatar-chips').innerHTML = AVATARS.map(function (a) {
      return '<button class="chip' + (prefs.avatar === a ? ' is-on' : '') + '" data-act="avatar" data-v="' + a + '" aria-label="Avatar ' + a + '">' + a + '</button>';
    }).join('');

    $('accent-swatches').innerHTML = ACCENTS.map(function (c) {
      return '<button class="swatch' + (prefs.accent === c ? ' is-on' : '') + '" data-act="accent" data-v="' + c + '" style="background:' + c + '" aria-label="Accent colour"></button>';
    }).join('');

    var codeInput = $('input-code');
    codeInput.addEventListener('input', function () {
      codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      $('home-error').textContent = '';
    });
    codeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') joinRoom(false);
    });
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); nameInput.blur(); }
    });
  }

  /* ---------- joining ---------- */

  function joinRoom(create) {
    $('home-error').textContent = '';
    var payload = {
      clientId: prefs.deviceId,
      name: prefs.name || '',
      avatar: prefs.avatar,
      accent: prefs.accent
    };
    if (create) payload.create = true;
    else {
      var code = $('input-code').value.trim().toUpperCase();
      if (code.length !== 4) {
        $('home-error').textContent = 'Enter the four-letter code.';
        sfx('error');
        return;
      }
      payload.code = code;
    }
    var btn = $('btn-start');
    btn.disabled = true;
    socket.emit('join', payload, function (res) {
      btn.disabled = false;
      if (!res || !res.ok) {
        $('home-error').textContent = (res && res.error) || 'Could not join. Try again.';
        sfx('error');
        return;
      }
      seat = res.seat;
      roomCode = res.code;
      joinedOnce = true;
      if (create && prefs.settings) socket.emit('settings', prefs.settings);
      buzz(12);
      sfx('tap');
    });
  }

  /* ---------- socket ---------- */

  socket.on('connect', function () {
    connBanner.classList.add('is-hidden');
    if (joinedOnce && roomCode) {
      socket.emit('join', {
        code: roomCode,
        clientId: prefs.deviceId,
        name: prefs.name || '',
        avatar: prefs.avatar,
        accent: prefs.accent
      }, function (res) {
        if (!res || !res.ok) {
          joinedOnce = false;
          state = null;
          seat = null;
          roomCode = null;
          showScreen('home');
          toast('That room has closed. Start a new one.');
        }
      });
    }
  });

  socket.on('disconnect', function () {
    connBanner.classList.remove('is-hidden');
  });

  socket.on('error:soft', function (msg) {
    toast(msg);
    sfx('error');
    buzz(30);
  });

  socket.on('city:unlocked', function (data) {
    var names = data.names || [];
    sfx('win');
    buzz([20, 40, 20, 40, 30]);
    var html = '<div class="big">🚗</div><h3>' + esc(names.join(' · ')) + ' unlocked</h3>' +
      '<p>' + data.km + ' km together. The roadtrip keeps going.</p>' +
      '<div class="modal-actions"><button class="btn btn-primary" data-act="close-modal">Keep going</button></div>';
    showModal(html);
  });

  socket.on('state', function (next) {
    prevState = state;
    state = next;
    seat = next.you;
    roomCode = next.code;
    if (next.settings) {
      prefs.settings = next.settings;
      savePrefs();
      applySettings(next.settings);
    }
    render();
    react(prevState, next);
  });

  /* ---------- settings application ---------- */

  function applySettings(s) {
    document.documentElement.dataset.theme = s.theme || 'warm';
    document.documentElement.classList.toggle('no-anim', s.animations === false);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', s.theme === 'peach' ? '#fff1e4' : s.theme === 'neon' ? '#0a0618' : '#191110');
  }

  function setSetting(patch) {
    var s = Object.assign({}, state ? state.settings : {}, patch);
    prefs.settings = s;
    savePrefs();
    applySettings(s);
    socket.emit('settings', patch);
  }

  /* ---------- lobby ---------- */

  function gameTiles() {
    return Games.list.map(function (g) {
      return '<button class="game-tile' + (g.wide ? ' wide' : '') + '" data-act="pick-game" data-game="' + g.id + '">' +
        '<span class="g-emoji">' + g.emoji + '</span>' +
        '<span style="display:flex;flex-direction:column;min-width:0">' +
        '<span class="g-name">' + g.name + '</span>' +
        '<span class="g-tag">' + g.tag + '</span></span></button>';
    }).join('');
  }

  function segBtn(act, value, label, icon, on, extra) {
    return '<button class="' + (on ? 'is-on' : '') + '" data-act="' + act + '" data-v="' + value + '">' +
      (icon ? '<span class="i">' + icon + '</span>' : '') + '<span>' + label + '</span>' + (extra || '') + '</button>';
  }

  function lobbyHTML(st) {
    var me = st.you, other = 1 - me;
    var bothJoined = st.players[0].joined && st.players[1].joined;
    var bothHere = bothJoined && st.players[0].connected && st.players[1].connected;
    var s = st.settings;

    var h = '';
    h += '<div class="room-head card">' +
      '<div><div class="eyebrow">Room code</div>' +
      '<button class="code-chip" data-act="copy-code" aria-label="Copy room code">' + st.code + '<small>tap to copy</small></button></div>' +
      '<div class="room-name-wrap">' +
      '<input class="room-name-input" id="room-name" data-act="room-name" maxlength="24" value="' + esc(s.roomName) + '" aria-label="Room name" />' +
      '<span>room name</span></div></div>';

    h += '<div class="players">';
    [0, 1].forEach(function (idx) {
      var p = st.players[idx];
      var isMe = idx === me;
      var cls = 'player-card' + (isMe ? ' is-you' : '') + (!p.joined ? ' is-empty' : '');
      h += '<div class="' + cls + '">' +
        '<div class="avatar" style="--pc:' + (p.accent || '#fff') + '">' + (p.avatar || '＋') + '</div>' +
        '<div class="player-name">' + (p.joined ? esc(p.name) : 'Waiting…') + '</div>' +
        '<div class="player-tag">' + (p.joined ? (isMe ? '<i class="dot' + (p.connected ? '' : ' off') + '"></i>you' : '<i class="dot' + (p.connected ? '' : ' off') + '"></i>partner') : 'no one yet') + '</div>' +
        '</div>';
      if (idx === 0) h += '<div class="vs">VS</div>';
    });
    h += '</div>';

    if (!bothJoined) {
      h += '<div class="wait-banner"><span class="spinner"></span><div>Waiting for your partner. Read out <b>' + st.code +
        '</b> — they enter it on their phone.</div></div>';
    } else if (!bothHere) {
      h += '<div class="wait-banner"><span class="spinner"></span><div>They slipped away. Games pause until their phone is back.</div></div>';
    }

    h += '<div class="section-title"><h2>The shelf</h2><span>7 games</span></div>';
    h += '<div class="games-grid">' + gameTiles() + '</div>';
    if (!bothHere) h += '<p class="tiny-note">Two phones, one room. Nothing starts until you are both here.</p>';

    /* roadtrip */
    var km = st.progress.km;
    var routeMax = st.routeMax;
    var pct = Math.max(2, Math.min(100, (km / routeMax) * 100));
    var nextCity = null;
    for (var i = 0; i < st.cities.length; i++) {
      if (km < st.cities[i].km) { nextCity = st.cities[i]; break; }
    }
    h += '<div class="roadtrip card">' +
      '<div class="roadtrip-top"><h2>Roadtrip, the two of you</h2><span class="km">' + km + ' km</span></div>' +
      '<div class="route">' +
      '<div class="route-line"></div>' +
      '<div class="route-fill" style="width:calc(' + pct + '% - 12px)"></div>' +
      '<div class="car" style="left:' + pct + '%">🚗</div>';
    st.cities.forEach(function (c, idx) {
      var unlocked = km >= c.km;
      var isNext = nextCity && nextCity.name === c.name;
      var left = st.cities.length === 1 ? 50 : 6 + (idx / (st.cities.length - 1)) * 88;
      h += '<div class="route-city' + (unlocked ? ' is-unlocked' : '') + (isNext ? ' is-next' : '') + '" style="left:' + left + '%">' +
        '<div class="city-dot"></div><div class="city-name">' + c.emoji + ' ' + c.name + '</div></div>';
    });
    h += '</div><div class="route-caption">' +
      (nextCity ? 'Next stop ' + nextCity.name + ' · ' + (nextCity.km - km) + ' km to go' : 'All five cities. Full roadtrip.') +
      '</div></div>';

    /* settings */
    h += '<details class="settings card"><summary><span>Customise</span><span class="chev">⌄</span></summary>' +
      '<div class="settings-body">' +
      '<div class="setting-group"><div class="setting-label">Theme</div><div class="seg">' +
      segBtn('theme', 'warm', 'Warm dark', '', s.theme === 'warm', '<span class="theme-dot warm"></span>') +
      segBtn('theme', 'peach', 'Peach light', '', s.theme === 'peach', '<span class="theme-dot peach"></span>') +
      segBtn('theme', 'neon', 'Neon night', '', s.theme === 'neon', '<span class="theme-dot neon"></span>') +
      '</div></div>' +

      '<div class="setting-group"><div class="setting-label">Ludo token colours</div><div class="chips">' +
      LUDO_PAIRS.map(function (pair, i) {
        var on = s.ludoColors[0] === pair[0] && s.ludoColors[1] === pair[1];
        return '<button class="chip' + (on ? ' is-on' : '') + '" style="width:auto;padding:0 10px;gap:5px" data-act="ludo-colors" data-i="' + i + '" aria-label="Token colour pair">' +
          '<i style="width:15px;height:15px;border-radius:50%;background:' + pair[0] + '"></i>' +
          '<i style="width:15px;height:15px;border-radius:50%;background:' + pair[1] + '"></i></button>';
      }).join('') + '</div></div>' +

      '<div class="setting-group"><div class="setting-label">Board skin</div><div class="seg">' +
      segBtn('board-skin', 'classic', 'Classic', '', s.boardSkin === 'classic') +
      segBtn('board-skin', 'walnut', 'Walnut', '', s.boardSkin === 'walnut') +
      segBtn('board-skin', 'pastel', 'Pastel', '', s.boardSkin === 'pastel') +
      '</div></div>' +

      '<div class="setting-group"><div class="setting-label">Dice</div><div class="seg">' +
      segBtn('dice-style', 'dots', 'Dots', '', s.diceStyle === 'dots') +
      segBtn('dice-style', 'numbers', 'Numbers', '', s.diceStyle === 'numbers') +
      '</div></div>' +

      '<div class="setting-group"><div class="setting-label">Feel</div>' +
      ['sound', 'vibration', 'animations'].map(function (k) {
        var label = k === 'sound' ? 'Sound' : k === 'vibration' ? 'Vibration' : 'Animations';
        return '<button class="toggle-row" style="width:100%" data-act="toggle" data-v="' + k + '" aria-pressed="' + s[k] + '">' +
          '<span>' + label + '</span><span class="switch' + (s[k] ? ' is-on' : '') + '"></span></button>';
      }).join('') + '</div>' +

      '<p class="tiny-note" style="text-align:left">Your name, face and colour live on this phone only. Theme and game skins are shared, so both screens match.</p>' +
      '</div></details>';

    h += '<div class="footer-note">No accounts. No strangers. Just the two of you.</div>';
    return h;
  }

  function renderLobby() {
    var snap = snapshotInputs();
    lobbyBody.innerHTML = lobbyHTML(state);
    restoreInputs(snap);
  }

  /* ---------- game screen ---------- */

  function renderGame() {
    var st = state;
    var head = Games.header(st);
    $('game-title').textContent = head.title;
    $('game-sub').textContent = head.sub || '';
    $('game-score').innerHTML = head.score || '';
    var snap = snapshotInputs();
    gameBody.innerHTML = Games.render(st);
    restoreInputs(snap);

    var other = 1 - st.you;
    var waiting = !(st.players[other].connected && st.players[other].joined);
    $('wait-overlay').classList.toggle('is-hidden', !waiting);
  }

  function render() {
    if (!state) {
      showScreen('home');
      return;
    }
    applySettings(state.settings);
    if (state.game) {
      showScreen('game');
      renderGame();
    } else {
      showScreen('lobby');
      renderLobby();
    }
  }

  /* ---------- reactive effects ---------- */

  function react(prev, next) {
    if (!prev || !next) return;
    var pg = prev.game, ng = next.game;
    if (!pg || !ng || pg.type !== ng.type) return;

    if (ng.type === 'ludo') {
      if (ng.dice !== null && ng.dice !== pg.dice) { sfx('roll'); buzz(18); }
      if (pg.tokens && JSON.stringify(pg.tokens) !== JSON.stringify(ng.tokens)) {
        var captured = false;
        for (var s = 0; s < 2; s++) {
          for (var i = 0; i < 4; i++) {
            if (pg.tokens[s][i] >= 0 && ng.tokens[s][i] === -1) captured = true;
          }
        }
        if (captured) { sfx('capture'); buzz([25, 30, 45]); }
        else { sfx('move'); buzz(10); }
      }
      if (pg.winner === null && ng.winner !== null) { sfx('win'); buzz([30, 50, 30, 50, 60]); }
    } else if (ng.type === 'c4') {
      if (pg.moves !== ng.moves) { sfx('move'); buzz(12); }
      if (pg.winner === null && ng.winner !== null) { sfx(ng.winner === 'draw' ? 'tap' : 'win'); buzz([20, 40, 20]); }
    } else if (ng.type === 'fries') {
      if (pg.phase === 'countdown' && ng.phase === 'go') { sfx('go'); buzz([40]); }
      if (pg.phase !== 'result' && ng.phase === 'result') {
        if (ng.winner === next.you) { sfx('win'); buzz([20, 30, 20]); }
        else { sfx('error'); buzz(40); }
      }
    } else if (ng.type === 'chameleon') {
      if ((ng.giggles || []).length > (pg.giggles || []).length) { sfx('giggle'); buzz(15); }
      if (pg.phase !== 'revealed' && ng.phase === 'revealed') { sfx(ng.winner === next.you ? 'win' : 'reveal'); buzz([25, 35, 25]); }
    } else {
      if (!pg.revealed && ng.revealed) { sfx('reveal'); buzz(14); }
    }
  }

  /* ---------- actions ---------- */

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.dataset.act;

    if (state && state.game && GAME_ACTS.indexOf(act) !== -1) {
      Games.action(act, el, state, api);
      if (act === 'fries-tap') { sfx('tap'); buzz(8); }
      else if (act !== 'ludo-roll') sfx('tap');
      return;
    }

    switch (act) {
      case 'start-room':
        prefs.name = ($('my-name').value || '').trim();
        savePrefs();
        joinRoom(true);
        break;
      case 'join-room':
        prefs.name = ($('my-name').value || '').trim();
        savePrefs();
        joinRoom(false);
        break;
      case 'avatar':
        prefs.avatar = el.dataset.v;
        savePrefs();
        document.querySelectorAll('#avatar-chips .chip').forEach(function (c) {
          c.classList.toggle('is-on', c.dataset.v === prefs.avatar);
        });
        if (joinedOnce && state) socket.emit('profile', { avatar: prefs.avatar });
        sfx('tap');
        break;
      case 'accent':
        prefs.accent = el.dataset.v;
        savePrefs();
        document.querySelectorAll('#accent-swatches .swatch').forEach(function (c) {
          c.classList.toggle('is-on', c.dataset.v === prefs.accent);
        });
        if (joinedOnce && state) socket.emit('profile', { accent: prefs.accent });
        sfx('tap');
        break;
      case 'copy-code':
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(roomCode).then(function () { toast('Code copied', true); }, function () { toast('Your code is ' + roomCode); });
        } else toast('Your code is ' + roomCode);
        break;
      case 'pick-game':
        socket.emit('game:start', { type: el.dataset.game });
        sfx('tap');
        break;
      case 'theme':
        setSetting({ theme: el.dataset.v });
        sfx('tap');
        break;
      case 'board-skin':
        setSetting({ boardSkin: el.dataset.v });
        sfx('tap');
        break;
      case 'dice-style':
        setSetting({ diceStyle: el.dataset.v });
        sfx('tap');
        break;
      case 'ludo-colors':
        var pair = LUDO_PAIRS[Number(el.dataset.i)];
        setSetting({ ludoColors: [pair[0], pair[1]] });
        sfx('tap');
        break;
      case 'toggle':
        var key = el.dataset.v;
        var val = !state.settings[key];
        setSetting((function () { var p = {}; p[key] = val; return p; })());
        if (key === 'vibration' && val) buzz(20);
        if (key === 'sound' && val) sfx('tap');
        break;
      case 'close-modal':
        hideModal();
        break;
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    if (el.dataset.act === 'room-name' && state) {
      var v = el.value.trim().slice(0, 24) || 'Our little world';
      setSetting({ roomName: v });
      el.value = v;
    }
  });

  document.addEventListener('input', function (e) {
    if (e.target.id === 'my-name') {
      prefs.name = e.target.value.slice(0, 18);
      savePrefs();
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'pt-answer') {
      e.preventDefault();
      var btn = document.querySelector('[data-act="prompt-send"]');
      if (btn) btn.click();
    }
    if (e.key === 'Escape') hideModal();
  });

  $('modal').addEventListener('click', function (e) {
    if (e.target === $('modal')) hideModal();
  });

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && socket.disconnected) socket.connect();
  });

  /* ---------- boot ---------- */

  buildIdentity();
  applySettings(prefs.settings || { theme: 'warm', animations: true });
  showScreen('home');
  window.__saath = { name: APP, state: function () { return state; } };
})();
