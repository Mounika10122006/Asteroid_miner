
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

