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
  assert.deepEqual(themeRoles.forTheme('catppuccin', dir), { roles: null, tag: 'none' });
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

test('an edited theme file changes the tag', () => {
  const dir = themesDir({ a: SONOKAI });
  const before = themeRoles.forTheme('a', dir).tag;
  fs.writeFileSync(path.join(dir, 'a.toml'), SONOKAI.replace('#9ecd6f', '#a7df78'));
  assert.notEqual(themeRoles.forTheme('a', dir).tag, before);
});
