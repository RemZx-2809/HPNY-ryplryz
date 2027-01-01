const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const ROOT_DIR = __dirname;
const PORTRAITS_DIR = path.join(ROOT_DIR, 'portraits');
const MANIFEST_PATH = path.join(PORTRAITS_DIR, 'portraits.json');
const DEFAULT_PORT = Number(process.env.PORT) || 3000;
const SHOULD_OPEN_BROWSER = process.argv.includes('--open');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
const SAMPLE_FILENAME = 'sample-portrait.jpg';

function ensurePortraitsDir() {
  if (!fs.existsSync(PORTRAITS_DIR)) {
    fs.mkdirSync(PORTRAITS_DIR, { recursive: true });
  }
}

function listPortraits() {
  ensurePortraitsDir();
  const entries = fs.readdirSync(PORTRAITS_DIR, { withFileTypes: true });
  const imageFiles = entries
    .filter((entry) => entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'th'));

  const userFiles = imageFiles.filter((name) => name !== SAMPLE_FILENAME);
  const activeFiles = userFiles.length > 0 ? userFiles : imageFiles;

  const payload = {
    hasUserPortraits: userFiles.length > 0,
    portraits: activeFiles.map((name) => ({
      name,
      url: `./portraits/${encodeURIComponent(name)}`,
      isSample: name === SAMPLE_FILENAME,
    })),
  };

  syncManifestFile(payload);
  return payload;
}

function syncManifestFile(payload) {
  try {
    const nextJson = JSON.stringify(payload, null, 2) + '\n';
    let prevJson = '';
    if (fs.existsSync(MANIFEST_PATH)) {
      prevJson = fs.readFileSync(MANIFEST_PATH, 'utf8');
    }
    if (prevJson !== nextJson) {
      fs.writeFileSync(MANIFEST_PATH, nextJson, 'utf8');
    }
  } catch {
    // Ignore write errors on read-only environments
  }
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStaticFile(reqPath, res) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(reqPath.split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const resolvedPath = path.resolve(ROOT_DIR, relativePath);

  // Prevent directory traversal outside project root
  if (resolvedPath !== ROOT_DIR && !resolvedPath.startsWith(ROOT_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(resolvedPath, (err, stats) => {
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isPortrait = resolvedPath.startsWith(PORTRAITS_DIR + path.sep);

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isPortrait ? 'no-store' : 'no-cache',
    });

    const stream = fs.createReadStream(resolvedPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    });
    stream.pipe(res);
  });
}

function createServer() {
  return http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];

    if (req.method === 'GET' && reqUrl === '/api/portraits') {
      try {
        sendJson(res, 200, listPortraits());
      } catch (err) {
        sendJson(res, 500, { error: err.message });
      }
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticFile(req.url || '/', res);
      return;
    }

    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
  });
}

function startServer(port, attempt = 0) {
  const server = createServer();

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 10) {
      startServer(port + 1, attempt + 1);
      return;
    }
    console.error('Failed to start server:', err);
    process.exit(1);
  });

  server.listen(port, '127.0.0.1', () => {
    ensurePortraitsDir();
    const { portraits, hasUserPortraits } = listPortraits();
    console.log('');
    console.log('  ====================================================');
    console.log('   Happy New Year Text-Particle Portrait (Localhost)');
    console.log('  ====================================================');
    console.log(`   URL:       http://localhost:${port}`);
    console.log(`   Portraits: ${PORTRAITS_DIR}`);
    console.log(
      `   Loaded:    ${portraits.length} image(s) ${
        hasUserPortraits ? '(user portraits detected)' : '(using sample portrait)'
      }`
    );
    console.log('   Press Ctrl+C to stop.');
    console.log('');
    if (SHOULD_OPEN_BROWSER) {
      openBrowser(`http://localhost:${port}`);
    }
  });
}

startServer(DEFAULT_PORT);
