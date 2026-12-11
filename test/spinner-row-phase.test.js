'use strict';

// Each row animates on its own beat. The frame ticks one step for the whole
// panel (lib/frame.js spinStep), and every row used to read its spinner, its
// pulse and its gradient off that same number — so all the working rows
// changed glyph in the same instant and the panel flashed as one object
// instead of N agents each doing its own thing. A row now adds a stable
// offset of its own to the shared step (lib/state.js composeLine).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// lib/config reads the file once, at require time, so each setting gets a
// fresh module graph pointed at its own config directory.
function load(toml = '') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-row-phase-'));
  fs.writeFileSync(path.join(dir, 'config.toml'), toml);
  const saved = process.env.HERDR_PLUGIN_CONFIG_DIR;
  process.env.HERDR_PLUGIN_CONFIG_DIR = dir;
  for (const key of Object.keys(require.cache)) {
    if (key.includes(`${path.sep}lib${path.sep}`)) delete require.cache[key];
  }
  try {
    return { config: require('../lib/config'), state: require('../lib/state') };
  } finally {
    if (saved === undefined) delete process.env.HERDR_PLUGIN_CONFIG_DIR;
    else process.env.HERDR_PLUGIN_CONFIG_DIR = saved;
  }
}

// Pane ids in the shape Herdr issues (see its agent list): two characters of
// workspace, a dot, two of the terminal.
const PANES = ['wC:pAA', 'wC:pAF', 'wN:p47', 'wN:p4A', 'wC:p89', 'wD:p53', 'wW:p8', 'wN:p6P'];

const spinner = (line) => line.titlePrefix.trim();

test('working rows do not all show the same frame', () => {
  const { state } = load();
  const shown = new Set(
    PANES.map((pane) => spinner(state.composeLine({ pane, name: 'claude' }, 'working', '', '', 0))),
  );
  assert.ok(shown.size > 1, `rows share a beat: ${[...shown].join(' ')}`);
});

test('the offsets spread over every frame of the cycle', () => {
  const { state, config } = load();
  const shown = new Set();
  for (let i = 0; i < 40; i++) {
    shown.add(spinner(state.composeLine({ pane: `w1:p${i.toString(36)}`, name: 'claude' }, 'working', '', '', 0)));
  }
  assert.deepEqual(shown, new Set(config.FRAMES));
});

test('a row still advances one frame per step, at its own place in the cycle', () => {
  const { state, config } = load();
  const entry = { pane: 'wC:pAA', name: 'claude' };
  const cycle = [];
  for (let step = 0; step < config.FRAMES.length; step++) {
    cycle.push(spinner(state.composeLine(entry, 'working', '', '', step)));
  }
  // Same frames, same order, rotated by the row's offset: the rate is what
  // must not change, only where in the cycle the row stands.
  const start = config.FRAMES.indexOf(cycle[0]);
  assert.notEqual(start, -1, 'the row shows a frame the config asks for');
  assert.deepEqual(
    cycle,
    config.FRAMES.map((_, i) => config.FRAMES[(start + i) % config.FRAMES.length]),
  );
  assert.notEqual(
    spinner(state.composeLine(entry, 'working', '', '', 7)),
    spinner(state.composeLine(entry, 'working', '', '', 8)),
  );
});

test('a row keeps its beat across a daemon restart', () => {
  const first = load();
  const second = load();
  assert.equal(
    spinner(first.state.composeLine({ pane: 'wN:p47', name: 'claude' }, 'working', '', '', 1234)),
    spinner(second.state.composeLine({ pane: 'wN:p47', name: 'claude' }, 'working', '', '', 1234)),
  );
});

test('the blocked pulse beats on its own too', () => {
  const { state } = load();
  // One step, one instant: rows waiting on an answer must not all be on the
  // same half of the pulse.
  const marks = new Set(
    PANES.map((pane) => spinner(state.composeLine({ pane, name: 'claude' }, 'blocked', '', '', 0))),
  );
  assert.equal(marks.size, 2, 'both halves of the pulse are showing at once');
});

test('a working title gradient is off phase between rows as well', () => {
  const { state } = load('working_animation = "gradient"\n');
  const phases = PANES.map((pane) => Number(state.composeLine({ pane, name: 'claude' }, 'working', '', '', 0).phase));
  assert.ok(new Set(phases).size > 1, 'bands run at the same phase');
  // Each row still runs at the panel's rate: one step moves it one stop.
  for (const pane of PANES) {
    const now = Number(state.composeLine({ pane, name: 'claude' }, 'working', '', '', 100).phase);
    const next = Number(state.composeLine({ pane, name: 'claude' }, 'working', '', '', 101).phase);
    for (const n of [2, 3, 12, 16]) assert.equal((((now - next) % n) + n) % n, 1);
  }
});

test('a row with no id follows the panel step', () => {
  const { state, config } = load();
  // Callers that compose a line with nothing to key on — the tests and the
  // snapshot recovery, which never animates — keep the shared beat.
  assert.equal(spinner(state.composeLine({ name: 'claude' }, 'working', '', '', 0)), config.FRAMES[0]);
  assert.equal(spinner(state.composeLine({ name: 'claude' }, 'working', '', '', 3)), config.FRAMES[3]);
});
