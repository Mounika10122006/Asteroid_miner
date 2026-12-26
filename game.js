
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