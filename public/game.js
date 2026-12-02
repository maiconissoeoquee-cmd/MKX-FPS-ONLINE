import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js';

const $ = (id) => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x82969a);
scene.fog = new THREE.Fog(0x82969a, 30, 95);

const camera = new THREE.PerspectiveCamera(76, innerWidth / innerHeight, 0.1, 180);
camera.rotation.order = 'YXZ';
camera.position.set(0, 1.72, 24);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: !isTouch, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.35 : 1.8));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = !isTouch;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('game-canvas').appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xb9d7dc, 0x27343a, 2.1));
const sun = new THREE.DirectionalLight(0xffe4c2, 2.2);
sun.position.set(-24, 42, 18);
sun.castShadow = !isTouch;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -48;
sun.shadow.camera.right = 48;
sun.shadow.camera.top = 48;
sun.shadow.camera.bottom = -48;
scene.add(sun);

const solids = [];
const bots = [];
const remotes = new Map();
const tracers = [];
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const keys = new Set();
const player = { x: 0, z: 24 };
const moveInput = { x: 0, y: 0 };
let yaw = 0, pitch = 0, health = 100, kills = 0, ammo = 30, reserve = 120;
let mode = 'practice', running = false, socket = null, myId = null;
let fireCooldown = 0, sendCooldown = 0, reloadTimer = 0, reloading = false;
let velocityY = 0, grounded = true, mouseLocked = false, lookId = null, joyId = null;
let lookX = 0, lookY = 0, scoreOpen = false, damageFlash = 0;

const metal = new THREE.MeshStandardMaterial({ color: 0x334952, metalness: 0.62, roughness: 0.48 });
const blue = new THREE.MeshStandardMaterial({ color: 0x24515b, metalness: 0.5, roughness: 0.68 });
const rust = new THREE.MeshStandardMaterial({ color: 0x79513a, metalness: 0.35, roughness: 0.78 });
const dark = new THREE.MeshStandardMaterial({ color: 0x111b20, metalness: 0.65, roughness: 0.42 });
const skin = new THREE.MeshStandardMaterial({ color: 0x9b765e, roughness: 0.9 });
const red = new THREE.MeshStandardMaterial({ color: 0x7f3430, roughness: 0.8 });
const steel = new THREE.MeshStandardMaterial({ color: 0x68777b, metalness: 0.15, roughness: 0.95 });

function addBox(x, y, z, sx, sy, sz, material, solid = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !isTouch;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (solid) solids.push({ x, z, sx, sz });
  return mesh;
}

function buildArena() {
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 0x59666a, roughness: 0.96 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.08;
  floor.receiveShadow = true;
  scene.add(floor);

  const gridPoints = [];
  for (let i = -45; i <= 45; i += 5) {
    gridPoints.push(-45, 0.006, i, 45, 0.006, i, i, 0.006, -45, i, 0.006, 45);
  }
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPoints, 3));
  scene.add(new THREE.LineSegments(gridGeo, new THREE.LineBasicMaterial({ color: 0x87999a, transparent: true, opacity: 0.22 })));

  const concrete = new THREE.MeshStandardMaterial({ color: 0x52636a, roughness: 0.86 });
  addBox(0, 3, -46, 94, 6, 2, concrete);
  addBox(0, 3, 46, 94, 6, 2, concrete);
  addBox(-46, 3, 0, 2, 6, 94, concrete);
  addBox(46, 3, 0, 2, 6, 94, concrete);

  addBox(-17, 1.5, -13, 12, 3, 5, blue);
  addBox(19, 1.5, 13, 13, 3, 5, blue);
  addBox(17, 1.5, -22, 12, 3, 5, rust);
  addBox(-19, 1.5, 23, 10, 3, 5, rust);
  addBox(0, 1.1, 0, 8, 2.2, 4, metal);
  addBox(1, 0.9, -16, 3, 1.8, 3, steel);
  addBox(29, 0.9, -3, 3, 1.8, 3, steel);
  addBox(-29, 0.9, 9, 3, 1.8, 3, steel);
  addBox(9, 0.9, 31, 3, 1.8, 3, steel);

  for (let i = 0; i < 6; i++) {
    const x = -32 + i * 13;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 8, 8), dark);
    pole.position.set(x, 4, -35);
    scene.add(pole);
    const lamp = new THREE.PointLight(0x9ce5e8, 0.8, 18);
    lamp.position.set(x, 7.5, -35);
    scene.add(lamp);
  }
}

