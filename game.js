
var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d");


var W = 400, H = 600;       
var scale = 1;              
var ox = 0, oy = 0;         

function resize() {
  var dpr = window.devicePixelRatio || 1;
  var iw = window.innerWidth;
  var ih = window.innerHeight;
  scale = Math.min(iw / 360, ih / 600);
  W = iw / scale;
  H = ih / scale;
  canvas.style.width = iw + "px";
  canvas.style.height = ih + "px";
  canvas.width = Math.round(iw * dpr);
  canvas.height = Math.round(ih * dpr);
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, 0, 0);
  ox = W / 2 - 200;
  oy = (H - 600) / 2;
}
window.addEventListener("resize", resize);
resize();

// Phase 4: game data
var ship = { x: 200, y: 500 };
var speed = 4;
var moving = false;
var tilt = 0;

var levels = [
  { name: "Quiet Belt",   target: 150, hazards: 6,  ores: 5, rockSpeed: 1,   comets: false },
  { name: "Debris Storm", target: 350, hazards: 10, ores: 6, rockSpeed: 1.8, comets: true }
];
var level = 0;

var ore = 0;
var score = 0;
var scoreBase = 0;
var best = 0;
try { best = parseInt(localStorage.getItem("asteroidBest")) || 0; } catch (e) {}

var lives = 3;
var invincible = 0;
var state = "menu";         // "menu", "playing", "paused", "won" or "lost"
var rocks = [];
var tick = 0;
var shake = 0;
var banner = 0;             // level title that fades in at the start

var combo = 0;
var comboTimer = 0;

var shieldOn = false;
var magnetTimer = 0;
var powerups = [];
var puTimer = 300;

var comets = [];
var cometTimer = 200;

var particles = [];
var floaters = [];

var keys = {};
var pointer = null;

// stars are stored as fractions (0 to 1) so they fit any window size
var stars = [];
for (var s = 0; s < 140; s++) {
  stars.push({
    fx: Math.random(),
    fy: Math.random(),
    size: Math.random() * 1.6 + 0.4,
    speed: Math.random() * 0.6 + 0.2,
    phase: Math.random() * 6
  });
}

// Phase 5: sound effects
var soundOn = true;
var audio = null;

