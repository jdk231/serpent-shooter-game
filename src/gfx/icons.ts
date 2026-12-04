import type * as Phaser from 'phaser';

type Ctx = CanvasRenderingContext2D;
const S = 128;
const C = S / 2;

function make(scene: Phaser.Scene, key: string, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, S, S);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx);
  tex.refresh();
}

function glowStroke(ctx: Ctx, color: string, width: number, path: () => void): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  path();
  ctx.stroke();
  ctx.restore();
}

function glowFill(ctx: Ctx, color: string, path: () => void): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  ctx.fillStyle = color;
  ctx.beginPath();
  path();
  ctx.fill();
  ctx.restore();
}

/** One 128×128 icon per upgrade card, keyed `icon-<upgrade id>`. */
export function makeIcons(scene: Phaser.Scene): void {
  make(scene, 'icon-plasma', (ctx) => {
    glowStroke(ctx, '#7ff3ff', 6, () => ctx.roundRect(C - 24, 22, 48, 86, 12));
    ctx.fillStyle = '#7ff3ff';
    ctx.fillRect(C - 10, 12, 20, 10);
    for (let i = 0; i < 3; i++) glowFill(ctx, '#bdf8ff', () => ctx.rect(C - 14, 82 - i * 22, 28, 14));
  });

  make(scene, 'icon-rapid', (ctx) => {
    for (let i = 0; i < 3; i++) {
      const y = 92 - i * 28;
      glowStroke(ctx, i === 2 ? '#ffffff' : '#7ff3ff', 9, () => {
        ctx.moveTo(C - 34, y + 16);
        ctx.lineTo(C, y - 14);
        ctx.lineTo(C + 34, y + 16);
      });
    }
  });

  make(scene, 'icon-split', (ctx) => {
    for (const a of [-0.45, 0, 0.45]) {
      glowStroke(ctx, '#7ff3ff', 7, () => {
        ctx.moveTo(C, 108);
        ctx.lineTo(C + Math.sin(a) * 90, 108 - Math.cos(a) * 90);
      });
      glowFill(ctx, '#ffffff', () => ctx.arc(C + Math.sin(a) * 90, 108 - Math.cos(a) * 90, 7, 0, Math.PI * 2));
    }
  });

  make(scene, 'icon-phase', (ctx) => {
    glowStroke(ctx, '#c85cff', 6, () => ctx.arc(C, 44, 18, 0, Math.PI * 2));
    glowStroke(ctx, '#c85cff', 6, () => ctx.arc(C, 86, 18, 0, Math.PI * 2));
    glowStroke(ctx, '#ffffff', 7, () => {
      ctx.moveTo(C, 120);
      ctx.lineTo(C, 10);
      ctx.moveTo(C - 14, 26);
      ctx.lineTo(C, 10);
      ctx.lineTo(C + 14, 26);
    });
  });

  make(scene, 'icon-crit', (ctx) => {
    glowStroke(ctx, '#ff5577', 6, () => ctx.arc(C, C, 36, 0, Math.PI * 2));
    glowStroke(ctx, '#ff5577', 6, () => {
      for (const [dx, dy] of [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ]) {
        ctx.moveTo(C + dx * 22, C + dy * 22);
        ctx.lineTo(C + dx * 52, C + dy * 52);
      }
    });
    glowFill(ctx, '#ffffff', () => ctx.arc(C, C, 7, 0, Math.PI * 2));
  });

  make(scene, 'icon-cryo', (ctx) => {
    glowStroke(ctx, '#bdf0ff', 6, () => {
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        ctx.moveTo(C - dx * 46, C - dy * 46);
        ctx.lineTo(C + dx * 46, C + dy * 46);
        for (const s of [-1, 1]) {
          const bx = C + s * dx * 30;
          const by = C + s * dy * 30;
          for (const t of [-1, 1]) {
            const b = a + t * 0.7;
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + s * Math.cos(b) * 14, by + s * Math.sin(b) * 14);
          }
        }
      }
    });
  });

  make(scene, 'icon-laser', (ctx) => {
    const pts = [
      [22, 112],
      [56, 30],
      [84, 92],
      [108, 20],
    ];
    glowStroke(ctx, '#ff3fa8', 7, () => {
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    });
    for (const [x, y] of pts.slice(1)) glowFill(ctx, '#ffffff', () => ctx.arc(x, y, 8, 0, Math.PI * 2));
  });

  make(scene, 'icon-drones', (ctx) => {
    ctx.setLineDash([6, 8]);
    glowStroke(ctx, 'rgba(127,243,255,0.7)', 3, () => ctx.ellipse(C, C, 48, 30, 0, 0, Math.PI * 2));
    ctx.setLineDash([]);
    glowFill(ctx, '#7ff3ff', () => {
      ctx.moveTo(C, C - 16);
      ctx.lineTo(C + 12, C + 12);
      ctx.lineTo(C - 12, C + 12);
    });
    for (const a of [0.3, 2.4, 4.4]) {
      const x = C + Math.cos(a) * 48;
      const y = C + Math.sin(a) * 30;
      glowFill(ctx, '#ffb347', () => {
        ctx.moveTo(x, y - 10);
        ctx.lineTo(x + 9, y + 8);
        ctx.lineTo(x - 9, y + 8);
      });
    }
  });

  make(scene, 'icon-arc', (ctx) => {
    glowFill(ctx, '#ffe066', () => {
      ctx.moveTo(74, 8);
      ctx.lineTo(30, 72);
      ctx.lineTo(60, 72);
      ctx.lineTo(48, 120);
      ctx.lineTo(98, 50);
      ctx.lineTo(66, 50);
      ctx.closePath();
    });
  });

  make(scene, 'icon-singularity', (ctx) => {
    const g = ctx.createRadialGradient(C, C, 4, C, C, 56);
    g.addColorStop(0, '#000000');
    g.addColorStop(0.45, '#000000');
    g.addColorStop(0.6, '#b07bff');
    g.addColorStop(1, 'rgba(120,60,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(C, C, 56, 0, Math.PI * 2);
    ctx.fill();
    for (let k = 0; k < 3; k++) {
      glowStroke(ctx, 'rgba(220,180,255,0.8)', 4, () => {
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          const r = 30 + t * 24;
          const th = (k * Math.PI * 2) / 3 + t * 2.4;
          if (i === 0) ctx.moveTo(C + Math.cos(th) * r, C + Math.sin(th) * r);
          else ctx.lineTo(C + Math.cos(th) * r, C + Math.sin(th) * r);
        }
      });
    }
  });

  make(scene, 'icon-lance', (ctx) => {
    const g = ctx.createLinearGradient(C - 24, 0, C + 24, 0);
    g.addColorStop(0, 'rgba(79,216,255,0)');
    g.addColorStop(0.5, 'rgba(220,250,255,1)');
    g.addColorStop(1, 'rgba(79,216,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(C - 24, 6, 48, 86);
    glowFill(ctx, '#7ff3ff', () => {
      ctx.moveTo(C, 88);
      ctx.lineTo(C + 22, 122);
      ctx.lineTo(C - 22, 122);
    });
  });

  make(scene, 'icon-overclock', (ctx) => {
    glowFill(ctx, '#ffc93c', () => {
      const teeth = 8;
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i * Math.PI) / teeth;
        const r = i % 2 === 0 ? 52 : 40;
        if (i === 0) ctx.moveTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
        else ctx.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
      }
      ctx.closePath();
    });
    ctx.fillStyle = '#0b0f24';
    ctx.beginPath();
    ctx.arc(C, C, 20, 0, Math.PI * 2);
    ctx.fill();
    glowFill(ctx, '#fff2b0', () => ctx.arc(C, C, 9, 0, Math.PI * 2));
  });

  make(scene, 'icon-chrono', (ctx) => {
    glowStroke(ctx, '#ffc93c', 6, () => ctx.arc(C, C, 46, 0, Math.PI * 2));
    glowStroke(ctx, '#ffffff', 6, () => {
      ctx.moveTo(C, C);
      ctx.lineTo(C, C - 30);
      ctx.moveTo(C, C);
      ctx.lineTo(C - 22, C + 10);
    });
    glowStroke(ctx, '#ff5fd0', 4, () => {
      ctx.moveTo(C + 18, 10);
      ctx.lineTo(C + 6, 40);
      ctx.lineTo(C + 22, 56);
      ctx.lineTo(C + 10, 82);
    });
  });

  // Blaster (only shown in the hangar): twin bolts leaving a gun barrel.
  make(scene, 'icon-blaster', (ctx) => {
    glowFill(ctx, '#7ff3ff', () => ctx.roundRect(C - 16, 70, 32, 46, 8));
    glowStroke(ctx, '#bdf8ff', 6, () => ctx.roundRect(C - 30, 92, 60, 22, 8));
    for (const dx of [-18, 18]) {
      glowStroke(ctx, '#ffffff', 9, () => {
        ctx.moveTo(C + dx, 56);
        ctx.lineTo(C + dx, 16);
      });
    }
  });

  // Wing Cannons: a ship silhouette with a bolt off each wing.
  make(scene, 'icon-wings', (ctx) => {
    glowFill(ctx, '#7ff3ff', () => {
      ctx.moveTo(C, 52);
      ctx.lineTo(C + 44, 108);
      ctx.lineTo(C, 94);
      ctx.lineTo(C - 44, 108);
      ctx.closePath();
    });
    for (const dx of [-40, 40]) {
      glowStroke(ctx, '#9dff7a', 8, () => {
        ctx.moveTo(C + dx, 80);
        ctx.lineTo(C + dx, 16);
      });
    }
  });

  // Flak Mortar: a shell on an arc, bursting.
  make(scene, 'icon-mortar', (ctx) => {
    ctx.setLineDash([6, 8]);
    glowStroke(ctx, 'rgba(255,170,90,0.8)', 4, () => {
      ctx.moveTo(18, 116);
      ctx.quadraticCurveTo(46, 6, 92, 50);
    });
    ctx.setLineDash([]);
    glowFill(ctx, '#ff8a3c', () => {
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const r = i % 2 === 0 ? 30 : 14;
        const x = 92 + Math.cos(a) * r;
        const y = 56 + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    });
    glowFill(ctx, '#fff2b0', () => ctx.arc(92, 56, 8, 0, Math.PI * 2));
  });

  // Rail Driver: two rails with a slug of light between them.
  make(scene, 'icon-rail', (ctx) => {
    for (const dx of [-26, 26]) glowStroke(ctx, '#bdf8ff', 7, () => {
      ctx.moveTo(C + dx, 118);
      ctx.lineTo(C + dx, 30);
    });
    const g = ctx.createLinearGradient(0, 120, 0, 0);
    g.addColorStop(0, 'rgba(127,255,212,0)');
    g.addColorStop(1, 'rgba(220,255,245,1)');
    ctx.fillStyle = g;
    ctx.fillRect(C - 10, 6, 20, 110);
    glowFill(ctx, '#7fffd4', () => ctx.roundRect(C - 14, 14, 28, 30, 8));
  });

  // Starfall: meteors with burning tails.
  make(scene, 'icon-starfall', (ctx) => {
    for (const [x, y, r] of [
      [88, 88, 18],
      [44, 60, 12],
      [100, 30, 9],
    ]) {
      const g = ctx.createLinearGradient(x - r * 3, y - r * 3, x, y);
      g.addColorStop(0, 'rgba(255,106,42,0)');
      g.addColorStop(1, 'rgba(255,140,60,0.9)');
      ctx.strokeStyle = g;
      ctx.lineWidth = r * 1.4;
      ctx.beginPath();
      ctx.moveTo(x - r * 3.2, y - r * 3.2);
      ctx.lineTo(x, y);
      ctx.stroke();
      glowFill(ctx, '#fff2b0', () => ctx.arc(x, y, r, 0, Math.PI * 2));
    }
  });
}
