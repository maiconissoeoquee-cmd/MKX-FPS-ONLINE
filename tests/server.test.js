'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanName, isBlocked, findShotTarget, segmentHitsBox } = require('../server');

test('player names are normalized and bounded', () => {
  assert.equal(cleanName('  Maicon <script>  '), 'Maicon script');
  assert.equal(cleanName(''), 'Soldado');
  assert.equal(cleanName('A'.repeat(30)).length, 16);
});

test('server collision map blocks arena obstacles and keeps valid lanes open', () => {
  assert.equal(isBlocked(0, 0), true);
  assert.equal(isBlocked(50, 0), true);
  assert.equal(isBlocked(0, 40), false);
});

test('segment collision detects cover between shooter and target', () => {
  assert.equal(segmentHitsBox(0, 10, 0, -10, { x: 0, z: 0, sx: 8, sz: 4 }), true);
  assert.equal(segmentHitsBox(0, 10, 0, 8, { x: 0, z: 0, sx: 8, sz: 4 }), false);
});

test('server accepts a target only when it is in front and in the shot lane', () => {
  const shooter = { id: 'a', x: 0, z: 40, yaw: 0 };
  const target = { id: 'b', x: 0, z: 30, hp: 100 };
  const players = new Map([['a', shooter], ['b', target]]);
  assert.equal(findShotTarget(shooter, 'b', players), target);
  target.x = 8;
  assert.equal(findShotTarget(shooter, 'b', players), null);
  target.x = 0;
  target.z = 44;
  assert.equal(findShotTarget(shooter, 'b', players), null);
  target.z = 30;
  target.hp = 0;
  assert.equal(findShotTarget(shooter, 'b', players), null);
});

test('server rejects shots through solid cover', () => {
  const shooter = { id: 'a', x: 0, z: 10, yaw: 0 };
  const target = { id: 'b', x: 0, z: -10, hp: 100 };
  const players = new Map([['a', shooter], ['b', target]]);
  assert.equal(findShotTarget(shooter, 'b', players), null);
});


test('Socket.IO multiplayer joins players and prevents duplicate elimination', async (t) => {
  const { io } = require('socket.io-client');
  const { server, players } = require('../server');
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  const url = 'http://127.0.0.1:' + address.port;
  const a = io(url, { transports: ['websocket'], reconnection: false });
  const b = io(url, { transports: ['websocket'], reconnection: false });
  t.after(async () => {
    a.disconnect();
    b.disconnect();
    for (const id of [a.id, b.id]) if (id) players.delete(id);
    await new Promise((resolve) => server.close(resolve));
  });

  const waitFor = (socket, event) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for ' + event)), 5000);
    socket.once(event, (value) => { clearTimeout(timer); resolve(value); });
  });
  const joinedA = waitFor(a, 'joined');
  const joinedB = waitFor(b, 'joined');
  await Promise.all([waitFor(a, 'connect'), waitFor(b, 'connect')]);
  a.emit('join', { name: 'Atacante' });
  b.emit('join', { name: 'Alvo' });
  const [entryA, entryB] = await Promise.all([joinedA, joinedB]);
  assert.ok(entryA.id);
  assert.ok(entryB.id);

  const shooter = players.get(entryA.id);
  const target = players.get(entryB.id);
  Object.assign(shooter, { x: 0, z: 40, yaw: 0, lastShot: 0 });
  Object.assign(target, { x: 0, z: 30, hp: 34 });

  const eliminated = waitFor(a, 'playerEliminated');
  a.emit('fire', { targetId: target.id });
  const result = await eliminated;
  assert.equal(result.attackerId, shooter.id);
  assert.equal(result.targetId, target.id);
  assert.equal(shooter.kills, 1);
  assert.equal(target.hp, 0);

  await new Promise((resolve) => setTimeout(resolve, 200));
  a.emit('fire', { targetId: target.id });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(shooter.kills, 1);
});
