import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import { findChrome, launchChrome, type Intercept } from './helpers/headless-chrome.js';

// Regola «niente scroll verticale non necessario»: ogni schermata e ogni stato del
// gioco sta nella prima vista ai quattro formati. Può scorrere solo il testo lungo per
// natura (la spiegazione della risposta, marcata data-long-content), mai i controlli.
// Ogni domanda usa la citazione più lunga del dataset: è il caso peggiore.
// Serve Chrome o Edge (CHROME_PATH per indicarne uno); senza, il test viene saltato.

const VIEWPORTS = [
  { width: 390, height: 664 }, // telefono, sotto le barre del browser
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];

type Quote = { quote: string; author: string; choices: string[]; context: string; ambiguity_note: string };
const root = process.cwd();
const quotes: Quote[] = (await Promise.all(['quotes', 'entertainmentQuotes', 'trashQuotes'].map(async (name) =>
  JSON.parse(await readFile(path.join(root, 'src/data', `${name}.json`), 'utf8')) as Quote[]))).flat();
const size = (q: Quote) => q.quote.length + q.context.length + q.ambiguity_note.length;
const longest = quotes.reduce((a, b) => (size(b) > size(a) ? b : a));
const wrongChoice = longest.choices.find((c) => c !== longest.author)!;

// Top 5 piena con il quinto a 0: un risultato di 1 livello entra e mostra il modulo di salvataggio.
const names = ['Supergiu,Hank,Cucix', 'Falker', 'Ajeje Brazorf', 'Gnomo armato', 'Angy'];
const rows = (mode: string) => names.map((name, i) => ({
  id: String(i + 1), mode, theme: 'classica', name, streak: i === 4 ? 0 : 12 - i,
  score: 8000 - i * 1000, timestamp: '2026-10-13T09:32:49.958Z',
}));
const clones = Array.from({ length: 160 }, (_, i) => ({ ...longest, id: `layout${i}`, difficulty: (i % 10) + 1 }));

const intercept: Intercept = (url) => {
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url)) return 'fail'; // niente rete esterna
  if (url.includes('/api/leaderboard')) {
    return { contentType: 'application/json', body: JSON.stringify({ data: { achille: rows('achille'), eracle: rows('eracle') } }) };
  }
  if (/\/src\/data\/(quotes|entertainmentQuotes|trashQuotes)\.json/.test(url)) {
    return { contentType: 'text/javascript', body: `export default ${JSON.stringify(clones)};` };
  }
  return null;
};

// Codice eseguito nella pagina (stringhe JS, così il transpiler non vi aggiunge nulla).
const HELPERS = `
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const text = (el) => (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ');
  const find = (selector, pattern) => [...document.querySelectorAll(selector)].find((el) => visible(el) && new RegExp(pattern).test(text(el)));
`;
const VIOLATIONS = `(() => { ${HELPERS}
  const vh = window.innerHeight;
  const out = [];
  const overflow = document.documentElement.scrollHeight - vh;
  if (overflow > 1) {
    let worst = null, bottom = 0;
    for (const el of document.body.querySelectorAll('*')) {
      const b = el.getBoundingClientRect().bottom;
      if (b > bottom + 0.5) { bottom = b; worst = el; }
    }
    const name = worst ? worst.tagName.toLowerCase() + '.' + String(worst.className).trim().split(/\\s+/).slice(0, 4).join('.') : '?';
    out.push('la pagina scorre di ' + overflow + 'px (sporge ' + name + ')');
  }
  for (const el of document.querySelectorAll('button, a[href], input, select, textarea, [role="tab"]')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const label = '«' + (text(el) || el.tagName).slice(0, 40) + '»';
    const long = el.closest('[data-long-content]');
    const box = long ? long.getBoundingClientRect() : r; // nel testo lungo basta che il riquadro sia in vista
    if (box.top < -1 || box.bottom > vh + 1) { out.push(label + ' fuori dalla prima vista (' + Math.round(box.top) + '–' + Math.round(box.bottom) + 'px)'); continue; }
    if (long) continue;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowY)) continue;
      if (r.bottom > p.getBoundingClientRect().bottom + 1) { out.push(label + ' nascosto in un riquadro che scorre'); break; }
    }
  }
  return out;
})()`;

// Nella home l'illustrazione si vede in tutta la sua larghezza e nessuna scritta di temi e modalità resta tagliata.
const HOME = `(() => {
  const out = [];
  const art = [...document.querySelectorAll('.home .poster-art img')].pop();
  const seen = (art.clientWidth / art.clientHeight) / (art.naturalWidth / art.naturalHeight);
  if (!(seen > 0.95)) out.push('illustrazione tagliata di lato: se ne vede il ' + Math.round(seen * 100) + '%');
  for (const el of document.querySelectorAll('.theme, .mode-text')) {
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    if (r.right > box.right + 1 || r.bottom > box.bottom + 1) out.push('scritta tagliata: ' + el.textContent);
  }
  return out;
})()`;