function beep(freq, dur, type, vol) {
  if (!soundOn) return;
  try {
    if (!audio) { audio = new (window.AudioContext || window.webkitAudioContext)(); }
    var o = audio.createOscillator();
    var g = audio.createGain();
    o.type = type || "sine";
    o.frequency.value = freq;
    g.gain.value = vol || 0.05;
    o.connect(g);
    g.connect(audio.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.stop(audio.currentTime + dur);
  } catch (e) {}
}

function sfxWin() {
  beep(523, 0.15, "triangle", 0.06);
  setTimeout(function () { beep(659, 0.15, "triangle", 0.06); }, 150);
  setTimeout(function () { beep(784, 0.3, "triangle", 0.06); }, 300);
}

// Phase 6: making asteroids
function makeRock(type) {
  var sp = levels[level].rockSpeed;
  var gold = (type === "ore" && Math.random() < 0.12);
  var radius;
  if (type === "ore") { radius = gold ? 19 + Math.random() * 3 : 12 + Math.random() * 6; }
  else { radius = 14 + Math.random() * 14; }
  return {
    type: type,
    gold: gold,
    x: Math.random() * W,
    y: 90 + Math.random() * (H * 0.45),
    vx: (Math.random() - 0.5) * 2 * sp,
    vy: (Math.random() - 0.5) * 2 * sp,
    radius: radius,
    angle: Math.random() * 6.28,
    spin: (Math.random() - 0.5) * 0.04,
    cx: (Math.random() - 0.5) * radius * 0.8,
    cy: (Math.random() - 0.5) * radius * 0.8
  };
}

// wider windows get more rocks
function crowd() { return Math.max(1, W / 600); }

// Phase 7: starting levels, menu, pause
function startLevel() {
  var L = levels[level];
  var k = crowd();
  ship.x = W / 2;
  ship.y = H - 100;
  tilt = 0;
  ore = 0;
  score = scoreBase;
  lives = 3;
  invincible = 0;
  combo = 0;
  comboTimer = 0;
  shieldOn = false;
  magnetTimer = 0;
  powerups = [];
  puTimer = 300;
  comets = [];
  cometTimer = 200;
  banner = 150;
  state = "playing";
  rocks = [];
  particles = [];
  floaters = [];
  for (var i = 0; i < Math.round(L.hazards * k); i++) { rocks.push(makeRock("hazard")); }
  for (var j = 0; j < Math.round(L.ores * k); j++) { rocks.push(makeRock("ore")); }
}

function showMenu() {
  state = "menu";
  level = 0;
  particles = [];
  floaters = [];
  comets = [];
  powerups = [];
  rocks = [];
  var k = crowd();
  for (var i = 0; i < Math.round(4 * k); i++) { rocks.push(makeRock("hazard")); }
  for (var j = 0; j < Math.round(3 * k); j++) { rocks.push(makeRock("ore")); }
}

function goToLevel(n) {
  level = n;
  scoreBase = 0;
  startLevel();
}

function continueGame() {
  if (state === "won") {
    if (level < levels.length - 1) {
      level = level + 1;
      scoreBase = score;
    } else {
      level = 0;
      scoreBase = 0;
    }
  }
  startLevel();
}

function togglePause() {
  if (state === "playing") { state = "paused"; pointer = null; }
  else if (state === "paused") { state = "playing"; }
}

// Phase 8: sparks and saving the best score
function burst(x, y, color, count) {
  for (var i = 0; i < count; i++) {
    var a = Math.random() * 6.28;
    var v = 1 + Math.random() * 3;
    particles.push({
      x: x, y: y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 30, max: 30, color: color, size: 2 + Math.random() * 2
    });
  }
}

function saveBest() {
  if (score > best) {
    best = score;
    try { localStorage.setItem("asteroidBest", String(best)); } catch (e) {}
  }
}

// Phase 9: mining ore and taking damage
function collectOre(r, k) {
  combo = combo + 1;
  comboTimer = 120;
  var mult = Math.min(4, combo);
  var gain = (r.gold ? 50 : 10) * mult;
  ore = ore + gain;
  score = score + gain;
  saveBest();
  burst(r.x, r.y, r.gold ? "#fff3cf" : "#f2b441", r.gold ? 24 : 14);
  floaters.push({ x: r.x, y: r.y, text: "+" + gain, life: 45 });
  beep(450 + mult * 120, 0.12, "triangle", 0.05);
  rocks[k] = makeRock("ore");
  if (ore >= levels[level].target) {
    state = "won";
    sfxWin();
  }
}

function takeHit() {
  if (invincible > 0) return;
  combo = 0;
  comboTimer = 0;
  if (shieldOn) {
    shieldOn = false;
    invincible = 45;
    shake = 8;
    burst(ship.x, ship.y, "#6fd3e8", 22);
    beep(300, 0.2, "square", 0.04);
    return;
  }
  lives = lives - 1;
  invincible = 90;
  shake = 15;
  burst(ship.x, ship.y, "#ff5d73", 22);
  beep(120, 0.3, "sawtooth", 0.07);
  if (lives <= 0) {
    state = "lost";
    beep(80, 0.6, "sawtooth", 0.08);
  }
}

// Phase 10: spawning comets and power-ups
function spawnComet() {
  var side = Math.floor(Math.random() * 3);
  var c = { warn: 70, x: 0, y: 0, vx: 0, vy: 0 };
  if (side === 0) { c.x = -20;    c.y = 100 + Math.random() * (H - 140); c.vx = 5.5; }
  if (side === 1) { c.x = W + 20; c.y = 100 + Math.random() * (H - 140); c.vx = -5.5; }
  if (side === 2) { c.x = 20 + Math.random() * (W - 40); c.y = -20; c.vy = 5.5; }
  comets.push(c);
}

function spawnPowerup() {
  powerups.push({
    type: Math.random() < 0.5 ? "shield" : "magnet",
    x: 40 + Math.random() * (W - 80),
    y: 80,
    phase: Math.random() * 6
  });
}

// Phase 11: the buttons on each screen
function getButtons() {
  if (state === "menu") {
    return [
      { x: 60 + ox,  y: 372 + oy, w: 280, h: 52, label: "START GAME", primary: true,
        action: function () { goToLevel(0); } },
      { x: 60 + ox,  y: 438 + oy, w: 136, h: 46, label: "LEVEL 1", primary: false,
        action: function () { goToLevel(0); } },
      { x: 204 + ox, y: 438 + oy, w: 136, h: 46, label: "LEVEL 2", primary: false,
        action: function () { goToLevel(1); } }
    ];
  }
  if (state === "won" || state === "lost" || state === "paused") {
    var text = "RETRY";
    var act = continueGame;
    if (state === "won") {
      text = (level < levels.length - 1) ? "NEXT LEVEL" : "PLAY AGAIN";
    } else if (state === "paused") {
      text = "RESUME";
      act = togglePause;
    }
    return [
      { x: 70 + ox, y: 322 + oy, w: 260, h: 46, label: text, primary: true, action: act },
      { x: 70 + ox, y: 378 + oy, w: 260, h: 40, label: "MENU", primary: false, action: showMenu }
    ];
  }
  return [];
}

// Phase 12: keyboard controls
document.addEventListener("keydown", function (e) {
  keys[e.key] = true;
  if (e.key.indexOf("Arrow") === 0 || e.key === " ") { e.preventDefault(); }

  if (e.key === "s" || e.key === "S") { soundOn = !soundOn; }
  if (e.key === "f" || e.key === "F") {
    if (document.fullscreenElement) { document.exitFullscreen(); }
    else if (document.documentElement.requestFullscreen) { document.documentElement.requestFullscreen(); }
  }

  if (state === "menu") {
    if (e.key === "1") { goToLevel(0); }
    else if (e.key === "2") { goToLevel(1); }
    else if (e.key === " " || e.key === "Enter") { goToLevel(0); }
  } else if (state === "playing") {
    if (e.key === "p" || e.key === "P" || e.key === "Escape") { togglePause(); }
  } else if (state === "paused") {
    if (e.key === "p" || e.key === "P" || e.key === "Escape" || e.key === " " || e.key === "Enter") { togglePause(); }
    else if (e.key === "m" || e.key === "M") { showMenu(); }
  } else if (state === "won" || state === "lost") {
    if (e.key === " " || e.key === "Enter") { continueGame(); }
    else if (e.key === "Escape" || e.key === "m" || e.key === "M") { showMenu(); }
  }
});

document.addEventListener("keyup", function (e) {
  keys[e.key] = false;
});

// pause automatically if you switch to another tab
document.addEventListener("visibilitychange", function () {
  if (document.hidden && state === "playing") { togglePause(); }
});

// Phase 13: mouse and touch controls
function toCanvas(e) {
  var box = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - box.left) / scale,
    y: (e.clientY - box.top) / scale
  };
}