function buildRifle() {
  const rifle = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.82), dark);
  body.position.set(0, 0, -0.38);
  rifle.add(body);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.72, 10), metal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.015, -0.98);
  rifle.add(barrel);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.18, 0.38), dark);
  stock.position.set(0, -0.015, 0.19);
  rifle.add(stock);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.17), dark);
  grip.position.set(0, -0.21, -0.15);
  rifle.add(grip);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.2), new THREE.MeshStandardMaterial({ color: 0x45bbc5, emissive: 0x102b30 }));
  sight.position.set(0, 0.14, -0.35);
  rifle.add(sight);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.22), skin);
  hand.position.set(0.12, -0.1, -0.35);
  rifle.add(hand);
  rifle.position.set(0.34, -0.34, -0.62);
  camera.add(rifle);
  const flash = new THREE.PointLight(0x9cf5ff, 0, 4);
  flash.position.set(0, 0, -1.3);
  rifle.add(flash);
  return { rifle, flash };
}
const rifle = buildRifle();

function makeActor(x, z, name, isBot, id) {
  const root = new THREE.Group();
  root.position.set(x, 0, z);
  const armor = isBot ? red : blue;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.92, 0.38), armor);
  torso.position.y = 1.1;
  root.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), skin);
  head.position.y = 1.76;
  root.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark);
  helmet.position.y = 1.82;
  root.add(helmet);
  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 0.2), armor);
  leftArm.position.set(-0.45, 1.12, 0);
  root.add(leftArm);
  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.65, 0.2), armor);
  rightArm.position.set(0.45, 1.12, 0);
  root.add(rightArm);
  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.24), dark);
  leftLeg.position.set(-0.18, 0.42, 0);
  root.add(leftLeg);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.7, 0.24), dark);
  rightLeg.position.set(0.18, 0.42, 0);
  root.add(rightLeg);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.13, 0.65), dark);
  gun.position.set(0.22, 1.02, -0.42);
  root.add(gun);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = !isTouch;
      o.userData.owner = root;
    }
  });
  root.userData = {
    name, id, hp: 100, alive: true, fireAt: 1.5 + Math.random(),
    respawnAt: 0, leftArm, rightArm, leftLeg, rightLeg, phase: Math.random() * 6
  };
  scene.add(root);
  return root;
}

function spawnBots() {
  bots.forEach((b) => scene.remove(b));
  bots.length = 0;
  for (let i = 0; i < 7; i++) {
    let x = (Math.random() - 0.5) * 56;
    let z = -9 - Math.random() * 32;
    if (blocked(x, z)) { x = -8 + i * 2.5; z = -29; }
    const bot = makeActor(x, z, 'BOT-' + (i + 1), true, null);
    bots.push(bot);
  }
}

function addRemote(data) {
  if (!data || data.id === myId || remotes.has(data.id)) return;
  const actor = makeActor(data.x, data.z, data.name || 'Jogador', false, data.id);
  actor.userData.hp = data.hp || 100;
  remotes.set(data.id, actor);
}

function moveRemote(data) {
  if (!data || data.id === myId) return;
  if (!remotes.has(data.id)) addRemote(data);
  const actor = remotes.get(data.id);
  if (!actor) return;
  actor.position.x += (data.x - actor.position.x) * 0.35;
  actor.position.z += (data.z - actor.position.z) * 0.35;
  actor.rotation.y = data.yaw || 0;
  if (data.hp !== undefined) actor.userData.hp = data.hp;
}

function removeRemote(id) {
  const actor = remotes.get(id);
  if (actor) scene.remove(actor);
  remotes.delete(id);
}

function setHud() {
  $('health').textContent = String(Math.max(0, Math.round(health)));
  $('kills').textContent = String(kills);
  $('ammo').textContent = String(ammo);
}

function feed(message) {
  const line = document.createElement('div');
  line.textContent = message;
  $('feed').prepend(line);
  while ($('feed').children.length > 4) $('feed').lastChild.remove();
  setTimeout(() => line.remove(), 4800);
}

function showHit() {
  $('hit-marker').classList.remove('hidden');
  setTimeout(() => $('hit-marker').classList.add('hidden'), 100);
}

function scoreboard(rows) {
  const list = $('score-list');
  list.replaceChildren();
  (rows || []).slice(0, 16).forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'score-row';
    [entry.name || 'Soldado', String(entry.kills || 0), String(entry.deaths || 0)].forEach((value) => {
      const span = document.createElement('span');
      span.textContent = value;
      row.appendChild(span);
    });
    list.appendChild(row);
  });
}

