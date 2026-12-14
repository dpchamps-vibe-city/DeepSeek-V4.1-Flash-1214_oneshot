import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/nunito/400.css';
import '@fontsource/nunito/600.css';
import '@fontsource/nunito/700.css';
import '@fontsource/nunito/800.css';
import './style.css';

import * as THREE from 'three';
import { AssetLib, CHARACTERS } from './game/assets';
import { audio } from './game/audio';
import { Game, type GameEvents, type LevelEnterKind, type LevelSummary } from './game/game';
import { Input } from './game/input';
import {
  LEVEL_CONFIGS,
  LEVEL_COUNT,
  MOTES_PER_LEVEL,
  progressFor,
  type LevelDef,
} from './game/levels';
import { altMetres } from './game/physics';
import { sanitizeSeed, makeTrailSeed } from './game/rng';
import { Stage } from './game/stage';
import {
  MAX_STARS,
  formatTime,
  getBest,
  loadSave,
  persistSave,
  starsFromGoals,
  totalPoints,
  totalStars,
  type GoalSet,
  type SaveData,
} from './game/storage';
import { LEVEL_ACCENTS, THEMES } from './game/themes';
import { MoteField } from './game/visuals';
import { buildMenuDiorama, type MenuDiorama } from './game/world';

const $id = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

type ScreenName = 'loading' | 'menu' | 'game';
type ModalName = 'intro' | 'pause' | 'clear' | 'levels' | 'howto' | null;

// ---------------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------------
const canvas = $id<HTMLCanvasElement>('game-canvas');
const skyStars = $id('sky-stars');
const screenLoading = $id('screen-loading');
const screenMenu = $id('screen-menu');
const loadingFill = $id('loading-fill');
const loadingText = $id('loading-text');
const hud = $id('hud');
const hudLevelNum = $id('hud-level-num');
const hudLevelName = $id('hud-level-name');
const hudAlt = $id('hud-alt');
const hudMotes = $id('hud-motes');
const hudMoon = $id('hud-moon');
const hudFlawless = $id('hud-flawless');
const hudScore = $id('hud-score');
const hudProgressFill = $id('hud-progress-fill');
const hudProgressDot = $id('hud-progress-dot');
const hudTick1 = $id('hud-tick-1');
const hudTick2 = $id('hud-tick-2');
const goalMotesEl = $id('goal-motes');
const goalMoonEl = $id('goal-moon');
const goalFlawlessEl = $id('goal-flawless');
const scorePillEl = hudScore.parentElement as HTMLElement;
const btnPause = $id<HTMLButtonElement>('btn-pause');
const touchControls = $id('touch-controls');
const btnTouchLeft = $id<HTMLButtonElement>('touch-left');
const btnTouchRight = $id<HTMLButtonElement>('touch-right');
const btnTouchJump = $id<HTMLButtonElement>('touch-jump');
const keyHint = $id('key-hint');
const toastsEl = $id('toasts');
const bannerEl = $id('level-banner');
const bannerKicker = $id('banner-kicker');
const bannerTitle = $id('banner-title');
const bannerSub = $id('banner-sub');
const confettiRoot = $id('confetti-root');
const fadeEl = $id('fade');
const flashEl = $id('flash');
const modalRoot = $id('modal-root');
const modalBackdrop = $id('modal-backdrop');
const modalCards = Array.from(document.querySelectorAll<HTMLElement>('.modal-card'));
const cardIntro = $id('intro-card');
const cardPause = $id('pause-card');
const cardClear = $id('clear-card');
const clearContent = $id('clear-content');
const cardLevels = $id('levels-card');
const cardHowto = $id('howto-card');
const levelsGrid = $id('levels-grid');
const levelsSeed = $id('levels-seed');
const btnContinue = $id<HTMLButtonElement>('btn-continue');
const btnStart = $id<HTMLButtonElement>('btn-start');
const btnNew = $id<HTMLButtonElement>('btn-new');
const btnLevels = $id<HTMLButtonElement>('btn-levels');
const btnHow = $id<HTMLButtonElement>('btn-how');
const btnMenuSound = $id<HTMLButtonElement>('menu-sound');
const continueSub = $id('continue-sub');
const statStars = $id('stat-stars');
const statHeight = $id('stat-height');
const statPoints = $id('stat-points');
const pickerRow = $id('character-picker');
const pickerName = $id('picker-name');
const cloudBands = Array.from(document.querySelectorAll<HTMLElement>('.cloud-band'));

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
const stage = new Stage(canvas);
const worldRoot = new THREE.Group();
worldRoot.visible = false;
stage.scene.add(worldRoot);
const input = new Input();
const assets = new AssetLib();
const moteField = new MoteField(stage.scene, 64);
moteField.setTheme(THEMES.meadow);

let save: SaveData = loadSave();
let game: Game;
let diorama: MenuDiorama | null = null;
let screen: ScreenName = 'loading';
let activeModal: ModalName = null;
let ready = false;
let isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
let keyHintWanted = false;
let keyHintTimer = 0;
let passiveTime = 0;
let lastFrame = performance.now();
let lastHudSync = 0;
let lastInteractiveSig = '';
let activeBannerTimer = 0;
let fadeTimer = 0;
let initialSeed: string | null = null;

const baseUrl = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');

function applyTouchClass(): void {
  document.body.classList.toggle('is-touch', isTouch);
}