canvas.addEventListener("pointerdown", function (e) {
  var p = toCanvas(e);
  if (state !== "playing") {
    var list = getButtons();
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        b.action();
        return;
      }
    }
    return;
  }
  // the little pause button in the top right corner
  if (p.x >= W - 40 && p.y <= 30) { togglePause(); return; }
  pointer = p;
});

canvas.addEventListener("pointermove", function (e) {
  if (e.buttons > 0 && state === "playing") { pointer = toCanvas(e); }
});

document.addEventListener("pointerup", function () {
  pointer = null;
});

// Phase 14: moving rocks, stars and effects
function moveRock(r) {
  r.x = r.x + r.vx;
  r.y = r.y + r.vy;
  r.angle = r.angle + r.spin;
  if (r.x < -30)    r.x = W + 30;
  if (r.x > W + 30) r.x = -30;
  if (r.y < -30)    r.y = H + 30;
  if (r.y > H + 30) r.y = -30;
}

function updateEffects() {
  if (shake > 0) shake = shake - 1;

  for (var t = 0; t < stars.length; t++) {
    stars[t].fy = stars[t].fy + stars[t].speed / H;
    if (stars[t].fy > 1) { stars[t].fy = 0; stars[t].fx = Math.random(); }
  }

  for (var p = particles.length - 1; p >= 0; p--) {
    var pa = particles[p];
    pa.x = pa.x + pa.vx;
    pa.y = pa.y + pa.vy;
    pa.life = pa.life - 1;
    if (pa.life <= 0) particles.splice(p, 1);
  }

  for (var f = floaters.length - 1; f >= 0; f--) {
    floaters[f].y = floaters[f].y - 0.8;
    floaters[f].life = floaters[f].life - 1;
    if (floaters[f].life <= 0) floaters.splice(f, 1);
  }
}