function blocked(x, z) {
  if (Math.abs(x) > 43 || Math.abs(z) > 43) return true;
  return solids.some((s) => Math.abs(x - s.x) < s.sx / 2 + 0.55 && Math.abs(z - s.z) < s.sz / 2 + 0.55);
}

function reload() {
  if (!running || reloading || ammo >= 30 || reserve <= 0) return;
  reloading = true;
  reloadTimer = 1.35;
  feed('RECARREGANDO...');
}

function tracer(from, to) {
  const geometry = new THREE.BufferGeometry().setFromPoints([from, to]);
  const line = new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x8cecff, transparent: true, opacity: 0.9 }));
  scene.add(line);
  tracers.push({ line, life: 0.09 });
}

function fire() {
  if (!running || reloading || ammo <= 0 || fireCooldown > 0) return;
  ammo--;
  fireCooldown = 0.18;
  setHud();
  rifle.flash.intensity = 3.5;
  setTimeout(() => { rifle.flash.intensity = 0; }, 45);

  const origin = camera.position.clone();
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  raycaster.set(origin, direction);
  raycaster.far = 70;

  const candidates = [];
  const actors = mode === 'practice' ? bots.filter((b) => b.userData.alive) : Array.from(remotes.values());
  actors.forEach((actor) => actor.traverse((obj) => { if (obj.isMesh) candidates.push(obj); }));
  const hits = raycaster.intersectObjects(candidates, false);
  const end = origin.clone().add(direction.clone().multiplyScalar(35));

  if (hits.length) {
    const hit = hits[0];
    end.copy(hit.point);
    const actor = hit.object.userData.owner;
    if (actor && mode === 'practice' && actor.userData.alive) {
      actor.userData.hp -= 34;
      showHit();
      if (actor.userData.hp <= 0) {
        actor.userData.alive = false;
        actor.visible = false;
        actor.userData.respawnAt = performance.now() + 3500;
        kills++;
        setHud();
        feed('BOT ELIMINADO');
      }
    } else if (actor && mode === 'online' && socket && socket.connected) {
      socket.emit('fire', { targetId: actor.userData.id });
    }
  }
  tracer(origin.add(direction.clone().multiplyScalar(0.5)), end);
}

function damage(amount) {
  if (!running || health <= 0) return;
  health = Math.max(0, health - amount);
  damageFlash = 0.15;
  setHud();
  if (health === 0) {
    feed('VOCÊ FOI ELIMINADO');
    setTimeout(() => {
      health = 100;
      player.x = 0;
      player.z = 24;
      camera.position.set(player.x, 1.72, player.z);
      setHud();
    }, 2200);
  }
}