// ---------------------------------------------------------------------------
// Small UI utilities
// ---------------------------------------------------------------------------
function showToast(
  title: string,
  sub: string,
  tone: 'gold' | 'mint' | 'purple' | 'warn' | 'info' = 'gold',
  icon = '✦',
): void {
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  const ico = document.createElement('span');
  ico.className = 't-ico';
  ico.textContent = icon;
  const body = document.createElement('span');
  body.textContent = title;
  if (sub) {
    const small = document.createElement('small');
    small.textContent = sub;
    body.appendChild(small);
  }
  el.append(ico, body);
  toastsEl.appendChild(el);
  while (toastsEl.children.length > 3) toastsEl.firstElementChild?.remove();
  window.setTimeout(() => {
    el.classList.add('leaving');
    window.setTimeout(() => el.remove(), 320);
  }, 2300);
}

function popGoal(el: HTMLElement): void {
  el.classList.remove('pop');
  // force reflow so the animation can replay
  void el.offsetWidth;
  el.classList.add('pop');
}

function showBanner(level: LevelDef, kickerOverride?: string): void {
  bannerKicker.textContent = kickerOverride ?? `Level ${String(level.index + 1).padStart(2, '0')} · ${THEMES[level.theme].label}`;
  bannerTitle.textContent = level.name;
  bannerSub.textContent = level.subtitle;
  bannerEl.classList.add('show');
  window.clearTimeout(activeBannerTimer);
  activeBannerTimer = window.setTimeout(() => bannerEl.classList.remove('show'), 2900);
}

function hideBanner(): void {
  window.clearTimeout(activeBannerTimer);
  bannerEl.classList.remove('show');
}

function showFade(on: boolean, danger = false): void {
  window.clearTimeout(fadeTimer);
  if (on) {
    fadeEl.classList.toggle('danger', danger);
    fadeEl.classList.add('show');
  } else {
    // let the snap settle for a beat before revealing the new view
    fadeTimer = window.setTimeout(() => {
      fadeEl.classList.remove('show');
    }, 60);
  }
}

function flashScreen(): void {
  flashEl.classList.remove('fire');
  void flashEl.offsetWidth;
  flashEl.classList.add('fire');
}

