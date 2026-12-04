<img src="assets/icon.svg" width="64" height="64" alt="">

# Serpent shooter game — *Star Serpent* (working title)

A starfighter vs. a growing cosmic serpent. The serpent crawls out of a wormhole
and winds down the screen toward your defense line; shoot its segments apart
before its head gets through. Built as a web app you install to your iPhone home
screen — no App Store, no ads, no energy timers.

Created in [T3 Code](https://t3.codes).

## Run it

```sh
npm install        # needs Node 22+
npm run dev        # prints a "Network" URL you can open on your phone
```

**Play on your iPhone while developing:** phone and PC on the same Wi-Fi, open
the Network URL (e.g. `http://192.168.1.20:5173`) in Safari. If it won't load,
allow Node.js through Windows Firewall (private networks).

**Install it properly:** deploy (below), open the site in Safari, tap
**Share → Add to Home Screen**. It then launches full-screen, works offline,
and keeps your progress.

## Deploy (GitHub Pages)

Push this repo to GitHub, then in the repo's **Settings → Pages** set *Source*
to **GitHub Actions**. Every push to `main`/`master` runs the tests, builds, and
publishes to `https://<user>.github.io/<repo>/`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload, reachable from your phone |
| `npm test` | Unit tests for the game logic (path, serpent, levels) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the built `dist/` (tests the offline service worker) |
| `npm run icons` | Regenerate the home-screen icons in `public/icons/` |

## Code map

- `src/logic/` — pure game rules, no rendering (unit tested)
  - `path.ts` arc-length path · `shapes.ts` + `serpentine.ts` the five route shapes
  - `worm.ts` serpent state: movement, gaps, knockback, armour, head shield
  - `serpents.ts` serpent types (incl. the Leviathan boss and the Eclipse Wyrm final boss)
  - `levels.ts` the 30-sector campaign + difficulty curve · `twists.ts` surges and rage · `difficulty.ts` Easy/Medium/Hard · `balance.ts` core numbers
  - `upgrades.ts` in-run upgrade cards, rarities, weapon stats, and `estimatePower` (the balance model `balance.test.ts` checks the curve against)
  - `stars.ts` star goals · `economy.ts` weapon unlocks, upgrade costs, rewards, crates
  - `save.ts` local save (v2, migrates v1) and progression rules · `settings.ts` player settings
- `src/scenes/` — Phaser scenes: `Boot` (draws textures), `Menu`, `Sectors`,
  `Hangar` (permanent upgrades), `Crates` (loot crates), `Game`
- `src/game/` — special weapons, spores, beam effects
- `src/ui/` — buttons, the upgrade picker, dialogs and the settings panel
- `src/gfx/` — procedural art (no image files) and the starfield
- `src/config.ts` — tuning knobs (fire rate, speeds, drag sensitivity…)
- `public/` — PWA manifest, service worker, icons

## Roadmap

1. ~~Core loop: drag-to-fly ship, growing serpent, segments with HP, lose line~~
2. ~~Cargo pods → pick 1 of 3 upgrades (one reroll per sector, rarity tiers), serpent spores, retuned difficulty~~
3. ~~Sector design: path shapes, serpent types, bosses, star ratings, coin rewards~~
4. ~~Cards/coins/diamonds: permanent weapon upgrades, weapon unlocks, loot crates~~
5. ~~Quality of life: pause menu, auto-pause, settings, first-run hint~~
6. ~~30-sector campaign with a final boss; Easy/Medium/Hard difficulty~~
7. ~~Harder, grindier curve; spore-free intro sectors with surges and rage; weapon rebalance + 4 new weapons~~
8. Polish: sound, more effects
9. Balance pass from playtesting