// Phase 15: moving the rocket
function updateShip() {
  var oldX = ship.x;
  moving = false;

  if (keys["ArrowLeft"]  || keys["a"] || keys["A"]) { ship.x = ship.x - speed; moving = true; }
  if (keys["ArrowRight"] || keys["d"] || keys["D"]) { ship.x = ship.x + speed; moving = true; }
  if (keys["ArrowUp"]    || keys["w"] || keys["W"]) { ship.y = ship.y - speed; moving = true; }
  if (keys["ArrowDown"])                            { ship.y = ship.y + speed; moving = true; }

  // fly toward the finger or mouse (aim a little above it)
  if (pointer) {
    var tx = pointer.x - ship.x;
    var ty = (pointer.y - 40) - ship.y;
    var d = Math.sqrt(tx * tx + ty * ty);
    if (d > 5) {
      var step = Math.min(speed * 1.5, d);
      ship.x = ship.x + (tx / d) * step;
      ship.y = ship.y + (ty / d) * step;
      moving = true;
    }
  }

  if (ship.x < 14)     ship.x = 14;
  if (ship.x > W - 14) ship.x = W - 14;
  if (ship.y < 84)     ship.y = 84;
  if (ship.y > H - 20) ship.y = H - 20;

  // lean into turns
  tilt = tilt + ((ship.x - oldX) * 0.08 - tilt) * 0.25;

  // engine sparks
  if (moving && tick % 2 === 0) {
    particles.push({
      x: ship.x + (Math.random() - 0.5) * 5, y: ship.y + 18,
      vx: (Math.random() - 0.5) * 0.6, vy: 1.5 + Math.random(),
      life: 18, max: 18, color: "#ff9f43", size: 2.5
    });
  }

  if (invincible > 0) invincible = invincible - 1;

  // the combo runs out if you wait too long
  if (comboTimer > 0) {
    comboTimer = comboTimer - 1;
    if (comboTimer === 0) combo = 0;
  }
  if (magnetTimer > 0) magnetTimer = magnetTimer - 1;
}

// Phase 16: updating power-ups and comets
function updatePowerups() {
  puTimer = puTimer - 1;
  if (puTimer <= 0) {
    if (powerups.length === 0) spawnPowerup();
    puTimer = 500 + Math.random() * 400;
  }
  for (var q = powerups.length - 1; q >= 0; q--) {
    var pu = powerups[q];
    pu.y = pu.y + 0.7;
    pu.x = pu.x + Math.sin(tick * 0.04 + pu.phase) * 0.6;
    var pdx = pu.x - ship.x;
    var pdy = pu.y - ship.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) < 26) {
      if (pu.type === "shield") { shieldOn = true; }
      else { magnetTimer = 420; }
      burst(pu.x, pu.y, "#6fd3e8", 18);
      floaters.push({ x: pu.x, y: pu.y, text: pu.type === "shield" ? "SHIELD!" : "MAGNET!", life: 50 });
      beep(800, 0.2, "sine", 0.05);
      powerups.splice(q, 1);
    } else if (pu.y > H + 20) {
      powerups.splice(q, 1);
    }
  }
}

function updateComets() {
  if (levels[level].comets) {
    cometTimer = cometTimer - 1;
    if (cometTimer <= 0) {
      spawnComet();
      cometTimer = 150 + Math.random() * 120;
    }
  }
  for (var c = comets.length - 1; c >= 0; c--) {
    var cm = comets[c];
    if (cm.warn > 0) {
      cm.warn = cm.warn - 1;
    } else {
      cm.x = cm.x + cm.vx;
      cm.y = cm.y + cm.vy;
      var cdx = cm.x - ship.x;
      var cdy = cm.y - ship.y;
      if (Math.sqrt(cdx * cdx + cdy * cdy) < 18) { takeHit(); }
      if (cm.x < -80 || cm.x > W + 80 || cm.y > H + 80) { comets.splice(c, 1); }
    }
    if (state !== "playing") return;
  }
}

// Phase 17: rock collisions and the main update
function updateRocks() {
  for (var k = 0; k < rocks.length; k++) {
    var r = rocks[k];

    // the magnet pulls ore toward the rocket
    if (magnetTimer > 0 && r.type === "ore") {
      var mx = ship.x - r.x;
      var my = ship.y - r.y;
      var md = Math.sqrt(mx * mx + my * my);
      if (md < 160 && md > 1) {
        r.x = r.x + (mx / md) * 2.4;
        r.y = r.y + (my / md) * 2.4;
      }
    }

    moveRock(r);

    var dx = r.x - ship.x;
    var dy = r.y - ship.y;
    var distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < r.radius + 10) {
      if (r.type === "ore") {
        collectOre(r, k);
      } else {
        takeHit();
      }
      if (state !== "playing") return;
    }
  }
}

