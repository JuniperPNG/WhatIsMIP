/* =================================================================================================
   check_contrast.js — is every text colour readable on the ground it sits on, in both themes?
   =================================================================================================
   USAGE   node 90_support/tools/check_contrast.js            (from the course folder; exits 1 on a failure)
   WHAT    Reads the page colours of the light theme (90_support/assets/scss/course.scss, the values marked
           !default) and of the dark theme (90_support/assets/scss/course-dark.scss), then works out the WCAG
           contrast ratio of each pairing the stylesheet actually uses.
   RULE    Text needs at least 4.5 to 1. A mark that is not text needs at least 3 to 1 where a reader
           relies on it: the dotted underline of a glossary term, the edge of a text box. The thin
           border of a button is not checked, because its label already says what it is.
   ================================================================================================= */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'assets', 'scss');

function readVars(file, onlyDefault) {
  const out = {};
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const re = /^\$([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*(!default)?\s*;/gm;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (onlyDefault && !m[3] && !m[1].startsWith('plate-')) continue;
    out[m[1]] = m[2].toLowerCase();
  }
  return out;
}

function luminance(hex) {
  const v = [1, 3, 5].map(function (i) {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// [foreground, background, minimum ratio, what it is]
const PAIRS = [
  ['ink', 'paper', 4.5, 'body text on the page'],
  ['ink-2', 'paper', 4.5, 'secondary text on the page'],
  ['muted', 'paper', 4.5, 'small notes on the page (the muted text of Bootstrap is re-pointed to this colour)'],
  ['ink-2', 'paper', 4.5, 'the label of a fold-out, such as "Show an answer"'],
  ['link-blue', 'paper', 4.5, 'links on the page'],
  ['forest', 'paper', 4.5, 'module codes and the current sidebar entry'],
  ['on-accent', 'forest', 4.5, 'text on the accent (main button, module code)'],
  ['ink', 'surface', 4.5, 'text on raised ground (self-checks, pop-ups, buttons)'],
  ['ink-2', 'surface', 4.5, 'secondary text on raised ground'],
  ['link-blue', 'surface', 4.5, 'links in a pop-up'],
  ['ink', 'forest-wash', 4.5, 'text on the quiet band (next module, right answer)'],
  ['ink-2', 'forest-wash', 4.5, 'the minutes of the next module, on the quiet band'],
  ['forest', 'forest-wash', 4.5, 'module code on the quiet band'],
  ['ink', 'highlight', 4.5, 'text on a highlight'],
  ['ink', 'wrong-bg', 4.5, 'a wrong answer'],
  ['code-color', 'code-bg', 4.5, 'inline code'],
  ['code-color', 'code-block-bg', 4.5, 'output in a code block'],
  ['contour', 'paper', 3, 'dotted underline of a glossary term'],
  ['muted', 'surface', 3, 'border of a text box (the glossary filter)']
];
const PLATE_PAIRS = [
  ['plate-ink', 'plate-surface', 4.5, 'text inside a figure'],
  ['plate-ink-2', 'plate-surface', 4.5, 'secondary text inside a figure'],
  ['plate-muted', 'plate-surface', 4.5, 'notes inside a figure'],
  ['plate-link', 'plate-surface', 4.5, 'a link inside a figure'],
  ['plate-ink', 'plate-highlight', 4.5, 'a highlighted row inside a figure'],
  ['plate-muted', 'plate-surface', 3, 'border of a drop-down list inside a figure']
];

const light = readVars('course.scss', true);
const dark = Object.assign({}, light, readVars('course-dark.scss', false));
let failures = 0;

function report(name, vars, pairs) {
  console.log('\n' + name);
  pairs.forEach(function (p) {
    const fg = vars[p[0]];
    const bg = vars[p[1]];
    if (!fg || !bg) { console.log('  MISSING  ' + p[0] + ' or ' + p[1]); failures += 1; return; }
    const r = contrast(fg, bg);
    const ok = r >= p[2];
    if (!ok) failures += 1;
    console.log('  ' + (ok ? 'ok  ' : 'FAIL') + '  ' + r.toFixed(2).padStart(5) + ' (needs ' + p[2] + ')  ' + fg + ' on ' + bg + '  ' + p[3]);
  });
}

report('Light theme', light, PAIRS);
report('Dark theme', dark, PAIRS);
report('Plates (the same in both themes)', light, PLATE_PAIRS);
console.log(failures === 0 ? '\nAll pairings pass.' : '\n' + failures + ' pairing(s) FAIL.');
process.exit(failures === 0 ? 0 : 1);
