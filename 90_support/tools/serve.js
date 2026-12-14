/* =================================================================================================
   serve.js — a tiny static web server for looking at the rendered site
   =================================================================================================
   USAGE   node 90_support/tools/serve.js            then open  http://localhost:4848/docs/   on this PC
           node 90_support/tools/serve.js --phone    then open  the address it prints        on a phone
   WHY     It serves the COURSE FOLDER, so the site sits under /docs/ exactly as it will sit under
           /<repository>/ on GitHub Pages. If a link only works at the top level, it breaks here.
           Because that folder holds _private/ too, this form answers this PC only.
   PHONE   --phone is for a phone on the same Wi-Fi. It shares ONLY the built site (docs/), on its own
           port (4850), so nothing else in the course folder (_private/, _design/, 90_support/data/)
           can be read from the network. Windows lets no other device in until that one port is
           allowed through its firewall: see "Look at it on a phone" in _HOW-TO.md.
   OPEN    --open also opens the course in the default browser, once the server is ready. If the
           course is already running, it says so and opens that one.
           90_support\tools\open-course.cmd runs `--phone --open`, so a double-click does
           everything.
   TESTS   node 90_support/tests/test_serve.js
   ================================================================================================= */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const course = path.resolve(__dirname, '..', '..');     // this file is in 90_support/tools/
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8'
};

// ==== which file an address points at ============================================================
// `root` is the folder being shared. `prefix` is the part of the address that stands for it: ''
// when the whole course folder is shared, '/docs' when only the site is. Anything that lands
// outside `root`, however the address is spelt, gives null.
function resolveFile(urlPath, root, prefix) {
  if (urlPath.indexOf('\0') !== -1) return null;
  let rel = urlPath;
  if (prefix) {
    if (rel !== prefix && rel.indexOf(prefix + '/') !== 0) return null;
    rel = rel.slice(prefix.length) || '/';
  }
  const file = path.join(root, rel);
  // root + separator: a neighbour such as docs-old/ starts with the same letters but is not inside
  if (file !== root && file.indexOf(root + path.sep) !== 0) return null;
  return file;
}

// ==== the addresses a phone can use ==============================================================
function networkAddresses() {
  const found = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const a of nets[name] || []) {
      const v4 = a.family === 'IPv4' || a.family === 4;
      // vEthernet adapters are Windows' internal switches for WSL and Hyper-V: no phone can reach them
      if (v4 && !a.internal && a.address.indexOf('169.254.') !== 0 && !/^vEthernet/i.test(name)) {
        found.push({ name: name, address: a.address });
      }
    }
  }
  const wifi = (n) => (/wi-?fi|wlan|wireless/i.test(n.name) ? 0 : 1);
  return found.sort((x, y) => wifi(x) - wifi(y));
}

// ==== opening the browser ========================================================================
// The command each system uses to open an address in the default browser. On Windows, `start`
// takes its first quoted argument as a window title, hence the empty "" before the address; the
// arguments are passed as written (verbatim), or Node would wrap that "" in more quotes.
function openCommand(platform, url) {
  if (platform === 'win32') return { cmd: 'cmd', args: ['/c', 'start', '""', url], verbatim: true };
  if (platform === 'darwin') return { cmd: 'open', args: [url], verbatim: false };
  return { cmd: 'xdg-open', args: [url], verbatim: false };
}

function openBrowser(url) {
  const c = openCommand(process.platform, url);
  const failed = () => console.log('Could not open a browser. Open ' + url + ' yourself.');
  try {
    const p = spawn(c.cmd, c.args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: c.verbatim });
    p.on('error', failed);
    p.unref();
  } catch (e) { failed(); }
}

// ==== the server =================================================================================
function start() {
  const phone = process.argv.indexOf('--phone') !== -1;
  const root = phone ? path.join(course, 'docs') : course;
  const prefix = phone ? '/docs' : '';
  const port = Number(process.env.PORT) || (phone ? 4850 : 4848);
  const open = process.argv.indexOf('--open') !== -1;
  const localUrl = 'http://localhost:' + port + '/docs/';

  // the addresses to open: this PC's, and in phone mode the phone's
  function addressLines() {
    if (!phone) return ['Open ' + localUrl];
    const lines = ['On this PC:  ' + localUrl];
    const nets = networkAddresses();
    if (nets.length === 0) lines.push('No network connection found, so a phone cannot reach this PC.');
    for (const n of nets) lines.push('On a phone:  http://' + n.address + ':' + port + '/docs/   (' + n.name + ')');
    return lines;
  }

  function handle(req, res) {
    let urlPath;
    try { urlPath = decodeURIComponent(req.url.split('?')[0]); } catch (e) { urlPath = '/'; }
    if (urlPath === '/') { res.writeHead(302, { Location: '/docs/' }); res.end(); return; }
    const notFound = () => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found: ' + urlPath);
    };
    let file = resolveFile(urlPath, root, prefix);
    if (file === null) { notFound(); return; }
    fs.stat(file, (err, stat) => {
      if (!err && stat.isDirectory()) {
        if (!urlPath.endsWith('/')) { res.writeHead(302, { Location: encodeURI(urlPath + '/') }); res.end(); return; }
        file = path.join(file, 'index.html');
      } else if (err || !stat.isFile()) { notFound(); return; }     // only ordinary files are sent
      fs.readFile(file, (err2, body) => {
        if (err2) { notFound(); return; }
        res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
        res.end(body);
      });
    });
  }

  const server = http.createServer(handle);
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      // most likely the course itself, started earlier (a second double-click): say so and use it
      console.log(['The course is already running on port ' + port + ', perhaps in another window.'].concat(addressLines()).join('\n'));
      if (open) openBrowser(localUrl);
      setTimeout(() => process.exit(0), 300);     // a moment for the browser to be asked
      return;
    }
    console.error('Could not start the server: ' + e.message);
    process.exit(1);
  });
  if (phone) {
    server.listen(port, ready);                  // every network connection: the phone has to reach it
  } else {
    // This PC only. The whole course folder is shared here, _private/ included, so the network must
    // not reach it, not even after someone lets Node through the firewall.
    server.listen(port, '127.0.0.1', ready);
    const v6 = http.createServer(handle);        // the same, for browsers that try ::1 first
    v6.on('error', () => {});                    // a computer without IPv6 simply skips it
    v6.listen(port, '::1');
  }

  function ready() {
    if (!phone) {
      console.log(['Serving ' + root + ' to this PC only'].concat(addressLines()).join('\n'));
    } else {
      console.log(['Sharing only the built site: ' + root,
        'Nothing else in the course folder can be read from the network.', '']
        .concat(addressLines(), ['', 'A phone gets in only after port ' + port + ' is allowed through the Windows firewall.',
          'See "Look at it on a phone" in _HOW-TO.md. To stop, close this window or press Ctrl+C.']).join('\n'));
    }
    if (open) openBrowser(localUrl);
  }
}

if (require.main === module) start();
module.exports = { resolveFile: resolveFile, openCommand: openCommand };
