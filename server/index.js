/* Saath — two phones, one room. Express + Socket.IO, in-memory rooms. */
'use strict';

var path = require('path');
var http = require('http');
var express = require('express');
var { Server } = require('socket.io');

var content = require('./content');
var games = require('./games');
var ludo = require('./ludo');
var APP_NAME = 'Saath';

var PORT = process.env.PORT || 3000;
var ROOM_TTL = 2 * 60 * 60 * 1000; // ~2 hours of inactivity
var LOGO = APP_NAME;

var app = express();
var server = http.createServer(app);
var io = new Server(server, { serveClient: true, pingTimeout: 25000 });

app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: 0 }));
app.get('/healthz', function (req, res) { res.json({ ok: true, rooms: rooms.size }); });
app.get('*', function (req, res) {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

/* ---------------- rooms ---------------- */

var rooms = new Map();
var CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O to avoid reading mistakes

function makeCode() {
  var code;
  do {
    code = '';
    for (var i = 0; i < 4; i++) code += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)];
  } while (rooms.has(code));
  return code;
}

var DEFAULT_SETTINGS = {
  roomName: 'Our little world',
  theme: 'warm',
  ludoColors: ['#e8845b', '#f2c14e'],
  boardSkin: 'classic',
  diceStyle: 'dots',
  sound: true,
  vibration: true,
  animations: true
};

function makeRoom(code) {
  var room = {
    code: code,
    createdAt: Date.now(),
    lastActive: Date.now(),
    seats: [
      { clientId: null, name: 'Player 1', avatar: '🦊', accent: '#f0a35e', socketId: null, connected: false },
      { clientId: null, name: 'Player 2', avatar: '🐼', accent: '#7fc8b8', socketId: null, connected: false }
    ],
    settings: Object.assign({}, DEFAULT_SETTINGS),
    progress: { km: 0 },
    game: null,
    timers: {}
  };
  rooms.set(code, room);
  return room;
}

function touch(room) { room.lastActive = Date.now(); }

function bothHere(room) {
  return !!(room.seats[0].clientId && room.seats[1].clientId);
}

function bothConnected(room) {
  return room.seats[0].connected && room.seats[1].connected;
}

function publicRoom(room, seat) {
  return {
    code: room.code,
    you: seat,
    appName: APP_NAME,
    players: room.seats.map(function (s) {
      return {
        name: s.name,
        avatar: s.avatar,
        accent: s.accent,
        connected: s.connected,
        joined: !!s.clientId
      };
    }),
    settings: room.settings,
    progress: { km: room.progress.km },
    cities: content.cities,
    routeMax: content.routeMax,
    game: games.view(room.game, seat),
    serverNow: Date.now()
  };
}

function emitState(room) {
  room.seats.forEach(function (s, i) {
    if (s.socketId) io.to(s.socketId).emit('state', publicRoom(room, i));
  });
}

function clearTimers(room) {
  Object.keys(room.timers).forEach(function (k) {
    clearTimeout(room.timers[k]);
    delete room.timers[k];
  });
}

function scheduleFries(room) {
  clearTimers(room);
  var g = room.game;
  if (!g || g.type !== 'fries') return;
  var delay = Math.max(50, g.goAt - Date.now());
  room.timers.go = setTimeout(function () {
    if (room.game !== g) return;
    if (games.fries.go(g)) {
      emitState(room);
      room.timers.deadline = setTimeout(function () {
        if (room.game !== g) return;
        if (games.fries.timeout(g)) emitState(room);
      }, 5000);
    }
  }, delay);
}

/* ---------------- socket ---------------- */

function ctxOf(socket) {
  var room = rooms.get(socket.data.code);
  if (!room) return null;
  var seat = socket.data.seat;
  if (!room.seats[seat] || room.seats[seat].clientId !== socket.data.clientId) return null;
  return { room: room, seat: seat };
}

function progress(room, km) {
  var unlocked = games.bump(room, km);
  if (unlocked.length) {
    room.seats.forEach(function (s) {
      if (s.socketId) io.to(s.socketId).emit('city:unlocked', { names: unlocked, km: room.progress.km });
    });
  }
}