function launchConfetti(count = 90): void {
  confettiRoot.innerHTML = '';
  const colors = ['#ffd35e', '#ff9558', '#ff7e78', '#62e0c0', '#c7a2ff', '#8fd3ff', '#fff3c4', '#ffb4dd'];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    el.className = 'confetti-piece';
    const w = 6 + Math.random() * 8;
    const h = 9 + Math.random() * 12;
    el.style.setProperty('--x', `${Math.random() * 100}%`);
    el.style.setProperty('--w', `${w}px`);
    el.style.setProperty('--h', `${h}px`);
    el.style.setProperty('--c', colors[Math.floor(Math.random() * colors.length)]);
    el.style.setProperty('--r', Math.random() < 0.35 ? '50%' : '2px');
    el.style.setProperty('--dur', `${2.4 + Math.random() * 1.9}s`);
    el.style.setProperty('--delay', `${Math.random() * 0.45}s`);
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * 260}px`);
    el.style.setProperty('--rot', `${360 + Math.random() * 900}deg`);
    frag.appendChild(el);
  }
  confettiRoot.appendChild(frag);
  window.setTimeout(() => {
    confettiRoot.innerHTML = '';
  }, 5200);
}

function generateStars(): void {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 110; i++) {
    const s = document.createElement('i');
    const big = i % 7 === 0;
    const size = big ? 3 : 1.2 + Math.random() * 1.4;
    if (big) s.classList.add('big');
    s.style.left = `${(Math.random() * 100).toFixed(2)}%`;
    s.style.top = `${(Math.random() * 78).toFixed(2)}%`;
    s.style.width = `${size}px`;
    s.style.height = `${size}px`;
    s.style.setProperty('--tw', `${2.2 + Math.random() * 3.2}s`);
    s.style.setProperty('--td', `${Math.random() * 3}s`);
    frag.appendChild(s);
  }
  skyStars.appendChild(frag);
}

// ---------------------------------------------------------------------------
// Theme / modal helpers
// ---------------------------------------------------------------------------
function applyTheme(themeId: LevelDef['theme']): void {
  const spec = THEMES[themeId];
  document.body.dataset.theme = themeId;
  document.body.dataset.sky = spec.id;
  audio.setTheme(spec);
  stage.setTheme(spec);
  moteField.setTheme(spec);
}

function setModal(name: ModalName): void {
  activeModal = name;
  for (const card of modalCards) card.classList.add('hidden');
  if (!name) {
    modalRoot.classList.add('hidden');
    refreshInteractive();
    return;
  }
  modalRoot.classList.remove('hidden');
  const map: Record<Exclude<ModalName, null>, HTMLElement> = {
    intro: cardIntro,
    pause: cardPause,
    clear: cardClear,
    levels: cardLevels,
    howto: cardHowto,
  };
  map[name].classList.remove('hidden');
  // restart the pop-in animation whenever a card is opened
  const card = map[name];
  card.style.animation = 'none';
  void card.offsetWidth;
  card.style.animation = '';
  refreshInteractive();
}

function refreshInteractive(): void {
  const modalOpen = activeModal !== null;
  const mode = game?.mode ?? 'idle';
  input.enabled = screen === 'game' && !modalOpen && mode === 'playing';
  const showTouch =
    isTouch &&
    screen === 'game' &&
    !modalOpen &&
    (mode === 'playing' || mode === 'dying' || mode === 'falling' || mode === 'celebrating');
  const showHint = !isTouch && screen === 'game' && !modalOpen && mode === 'playing' && keyHintWanted;
  const sig = `${showTouch}|${showHint}|${input.enabled}`;
  if (sig === lastInteractiveSig) return;
  lastInteractiveSig = sig;
  touchControls.classList.toggle('visible', showTouch);
  keyHint.classList.toggle('visible', showHint);
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
function syncHud(force = false): void {
  if (!game || !game.currentLevel) return;
  const h = game.getHud();
  if (h.levelIdx !== undefined || force) {
    // update DOM (cheap; called on events and ~12x/sec while playing)
  }
  const level = h.level!;
  hudLevelNum.textContent = String(h.levelIdx + 1).padStart(2, '0');
  hudLevelName.textContent = level.name;
  hudAlt.textContent = `▲ ${h.altitudeM} m / ${h.levelHeightM} m`;
  hudMotes.textContent = `${h.motes}/${h.motesTotal}`;
  hudMoon.textContent = h.moon ? 'found' : 'hidden';
  hudFlawless.textContent = h.flawless ? 'clean' : 'broken';
  goalMotesEl.classList.toggle('done', h.motesDone);
  goalMoonEl.classList.toggle('done', h.moon);
  goalFlawlessEl.classList.toggle('broken', !h.flawless);
  goalFlawlessEl.classList.toggle('done', h.flawless);
  hudScore.textContent = fmt(h.score);

  const p = Math.max(0, Math.min(1, h.progress));
  const pct = `${(p * 100).toFixed(2)}%`;
  hudProgressFill.style.width = pct;
  hudProgressDot.style.left = pct;

  if (level.checkpoints.length >= 3) {
    const p1 = Math.max(0, Math.min(1, progressFor(level, level.checkpoints[1].y)));
    const p2 = Math.max(0, Math.min(1, progressFor(level, level.checkpoints[2].y)));
    hudTick1.style.left = `${(p1 * 100).toFixed(2)}%`;
    hudTick2.style.left = `${(p2 * 100).toFixed(2)}%`;
    hudTick1.classList.toggle('passed', h.cpIdx >= 1);
    hudTick2.classList.toggle('passed', h.cpIdx >= 2);
  }
}

// ---------------------------------------------------------------------------
// Screens & menu
// ---------------------------------------------------------------------------
function setScreen(name: ScreenName): void {
  screen = name;
  screenMenu.classList.toggle('hidden', name !== 'menu');
  hud.classList.toggle('hidden', name !== 'game');
  refreshInteractive();
}

function leaveMenuForGame(): void {
  audio.unlock();
  if (diorama) diorama.group.visible = false;
  setScreen('game');
  hideBanner();
  keyHintWanted = false;
  game.setGameplayVisible(true);
}

function menuCameraParams(): { lookX: number; centerY: number; swayX: number; swayY: number } {
  const a = stage.aspect;
  if (a < 0.82) {
    return { lookX: 2.25, centerY: stage.halfH * 0.58, swayX: 0.1, swayY: 0.06 };
  }
  if (a < 1.2) {
    return { lookX: 1.95, centerY: stage.halfH * 0.48, swayX: 0.16, swayY: 0.07 };
  }
  return { lookX: 2.3 - 0.335 * stage.halfW, centerY: 1.2, swayX: 0.34, swayY: 0.08 };
}

function snapMenuCamera(): void {
  const mp = menuCameraParams();
  stage.snapOrbit(mp.centerY, mp.lookX);
}

function refreshMenuUI(): void {
  const hasRun = !!save.run;
  btnContinue.classList.toggle('hidden', !hasRun);
  btnStart.classList.toggle('hidden', hasRun);
  btnNew.classList.toggle('hidden', !hasRun);
  if (save.run) {
    const lvl = LEVEL_CONFIGS[save.run.levelIdx];
    const cpTxt = save.run.cpIdx > 0 ? `Waystone ${save.run.cpIdx}` : 'Trailhead';
    continueSub.textContent = `Level ${save.run.levelIdx + 1} · ${lvl.name} · ${cpTxt}`;
  }
  statStars.textContent = `${totalStars(save.meta)} / ${MAX_STARS}`;
  statHeight.textContent = `${fmt(save.meta.bestHeight)} m`;
  statPoints.textContent = fmt(totalPoints(save.meta));
  document.body.classList.toggle('sound-off', !save.meta.sound);

  const char = CHARACTERS.find((c) => c.id === save.meta.character) ?? CHARACTERS[0];
  pickerName.textContent = `${char.name} · ${char.blurb}`;
  pickerRow.querySelectorAll<HTMLButtonElement>('.picker-btn').forEach((btn) => {
    const selected = btn.dataset.char === char.id;
    btn.classList.toggle('selected', selected);
    btn.setAttribute('aria-checked', selected ? 'true' : 'false');
  });
}

function showMenu(snap = true): void {
  setModal(null);
  hideBanner();
  keyHintWanted = false;
  keyHint.classList.remove('visible');
  setScreen('menu');
  applyTheme('meadow');
  if (diorama) diorama.group.visible = true;
  game.setGameplayVisible(false);
  refreshMenuUI();
  if (snap) snapMenuCamera();
  stage.setFog(21.9, 37.5);
}

function startNewClimb(): void {
  audio.unlock();
  audio.click();
  const seed = initialSeed ?? makeTrailSeed();
  initialSeed = null;
  beginFresh(seed, 0);
}

function beginFresh(seed: string, levelIdx: number): void {
  audio.unlock();
  setModal(null);
  leaveMenuForGame();
  delete save.run;
  save.meta.trailSeed = seed;
  game.startFresh(seed, levelIdx);
  persistSave(save);
}

function continueClimb(): void {
  if (!save.run) return;
  audio.unlock();
  audio.click();
  setModal(null);
  leaveMenuForGame();
  const ok = game.continueRun(save.run);
  if (!ok) {
    showMenu();
    showToast('Could not restore that climb', 'Starting fresh instead', 'warn', '!');
    return;
  }
  // onLevelEntered('restore') already restored HUD/banner; persist meta unlock touch
  persistSave(save);
  refreshInteractive();
}

function buildCharacterPicker(): void {
  pickerRow.innerHTML = '';
  for (const c of CHARACTERS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-btn';
    btn.dataset.char = c.id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', `Climb as ${c.name} — ${c.blurb}`);
    btn.title = `${c.name} · ${c.blurb}`;
    btn.style.backgroundImage = `url("${baseUrl}ui/characters/${c.id}.png")`;
    btn.addEventListener('click', () => {
      if (save.meta.character === c.id) return;
      audio.unlock();
      audio.click();
      save.meta.character = c.id;
      game.setCharacter(c.id);
      diorama?.setCharacter(assets, c.id);
      persistSave(save);
      refreshMenuUI();
    });
    pickerRow.appendChild(btn);
  }
}

function toggleSound(): void {
  audio.unlock();
  save.meta.sound = !save.meta.sound;
  audio.setEnabled(save.meta.sound);
  document.body.classList.toggle('sound-off', !save.meta.sound);
  persistSave(save);
  if (save.meta.sound) audio.click();
}

// ---------------------------------------------------------------------------
// Intro card
// ---------------------------------------------------------------------------
function showIntroCard(level: LevelDef): void {
  const cfg = LEVEL_CONFIGS[level.index];
  $id('intro-kicker').textContent = `Level ${String(level.index + 1).padStart(2, '0')} · ${THEMES[level.theme].label}`;
  $id('intro-seed').textContent = game.currentTrail?.seed ?? '—';
  $id('intro-name').textContent = level.name;
  $id('intro-sub').textContent = level.subtitle;
  $id('intro-blurb').textContent = cfg.blurb;
  setModal('intro');
  if (!isTouch) {
    window.setTimeout(() => $id<HTMLButtonElement>('btn-begin').focus({ preventScroll: true }), 80);
  }
}

function beginFromIntro(): void {
  if (!game || game.mode !== 'intro') return;
  audio.unlock();
  audio.click();
  if (game.beginPlaying()) {
    setModal(null);
    syncHud(true);
    const level = game.currentLevel!;
    showBanner(level);
    if (!isTouch && level.index === 0 && !save.meta.tutorialSeen) {
      keyHintWanted = true;
      save.meta.tutorialSeen = true;
      persistSave(save);
      window.clearTimeout(keyHintTimer);
      keyHintTimer = window.setTimeout(() => {
        keyHintWanted = false;
        refreshInteractive();
      }, 9000);
    }
    refreshInteractive();
  }
}

// ---------------------------------------------------------------------------
// Pause
// ---------------------------------------------------------------------------
function renderPauseCard(): void {
  const h = game.getHud();
  const level = h.level!;
  $id('pause-sub').textContent = `Level ${h.levelIdx + 1} · ${level.name} · Trail ${h.trailSeed}`;
  const cpLabel = h.cpIdx === 0 ? 'Trailhead' : `Waystone ${h.cpIdx}/2`;
  $id('pause-stats').innerHTML = `
    <div class="pause-stat"><strong>${fmt(h.score)}</strong><small>Score</small></div>
    <div class="pause-stat"><strong>${h.motes}/${h.motesTotal}</strong><small>Sun motes</small></div>
    <div class="pause-stat"><strong>${cpLabel}</strong><small>Progress</small></div>
  `;
}

function openPause(): void {
  if (!game || screen !== 'game' || game.mode !== 'playing') return;
  if (!game.pause()) return;
  audio.click();
  renderPauseCard();
  setModal('pause');
  syncHud();
}

function resumeFromPause(): void {
  if (!game.resume()) {
    setModal(null);
    return;
  }
  audio.click();
  setModal(null);
  refreshInteractive();
}

// ---------------------------------------------------------------------------
// Level clear / final summit cards
// ---------------------------------------------------------------------------
function starRow(goals: GoalSet, delayBase = 0.35): string {
  const flags = [goals.motes, goals.moon, goals.flawless];
  const labels = ['Sun Motes', 'Moonpetal', 'Flawless'];
  return flags
    .map(
      (lit, i) =>
        `<span class="big-star ${lit ? 'lit pop' : ''}" title="${labels[i]}" style="animation-delay:${delayBase + i * 0.16}s">★</span>`,
    )
    .join('');
}

function goalScoreLines(s: LevelSummary): string {
  const motePts = s.motes * 15;
  const moonPts = s.moon ? 50 : 0;
  const line = (
    cls: string,
    ico: string,
    title: string,
    sub: string,
    pts: string,
    got: boolean,
  ) => `
    <div class="score-line ${got ? 'got' : 'missed'} ${cls}">
      <span class="sl-ico">${ico}</span>
      <span class="sl-main"><strong>${title}</strong><small>${sub}</small></span>
      <span class="sl-pts">${pts}</span>
    </div>`;
  return `
    ${line('', '▲', 'Reach the summit beacon', 'The glowing arch is yours', '+100', true)}
    ${line(
      '',
      '●',
      `Sun Motes ${s.motes}/${s.motesTotal}`,
      s.goals.motes ? 'Every golden mote gathered' : 'All three earn a star — check the side-isles',
      `+${motePts}`,
      s.goals.motes,
    )}
    ${line(
      'purple',
      '◆',
      'Moonpetal',
      s.moon ? 'The hidden jewel is yours' : 'Still tucked away on a tricky side-isle',
      `+${moonPts}`,
      s.moon,
    )}
    ${line(
      'mint',
      '✦',
      'Flawless ascent',
      s.flawless ? 'No falls, no scrapes — beautifully done' : 'A tumble ended the streak, but the summit is yours',
      `+${s.flawless ? 75 : 0}`,
      s.flawless,
    )}
  `;
}

function showClearCard(s: LevelSummary): void {
  const level = s.level;
  const num = String(level.index + 1).padStart(2, '0');
  const seed = save.run?.seed ?? game.currentTrail?.seed ?? save.meta.trailSeed;
  const best = getBest(save.meta, level.index);
  cardClear.classList.toggle('final', s.finalLevel);

  if (!s.finalLevel) {
    const next = game.currentTrail!.levels[level.index + 1];
    const nextCfg = LEVEL_CONFIGS[level.index + 1];
    const subline = s.stars === 3 ? 'A flawless little masterpiece.' : s.stars === 2 ? 'So close to a perfect ascent.' : 'A lovely little ascent.';
    clearContent.innerHTML = `
      <div class="clear-head">
        <span class="kicker">Level ${num} cleared · ${THEMES[level.theme].label}</span>
        <h2 class="card-title" id="clear-title">${level.name}</h2>
        <p class="clear-sub">${subline}</p>
        <div class="clear-stars">${starRow(s.goals)}</div>
        ${s.isNewBest ? `<span class="new-best-chip">✦ New best score</span>` : ''}
      </div>
      <div class="score-lines">${goalScoreLines(s)}</div>
      <div class="score-total">
        <div class="st-label"><strong>Level score</strong><small>Best for this isle: ${fmt(best.points)} pts</small></div>
        <div class="st-value">+${fmt(s.points)}<small>pts</small></div>
      </div>
      <div class="next-strip">
        <span class="ns-arrow">↑</span>
        <div>
          <small>Up next · Level ${String(level.index + 2).padStart(2, '0')} · ${THEMES[next.theme].label}</small>
          <strong>${next.name}</strong>
          <span class="ns-note">${nextCfg.blurb}</span>
        </div>
      </div>
      <div class="card-actions stack">
        <button class="btn btn-primary btn-wide" id="btn-keep-climbing"><span>Keep Climbing</span><span class="btn-arrow">→</span></button>
        <div class="btn-row">
          <button class="btn btn-ghost" id="btn-replay-clear">Replay Level</button>
          <button class="btn btn-ghost" id="btn-camp-clear">Back to Camp</button>
        </div>
      </div>
    `;
  } else {
    const perfect = s.totalStarsMeta >= MAX_STARS;
    clearContent.innerHTML = `
      <div class="clear-head">
        <span class="kicker">Starlit Summit reached · Trail ${seed}</span>
        <h2 class="card-title" id="clear-title">You Climbed the Sky!</h2>
        <p class="clear-sub">Six regions, 356 metres above the clouds, one very brave climber.</p>
        <div class="clear-stars">${starRow(s.goals, 0.3)}</div>
        ${
          perfect
            ? `<span class="summit-medal">🏆 100% — every star collected</span>`
            : `<span class="new-best-chip">Summit cleared · ${s.totalStarsMeta}/${MAX_STARS} stars so far</span>`
        }
      </div>
      <div class="summit-stats">
        <div class="summit-stat"><strong>${fmt(s.totalPointsMeta)}</strong><small>Best score</small></div>
        <div class="summit-stat"><strong>${s.totalStarsMeta} / ${MAX_STARS}</strong><small>Stars collected</small></div>
        <div class="summit-stat"><strong>${fmt(save.meta.bestHeight)} m</strong><small>Highest climb</small></div>
      </div>
      <div class="score-lines">${goalScoreLines(s)}</div>
      <div class="score-total">
        <div class="st-label"><strong>Final isle score</strong><small>${s.isNewBest ? 'A personal best on the summit!' : `Best for this isle: ${fmt(best.points)} pts`}</small></div>
        <div class="st-value">+${fmt(s.points)}<small>pts</small></div>
      </div>
      <div class="next-strip">
        <span class="ns-arrow">✦</span>
        <div>
          <small>${perfect ? 'The whole sky trail is yours' : 'Still chasing 100%?'}</small>
          <strong>${perfect ? 'Every mote, petal and perfect ascent — found.' : `${MAX_STARS - s.totalStarsMeta} star${MAX_STARS - s.totalStarsMeta === 1 ? '' : 's'} left to find`}</strong>
          <span class="ns-note">${
            perfect
              ? 'Thank you for climbing with us. The isles will keep bobbing along.'
              : 'Back at camp, open the Level Map to revisit any unlocked region and polish your run.'
          }</span>
        </div>
      </div>
      <div class="card-actions stack">
        <button class="btn btn-primary btn-wide" id="btn-camp-clear"><span>Back to Camp</span><span class="btn-arrow">→</span></button>
        <div class="btn-row">
          <button class="btn btn-ghost" id="btn-replay-clear">Replay Summit</button>
          <button class="btn btn-ghost" id="btn-camp-clear-2">Level Map at Camp</button>
        </div>
      </div>
    `;
  }

  const keep = document.getElementById('btn-keep-climbing') as HTMLButtonElement | null;
  const replay = document.getElementById('btn-replay-clear') as HTMLButtonElement | null;
  const camp = document.getElementById('btn-camp-clear') as HTMLButtonElement | null;
  const camp2 = document.getElementById('btn-camp-clear-2') as HTMLButtonElement | null;

  keep?.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    setModal(null);
    game.keepClimbing();
    refreshInteractive();
  });
  replay?.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    setModal(null);
    game.replayLevel();
    refreshInteractive();
  });
  const goCamp = () => {
    audio.click();
    game.backToCamp();
    setModal(null);
    showMenu();
  };
  camp?.addEventListener('click', goCamp);
  camp2?.addEventListener('click', () => {
    audio.click();
    game.backToCamp();
    setModal(null);
    showMenu(false);
    openLevels();
  });

  setModal('clear');
  // focus the primary action for keyboard players
  if (!isTouch) {
    window.setTimeout(() => {
      const primary = cardClear.querySelector<HTMLButtonElement>('.btn-primary');
      primary?.focus({ preventScroll: true });
    }, 120);
  }
}

// ---------------------------------------------------------------------------
// Level map & how-to
// ---------------------------------------------------------------------------
function buildLevelCards(): void {
  levelsGrid.innerHTML = '';
  levelsSeed.textContent = save.meta.trailSeed;
  for (let i = 0; i < LEVEL_COUNT; i++) {
    const cfg = LEVEL_CONFIGS[i];
    const best = getBest(save.meta, i);
    const locked = i > save.meta.unlocked;
    const theme = THEMES[cfg.theme];
    const goalIcons = [
      { on: best.goals.motes, glyph: '●', cls: '' },
      { on: best.goals.moon, glyph: '◆', cls: 'moon' },
      { on: best.goals.flawless, glyph: '✦', cls: 'flawless' },
    ];
    const stars = [0, 1, 2]
      .map((s) => `<span class="${s < best.stars ? 'on' : ''}">★</span>`)
      .join('');
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `level-card${locked ? ' locked' : ''}`;
    card.dataset.level = String(i);
    card.disabled = locked;
    card.setAttribute('aria-label', `${locked ? 'Locked: ' : ''}Level ${i + 1}, ${cfg.name}`);
    const grad = `linear-gradient(150deg, ${theme.accent} 0%, #313c78 100%)`;
    const thumbUrl = new URL(`${baseUrl}ui/levels/level-${i + 1}.jpg`, document.baseURI).href;
    card.style.setProperty('--card-img', `url("${thumbUrl}")`);
    card.style.setProperty('--card-grad', grad);
    const subline = locked
      ? `${theme.label} · Locked`
      : best.points > 0
        ? `${theme.label} · Best ${fmt(best.points)} pts`
        : `${theme.label} · Not climbed yet`;
    card.innerHTML = `
      <span class="level-card-bg"></span>
      <span class="level-card-scrim"></span>
      <span class="level-card-top">
        <span class="lc-num">${String(i + 1).padStart(2, '0')}</span>
        <span class="lc-stars" aria-label="${best.stars} of 3 stars">${stars}</span>
      </span>
      <span class="level-card-body">
        <strong>${cfg.name}</strong>
        <small>${subline}</small>
        <span class="lc-goals">
          ${goalIcons.map((g) => `<span class="${g.on ? 'on' : ''} ${g.cls}">${g.glyph}</span>`).join('')}
        </span>
      </span>
      ${
        locked
          ? `<span class="level-card-lock"><span class="lock-ico">🔒</span><strong>${cfg.name}</strong><small>${
              i === 0 ? 'Start climbing to unlock' : `Clear ${LEVEL_CONFIGS[i - 1].name} to unlock`
            }</small></span>`
          : ''
      }
    `;
    if (!locked) {
      card.addEventListener('click', () => {
        audio.unlock();
        audio.click();
        setModal(null);
        beginFresh(save.meta.trailSeed, i);
      });
    }
    levelsGrid.appendChild(card);
  }
}

