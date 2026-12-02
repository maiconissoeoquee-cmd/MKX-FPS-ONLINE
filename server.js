'use strict';

const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 16;
const LIMIT = 39;
const SHOT_COOLDOWN = 145;
const HIT_RANGE = 48;
const DAMAGE = 34;

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

const players = new Map();

app.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    game: 'MKX FPS ONLINE',
    players: players.size,
    uptime: Math.round(process.uptime())
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN || true, methods: ['GET', 'POST'] },
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e5
});

function clamp(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : 0;
}

function cleanName(value) {
  const name = String(value || 'Soldado')
    .replace(/[^\p{L}\p{N} _.-]/gu, '')
    .trim()
    .slice(0, 16);
  return name || 'Soldado';
}

function snapshot(p) {
  return {
    id: p.id, name: p.name, x: p.x, z: p.z, yaw: p.yaw,
    hp: p.hp, kills: p.kills, deaths: p.deaths
  };
}

function publishRoster() {
  io.emit('roster', Array.from(players.values(), snapshot));
}

function publishScoreboard() {
  const rows = Array.from(players.values(), snapshot)
    .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  io.emit('scoreboard', rows);
}

io.on('connection', (socket) => {
  socket.emit('serverInfo', { maxPlayers: MAX_PLAYERS });

  socket.on('join', (payload = {}) => {
    if (players.has(socket.id)) return;
    if (players.size >= MAX_PLAYERS) {
      socket.emit('joinError', 'A sala está cheia. Tente novamente mais tarde.');
      return;
    }

    const spawns = [
      [-31, -31], [31, 31], [-31, 31], [31, -31],
      [0, 34], [0, -34], [34, 0], [-34, 0]
    ];
    const spawn = spawns[Math.floor(Math.random() * spawns.length)];
    const p = {
      id: socket.id, name: cleanName(payload.name),
      x: spawn[0], z: spawn[1], yaw: 0, hp: 100,
      kills: 0, deaths: 0, lastShot: 0
    };
    players.set(socket.id, p);
    socket.emit('joined', { id: socket.id, player: snapshot(p) });
    socket.broadcast.emit('playerJoined', snapshot(p));
    publishRoster();
    publishScoreboard();
  });

  socket.on('state', (data = {}) => {
    const p = players.get(socket.id);
    if (!p) return;
    p.x = clamp(data.x, -LIMIT, LIMIT);
    p.z = clamp(data.z, -LIMIT, LIMIT);
    p.yaw = clamp(data.yaw, -Math.PI * 4, Math.PI * 4);
    socket.broadcast.volatile.emit('playerMoved', {
      id: p.id, x: p.x, z: p.z, yaw: p.yaw
    });
  });

  socket.on('fire', (data = {}) => {
    const attacker = players.get(socket.id);
    const target = players.get(String(data.targetId || ''));
    if (!attacker || !target || target.id === attacker.id) return;

    const now = Date.now();
    if (now - attacker.lastShot < SHOT_COOLDOWN) return;
    attacker.lastShot = now;

    const distance = Math.hypot(attacker.x - target.x, attacker.z - target.z);
    if (distance > HIT_RANGE) return;

    target.hp = Math.max(0, target.hp - DAMAGE);
    io.emit('playerHit', {
      attackerId: attacker.id, targetId: target.id,
      damage: DAMAGE, hp: target.hp
    });

    if (target.hp === 0) {
      attacker.kills += 1;
      target.deaths += 1;
      io.emit('playerEliminated', {
        attackerId: attacker.id, targetId: target.id,
        attackerName: attacker.name, targetName: target.name
      });
      publishScoreboard();

      setTimeout(() => {
        const current = players.get(target.id);
        if (!current) return;
        const spawn = spawnsForRespawn();
        current.hp = 100;
        current.x = spawn[0];
        current.z = spawn[1];
        io.emit('playerRespawned', snapshot(current));
        publishRoster();
      }, 2500);
    }
  });

  socket.on('disconnect', () => {
    if (!players.has(socket.id)) return;
    players.delete(socket.id);
    io.emit('playerLeft', socket.id);
    publishRoster();
    publishScoreboard();
  });
});

function spawnsForRespawn() {
  const points = [[-31, -31], [31, 31], [-31, 31], [31, -31], [0, 34], [0, -34]];
  return points[Math.floor(Math.random() * points.length)];
}

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('MKX FPS ONLINE ouvindo na porta ' + PORT);
  });
}

module.exports = { app, server, players };
