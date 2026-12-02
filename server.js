'use strict';

const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const MAX_PLAYERS = 16;
const WORLD_LIMIT = 43;
const MOVE_SPEED = 12;
const SHOT_COOLDOWN_MS = 180;
const HIT_RANGE = 48;
const HIT_RADIUS = 1.45;
const DAMAGE = 34;
const RESPAWN_MS = 2500;

const SPAWNS = [
  [-31, -31], [31, 31], [-31, 31], [31, -31],
  [0, 34], [0, -34], [34, 0], [-34, 0]
];

const OBSTACLES = [
  { x: -17, z: -13, sx: 12, sz: 5 },
  { x: 19, z: 13, sx: 13, sz: 5 },
  { x: 17, z: -22, sx: 12, sz: 5 },
  { x: -19, z: 23, sx: 10, sz: 5 },
  { x: 0, z: 0, sx: 8, sz: 4 },
  { x: 1, z: -16, sx: 3, sz: 3 },
  { x: 29, z: -3, sx: 3, sz: 3 },
  { x: -29, z: 9, sx: 3, sz: 3 },
  { x: 9, z: 31, sx: 3, sz: 3 }
];

const app = express();
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0
}));

const players = new Map();

app.get('/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    game: 'MKX FPS ONLINE',
    version: '0.2.0',
    players: players.size,
    maxPlayers: MAX_PLAYERS,
    uptime: Math.round(process.uptime())
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 1e5
});

function clamp(value, min, max) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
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

function randomSpawn() {
  return SPAWNS[Math.floor(Math.random() * SPAWNS.length)];
}

function isBlocked(x, z, radius = 0.55) {
  if (Math.abs(x) > WORLD_LIMIT || Math.abs(z) > WORLD_LIMIT) return true;
  return OBSTACLES.some((o) =>
    Math.abs(x - o.x) < o.sx / 2 + radius &&
    Math.abs(z - o.z) < o.sz / 2 + radius
  );
}

function segmentHitsBox(ax, az, bx, bz, box) {
  const minX = box.x - box.sx / 2 - 0.12;
  const maxX = box.x + box.sx / 2 + 0.12;
  const minZ = box.z - box.sz / 2 - 0.12;
  const maxZ = box.z + box.sz / 2 + 0.12;
  const dx = bx - ax;
  const dz = bz - az;
  let tMin = 0;
  let tMax = 1;

  for (const [origin, delta, min, max] of [
    [ax, dx, minX, maxX],
    [az, dz, minZ, maxZ]
  ]) {
    if (Math.abs(delta) < 1e-8) {
      if (origin < min || origin > max) return false;
      continue;
    }
    let t1 = (min - origin) / delta;
    let t2 = (max - origin) / delta;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }
  return tMax > 0.015 && tMin < 0.985;
}

function hasLineOfSight(attacker, target) {
  return !OBSTACLES.some((box) =>
    segmentHitsBox(attacker.x, attacker.z, target.x, target.z, box)
  );
}

function findShotTarget(attacker, claimedTargetId, roster = players) {
  const target = roster.get(String(claimedTargetId || ''));
  if (!target || target.id === attacker.id || target.hp <= 0) return null;

  const dx = target.x - attacker.x;
  const dz = target.z - attacker.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.1 || distance > HIT_RANGE) return null;

  // Three.js camera forward on the ground plane for YXZ yaw.
  const forwardX = -Math.sin(attacker.yaw);
  const forwardZ = -Math.cos(attacker.yaw);
  const along = dx * forwardX + dz * forwardZ;
  const lateral = Math.abs(dx * forwardZ - dz * forwardX);

  if (along <= 0 || along > HIT_RANGE || lateral > HIT_RADIUS) return null;
  if (!hasLineOfSight(attacker, target)) return null;
  return target;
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

    const spawn = randomSpawn();
    const p = {
      id: socket.id,
      name: cleanName(payload.name),
      x: spawn[0],
      z: spawn[1],
      yaw: 0,
      hp: 100,
      kills: 0,
      deaths: 0,
      lastShot: 0,
      lastStateAt: Date.now()
    };

    players.set(socket.id, p);
    socket.emit('joined', { id: socket.id, player: snapshot(p) });
    socket.broadcast.emit('playerJoined', snapshot(p));
    publishRoster();
    publishScoreboard();
  });

  socket.on('state', (data = {}) => {
    const p = players.get(socket.id);
    if (!p || p.hp <= 0) return;

    const x = Number(data.x);
    const z = Number(data.z);
    const yaw = Number(data.yaw);
    if (![x, z, yaw].every(Number.isFinite)) return;

    const now = Date.now();
    const elapsed = Math.max(0.05, Math.min(0.5, (now - p.lastStateAt) / 1000));
    const maxDistance = MOVE_SPEED * elapsed + 0.8;
    if (Math.hypot(x - p.x, z - p.z) > maxDistance) {
      socket.emit('stateRejected', snapshot(p));
      p.lastStateAt = now;
      return;
    }
    if (isBlocked(x, z)) {
      socket.emit('stateRejected', snapshot(p));
      p.lastStateAt = now;
      return;
    }

    p.x = clamp(x, -WORLD_LIMIT, WORLD_LIMIT);
    p.z = clamp(z, -WORLD_LIMIT, WORLD_LIMIT);
    p.yaw = clamp(yaw, -Math.PI * 4, Math.PI * 4);
    p.lastStateAt = now;

    socket.broadcast.volatile.emit('playerMoved', {
      id: p.id, x: p.x, z: p.z, yaw: p.yaw, hp: p.hp
    });
  });

  socket.on('fire', (data = {}) => {
    const attacker = players.get(socket.id);
    if (!attacker || attacker.hp <= 0) return;

    const now = Date.now();
    if (now - attacker.lastShot < SHOT_COOLDOWN_MS) return;
    attacker.lastShot = now;

    const target = findShotTarget(attacker, data.targetId);
    if (!target) return;

    target.hp = Math.max(0, target.hp - DAMAGE);
    io.emit('playerHit', {
      attackerId: attacker.id,
      targetId: target.id,
      damage: DAMAGE,
      hp: target.hp
    });

    if (target.hp === 0) {
      attacker.kills += 1;
      target.deaths += 1;
      io.emit('playerEliminated', {
        attackerId: attacker.id,
        targetId: target.id,
        attackerName: attacker.name,
        targetName: target.name
      });
      publishScoreboard();

      setTimeout(() => {
        const current = players.get(target.id);
        if (!current || current.hp > 0) return;
        const spawn = randomSpawn();
        current.hp = 100;
        current.x = spawn[0];
        current.z = spawn[1];
        current.yaw = 0;
        current.lastStateAt = Date.now();
        io.emit('playerRespawned', snapshot(current));
        publishRoster();
      }, RESPAWN_MS);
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

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('MKX FPS ONLINE ouvindo na porta ' + PORT);
  });
}

module.exports = {
  app, server, players, cleanName, isBlocked, findShotTarget,
  segmentHitsBox, hasLineOfSight, constants: {
    MAX_PLAYERS, MOVE_SPEED, SHOT_COOLDOWN_MS, HIT_RANGE, HIT_RADIUS, DAMAGE
  }
};