function rotate(dx, dy) {
  yaw -= dx * 0.0032;
  pitch = Math.max(-1.35, Math.min(1.35, pitch - dy * 0.0032));
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

function move(dt) {
  const forwardKey = keys.has('KeyW') || keys.has('ArrowUp');
  const backKey = keys.has('KeyS') || keys.has('ArrowDown');
  const leftKey = keys.has('KeyA') || keys.has('ArrowLeft');
  const rightKey = keys.has('KeyD') || keys.has('ArrowRight');
  let x = moveInput.x + (rightKey ? 1 : 0) - (leftKey ? 1 : 0);
  let y = moveInput.y + (backKey ? 1 : 0) - (forwardKey ? 1 : 0);
  const length = Math.hypot(x, y);
  if (length > 1) { x /= length; y /= length; }
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 10 : 6.5;
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const delta = forward.multiplyScalar(-y).add(right.multiplyScalar(x));
  if (delta.lengthSq() > 0) delta.normalize().multiplyScalar(speed * dt);
  const nx = player.x + delta.x;
  const nz = player.z + delta.z;
  if (!blocked(nx, player.z)) player.x = nx;
  if (!blocked(player.x, nz)) player.z = nz;

  if (keys.has('Space') && grounded) { velocityY = 6.2; grounded = false; }
  velocityY -= 17 * dt;
  let cameraY = camera.position.y + velocityY * dt;
  if (cameraY <= 1.72) { cameraY = 1.72; velocityY = 0; grounded = true; }
  camera.position.set(player.x, cameraY, player.z);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

function updateBots(dt) {
  const now = performance.now();
  bots.forEach((bot) => {
    const data = bot.userData;
    if (!data.alive) {
      if (now >= data.respawnAt) {
        let x = (Math.random() - 0.5) * 58;
        let z = (Math.random() - 0.5) * 58;
        if (blocked(x, z)) { x = -8; z = -25; }
        bot.position.set(x, 0, z);
        data.hp = 100;
        data.alive = true;
        bot.visible = true;
      }
      return;
    }
    const dx = player.x - bot.position.x;
    const dz = player.z - bot.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 3.8) {
      const step = Math.min(2.5 * dt, distance - 3.5);
      const nx = bot.position.x + dx / Math.max(distance, 0.001) * step;
      const nz = bot.position.z + dz / Math.max(distance, 0.001) * step;
      if (!blocked(nx, bot.position.z)) bot.position.x = nx;
      if (!blocked(bot.position.x, nz)) bot.position.z = nz;
      data.leftLeg.rotation.x = Math.sin(now * 0.008 + data.phase) * 0.4;
      data.rightLeg.rotation.x = -data.leftLeg.rotation.x;
      data.leftArm.rotation.x = -data.leftLeg.rotation.x * 0.5;
      data.rightArm.rotation.x = -data.rightLeg.rotation.x * 0.5;
    }
    bot.rotation.y = Math.atan2(-dx, -dz);
    data.fireAt -= dt;
    if (distance < 24 && data.fireAt <= 0) {
      data.fireAt = 1.5 + Math.random() * 1.5;
      if (Math.random() > 0.36) damage(5 + Math.floor(Math.random() * 5));
    }
  });
}

function startOnline() {
  if (typeof window.io !== 'function') {
    $('menu-status').textContent = 'Servidor não encontrado. Rode ou publique o servidor Node.js.';
    return;
  }
  $('menu-status').textContent = 'Conectando à arena online...';
  socket = window.io({ transports: ['websocket', 'polling'], reconnection: true, timeout: 8000 });

  socket.on('connect', () => socket.emit('join', { name: $('player-name').value }));
  socket.on('joined', (data) => {
    myId = data.id;
    if (data.player) {
      player.x = data.player.x;
      player.z = data.player.z;
      health = data.player.hp || 100;
      camera.position.set(player.x, 1.72, player.z);
      setHud();
    }
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isTouch) $('mobile-controls').classList.remove('hidden');
    $('mode-label').textContent = 'ONLINE';
    running = true;
    feed('CONECTADO À ARENA');
    if (!isTouch) renderer.domElement.requestPointerLock?.();
  });
  socket.on('joinError', (message) => {
    $('menu-status').textContent = String(message);
    socket.disconnect();
  });
  socket.on('roster', (rows) => {
    (rows || []).forEach(addRemote);
    scoreboard(rows);
  });
  socket.on('playerJoined', (entry) => { addRemote(entry); feed((entry.name || 'Jogador') + ' entrou'); });
  socket.on('playerMoved', moveRemote);
  socket.on('stateRejected', (state) => {
    if (!state || state.id !== myId) return;
    player.x = state.x;
    player.z = state.z;
    camera.position.x = player.x;
    camera.position.z = player.z;
  });
  socket.on('playerLeft', (id) => { removeRemote(id); feed('UM JOGADOR SAIU'); });
  socket.on('playerHit', (event) => {
    if (event.targetId === myId) { health = event.hp; damageFlash = 0.12; setHud(); }
    if (event.attackerId === myId) showHit();
    const target = remotes.get(event.targetId);
    if (target) target.userData.hp = event.hp;
  });
  socket.on('playerEliminated', (event) => {
    if (event.attackerId === myId) { kills++; feed('VOCÊ ELIMINOU ' + event.targetName); setHud(); }
    else if (event.targetId === myId) feed('VOCÊ FOI ELIMINADO POR ' + event.attackerName);
  });
  socket.on('playerRespawned', (entry) => {
    if (entry.id === myId) {
      health = 100;
      player.x = entry.x;
      player.z = entry.z;
      camera.position.set(player.x, 1.72, player.z);
      setHud();
    } else moveRemote(entry);
  });
  socket.on('scoreboard', scoreboard);
  socket.on('disconnect', () => { if (running) feed('CONEXÃO PERDIDA'); });
  socket.on('connect_error', () => { $('menu-status').textContent = 'Falha na conexão. Confira a URL do servidor.'; });
}

function startGame(selectedMode) {
  mode = selectedMode;
  health = 100; kills = 0; ammo = 30; reserve = 120;
  player.x = 0; player.z = 24; yaw = 0; pitch = 0;
  camera.position.set(0, 1.72, 24);
  camera.rotation.set(0, 0, 0, 'YXZ');
  $('feed').replaceChildren();
  setHud();
  if (mode === 'practice') {
    spawnBots();
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    if (isTouch) $('mobile-controls').classList.remove('hidden');
    $('mode-label').textContent = 'TREINO';
    running = true;
    feed('MODO TREINO — 7 BOTS');
    if (!isTouch) renderer.domElement.requestPointerLock?.();
  } else {
    startOnline();
  }
}

