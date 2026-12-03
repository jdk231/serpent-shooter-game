import type * as Phaser from 'phaser';

type Ctx = CanvasRenderingContext2D;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx, w, h);
  tex.refresh();
}

function starPath(ctx: Ctx, cx: number, cy: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const r = k % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function hexPath(ctx: Ctx, cx: number, cy: number, r: number, rot = Math.PI / 6): void {
  ctx.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = rot + (k * Math.PI) / 3;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (k === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Currency, stars, armour plates, crates: the art for progression screens. */
export function makeUiTextures(scene: Phaser.Scene): void {
  // Coin: gold disc with a star stamped in it.
  make(scene, 'coin', 64, 64, (ctx, w) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c - 8, c - 10, 2, c, c, 30);
    g.addColorStop(0, '#fff6c8');
    g.addColorStop(0.45, '#ffc93c');
    g.addColorStop(1, '#b87400');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff0a8';
    ctx.stroke();
    starPath(ctx, c, c + 1, 14, 6);
    ctx.fillStyle = '#c98500';
    ctx.fill();
  });

  // Diamond: cyan-violet cut gem.
  make(scene, 'gem', 64, 64, (ctx) => {
    ctx.save();
    ctx.shadowColor = '#8fe9ff';
    ctx.shadowBlur = 10;
    const g = ctx.createLinearGradient(10, 8, 54, 58);
    g.addColorStop(0, '#e8fbff');
    g.addColorStop(0.4, '#6fd9ff');
    g.addColorStop(1, '#8c4dff');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(18, 12);
    ctx.lineTo(46, 12);
    ctx.lineTo(58, 26);
    ctx.lineTo(32, 58);
    ctx.lineTo(6, 26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(6, 26);
    ctx.lineTo(58, 26);
    ctx.moveTo(18, 12);
    ctx.lineTo(25, 26);
    ctx.lineTo(32, 58);
    ctx.lineTo(39, 26);
    ctx.lineTo(46, 12);
    ctx.stroke();
  });

  // Star (white, tinted gold when earned and grey when not).
  make(scene, 'star', 96, 96, (ctx, w) => {
    const c = w / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,0.7)';
    ctx.shadowBlur = 10;
    starPath(ctx, c, c + 3, 42, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
    starPath(ctx, c, c + 3, 42, 18);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.stroke();
  });

  // Weapon card (small icon used in reward lists).
  make(scene, 'card', 56, 72, (ctx) => {
    ctx.fillStyle = '#1a2150';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(4, 4, 48, 64, 8);
    ctx.fill();
    ctx.stroke();
  });

  // Padlock for locked weapons and sectors.
  make(scene, 'lock', 80, 96, (ctx) => {
    ctx.strokeStyle = '#8a93c9';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(40, 40, 20, Math.PI, 0);
    ctx.lineTo(60, 52);
    ctx.moveTo(20, 40);
    ctx.lineTo(20, 52);
    ctx.stroke();
    ctx.fillStyle = '#8a93c9';
    ctx.beginPath();
    ctx.roundRect(8, 48, 64, 44, 10);
    ctx.fill();
    ctx.fillStyle = '#1a1f3a';
    ctx.beginPath();
    ctx.arc(40, 66, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(37, 66, 6, 14);
  });

  // Armour plate segment: steel hexagon with rivets (left untinted).
  make(scene, 'plate', 100, 100, (ctx, w) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 30, c, c, 50);
    halo.addColorStop(0, 'rgba(190,220,255,0.4)');
    halo.addColorStop(1, 'rgba(190,220,255,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, w);
    const g = ctx.createLinearGradient(c - 30, c - 34, c + 30, c + 34);
    g.addColorStop(0, '#f2f6ff');
    g.addColorStop(0.45, '#9aa8c2');
    g.addColorStop(1, '#46506a');
    hexPath(ctx, c, c, 40);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e8eeff';
    ctx.stroke();
    hexPath(ctx, c, c, 27);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(30,36,60,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#2b3148';
    for (let k = 0; k < 6; k++) {
      const a = Math.PI / 6 + (k * Math.PI) / 3;
      ctx.beginPath();
      ctx.arc(c + Math.cos(a) * 33, c + Math.sin(a) * 33, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Loot crate (white, tinted per crate type).
  make(scene, 'crate', 220, 200, (ctx, w, h) => {
    const glow = ctx.createRadialGradient(w / 2, h / 2, 30, w / 2, h / 2, 110);
    glow.addColorStop(0, 'rgba(255,255,255,0.45)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    // Body
    const body = ctx.createLinearGradient(0, 70, 0, 180);
    body.addColorStop(0, '#d8dcf0');
    body.addColorStop(1, '#6a7090');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.roundRect(30, 80, 160, 100, 14);
    ctx.fill();
    // Lid
    const lid = ctx.createLinearGradient(0, 40, 0, 90);
    lid.addColorStop(0, '#ffffff');
    lid.addColorStop(1, '#a8aecb');
    ctx.fillStyle = lid;
    ctx.beginPath();
    ctx.roundRect(22, 46, 176, 44, 14);
    ctx.fill();
    // Bands and glowing seam
    ctx.fillStyle = 'rgba(40,46,80,0.55)';
    ctx.fillRect(58, 46, 16, 134);
    ctx.fillRect(146, 46, 16, 134);
    ctx.save();
    ctx.shadowColor = '#ffffff';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(30, 88, 160, 6);
    ctx.restore();
    // Emblem
    hexPath(ctx, 110, 132, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    hexPath(ctx, 110, 132, 12);
    ctx.fillStyle = '#5a6088';
    ctx.fill();
  });
}
