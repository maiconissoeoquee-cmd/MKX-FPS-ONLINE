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