function bindControls() {
  $('practice-btn').addEventListener('click', () => startGame('practice'));
  $('online-btn').addEventListener('click', () => startGame('online'));
  $('score-toggle').addEventListener('click', () => {
    scoreOpen = !scoreOpen;
    $('scoreboard').classList.toggle('hidden', !scoreOpen);
  });
  $('reload-btn').addEventListener('click', reload);
  $('jump-btn').addEventListener('click', () => { if (grounded) { velocityY = 6.2; grounded = false; } });
  $('fire-btn').addEventListener('pointerdown', (e) => { e.preventDefault(); fire(); });

  window.addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyR') reload();
    if (e.code === 'Tab') {
      e.preventDefault();
      scoreOpen = !scoreOpen;
      $('scoreboard').classList.toggle('hidden', !scoreOpen);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  renderer.domElement.addEventListener('click', () => {
    if (!isTouch && running && document.pointerLockElement !== renderer.domElement) renderer.domElement.requestPointerLock?.();
  });
  document.addEventListener('pointerlockchange', () => {
    mouseLocked = document.pointerLockElement === renderer.domElement;
    if (!isTouch && running) $('pause-hint').classList.toggle('hidden', mouseLocked);
  });
  document.addEventListener('mousemove', (e) => { if (mouseLocked) rotate(e.movementX, e.movementY); });
  document.addEventListener('mousedown', (e) => { if (!isTouch && e.button === 0 && running && mouseLocked) fire(); });

  const joystick = $('joystick');
  const knob = $('stick-knob');
  function updateJoystick(e) {
    const r = joystick.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    const max = r.width * 0.34;
    const len = Math.min(max, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    const px = Math.cos(angle) * len;
    const py = Math.sin(angle) * len;
    moveInput.x = px / max;
    moveInput.y = py / max;
    knob.style.transform = 'translate(' + px + 'px, ' + py + 'px)';
  }
  joystick.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joystick.setPointerCapture(e.pointerId); updateJoystick(e); });
  joystick.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) updateJoystick(e); });
  const releaseJoy = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    moveInput.x = 0; moveInput.y = 0;
    knob.style.transform = 'translate(0, 0)';
  };
  joystick.addEventListener('pointerup', releaseJoy);
  joystick.addEventListener('pointercancel', releaseJoy);

  const look = $('look-zone');
  look.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !running) return;
    lookId = e.pointerId; lookX = e.clientX; lookY = e.clientY;
    look.setPointerCapture(e.pointerId);
  });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    rotate(e.clientX - lookX, e.clientY - lookY);
    lookX = e.clientX; lookY = e.clientY;
  });
  const releaseLook = (e) => { if (e.pointerId === lookId) lookId = null; };
  look.addEventListener('pointerup', releaseLook);
  look.addEventListener('pointercancel', releaseLook);
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.04);
  if (running) {
    move(dt);
    fireCooldown = Math.max(0, fireCooldown - dt);
    if (reloading) {
      reloadTimer -= dt;
      if (reloadTimer <= 0) {
        const loaded = Math.min(30 - ammo, reserve);
        ammo += loaded; reserve -= loaded; reloading = false;
        setHud(); feed('ARMA RECARREGADA');
      }
    }
    if (mode === 'practice') updateBots(dt);
    if (mode === 'online' && socket && socket.connected) {
      sendCooldown -= dt;
      if (sendCooldown <= 0) {
        sendCooldown = 0.09;
        socket.volatile.emit('state', { x: player.x, z: player.z, yaw });
      }
    }
    if (damageFlash > 0) {
      damageFlash -= dt;
      renderer.domElement.style.filter = 'saturate(1.4) sepia(.22)';
    } else renderer.domElement.style.filter = '';
  }
  for (let i = tracers.length - 1; i >= 0; i--) {
    tracers[i].life -= dt;
    if (tracers[i].life <= 0) {
      scene.remove(tracers[i].line);
      tracers[i].line.geometry.dispose();
      tracers[i].line.material.dispose();
      tracers.splice(i, 1);
    }
  }
  renderer.render(scene, camera);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.35 : 1.8));
}

buildArena();
bindControls();
window.addEventListener('resize', resize);
setHud();
animate();
