/* =================================================================================================
   test_serve.js — the phone preview shares the built site and nothing else
   =================================================================================================
   USAGE   node 90_support/tests/test_serve.js          (from the course folder)
   WHAT    `node 90_support/tools/serve.js --phone` lets a phone on the same Wi-Fi read the site,
           and so lets anyone else on that network read whatever it serves. This file checks that it
           serves the built site (docs/) and refuses everything else in the course folder, however
           the address is spelt. It also checks the rule that turns an address into a file, on its
           own, and that the plain `node 90_support/tools/serve.js`, which shares the whole folder,
           answers this PC only.
   ================================================================================================= */
'use strict';
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const course = path.resolve(__dirname, '..', '..');     // this file is in 90_support/tests/
const serveJs = path.join(course, '90_support', 'tools', 'serve.js');

let failed = 0;
let count = 0;
function check(name, ok) { count += 1; if (!ok) { failed += 1; console.log('FAIL  ' + name); } }

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

// One GET, with the path sent exactly as written: nothing tidies `..` or %-escapes on the way.
function get(port, rawPath, host) {
  return new Promise((resolve) => {
    const req = http.request({ host: host || '127.0.0.1', port: port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, body: body }));
    });
    req.on('error', () => resolve({ status: 0, body: '' }));          // 0: no answer at all
    req.setTimeout(5000, () => req.destroy(new Error('timed out')));
    req.end();
  });
}

// Start serve.js with these arguments and wait for it to stop by itself (or give up after `ms`).
function runToEnd(args, env, ms) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, args, { env: Object.assign({}, process.env, env), stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (c) => { out += c; });
    p.stderr.on('data', (c) => { out += c; });
    const t = setTimeout(() => { p.kill(); resolve({ code: null, out: out }); }, ms);
    p.on('exit', (code) => { clearTimeout(t); resolve({ code: code, out: out }); });
  });
}

async function waitForServer(port) {
  for (let i = 0; i < 50; i += 1) {
    const r = await get(port, '/docs/');
    if (r.status !== 0) return r;
    await new Promise((ok) => setTimeout(ok, 100));
  }
  return { status: 0, body: '' };
}