io.on('connection', function (socket) {
  socket.on('join', function (payload, ack) {
    ack = typeof ack === 'function' ? ack : function () {};
    payload = payload || {};
    var requested = String(payload.code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    var clientId = String(payload.clientId || '').slice(0, 64);
    if (!clientId) return ack({ ok: false, error: 'Something went wrong on this device. Reload.' });

    var room = requested ? rooms.get(requested) : null;
    if (!room) {
      if (!payload.create) {
        return ack({ ok: false, error: requested.length !== 4 ? 'Room codes are four letters.' : 'No room with that code. Check the letters?' });
      }
      room = makeRoom(makeCode());
      room.seats[0].clientId = clientId;
    }

    // Same device rejoining its seat.
    var seat = -1;
    for (var i = 0; i < 2; i++) {
      if (room.seats[i].clientId === clientId) seat = i;
    }
    if (seat === -1) {
      // Take any free seat (never joined, or partner disconnected).
      for (var j = 0; j < 2; j++) {
        if (!room.seats[j].clientId) { seat = j; break; }
      }
      if (seat === -1) {
        for (var k = 0; k < 2; k++) {
          if (!room.seats[k].connected) { seat = k; break; }
        }
      }
      if (seat === -1) return ack({ ok: false, error: 'That room already has two phones in it.' });
      room.seats[seat].clientId = clientId;
      room.seats[seat].name = 'Player ' + (seat + 1);
    }

    // Kick any stale socket sitting in this seat.
    var prev = room.seats[seat].socketId;
    if (prev && prev !== socket.id) {
      var old = io.sockets.sockets.get(prev);
      if (old) old.disconnect(true);
    }

    var s = room.seats[seat];
    s.socketId = socket.id;
    s.connected = true;
    if (typeof payload.name === 'string' && payload.name.trim()) s.name = payload.name.trim().slice(0, 18);
    if (typeof payload.avatar === 'string' && payload.avatar) s.avatar = payload.avatar.slice(0, 8);
    if (typeof payload.accent === 'string') s.accent = payload.accent.slice(0, 16);

    socket.data.code = room.code;
    socket.data.seat = seat;
    socket.data.clientId = clientId;
    socket.join(room.code);
    touch(room);

    ack({ ok: true, seat: seat, code: room.code, appName: LOGO });
    emitState(room);
    if (bothConnected(room) && room.seats[1].clientId) {
      room.seats.forEach(function (p, idx) {
        if (p.socketId) io.to(p.socketId).emit('presence', { bothHere: true, joinedSeat: seat });
      });
    }
  });

  socket.on('profile', function (p) {
    var c = ctxOf(socket); if (!c) return;
    var s = c.room.seats[c.seat];
    if (p && typeof p.name === 'string' && p.name.trim()) s.name = p.name.trim().slice(0, 18);
    if (p && typeof p.avatar === 'string' && p.avatar) s.avatar = p.avatar.slice(0, 8);
    if (p && typeof p.accent === 'string') s.accent = p.accent.slice(0, 16);
    touch(c.room);
    emitState(c.room);
  });

  socket.on('settings', function (patch) {
    var c = ctxOf(socket); if (!c) return;
    var st = c.room.settings;
    if (!patch || typeof patch !== 'object') return;
    if (typeof patch.roomName === 'string') st.roomName = patch.roomName.trim().slice(0, 24) || 'Our little world';
    if (['warm', 'peach', 'neon'].indexOf(patch.theme) !== -1) st.theme = patch.theme;
    if (['classic', 'walnut', 'pastel'].indexOf(patch.boardSkin) !== -1) st.boardSkin = patch.boardSkin;
    if (['dots', 'numbers'].indexOf(patch.diceStyle) !== -1) st.diceStyle = patch.diceStyle;
    if (Array.isArray(patch.ludoColors) && patch.ludoColors.length === 2) {
      st.ludoColors = patch.ludoColors.map(function (col) { return String(col).slice(0, 16); });
    }
    ['sound', 'vibration', 'animations'].forEach(function (k) {
      if (typeof patch[k] === 'boolean') st[k] = patch[k];
    });
    touch(c.room);
    emitState(c.room);
  });

  socket.on('game:start', function (payload) {
    var c = ctxOf(socket); if (!c) return;
    var room = c.room;
    if (!bothConnected(room)) return socket.emit('error:soft', 'Both phones need to be here before you start.');
    var type = payload && payload.type;
    clearTimers(room);
    var g = games.createGame(room, type, payload || {});
    if (!g) return socket.emit('error:soft', 'That game is not on the shelf yet.');
    room.game = g;
    touch(room);
    if (type === 'fries') scheduleFries(room);
    emitState(room);
  });

  socket.on('game:leave', function () {
    var c = ctxOf(socket); if (!c) return;
    clearTimers(c.room);
    c.room.game = null;
    touch(c.room);
    emitState(c.room);
  });

  socket.on('ludo:roll', function () {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'ludo') return;
    var r = ludo.roll(c.room.game, c.seat);
    if (r.error) return socket.emit('error:soft', r.error);
    emitState(c.room);
  });

  socket.on('ludo:move', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'ludo') return;
    var r = ludo.move(c.room.game, c.seat, payload && payload.token);
    if (r.error) return socket.emit('error:soft', r.error);
    touch(c.room);
    if (r.won) progress(c.room, 40);
    emitState(c.room);
  });

  socket.on('ludo:pass', function () {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'ludo') return;
    var r = ludo.pass(c.room.game, c.seat);
    if (r.error) return socket.emit('error:soft', r.error);
    emitState(c.room);
  });

  socket.on('c4:drop', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'c4') return;
    var g = c.room.game;
    var wasOver = g.winner !== null;
    var r = games.c4.drop(g, c.seat, payload && payload.col);
    if (r.error) return socket.emit('error:soft', r.error);
    touch(c.room);
    if (!wasOver && g.winner !== null) progress(c.room, g.winner === 'draw' ? 6 : 14);
    emitState(c.room);
  });

  socket.on('prompt:answer', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game) return;
    var g = c.room.game;
    if (['nhie', 'wmlt', 'pillow'].indexOf(g.type) === -1) return;
    var wasRevealed = g.revealed;
    var r = games.prompt.answer(g, c.seat, payload && payload.value);
    if (r.error) return socket.emit('error:soft', r.error);
    touch(c.room);
    if (!wasRevealed && g.revealed) progress(c.room, 4);
    emitState(c.room);
  });

  socket.on('prompt:next', function () {
    var c = ctxOf(socket); if (!c || !c.room.game) return;
    var g = c.room.game;
    if (['nhie', 'wmlt', 'pillow'].indexOf(g.type) === -1) return;
    games.prompt.next(g);
    touch(c.room);
    emitState(c.room);
  });

  socket.on('prompt:deck', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game) return;
    var g = c.room.game;
    if (['nhie', 'wmlt', 'pillow'].indexOf(g.type) === -1) return;
    var r = games.prompt.deck(g, c.seat, payload && payload.deck);
    if (r.error) return socket.emit('error:soft', r.error);
    emitState(c.room);
  });

  socket.on('fries:tap', function () {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'fries') return;
    var g = c.room.game;
    var r = games.fries.tap(g, c.seat, Date.now());
    if (r.error) return socket.emit('error:soft', r.error);
    touch(c.room);
    if (g.phase === 'result') progress(c.room, 2);
    emitState(c.room);
  });

  socket.on('fries:next', function () {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'fries') return;
    var g = c.room.game;
    if (g.phase !== 'result' || g.done) return;
    g.round++;
    games.fries.arm(g, 2000 + Math.floor(Math.random() * 3000));
    clearTimers(c.room);
    scheduleFries(c.room);
    emitState(c.room);
  });

  socket.on('cham:pick', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'chameleon') return;
    var g = c.room.game;
    var wasOver = g.phase === 'revealed';
    var r = games.cham.pick(g, c.seat, payload && payload.spotId);
    if (r.error) return socket.emit('error:soft', r.error);
    if (!wasOver) touch(c.room);
    emitState(c.room);
  });

  socket.on('cham:tap', function (payload) {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'chameleon') return;
    var g = c.room.game;
    var r = games.cham.tap(g, c.seat, payload && payload.spotId);
    if (r.error) return socket.emit('error:soft', r.error);
    touch(c.room);
    if (g.phase === 'revealed') progress(c.room, 7);
    emitState(c.room);
  });

  socket.on('cham:next', function () {
    var c = ctxOf(socket); if (!c || !c.room.game || c.room.game.type !== 'chameleon') return;
    var g = c.room.game;
    if (g.phase !== 'revealed') return;
    games.cham.next(g);
    emitState(c.room);
  });

  socket.on('disconnect', function () {
    var c = ctxOf(socket); if (!c) return;
    var s = c.room.seats[c.seat];
    if (s.socketId === socket.id) {
      s.connected = false;
      s.socketId = null;
    }
    clearTimers(c.room);
    touch(c.room);
    emitState(c.room);
  });
});

setInterval(function () {
  var now = Date.now();
  rooms.forEach(function (room, code) {
    if (now - room.lastActive > ROOM_TTL) {
      clearTimers(room);
      rooms.delete(code);
    }
  });
}, 60 * 1000).unref();

server.listen(PORT, '0.0.0.0', function () {
  console.log(APP_NAME + ' listening on http://0.0.0.0:' + PORT);
});