function openLevels(): void {
  if (screen !== 'menu') return;
  audio.click();
  buildLevelCards();
  setModal('levels');
}

function openHowTo(): void {
  if (screen !== 'menu') return;
  audio.click();
  setModal('howto');
}

// ---------------------------------------------------------------------------
// Game event callbacks
// ---------------------------------------------------------------------------
const gameEvents: GameEvents = {
  onLevelEntered(level: LevelDef, kind: LevelEnterKind) {
    applyTheme(level.theme);
    syncHud(true);
    if (kind === 'intro') {
      hideBanner();
      showIntroCard(level);
    } else if (kind === 'continue') {
      setModal(null);
      showBanner(level);
      syncHud(true);
    } else if (kind === 'restore') {
      setModal(null);
      showBanner(level, `Welcome back · Trail ${game.currentTrail?.seed ?? ''}`);
      syncHud(true);
    }
    refreshInteractive();
  },

  onHudChanged() {
    syncHud();
  },

  onCheckpoint() {
    showToast('Waystone lit', 'Checkpoint saved', 'mint', '✦');
    syncHud();
  },

  onCollectible(c, info) {
    if (c.kind === 'moon') {
      showToast('Moonpetal found!', '+50', 'purple', '◆');
      popGoal(goalMoonEl);
    } else if (info.allMotes) {
      showToast('All Sun Motes gathered!', `+${MOTES_PER_LEVEL * 15}`, 'gold', '●');
      popGoal(goalMotesEl);
    } else {
      showToast(`Sun Mote ${info.motes}/${MOTES_PER_LEVEL}`, '+15', 'gold', '●');
      popGoal(goalMotesEl);
    }
    syncHud();
    if (scorePillEl?.animate) {
      scorePillEl.animate(
        [{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'scale(1)' }],
        { duration: 300, easing: 'ease-out' },
      );
    }
  },

  onFlawlessBroken() {
    showToast('Flawless run ended', 'Shake it off and keep climbing', 'warn', '✦');
    popGoal(goalFlawlessEl);
    syncHud();
  },

  onFall() {
    showFade(true, false);
  },

  onHurt() {
    flashScreen();
    showFade(true, true);
    if (navigator.vibrate) {
      try {
        navigator.vibrate(40);
      } catch {
        /* ignore */
      }
    }
  },

  onRespawn(voluntary) {
    showFade(false);
    syncHud();
    if (voluntary) showToast('Back at the waystone', '', 'mint', '✦');
    refreshInteractive();
  },

  onCelebrate(level) {
    launchConfetti(level.index === LEVEL_COUNT - 1 ? 170 : 90);
  },

  onLevelClear(summary) {
    syncHud(true);
    showClearCard(summary);
  },

  onSave() {
    persistSave(save);
  },
};