async function main() {
  // ---- the rule that turns an address into a file ------------------------------------------------
  process.env.PORT = String(await freePort());     // in case requiring serve.js starts a server
  const serve = require(serveJs);
  const resolveFile = serve && serve.resolveFile;
  check('serve.js hands out its address rule as resolveFile()', typeof resolveFile === 'function');
  if (typeof resolveFile === 'function') {
    const site = path.join(course, 'docs');
    check('phone: a page maps into docs/', resolveFile('/docs/index.html', site, '/docs') === path.join(site, 'index.html'));
    check('phone: a module page maps into docs/',
      resolveFile('/docs/02_theory/b01-anatomy.html', site, '/docs') === path.join(site, '02_theory', 'b01-anatomy.html'));
    check('phone: a file of the course folder is out of reach', resolveFile('/README.md', site, '/docs') === null);
    check('phone: an address that only starts like /docs is out of reach', resolveFile('/docsx/index.html', site, '/docs') === null);
    check('phone: climbing out with .. is refused', resolveFile('/docs/../README.md', site, '/docs') === null);
    check('phone: climbing out with a backslash is refused', resolveFile('/docs/..\\README.md', site, '/docs') === null);
    check('phone: a folder beside docs/ whose name starts with "docs" is refused',
      resolveFile('/docs/../docs-old/index.html', site, '/docs') === null);
    check('phone: a null byte is refused', resolveFile('/docs/index.html\0.png', site, '/docs') === null);
    check('this PC: the site still sits under /docs/',
      resolveFile('/docs/index.html', course, '') === path.join(course, 'docs', 'index.html'));
    check('this PC: a folder beside the course folder is refused',
      resolveFile('/../' + path.basename(course) + '-copy/notes.txt', course, '') === null);
  }

  // ---- opening the browser (--open), as the double-click launcher does ---------------------------
  const openCommand = serve && serve.openCommand;
  check('serve.js hands out openCommand()', typeof openCommand === 'function');
  if (typeof openCommand === 'function') {
    const u = 'http://localhost:4850/docs/';
    const w = openCommand('win32', u);
    check('open: Windows uses start, with an empty window title first',
      w.cmd === 'cmd' && w.args.join(' ') === '/c start "" ' + u && w.verbatim === true);
    const m = openCommand('darwin', u);
    check('open: a Mac uses open', m.cmd === 'open' && m.args.length === 1 && m.args[0] === u);
    const l = openCommand('linux', u);
    check('open: Linux uses xdg-open', l.cmd === 'xdg-open' && l.args.length === 1 && l.args[0] === u);
  }

  // ---- the running server, asked the way another device would ask --------------------------------
  const port = await freePort();
  const child = spawn(process.execPath, [serveJs, '--phone'],
    { env: Object.assign({}, process.env, { PORT: String(port) }), stdio: 'ignore' });
  try {
    const home = await waitForServer(port);
    check('phone server: the course map is served', home.status === 200 && home.body.indexOf('WhatIsMIP') !== -1);
    check('phone server: the search index is served', (await get(port, '/docs/search.json')).status === 200);
    const top = await get(port, '/');
    check('phone server: the bare address goes to the course map', top.status === 302 && top.location === '/docs/');

    const refused = ['/README.md', '/_quarto.yml', '/90_support/data/readings.yml', '/90_support/tools/serve.js',
      '/docs/../README.md', '/docs/%2e%2e/README.md', '/docs/..%2fREADME.md', '/docs/..%5cREADME.md',
      '/docs/%2e%2e%2f_quarto.yml', '/docs/..%2f..%2f' + encodeURIComponent(path.basename(course)) + '%2fREADME.md',
      '/docs/%E0%A4%A', '/docs/index.html%00.png'];
    const privateDir = path.join(course, '_private');
    const shown = {};
    if (fs.existsSync(privateDir)) {
      const first = fs.readdirSync(privateDir).find((n) => fs.statSync(path.join(privateDir, n)).isFile());
      if (first) {                                   // a real file, so a refusal means something
        const a = '/_private/' + encodeURIComponent(first);
        const b = '/docs/../_private/' + encodeURIComponent(first);
        refused.push(a, b);
        shown[a] = '/_private/<a file>';
        shown[b] = '/docs/../_private/<a file>';
      }
    }
    for (const p of refused) {
      const r = await get(port, p);
      check('phone server: refuses ' + (shown[p] || p), r.status !== 200 && r.status !== 0);
    }
    check('phone server: still answering after the odd addresses', (await get(port, '/docs/')).status === 200);
    // a second start on the same port (a second double-click) says so plainly instead of failing
    const second = await runToEnd([serveJs, '--phone'], { PORT: String(port) }, 5000);
    check('phone server: a second start says it is already running', second.code === 0 && /already running/i.test(second.out));
    check('phone server: ... and still shows the address for the phone', second.out.indexOf(':' + port + '/docs/') !== -1);
    check('phone server: the first one keeps answering', (await get(port, '/docs/')).status === 200);
  } finally {
    child.kill();
  }

  // ---- the server for this PC shares the whole course folder, so the network must not reach it ----
  const lan = Object.values(os.networkInterfaces()).flat()
    .find((a) => a && (a.family === 'IPv4' || a.family === 4) && !a.internal && a.address.indexOf('169.254.') !== 0);
  const port2 = await freePort();
  const local = spawn(process.execPath, [serveJs],
    { env: Object.assign({}, process.env, { PORT: String(port2) }), stdio: 'ignore' });
  try {
    check('this PC: the course map is served', (await waitForServer(port2)).status === 200);
    if (lan) {
      const r = await get(port2, '/docs/', lan.address);
      check('this PC: no answer on the network address ' + lan.address, r.status === 0);
    } else {
      console.log('note  no network connection, so the network check was skipped');
    }
  } finally {
    local.kill();
  }

  console.log(failed === 0 ? 'all ' + count + ' server tests passed' : failed + ' of ' + count + ' server tests FAILED');
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.log('FAIL  the test itself stopped: ' + e.message); process.exit(1); });
