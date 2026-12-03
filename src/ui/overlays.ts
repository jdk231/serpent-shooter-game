import * as Phaser from 'phaser';
import { FONT } from '../config';
import { getLayout } from '../layout';
import { resetProgress } from '../logic/save';
import { SENSITIVITY_STEP, getSettings, updateSettings } from '../logic/settings';
import { makeButton } from './button';
import { roundedPanel } from './widgets';

/** A full-screen dimmed layer that swallows taps. Destroy the container to close it. */
export function overlay(scene: Phaser.Scene, depth: number, alpha = 0.85): Phaser.GameObjects.Container {
  const L = getLayout();
  const root = scene.add.container(0, 0).setDepth(depth);
  root.add(scene.add.rectangle(0, 0, L.width, L.height, 0x02030a, alpha).setOrigin(0).setInteractive());
  return root;
}

/** "Are you sure?" box. Calls onYes only if confirmed. */
export function confirmDialog(
  scene: Phaser.Scene,
  depth: number,
  title: string,
  body: string,
  yesLabel: string,
  onYes: () => void,
): void {
  const L = getLayout();
  const W = L.width;
  const cy = L.height * 0.45;
  const root = overlay(scene, depth, 0.7);
  const w = 880;
  const h = 520;
  root.add(roundedPanel(scene, (W - w) / 2, cy - h / 2, w, h, 0xff3355, { line: 4, fillAlpha: 0.98 }));
  root.add(
    scene.add
      .text(W / 2, cy - h / 2 + 80, title, { fontFamily: FONT, fontSize: '56px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5),
  );
  root.add(
    scene.add
      .text(W / 2, cy - 40, body, {
        fontFamily: FONT,
        fontSize: '34px',
        color: '#aab4e8',
        align: 'center',
        lineSpacing: 10,
        wordWrap: { width: w - 100 },
      })
      .setOrigin(0.5),
  );
  const by = cy + h / 2 - 100;
  root.add(
    makeButton(scene, W / 2 - 200, by, 'CANCEL', () => root.destroy(), { width: 360, height: 110, fontSize: 38, color: 0x8a93c9 }),
  );
  root.add(
    makeButton(
      scene,
      W / 2 + 200,
      by,
      yesLabel,
      () => {
        root.destroy();
        onYes();
      },
      { width: 360, height: 110, fontSize: 38, color: 0xff3355 },
    ),
  );
}

export interface SettingsOptions {
  depth: number;
  /** Show "Reset all progress" (main menu only, never mid-run). */
  allowReset?: boolean;
  /** Called after progress was wiped. */
  onReset?: () => void;
  onClose?: () => void;
}

/** Settings panel. Changes save immediately. */
export function openSettings(scene: Phaser.Scene, opts: SettingsOptions): void {
  const L = getLayout();
  const W = L.width;
  const root = overlay(scene, opts.depth, 0.88);
  const close = () => {
    root.destroy();
    opts.onClose?.();
  };

  // Rebuild the rows whenever something changes; simpler than patching labels.
  let rows: Phaser.GameObjects.Container | null = null;
  const panelW = 960;
  const rowH = 150;
  const count = opts.allowReset ? 4 : 3;
  const panelH = 200 + count * rowH + 160;
  const top = Math.max(L.safeTop + 40, (L.height - panelH) / 2 - 60);
  root.add(roundedPanel(scene, (W - panelW) / 2, top, panelW, panelH, 0x4fd8ff, { line: 4, fillAlpha: 0.98 }));
  root.add(
    scene.add
      .text(W / 2, top + 90, 'SETTINGS', { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: '#e9fbff' })
      .setOrigin(0.5),
  );

  const left = (W - panelW) / 2 + 50;
  const right = (W + panelW) / 2 - 50;
  const label = (c: Phaser.GameObjects.Container, y: number, title: string, hint: string) => {
    c.add(scene.add.text(left, y - 22, title, { fontFamily: FONT, fontSize: '38px', fontStyle: 'bold', color: '#ffffff' }).setOrigin(0, 0.5));
    c.add(scene.add.text(left, y + 26, hint, { fontFamily: FONT, fontSize: '26px', color: '#8a93c9' }).setOrigin(0, 0.5));
  };
  const toggle = (c: Phaser.GameObjects.Container, y: number, on: boolean, onTap: () => void) => {
    c.add(
      makeButton(scene, right - 100, y, on ? 'ON' : 'OFF', onTap, {
        width: 200,
        height: 96,
        fontSize: 38,
        color: on ? 0x3ddc84 : 0x6b7299,
      }),
    );
  };

  const build = () => {
    rows?.destroy();
    const c = scene.add.container(0, 0);
    rows = c;
    root.add(c);
    const s = getSettings();
    let y = top + 210;

    label(c, y, 'Drag speed', 'How far the ship moves per finger move');
    const step = (d: number) => {
      updateSettings({ dragSensitivity: s.dragSensitivity + d });
      build();
    };
    c.add(makeButton(scene, right - 290, y, '−', () => step(-SENSITIVITY_STEP), { width: 96, height: 96, fontSize: 52, color: 0x8f7bff }));
    c.add(
      scene.add
        .text(right - 170, y, `${s.dragSensitivity.toFixed(2).replace(/0$/, '')}×`, {
          fontFamily: FONT,
          fontSize: '40px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5),
    );
    c.add(makeButton(scene, right - 48, y, '+', () => step(SENSITIVITY_STEP), { width: 96, height: 96, fontSize: 52, color: 0x8f7bff }));
    y += rowH;

    label(c, y, 'Screen shake', 'Camera shake and flashes');
    toggle(c, y, s.screenShake, () => {
      updateSettings({ screenShake: !s.screenShake });
      build();
    });
    y += rowH;

    label(c, y, 'HP numbers', 'Health shown on serpent segments');
    toggle(c, y, s.hpNumbers, () => {
      updateSettings({ hpNumbers: !s.hpNumbers });
      build();
    });
    y += rowH;

    if (opts.allowReset) {
      label(c, y, 'Reset progress', 'Sectors, stars, coins, cards, upgrades');
      c.add(
        makeButton(
          scene,
          right - 100,
          y,
          'RESET',
          () =>
            confirmDialog(
              scene,
              opts.depth + 10,
              'Reset everything?',
              'All sectors, stars, coins, diamonds, cards and weapon upgrades will be wiped. This cannot be undone.',
              'RESET',
              () => {
                resetProgress();
                updateSettings({ tutorialDone: false });
                opts.onReset?.();
              },
            ),
          { width: 200, height: 96, fontSize: 34, color: 0xff3355 },
        ),
      );
    }
  };
  build();

  root.add(makeButton(scene, W / 2, top + panelH - 100, 'DONE', close, { width: 420, height: 110, fontSize: 42 }));
}