function update() {
  tick = tick + 1;
  if (state === "paused") return;

  updateEffects();

  // on the menu and end screens the rocks just drift
  if (state !== "playing") {
    for (var m = 0; m < rocks.length; m++) { moveRock(rocks[m]); }
    return;
  }

  if (banner > 0) banner = banner - 1;

  updateShip();
  updatePowerups();
  updateComets();
  if (state !== "playing") return;
  updateRocks();
}

// Phase 18: drawing the background
function roundBox(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground() {
  var g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#080c1c");
  g.addColorStop(1, "#1a2350");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  var big = Math.max(W, H);

  var n1 = ctx.createRadialGradient(W * 0.2, H * 0.27, 10, W * 0.2, H * 0.27, big * 0.32);
  n1.addColorStop(0, "rgba(120, 80, 220, 0.30)");
  n1.addColorStop(1, "rgba(120, 80, 220, 0)");
  ctx.fillStyle = n1;
  ctx.fillRect(0, 0, W, H);

  var n2 = ctx.createRadialGradient(W * 0.8, H * 0.72, 10, W * 0.8, H * 0.72, big * 0.34);
  n2.addColorStop(0, "rgba(40, 170, 200, 0.24)");
  n2.addColorStop(1, "rgba(40, 170, 200, 0)");
  ctx.fillStyle = n2;
  ctx.fillRect(0, 0, W, H);

  // a big planet with a ring in the corner
  var pr = Math.max(90, H * 0.2);
  var px = W * 0.1;
  var py = H * 1.0;
  var pg = ctx.createRadialGradient(px - pr * 0.3, py - pr * 0.4, pr * 0.1, px, py, pr);
  pg.addColorStop(0, "#5a4aa8");
  pg.addColorStop(1, "#14183c");
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.3);
  ctx.strokeStyle = "rgba(111, 211, 232, 0.28)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(0, 0, pr * 1.5, pr * 0.32, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // twinkling stars
  ctx.fillStyle = "#e6ecf8";
  for (var t = 0; t < stars.length; t++) {
    ctx.globalAlpha = 0.45 + 0.4 * Math.sin(tick * 0.05 + stars[t].phase);
    ctx.beginPath();
    ctx.arc(stars[t].fx * W, stars[t].fy * H, stars[t].size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// Phase 19: drawing asteroids
function drawRock(r) {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.rotate(r.angle);

  if (r.type === "ore") {
    var col = r.gold ? "#ffe9a8" : "#f2b441";
    ctx.shadowColor = r.gold ? "#ffffff" : "#f2b441";
    ctx.shadowBlur = r.gold ? 26 : 18;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#fff3cf";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#fff3cf";
    ctx.fillRect(-r.radius * 0.45, -r.radius * 0.45, 4, 4);
    ctx.fillRect(r.radius * 0.2, r.radius * 0.1, 3, 3);
    if (r.gold) {                       // star on the golden ore
      ctx.fillStyle = "#c98a12";
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var rad = (i % 2 === 0) ? r.radius * 0.55 : r.radius * 0.25;
        var a = i * Math.PI / 5 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else {
    var rg = ctx.createRadialGradient(-r.radius * 0.3, -r.radius * 0.3, 2, 0, 0, r.radius);
    rg.addColorStop(0, "#6a7596");
    rg.addColorStop(1, "#343c58");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ff5d73";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#262d46";
    ctx.beginPath();
    ctx.arc(r.cx, r.cy, r.radius * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-r.cx * 0.6, r.cy * 0.5 + 4, r.radius * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Phase 20: drawing the rocket (big on the menu, small as your ship)
function drawRocket(x, y, size, lean, flame) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.rotate(lean);

  // flame
  ctx.fillStyle = "#ff7a2f";
  ctx.beginPath();
  ctx.moveTo(-12, 42);
  ctx.quadraticCurveTo(0, 42 + flame * 1.3, 12, 42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.moveTo(-6, 42);
  ctx.quadraticCurveTo(0, 42 + flame * 0.8, 6, 42);
  ctx.closePath();
  ctx.fill();

  // side fins
  ctx.fillStyle = "#ff5d73";
  ctx.beginPath();
  ctx.moveTo(-20, 8);
  ctx.lineTo(-38, 46);
  ctx.lineTo(-18, 38);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(20, 8);
  ctx.lineTo(38, 46);
  ctx.lineTo(18, 38);
  ctx.closePath();
  ctx.fill();

  // body
  ctx.shadowColor = "#6fd3e8";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "#e6ecf8";
  ctx.beginPath();
  ctx.moveTo(0, -70);
  ctx.quadraticCurveTo(30, -34, 22, 42);
  ctx.lineTo(-22, 42);
  ctx.quadraticCurveTo(-30, -34, 0, -70);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  // shade on the right side
  ctx.fillStyle = "rgba(111, 140, 200, 0.35)";
  ctx.beginPath();
  ctx.moveTo(6, -66);
  ctx.quadraticCurveTo(30, -34, 22, 42);
  ctx.lineTo(8, 42);
  ctx.quadraticCurveTo(14, -30, 6, -66);
  ctx.closePath();
  ctx.fill();

  // red nose cone
  ctx.fillStyle = "#ff5d73";
  ctx.beginPath();
  ctx.moveTo(0, -70);
  ctx.quadraticCurveTo(15, -52, 18, -40);
  ctx.lineTo(-18, -40);
  ctx.quadraticCurveTo(-15, -52, 0, -70);
  ctx.closePath();
  ctx.fill();

  // gold stripe
  ctx.fillStyle = "#f2b441";
  ctx.fillRect(-22, 26, 44, 7);

  // window
  ctx.fillStyle = "#2a3566";
  ctx.beginPath();
  ctx.arc(0, -10, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6fd3e8";
  ctx.beginPath();
  ctx.arc(0, -10, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
  ctx.beginPath();
  ctx.arc(-3, -13, 3, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawShip() {
  var flame = moving ? 22 + Math.random() * 14 : 8 + Math.random() * 5;
  drawRocket(ship.x, ship.y + 4, 0.3, tilt, flame);

  if (shieldOn) {                      // blue bubble
    ctx.save();
    ctx.globalAlpha = 0.5 + 0.2 * Math.sin(tick * 0.2);
    ctx.strokeStyle = "#6fd3e8";
    ctx.fillStyle = "rgba(111, 211, 232, 0.15)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  if (magnetTimer > 0) {               // golden pulse ring
    ctx.save();
    ctx.strokeStyle = "#f2b441";
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.5 - (tick % 30) / 60;
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, 34 + (tick % 30), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

// Phase 21: drawing comets and power-ups
function drawComets() {
  for (var c = 0; c < comets.length; c++) {
    var cm = comets[c];
    if (cm.warn > 0) {                 // flashing warning at the screen edge
      var wx = Math.max(16, Math.min(W - 16, cm.x));
      var wy = Math.max(84, Math.min(H - 16, cm.y));
      if (Math.floor(cm.warn / 8) % 2 === 0) {
        ctx.fillStyle = "#ff5d73";
        ctx.beginPath();
        ctx.arc(wx, wy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 18px Arial";
        ctx.textAlign = "center";
        ctx.fillText("!", wx, wy + 6);
      }
    } else {                           // the comet and its tail
      var len = Math.sqrt(cm.vx * cm.vx + cm.vy * cm.vy);
      var tx = cm.x - (cm.vx / len) * 70;
      var ty = cm.y - (cm.vy / len) * 70;
      var tg = ctx.createLinearGradient(cm.x, cm.y, tx, ty);
      tg.addColorStop(0, "rgba(255, 122, 47, 0.9)");
      tg.addColorStop(1, "rgba(255, 122, 47, 0)");
      ctx.strokeStyle = tg;
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cm.x, cm.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.shadowColor = "#ff7a2f";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(cm.x, cm.y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
}

function drawPowerups() {
  for (var q = 0; q < powerups.length; q++) {
    var pu = powerups[q];
    var col = pu.type === "shield" ? "#6fd3e8" : "#f2b441";
    ctx.save();
    ctx.translate(pu.x, pu.y);
    ctx.shadowColor = col;
    ctx.shadowBlur = 16;
    ctx.fillStyle = "#141b3a";
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 15 + Math.sin(tick * 0.1) * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = col;
    ctx.font = "bold 16px Arial";
    ctx.textAlign = "center";
    ctx.fillText(pu.type === "shield" ? "S" : "M", 0, 6);
    ctx.restore();
  }
}

// Phase 22: drawing sparks and the top bar (HUD)
function drawParticles() {
  for (var p = 0; p < particles.length; p++) {
    var pa = particles[p];
    ctx.globalAlpha = pa.life / pa.max;
    ctx.fillStyle = pa.color;
    ctx.beginPath();
    ctx.arc(pa.x, pa.y, pa.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.font = "bold 16px Arial";
  ctx.textAlign = "center";
  for (var f = 0; f < floaters.length; f++) {
    ctx.globalAlpha = Math.min(1, floaters[f].life / 20);
    ctx.fillStyle = "#fff3cf";
    ctx.fillText(floaters[f].text, floaters[f].x, floaters[f].y);
  }
  ctx.globalAlpha = 1;
}

function drawHud() {
  ctx.fillStyle = "rgba(11, 16, 32, 0.8)";
  ctx.fillRect(0, 0, W, 64);
  ctx.fillStyle = "#2a3566";
  ctx.fillRect(0, 64, W, 1);

  ctx.font = "bold 15px Arial";
  ctx.textAlign = "left";
  ctx.fillStyle = "#e6ecf8";
  ctx.fillText("Level " + (level + 1) + ": " + levels[level].name, 12, 20);

  // hearts
  ctx.textAlign = "right";
  ctx.fillStyle = "#ff5d73";
  var hearts = "";
  for (var h = 0; h < 3; h++) { hearts = hearts + (h < lives ? "\u2665 " : "\u2661 "); }
  ctx.fillText(hearts, W - 44, 20);

  // pause button
  ctx.fillStyle = "#e6ecf8";
  roundBox(W - 34, 6, 22, 20, 5);
  ctx.globalAlpha = 0.15;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#e6ecf8";
  ctx.fillRect(W - 28, 11, 4, 10);
  ctx.fillRect(W - 20, 11, 4, 10);

  // ore bar
  ctx.textAlign = "center";
  ctx.font = "12px Arial";
  ctx.fillStyle = "#e6ecf8";
  ctx.fillText("Ore " + ore + " / " + levels[level].target, W / 2, 20);

  var pct = Math.min(1, ore / levels[level].target);
  ctx.fillStyle = "#2d3550";
  roundBox(12, 29, W - 24, 9, 4);
  ctx.fill();
  if (pct > 0) {
    ctx.fillStyle = "#f2b441";
    roundBox(12, 29, (W - 24) * pct, 9, 4);
    ctx.fill();
  }

  // score, best score and combo
  ctx.font = "12px Arial";
  ctx.textAlign = "left";
  ctx.fillStyle = "#9aa7c7";
  ctx.fillText("Score " + score, 12, 57);
  ctx.textAlign = "right";
  ctx.fillText("Best " + best, W - 12, 57);
  if (combo >= 2) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#f2b441";
    ctx.font = "bold " + (13 + Math.sin(tick * 0.3) * 1.5) + "px Arial";
    ctx.fillText("COMBO x" + Math.min(4, combo), W / 2, 57);
  }

  // active power-ups under the bar
  var px = 12;
  if (shieldOn) {
    ctx.fillStyle = "rgba(111, 211, 232, 0.2)";
    roundBox(px, 72, 78, 18, 9);
    ctx.fill();
    ctx.fillStyle = "#6fd3e8";
    ctx.font = "bold 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText("SHIELD", px + 39, 85);
    px = px + 86;
  }
  if (magnetTimer > 0) {
    ctx.fillStyle = "rgba(242, 180, 65, 0.2)";
    roundBox(px, 72, 78, 18, 9);
    ctx.fill();
    ctx.fillStyle = "#f2b441";
    roundBox(px, 72, 78 * (magnetTimer / 420), 18, 9);
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.font = "bold 11px Arial";
    ctx.textAlign = "center";
    ctx.fillText("MAGNET", px + 39, 85);
  }
}

// Phase 23: level banner and button drawing
function drawBanner() {
  if (banner <= 0 || state !== "playing") return;
  var a = Math.min(1, banner / 40);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.textAlign = "center";
  ctx.shadowColor = "#f2b441";
  ctx.shadowBlur = 20;
  ctx.fillStyle = "#f2b441";
  ctx.font = "bold 44px Arial";
  ctx.fillText("LEVEL " + (level + 1), W / 2, H * 0.4);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#e6ecf8";
  ctx.font = "18px Arial";
  ctx.fillText(levels[level].name, W / 2, H * 0.4 + 32);
  ctx.fillStyle = "#9aa7c7";
  ctx.font = "14px Arial";
  ctx.fillText("Mine " + levels[level].target + " ore", W / 2, H * 0.4 + 58);
  ctx.restore();
}

function drawButtons() {
  var list = getButtons();
  for (var i = 0; i < list.length; i++) {
    var b = list[i];
    roundBox(b.x, b.y, b.w, b.h, 12);
    if (b.primary) {
      ctx.fillStyle = "#f2b441";
      ctx.fill();
      ctx.fillStyle = "#1a1405";
    } else {
      ctx.fillStyle = "#141b3a";
      ctx.fill();
      ctx.strokeStyle = "#6fd3e8";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#6fd3e8";
    }
    ctx.textAlign = "center";
    ctx.font = "bold " + (b.primary ? 20 : 16) + "px Arial";
    ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 7);
  }
}

// Phase 24: front page and end-of-level cards
function drawMenu() {
  ctx.fillStyle = "rgba(6, 10, 22, 0.35)";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(ox, oy);

  ctx.textAlign = "center";
  ctx.shadowColor = "#f2b441";
  ctx.shadowBlur = 18;
  ctx.fillStyle = "#f2b441";
  ctx.font = "bold 40px Arial";
  ctx.fillText("ASTEROID", 200, 72);
  ctx.fillText("MINER", 200, 114);
  ctx.shadowBlur = 0;

  drawRocket(200, 235 + Math.sin(tick * 0.05) * 6, 1.15, 0.12, 30 + Math.random() * 14);

  ctx.fillStyle = "#f2b441";
  ctx.font = "bold 14px Arial";
  ctx.fillText("Best score: " + best, 200, 512);
  ctx.fillStyle = "#9aa7c7";
  ctx.font = "13px Arial";
  ctx.fillText("Mine amber ore. Dodge the grey rocks.", 200, 536);
  ctx.fillText("Drag or arrow keys to fly.", 200, 556);
  ctx.fillText("P pause, S sound, F fullscreen", 200, 576);

  ctx.restore();
  drawButtons();
}

function drawEndCard(title, color, line1, line2) {
  ctx.fillStyle = "rgba(6, 10, 22, 0.78)";
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(ox, oy);
  ctx.fillStyle = "#141b3a";
  roundBox(40, 170, 320, 270, 18);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.font = "bold 28px Arial";
  ctx.fillText(title, 200, 226);

  ctx.fillStyle = "#e6ecf8";
  ctx.font = "bold 17px Arial";
  ctx.fillText(line1, 200, 264);
  ctx.fillStyle = "#9aa7c7";
  ctx.font = "14px Arial";
  ctx.fillText(line2, 200, 290);
  ctx.restore();

  drawButtons();
}

// Phase 25: putting all the drawing together
function draw() {
  ctx.clearRect(0, 0, W, H);

  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake * 0.8, (Math.random() - 0.5) * shake * 0.8);
  }
  drawBackground();
  for (var k = 0; k < rocks.length; k++) { drawRock(rocks[k]); }
  drawPowerups();
  drawComets();
  if (state !== "menu" && invincible % 10 < 5) { drawShip(); }
  drawParticles();
  ctx.restore();

  if (state === "menu") {
    drawMenu();
    return;
  }

  drawHud();
  drawBanner();

  var lastLevel = (level === levels.length - 1);
  var info1 = "Score: " + score;
  var info2 = "Best: " + best;
  if (state === "paused") {
    drawEndCard("Paused", "#6fd3e8", info1, "Press P to resume");
  } else if (state === "lost") {
    drawEndCard("Hull breached", "#ff5d73", info1, info2);
  } else if (state === "won" && lastLevel) {
    drawEndCard("Mission complete!", "#f2b441", info1, info2);
  } else if (state === "won") {
    drawEndCard("Level cleared!", "#f2b441", info1, info2);
  }
}

// Phase 26: the game loop and start
function loop() {
  update();
  draw();
  requestAnimationFrame(loop);
}

showMenu();
loop();

/*
  Asteroid Miner
  Team T152, GameHub
  A 2D space mining game made with HTML5 Canvas.

  Controls: arrow keys or A, D, W to fly, or drag with mouse or finger.
  P pauses, S toggles sound, F toggles full screen.
*/