const js = JSON.stringify;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkViewport(browser: NonNullable<Awaited<ReturnType<typeof launchChrome>>>, baseURL: string, viewport: { width: number; height: number }) {
  const page = await browser.newPage({ ...viewport, mobile: viewport.width < 500 }, intercept);
  const failures: string[] = [];
  const where = `${viewport.width}×${viewport.height}`;

  const until = async (expression: string, what: string, timeout = 10000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await page.evaluate(expression).catch(() => false)) return;
      await sleep(50);
    }
    throw new Error(`${where}: non trovato ${what}`);
  };
  const click = (selector: string, pattern: string) =>
    until(`(() => { ${HELPERS} const el = find(${js(selector)}, ${js(pattern)}); el?.click(); return !!el; })()`, `${selector} ${pattern}`);
  const clickChoice = (label: string) =>
    until(`(() => { const img = [...document.querySelectorAll('button img')].find((i) => i.alt === ${js(label)}); img?.closest('button').click(); return !!img; })()`, `la carta ${label}`);
  const shows = (pattern: string) => until(`(() => { ${HELPERS} return !!find('button, h1, h2, h3, blockquote', ${js(pattern)}); })()`, pattern);
  // Misura a layout assestato: un fotogramma transitorio al cambio di schermata non conta.
  const settled = () => page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  const check = async (state: string) => {
    await sleep(200);
    await settled();
    let found = await page.evaluate<string[]>(VIOLATIONS);
    if (found.length) {
      await sleep(500);
      await settled();
      found = await page.evaluate<string[]>(VIOLATIONS);
    }
    for (const v of found) failures.push(`${where} ${state}: ${v}`);
  };
  const openMenu = async () => {
    await page.goto(baseURL);
    await shows('Inizia la partita');
    await until(`!document.body.textContent.includes("Preparando l'epica")`, 'la fine del caricamento');
  };
  const startGame = async (mode: string) => {
    await openMenu();
    await click('button', mode);
    await click('button', 'Inizia la partita');
    await until(`!!document.querySelector('blockquote')`, 'la domanda', 20000);
  };

  try {
    await openMenu();
    await check('menu');
    await click('button', 'Eracle');
    await check('menu, modalità scelta');
    for (const theme of ['Trash', 'Mista', 'Intrattenimento', 'Classica']) {
      await click('button', `^${theme}$`);
      await check(`menu, tema ${theme}`);
      for (const v of await page.evaluate<string[]>(HOME)) failures.push(`${where} menu, tema ${theme}: ${v}`);
    }
    await click('button', 'Tutorial');
    await shows('^Tutorial$');
    const tabs = await page.evaluate<number>(`document.querySelectorAll('[role="tab"]').length`);
    for (let i = 0; i < Math.max(tabs, 1); i++) {
      if (tabs) await page.evaluate(`document.querySelectorAll('[role="tab"]')[${i}].click()`);
      await check(tabs ? `tutorial, scheda ${i + 1}` : 'tutorial');
    }
    await openMenu();
    await click('button', 'Top 5');
    await shows('^Classifica ');
    await check('classifica dal menu');

    await startGame('Eracle');
    await check('Eracle, domanda');
    await click('button', '^(?!.*Super).*Hint$');
    await click('button', 'Super Hint');
    await check('Eracle, domanda con aiuti');
    await clickChoice(longest.author);
    await shows('Prossima domanda');
    await check('Eracle, risposta giusta');
    await click('button', 'Prossima domanda');
    await until(`!!document.querySelector('blockquote') && !document.body.textContent.includes('Prossima domanda')`, 'la seconda domanda');
    await sleep(300);
    await clickChoice(wrongChoice);
    await sleep(300);
    await check('Eracle, risposta sbagliata (animazione)');
    await shows('Nuova partita');
    await check('Eracle, risultato');
    await shows('Sei nella Top 5');
    await check('Eracle, classifica con salvataggio');

    await startGame('Achille');
    await check('Achille, domanda');
    await clickChoice(longest.author);
    await shows('Prossima domanda');
    await check('Achille, risposta giusta');
  } finally {
    await page.close();
  }
  return failures;
}

test('nessuna schermata scorre senza bisogno ai quattro formati', {
  skip: findChrome() ? false : 'Chrome o Edge non trovato (CHROME_PATH per indicarlo)',
  timeout: 300_000,
}, async () => {
  let server: ViteDevServer | null = null;
  let baseURL = process.env.LAYOUT_BASE_URL;
  if (!baseURL) {
    server = await createServer({ root, logLevel: 'error', server: { port: 5191, strictPort: false } });
    await server.listen();
    baseURL = server.resolvedUrls!.local[0];
  }
  const browser = (await launchChrome())!;
  try {
    const failures = (await Promise.all(VIEWPORTS.map((vp) => checkViewport(browser, baseURL!, vp)))).flat();
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
    await server?.close();
  }
});
