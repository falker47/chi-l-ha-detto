// Minimal Chrome DevTools Protocol driver over --remote-debugging-pipe.
// No dependencies: the layout test uses it to measure real viewports.
// (Same approach as falker47/easy-contract tests/helpers/headless-chrome.js.)

import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

type Message = { id?: number; method?: string; params?: any; result?: any; error?: { message: string }; sessionId?: string };

/** Reply for an intercepted request: a body to serve, 'fail' to block it, null to let it through. */
export type Intercept = (url: string) => { contentType: string; body: string } | 'fail' | null;

export function findChrome(): string | null {
  const fromEnv = process.env.CHROME_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  let candidates: (string | null)[];
  if (process.platform === 'win32') {
    const programFiles = process.env.PROGRAMFILES || 'C:\\Program Files';
    const programFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    candidates = [
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ];
  } else if (process.platform === 'darwin') {
    candidates = [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  } else {
    candidates = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].map((name) => {
      try {
        return execFileSync('which', [name], { encoding: 'utf8' }).trim();
      } catch {
        return null;
      }
    });
  }
  return candidates.find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

export async function launchChrome() {
  const executable = findChrome();
  if (!executable) return null;

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-l-ha-detto-chrome-'));
  const args = [
    '--headless=new',
    '--remote-debugging-pipe',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];
  if (process.platform === 'linux') args.push('--no-sandbox');

  const child = spawn(executable, args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
  const writer = child.stdio[3] as NodeJS.WritableStream;
  const reader = child.stdio[4] as NodeJS.ReadableStream;
  const pending = new Map<number, { resolve: (value: any) => void; reject: (error: Error) => void; method: string }>();
  const listeners = new Set<(message: Message) => void>();
  let nextId = 1;
  let buffer = Buffer.alloc(0);

  reader.on('data', (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    let end;
    while ((end = buffer.indexOf(0)) !== -1) {
      const message: Message = JSON.parse(buffer.subarray(0, end).toString('utf8'));
      buffer = buffer.subarray(end + 1);
      if (message.id === undefined) {
        for (const listener of listeners) listener(message);
        continue;
      }
      const request = pending.get(message.id);
      if (!request) continue;
      pending.delete(message.id);
      if (message.error) request.reject(new Error(`${request.method}: ${message.error.message}`));
      else request.resolve(message.result);
    }
  });

  child.on('exit', () => {
    for (const request of pending.values()) request.reject(new Error('Chrome exited'));
    pending.clear();
  });

  function send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = nextId++;
    const message: Message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject, method });
      writer.write(`${JSON.stringify(message)}\0`);
    });
  }

  async function newPage({ width, height, mobile }: { width: number; height: number; mobile: boolean }, intercept?: Intercept) {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', newWindow: true });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const pageSend = (method: string, params?: object) => send(method, params, sessionId);

    await pageSend('Page.enable');
    await pageSend('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    if (mobile) await pageSend('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await pageSend('Emulation.setFocusEmulationEnabled', { enabled: true });
    await pageSend('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    if (intercept) {
      listeners.add((message) => {
        if (message.sessionId !== sessionId || message.method !== 'Fetch.requestPaused') return;
        const { requestId, request } = message.params;
        const reply = intercept(request.url);
        const done = reply === null
          ? pageSend('Fetch.continueRequest', { requestId })
          : reply === 'fail'
            ? pageSend('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
            : pageSend('Fetch.fulfillRequest', {
              requestId, responseCode: 200,
              responseHeaders: [{ name: 'Content-Type', value: reply.contentType }],
              body: Buffer.from(reply.body).toString('base64'),
            });
        done.catch(() => { /* the page may have navigated away */ });
      });
      await pageSend('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    }

    async function evaluate<T = any>(expression: string): Promise<T> {
      const { result, exceptionDetails } = await pageSend('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    }

    async function goto(url: string) {
      await pageSend('Page.navigate', { url });
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        const ready = await evaluate('document.readyState').catch(() => null);
        if (ready === 'complete') break;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }

    async function screenshot(file: string) {
      const { data } = await pageSend('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    }

    return { evaluate, goto, screenshot, close: () => send('Target.closeTarget', { targetId }) };
  }

  async function close() {
    try {
      await send('Browser.close');
    } catch {
      child.kill();
    }
    await new Promise((resolve) => (child.exitCode !== null ? resolve(null) : child.once('exit', resolve)));
    fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  return { newPage, close };
}