// ---------------------------------------------------------------------------
// Input bindings
// ---------------------------------------------------------------------------
function bindHoldButton(
  el: HTMLButtonElement,
  onDown: () => void,
  onUp: () => void,
): void {
  let activePointer: number | null = null;
  const release = (e: PointerEvent) => {
    if (activePointer === null || e.pointerId !== activePointer) return;
    activePointer = null;
    el.classList.remove('pressed');
    onUp();
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (activePointer !== null) return;
    activePointer = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    el.classList.add('pressed');
    onDown();
  });
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

function bindInputs(): void {
  bindHoldButton(
    btnTouchLeft,
    () => input.setTouchLeft(true),
    () => input.setTouchLeft(false),
  );
  bindHoldButton(
    btnTouchRight,
    () => input.setTouchRight(true),
    () => input.setTouchRight(false),
  );
  bindHoldButton(
    btnTouchJump,
    () => input.setTouchJump(true),
    () => input.setTouchJump(false),
  );

  const releaseTouchButtons = () => {
    btnTouchLeft.classList.remove('pressed');
    btnTouchRight.classList.remove('pressed');
    btnTouchJump.classList.remove('pressed');
    input.setTouchLeft(false);
    input.setTouchRight(false);
    input.setTouchJump(false);
  };
  window.addEventListener('blur', releaseTouchButtons);

  window.addEventListener(
    'touchstart',
    () => {
      if (!isTouch) {
        isTouch = true;
        applyTouchClass();
        refreshInteractive();
      }
    },
    { passive: true },
  );

  // Global keyboard shortcuts (Escape / P / Enter)
  window.addEventListener('keydown', (e) => {
    if (!ready) return;
    const key = e.code;
    if (key === 'Escape' || key === 'KeyP') {
      if (activeModal === 'pause') {
        e.preventDefault();
        resumeFromPause();
      } else if (activeModal === 'levels' || activeModal === 'howto') {
        e.preventDefault();
        audio.click();
        setModal(null);
      } else if (screen === 'game' && activeModal === null && game.mode === 'playing') {
        e.preventDefault();
        openPause();
      } else if (screen === 'game' && activeModal === 'intro') {
        e.preventDefault();
        game.backToCamp();
        setModal(null);
        showMenu();
      }
      return;
    }
    if (activeModal === 'intro' && (key === 'Enter' || key === 'Space')) {
      e.preventDefault();
      beginFromIntro();
      return;
    }
    if (activeModal === 'clear' && key === 'Enter') {
      const primary = cardClear.querySelector<HTMLButtonElement>('.btn-primary');
      if (primary) {
        e.preventDefault();
        primary.click();
      }
    }
  });

  // Modal backdrop clicks
  modalBackdrop.addEventListener('click', () => {
    if (activeModal === 'pause') resumeFromPause();
    else if (activeModal === 'levels' || activeModal === 'howto') {
      audio.click();
      setModal(null);
    }
  });

  // Menu buttons
  btnContinue.addEventListener('click', continueClimb);
  btnStart.addEventListener('click', startNewClimb);
  btnNew.addEventListener('click', startNewClimb);
  btnLevels.addEventListener('click', openLevels);
  btnHow.addEventListener('click', openHowTo);
  btnMenuSound.addEventListener('click', toggleSound);
  btnPause.addEventListener('click', openPause);

  // Intro card buttons
  $id('btn-begin').addEventListener('click', beginFromIntro);
  $id('btn-intro-back').addEventListener('click', () => {
    audio.click();
    game.backToCamp();
    setModal(null);
    showMenu();
  });

  // Pause card buttons
  $id('btn-resume').addEventListener('click', resumeFromPause);
  $id('btn-checkpoint').addEventListener('click', () => {
    audio.click();
    setModal(null);
    game.restartCheckpoint();
    syncHud();
    refreshInteractive();
  });
  $id('btn-replay-pause').addEventListener('click', () => {
    audio.click();
    setModal(null);
    game.replayLevel();
    refreshInteractive();
  });
  $id('btn-quit').addEventListener('click', () => {
    audio.click();
    game.backToCamp();
    setModal(null);
    showMenu();
  });

  // Level map & how-to close buttons
  $id('btn-levels-close').addEventListener('click', () => {
    audio.click();
    setModal(null);
  });
  $id('btn-howto-close').addEventListener('click', () => {
    audio.click();
    setModal(null);
  });

  // Audio unlock on first interaction anywhere
  window.addEventListener(
    'pointerdown',
    () => {
      audio.unlock();
    },
    { passive: true },
  );

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'game' && activeModal === null && game?.mode === 'playing') {
      openPause();
    }
  });

  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => {
    window.setTimeout(onResize, 120);
  });
}

