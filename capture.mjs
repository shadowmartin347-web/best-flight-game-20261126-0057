// Screenshot driver for Ember Coast Flight (Node 24, standard library only).
// Serves game/, opens each ?shot= in headless Chrome over CDP, waits for
// window.__shotReady, captures 1280x720 JPEG. Async throughout — nothing
// here blocks the event loop. Usage:
//   node capture.mjs [--port 8091] [--shots shots.json] [--out screenshots] [--quality 80]
// Prints one summary line per shot (name, bytes, sha256, console errors);
// exit 1 if any shot fails or exceeds 256 KiB.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i === -1 ? def : args[i + 1];
};
const PORT = Number(opt('--port', '8091'));
const SHOTS_FILE = opt('--shots', join(here, 'shots.json'));
const OUT_DIR = resolve(opt('--out', join(here, 'screenshots')));
const QUALITY = Number(opt('--quality', '80'));
const CHROME = process.env.HOME + '/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const CDP_PORT = 9333;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('no response from ' + url);
}

async function getJson(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('no response from ' + url);
}

function connectWs(url) {
  return new Promise((resolveWs, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener('open', () => resolveWs(ws));
    ws.addEventListener('error', (e) => reject(new Error('ws error: ' + (e.message || 'unknown'))));
  });
}

async function main() {
  const shots = JSON.parse(readFileSync(SHOTS_FILE, 'utf8'));
  mkdirSync(OUT_DIR, { recursive: true });

  const server = spawn('node', ['serve.ts', '--port', String(PORT)], { cwd: here, stdio: 'ignore' });
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${CDP_PORT}`,
    '--window-size=1280,720', 'about:blank',
  ], { stdio: 'ignore' });
  const results = [];
  try {
    await waitForServer(`http://127.0.0.1:${PORT}/index.html`);
    const targets = await getJson(`http://127.0.0.1:${CDP_PORT}/json/list`);
    const page = targets.find((t) => t.type === 'page');
    if (!page) throw new Error('no CDP page target');
    const ws = await connectWs(page.webSocketDebuggerUrl);
    let msgId = 0;
    const pending = new Map();
    const consoleErrors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        consoleErrors.push('exception: ' + (msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'unknown'));
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push('console.error: ' + msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      }
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('CDP timeout ' + method)); } }, 30000);
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    for (const shot of shots) {
      consoleErrors.length = 0;
      const url = `http://127.0.0.1:${PORT}/index.html${shot.query}`;
      await send('Page.navigate', { url });
      // Wait for the staged render to signal readiness.
      let ready = false;
      for (let i = 0; i < 60 && !ready; i++) {
        await sleep(500);
        const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
        ready = r?.result?.value === true;
      }
      if (!ready) throw new Error('shot not ready: ' + shot.name);
      await sleep(700); // let the final frame + HUD settle
      const shotRes = await send('Page.captureScreenshot', { format: 'jpeg', quality: QUALITY });
      const buf = Buffer.from(shotRes.data, 'base64');
      const sha = createHash('sha256').update(buf).digest('hex');
      writeFileSync(join(OUT_DIR, shot.name), buf);
      const status = buf.length <= 262144 ? 'OK' : 'OVER-SIZE';
      results.push({ name: shot.name, bytes: buf.length, sha256: sha, errors: consoleErrors.length, status });
      console.log(`${shot.name}: ${buf.length} bytes sha256=${sha.slice(0, 16)}… consoleErrors=${consoleErrors.length} ${status}`);
      for (const e of consoleErrors.slice(0, 3)) console.log('  ERR: ' + e.slice(0, 200));
    }
    ws.close();
  } finally {
    chrome.kill('SIGKILL');
    server.kill('SIGKILL');
  }
  const bad = results.filter((r) => r.status !== 'OK' || r.errors > 0);
  if (bad.length > 0) {
    console.log('CAPTURE ISSUES: ' + bad.map((r) => r.name).join(', '));
    process.exit(1);
  }
  console.log('CAPTURE DONE: ' + results.length + ' shots, all within limits, 0 console errors');
}

main().catch((e) => { console.error('CAPTURE FAILED: ' + e.message); process.exit(1); });
