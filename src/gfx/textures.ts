import type * as Phaser from 'phaser';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: Draw): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  draw(tex.getContext(), w, h);
  tex.refresh();
}

function softDot(ctx: CanvasRenderingContext2D, w: number): void {
  const c = w / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, w);
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * All art is drawn procedurally at boot, so there are no image files to load
 * and everything stays crisp. Swap any of these for real sprites later.
 */
export function makeTextures(scene: Phaser.Scene): void {
  make(scene, 'glow', 128, 128, (ctx, w) => softDot(ctx, w));
  make(scene, 'spark', 32, 32, (ctx, w) => softDot(ctx, w));

  // Body segment: white/grey sphere, tinted per segment at runtime.
  make(scene, 'orb', 100, 100, (ctx, w) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 30, c, c, 50);
    halo.addColorStop(0, 'rgba(255,255,255,0.45)');
    halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo;
    circle(ctx, c, c, 50);
    ctx.fill();

    const body = ctx.createRadialGradient(c - 12, c - 14, 4, c, c, 37);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.35, '#e4e4e4');
    body.addColorStop(0.8, '#8a8a8a');
    body.addColorStop(1, '#4a4a4a');
    ctx.fillStyle = body;
    circle(ctx, c, c, 36);
    ctx.fill();

    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    circle(ctx, c, c, 34.5);
    ctx.stroke();
  });

  // Cargo pod (chest): gold hexagon with a glowing core.
  make(scene, 'pod', 110, 110, (ctx, w) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 28, c, c, 55);
    halo.addColorStop(0, 'rgba(255,200,60,0.6)');
    halo.addColorStop(1, 'rgba(255,200,60,0)');
    ctx.fillStyle = halo;
    circle(ctx, c, c, 55);
    ctx.fill();

    const hex = (r: number) => {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + Math.PI / 6;
        const x = c + Math.cos(a) * r;
        const y = c + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };
    const g = ctx.createLinearGradient(c, c - 40, c, c + 40);
    g.addColorStop(0, '#fff6c2');
    g.addColorStop(0.45, '#ffc93c');
    g.addColorStop(1, '#b86b00');
    ctx.fillStyle = g;
    hex(40);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff3c4';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,60,0,0.6)';
    hex(26);
    ctx.stroke();

    const core = ctx.createRadialGradient(c, c, 0, c, c, 15);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(0.5, '#7ff3ff');
    core.addColorStop(1, 'rgba(60,200,255,0)');
    ctx.fillStyle = core;
    circle(ctx, c, c, 15);
    ctx.fill();
  });

  // Serpent head, facing +x (rotated to the path direction at runtime).
  make(scene, 'head', 170, 170, (ctx, w) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 40, c, c, 85);
    halo.addColorStop(0, 'rgba(255,80,210,0.5)');
    halo.addColorStop(1, 'rgba(255,80,210,0)');
    ctx.fillStyle = halo;
    circle(ctx, c, c, 85);
    ctx.fill();

    for (const s of [-1, 1]) {
      // back fins
      ctx.fillStyle = '#9b3dff';
      ctx.beginPath();
      ctx.moveTo(c - 26, c + s * 28);
      ctx.lineTo(c - 68, c + s * 54);
      ctx.lineTo(c - 44, c + s * 14);
      ctx.closePath();
      ctx.fill();
      // mandibles
      ctx.fillStyle = '#ff7ad9';
      ctx.beginPath();
      ctx.moveTo(c + 20, c + s * 26);
      ctx.quadraticCurveTo(c + 64, c + s * 42, c + 76, c + s * 10);
      ctx.quadraticCurveTo(c + 52, c + s * 22, c + 30, c + s * 8);
      ctx.closePath();
      ctx.fill();
    }

    const skull = ctx.createRadialGradient(c + 8, c - 16, 6, c, c, 56);
    skull.addColorStop(0, '#ffd2f4');
    skull.addColorStop(0.35, '#ff5fd0');
    skull.addColorStop(0.8, '#8a1f9e');
    skull.addColorStop(1, '#3a0848');
    ctx.fillStyle = skull;
    ctx.beginPath();
    ctx.ellipse(c, c, 54, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffd6f5';
    ctx.stroke();

    ctx.save();
    ctx.shadowColor = '#fff36b';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#fff7a0';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(c + 24, c + s * 17, 12, 7, s * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#2a0636';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(c + 27, c + s * 17, 3, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Shield bubble around the head while the body is intact.
  make(scene, 'ring', 180, 180, (ctx, w) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c, c, 58, c, c, 88);
    g.addColorStop(0, 'rgba(120,220,255,0)');
    g.addColorStop(0.55, 'rgba(170,240,255,0.95)');
    g.addColorStop(0.72, 'rgba(120,220,255,0.35)');
    g.addColorStop(1, 'rgba(120,220,255,0)');
    ctx.fillStyle = g;
    circle(ctx, c, c, 88);
    ctx.fill();
  });

  // Player starfighter, nose up.
  make(scene, 'ship', 140, 150, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(80,220,255,0.9)';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(70, 8);
    ctx.lineTo(86, 52);
    ctx.lineTo(128, 108);
    ctx.lineTo(124, 120);
    ctx.lineTo(90, 110);
    ctx.lineTo(82, 134);
    ctx.lineTo(58, 134);
    ctx.lineTo(50, 110);
    ctx.lineTo(16, 120);
    ctx.lineTo(12, 108);
    ctx.lineTo(54, 52);
    ctx.closePath();
    const hull = ctx.createLinearGradient(0, 8, 0, 134);
    hull.addColorStop(0, '#f2fdff');
    hull.addColorStop(0.45, '#6fd3ff');
    hull.addColorStop(1, '#1d3f8f');
    ctx.fillStyle = hull;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#d8f8ff';
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,90,200,0.9)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(30, 108);
    ctx.lineTo(56, 80);
    ctx.moveTo(110, 108);
    ctx.lineTo(84, 80);
    ctx.stroke();

    const canopy = ctx.createRadialGradient(66, 58, 2, 70, 66, 20);
    canopy.addColorStop(0, '#ffffff');
    canopy.addColorStop(0.4, '#ffd36b');
    canopy.addColorStop(1, '#ff6a3d');
    ctx.fillStyle = canopy;
    ctx.beginPath();
    ctx.ellipse(70, 66, 9, 20, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  make(scene, 'bullet', 28, 64, (ctx, w, h) => {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(160,240,255,0.95)');
    g.addColorStop(0.6, 'rgba(60,190,255,0.45)');
    g.addColorStop(1, 'rgba(40,150,255,0)');
    ctx.fillStyle = g;
    circle(ctx, 0, 0, w / 2);
    ctx.fill();
    ctx.restore();
  });

  make(scene, 'wormhole', 240, 240, (ctx, w) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(0.28, 'rgba(10,0,25,1)');
    g.addColorStop(0.42, 'rgba(150,70,255,0.85)');
    g.addColorStop(0.6, 'rgba(90,40,200,0.35)');
    g.addColorStop(1, 'rgba(60,20,140,0)');
    ctx.fillStyle = g;
    circle(ctx, c, c, c);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(220,170,255,0.55)';
    for (let arm = 0; arm < 4; arm++) {
      ctx.beginPath();
      for (let k = 0; k <= 20; k++) {
        const t = k / 20;
        const r = 30 + t * 80;
        const th = (arm * Math.PI) / 2 + t * 2.6;
        const x = c + Math.cos(th) * r;
        const y = c + Math.sin(th) * r;
        if (k === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });

  // Companion drone: small arrowhead, nose up.
  make(scene, 'drone', 44, 48, (ctx) => {
    ctx.save();
    ctx.shadowColor = 'rgba(255,170,70,0.9)';
    ctx.shadowBlur = 10;
    ctx.fillStyle = '#ffd08a';
    ctx.beginPath();
    ctx.moveTo(22, 4);
    ctx.lineTo(40, 40);
    ctx.lineTo(22, 32);
    ctx.lineTo(4, 40);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#7ff3ff';
    ctx.beginPath();
    ctx.arc(22, 22, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  make(scene, 'missile', 20, 44, (ctx, w, h) => {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(1, h / w);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,200,110,0.95)');
    g.addColorStop(0.7, 'rgba(255,120,40,0.45)');
    g.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = g;
    circle(ctx, 0, 0, w / 2);
    ctx.fill();
    ctx.restore();
  });

  // Serpent spore: angry red-orange orb with a spiky rim, so it reads as "dodge me".
  make(scene, 'spore', 64, 64, (ctx, w) => {
    const c = w / 2;
    const g = ctx.createRadialGradient(c, c, 2, c, c, c);
    g.addColorStop(0, 'rgba(255,255,220,1)');
    g.addColorStop(0.25, 'rgba(255,120,60,1)');
    g.addColorStop(0.55, 'rgba(255,40,90,0.55)');
    g.addColorStop(1, 'rgba(255,20,80,0)');
    ctx.fillStyle = g;
    circle(ctx, c, c, c);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,200,120,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ctx.moveTo(c + Math.cos(a) * 12, c + Math.sin(a) * 12);
      ctx.lineTo(c + Math.cos(a) * 22, c + Math.sin(a) * 22);
    }
    ctx.stroke();
  });

  make(scene, 'stars', 512, 512, (ctx, w, h) => {
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const r = Math.random() < 0.9 ? 0.6 + Math.random() * 1.1 : 1.8 + Math.random() * 1.2;
      const a = (0.35 + Math.random() * 0.65).toFixed(2);
      const tint = Math.random();
      ctx.fillStyle =
        tint < 0.15 ? `rgba(170,200,255,${a})` : tint < 0.25 ? `rgba(255,200,240,${a})` : `rgba(255,255,255,${a})`;
      circle(ctx, x, y, r);
      ctx.fill();
    }
  });
}