function onResize(): void {
  stage.resize();
  game?.onResize();
  if (screen === 'menu') {
    snapMenuCamera();
  }
}

function handlePadPause(): void {
  if (screen !== 'game') return;
  if (activeModal === 'intro') {
    beginFromIntro();
  } else if (activeModal === 'pause') {
    resumeFromPause();
  } else if (activeModal === null && game.mode === 'playing') {
    openPause();
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
function updateClouds(): void {
  const travel = stage.camY * 18 + passiveTime * 9;
  cloudBands.forEach((band, i) => {
    const factor = 0.16 + i * 0.11;
    band.style.backgroundPositionX = `${-(travel * factor) % 1900}px`;
  });
}

function loop(now: number): void {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
  lastFrame = now;
  passiveTime += dt;

  if (ready) {
    if (screen === 'game' && game) {
      input.pollGamepad();
      if (input.consumePadPause()) handlePadPause();
      game.frame(dt);
      if (passiveTime - lastHudSync > 0.09) {
        lastHudSync = passiveTime;
        syncHud();
      }
      refreshInteractive();
    } else if (screen === 'menu' && diorama) {
      diorama.update(passiveTime, dt);
      const mp = menuCameraParams();
      stage.updateOrbit(
        dt,
        mp.centerY,
        mp.lookX,
        0,
        Math.sin(passiveTime * 0.16) * mp.swayX,
        Math.sin(passiveTime * 0.21) * mp.swayY,
      );
    }

    moteField.update(dt, stage.camY, stage.lookX, stage.halfW + 2.5, stage.halfH + 2.5);
    updateClouds();
    stage.render();
  }

  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
function updateLoading(loaded: number, total: number): void {
  const pct = Math.round((loaded / total) * 100);
  loadingFill.style.width = `${pct}%`;
  loadingText.textContent = pct >= 100 ? 'Ready to climb!' : `Waking the floating isles… ${pct}%`;
}

function setSoundFromMeta(): void {
  audio.setEnabled(save.meta.sound);
  document.body.classList.toggle('sound-off', !save.meta.sound);
}

async function boot(): Promise<void> {
  generateStars();
  applyTouchClass();
  applyTheme('meadow');
  audio.setEnabled(save.meta.sound);
  bindInputs();

  // optional URL helpers used for testing & sharing
  const params = new URLSearchParams(location.search);
  const seedParam = params.get('seed');
  if (seedParam) {
    initialSeed = sanitizeSeed(seedParam);
    save.meta.trailSeed = initialSeed;
    if (params.get('fresh') === '1') delete save.run;
  }
  if (params.get('unlockall') === '1') save.meta.unlocked = LEVEL_COUNT - 1;
  if (params.get('mute') === '1') save.meta.sound = false;
  setSoundFromMeta();

  try {
    await assets.loadAll(updateLoading);
  } catch (err) {
    loadingText.textContent = 'A cloud drifted into the engine. Please refresh to try again.';
    console.error(err);
    return;
  }

  game = new Game(stage, assets, worldRoot, save, gameEvents, input);
  buildCharacterPicker();
  diorama = buildMenuDiorama(assets, save.meta.character);
  stage.scene.add(diorama.group);

  ready = true;
  window.addEventListener('resize', () => {
    if (screen === 'menu') snapMenuCamera();
  });
  showMenu(true);
  refreshMenuUI();

  // fade the loading screen away
  loadingFill.style.width = '100%';
  loadingText.textContent = 'Ready to climb!';
  window.setTimeout(() => {
    screenLoading.classList.add('leaving');
    window.setTimeout(() => screenLoading.classList.add('hidden'), 700);
  }, 260);

  // debug / automated testing handle
  (window as unknown as Record<string, unknown>).__cloudberry = {
    game,
    stage,
    assets,
    save,
    audio,
    showMenu,
    showClearCard,
    openLevels,
    openHowTo,
    beginFresh,
    continueClimb,
    refreshMenuUI,
    applyTheme,
  };

  // Optional auto-start used by automated screenshots/tests: ?autostart=1&level=0
  if (params.get('autostart') === '1') {
    const lvl = Math.max(0, Math.min(LEVEL_COUNT - 1, Number(params.get('level') ?? 0)));
    beginFresh(save.meta.trailSeed, lvl);
    if (params.get('begin') === '1') beginFromIntro();
  }
}

lastFrame = performance.now();
requestAnimationFrame(loop);
void boot();
