'use strict';

// The sidebar's state inks follow the live Herdr theme when it is a file
// theme: done and blocked take its green and red, the freshness scale its
// greys. A role under the contrast floor, a built-in theme and a missing file
// all keep the palette's own inks.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const palette = require('../lib/palette');
const themeRoles = require('../lib/theme-roles');
const managed = require('../lib/managed-config');
const identity = require('../lib/identity');

const SONOKAI = `[theme.custom]
accent = "#f85e84"
panel_bg = "#2d2a2e"
surface1 = "#605d68"
overlay0 = "#848089"
overlay1 = "#848089"
text = "#e3e1e4"
subtext0 = "#848089"
green = "#9ecd6f"
red = "#f85e84"
mauve = "#ab9df2"
teal = "#78dce8"
`;

function themesDir(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-themes-'));
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, `${name}.toml`), text);
  return dir;
}

test('a file theme supplies the state inks', () => {
  const dir = themesDir({ 'sonokai-shusia': SONOKAI });
  const { roles, tag } = themeRoles.forTheme('sonokai-shusia', dir);
  assert.match(tag, /^sonokai-shusia [0-9a-f]{8}$/);
  const inks = palette.stateFor('dark', roles);
  assert.equal(inks.done, '#9ecd6f');
  assert.equal(inks.blocked, '#f85e84');
  assert.equal(inks.unknown, '#ab9df2');
  assert.equal(inks.idleFresh, '#78dce8');
  assert.equal(inks.idleNormal, '#e3e1e4');
  assert.equal(inks.idleStale, '#848089');
  assert.equal(inks.subtle, '#e3e1e4');
  assert.equal(inks.none, palette.stateFor('dark').none, 'an ink no role covers keeps the palette');
});

test('a role under the contrast floor keeps the palette ink', () => {
  const dim = SONOKAI.replace('overlay0 = "#848089"', 'overlay0 = "#3b383e"');
  const { roles } = themeRoles.forTheme('dim', themesDir({ dim }));
  assert.equal(palette.stateFor('dark', roles).idleStale, palette.stateFor('dark').idleStale);
});

test('no file, a built-in name or a bad slug: no roles', () => {
  const dir = themesDir({});
  assert.deepEqual(themeRoles.forTheme('catppuccin', dir), { roles: null, tag: 'none', fill: null });
  assert.equal(themeRoles.readRoles('../etc/passwd', dir), null);
  assert.equal(themeRoles.readRoles(null, dir), null);
});

test('the block names the theme it was written from', () => {
  const dir = themesDir({ 'sonokai-shusia': SONOKAI });
  const theme = themeRoles.forTheme('sonokai-shusia', dir);
  const block = managed.sidebarBlock('dark', theme);
  assert.equal(managed.blockTheme(block), theme.tag);
  assert.ok(block.includes('token = "$title_done", fg = "#9ecd6f"'));
  assert.equal(managed.blockTheme(managed.sidebarBlock('dark')), 'none');
  assert.equal(managed.blockOverLimit(`${block}\n`), false);
});

test('single quotes and #rgb are read as Herdr reads them', () => {
  const short = "[theme.custom]\npanel_bg = '#222'\ngreen = '#9e7'\n";
  assert.deepEqual(themeRoles.readRoles('short', themesDir({ short })), { panel_bg: '#222222', green: '#99ee77' });
});

test('an ink must clear the floor on the focused row too', () => {
  const { roles } = themeRoles.forTheme('s', themesDir({ s: SONOKAI }));
  // #848089 is 3.66:1 on the panel but 2.68:1 on a #423f46 focused row.
  assert.equal(palette.stateFor('dark', roles, '#423f46').idleStale, palette.stateFor('dark').idleStale);
  assert.equal(palette.stateFor('dark', roles, '#423f46').done, '#9ecd6f');
  const sidebar = SONOKAI.replace('panel_bg = "#2d2a2e"', 'panel_bg = "#2d2a2e"\nsidebar_bg = "#9ecd6f"');
  const onGreen = themeRoles.forTheme('g', themesDir({ g: sidebar })).roles;
  assert.equal(palette.stateFor('dark', onGreen).done, palette.stateFor('dark').done, 'measured on sidebar_bg');
});

test('the focused-row fill is part of the tag', () => {
  const dir = themesDir({ s: SONOKAI });
  assert.notEqual(themeRoles.forTheme('s', dir, '#423f46').tag, themeRoles.forTheme('s', dir).tag);
  assert.equal(themeRoles.normalizeHex('#ABC'), '#aabbcc');
  assert.equal(themeRoles.normalizeHex('rgb(1,2,3)'), null);
});

test('a config on disk: auto_switch keeps the palette, a theme-only refresh, a foreign table wins', () => {
  const sidebar = identity.markers('sidebar');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'radar-xdg-'));
  fs.mkdirSync(path.join(home, 'herdr', 'themes'), { recursive: true });
  fs.writeFileSync(path.join(home, 'herdr', 'themes', 'sonokai-shusia.toml'), SONOKAI);
  const file = path.join(home, 'herdr', 'config.toml');
  const old = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = home;
  try {
    const stale = `${sidebar.start}\n[ui.sidebar.agents]\n# theme colours: none\nrows = [["$gap"]]\n${sidebar.end}\n`;
    fs.writeFileSync(file, `[theme]\nname = "sonokai-shusia"\nauto_switch = false\n\n[ui]\n\n${stale}`);
    assert.equal(managed.themeStale(fs.readFileSync(file, 'utf8')), true);
    assert.deepEqual(managed.refreshSidebar(), { ok: true, changed: true });
    const after = fs.readFileSync(file, 'utf8');
    assert.match(managed.blockTheme(after), /^sonokai-shusia [0-9a-f]{8}$/);
    assert.ok(after.includes('fg = "#9ecd6f"'), 'theme green written');
    assert.equal(managed.themeStale(after), false);

    fs.writeFileSync(file, after.replace('auto_switch = false', 'auto_switch = true'));
    assert.equal(managed.themeStale(fs.readFileSync(file, 'utf8')), true, 'auto_switch: palette inks expected');
    managed.refreshSidebar();
    assert.equal(managed.blockTheme(fs.readFileSync(file, 'utf8')), 'none');

    fs.writeFileSync(file, `${fs.readFileSync(file, 'utf8')}\n[ui.sidebar.spaces]\nrow_gap = 1\n`);
    assert.equal(managed.refreshSidebar().changed, true);
    assert.ok(!fs.readFileSync(file, 'utf8').includes(sidebar.start), 'the user table wins');
  } finally {
    if (old === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = old;
  }
});

test('an edited theme file changes the tag', () => {
  const dir = themesDir({ a: SONOKAI });
  const before = themeRoles.forTheme('a', dir).tag;
  fs.writeFileSync(path.join(dir, 'a.toml'), SONOKAI.replace('#9ecd6f', '#a7df78'));
  assert.notEqual(themeRoles.forTheme('a', dir).tag, before);
});
