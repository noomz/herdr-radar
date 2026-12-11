'use strict';

// The live Herdr theme's own colour roles, so the sidebar's state inks can
// wear that theme's green, red and greys rather than the palette's fixed ones.
//
// Sidebar cells take static hex (quirks §1), so the roles are read when the
// block is written, and the block records which theme and which values it was
// written from (managed-config.js THEME_TAG). The daemon compares that on
// start and rewrites a block left behind by a theme switch or an edited theme.
//
// Only a file theme has roles to read: Herdr loads `themes/<name>.toml` beside
// its config.toml as `[theme.custom]` tokens on top of its default palette. A
// built-in has no file, so under one the sidebar keeps the palette's inks.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { herdrConfigPath } = require('./paths');
const { tableRaw } = require('./toml-blocks');

// The roles the sidebar maps its inks from (palette.js THEME_INKS), plus the
// panel they are measured against.
const ROLES = [
  'panel_bg',
  'sidebar_bg',
  'active_row_bg',
  'text',
  'subtext0',
  'overlay0',
  'overlay1',
  'green',
  'red',
  'mauve',
  'teal',
];
// Herdr takes `#rgb` and `#rrggbb`, in either kind of TOML string.
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/;

function hexValue(raw) {
  const value = /^(["'])(.*)\1$/.exec(raw ?? '')?.[2]?.toLowerCase();
  const match = value && HEX.exec(value);
  if (!match) return null;
  return match[1].length === 3 ? `#${[...match[1]].map((c) => c + c).join('')}` : value;
}
// Herdr's own rule for a theme file's name (config/theme.rs).
const SLUG = /^[a-z0-9-]+$/;

function themesDir() {
  return path.join(path.dirname(herdrConfigPath()), 'themes');
}

// The roles of theme `name`, or null when it has no readable file or the file
// names no panel to measure against.
function readRoles(name, dir = themesDir()) {
  if (!name || !SLUG.test(name)) return null;
  let text;
  try {
    text = fs.readFileSync(path.join(dir, `${name}.toml`), 'utf8');
  } catch {
    return null;
  }
  const roles = {};
  for (const role of ROLES) {
    const value = hexValue(tableRaw(text, 'theme.custom', role));
    if (value) roles[role] = value;
  }
  return roles.panel_bg ? roles : null;
}

// What the sidebar block is written from: the roles, and the tag that names
// them. The tag carries a digest of the values, so regenerating a theme file
// under the same name still reads as a change.
function forTheme(name, dir) {
  const roles = readRoles(name, dir);
  if (!roles) return { roles: null, tag: 'none' };
  const digest = crypto.createHash('sha1').update(JSON.stringify(roles)).digest('hex').slice(0, 8);
  return { roles, tag: `${name} ${digest}` };
}

module.exports = { readRoles, forTheme, themesDir, ROLES };
