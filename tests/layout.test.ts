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

// Sugli eroi (menu e fine tutorial) ogni scritta sta nella sua metà e il titolo non la copre.
const HEROES = `(() => {
  const title = document.querySelector('.menu-title')?.getBoundingClientRect();
  return [...document.querySelectorAll('.hero-body > *')].filter((el) => {
    const r = el.getBoundingClientRect(), hero = el.closest('.hero').getBoundingClientRect();
    if (!r.width) return false;
    const covered = title && r.top < title.bottom && r.bottom > title.top && r.left < title.right && r.right > title.left;
    return covered || el.scrollWidth > el.clientWidth + 1 || r.left < hero.left || r.right > hero.right || r.top < hero.top || r.bottom > hero.bottom;
  }).map((el) => 'scritta tagliata o coperta: ' + el.textContent);
})()`;

// Sul podio il primo è il più alto, poi secondo e terzo; nomi e punti stanno nel loro spazio.
const PODIUM = `(() => {
  const out = [];
  const box = (el) => el.getBoundingClientRect();
  const steps = [...document.querySelectorAll('.step')];
  const tops = steps.map((el) => box(el.querySelector('.step-block')).top);
  if (steps.length !== 3 || !(tops[0] < tops[1] && tops[1] < tops[2])) out.push('gradini del podio in ordine sbagliato: ' + tops.map(Math.round));
  const head = box(document.querySelector('.podium')).top;
  for (const el of steps) {
    if (box(el).top < head - 1) out.push('nome sopra il podio: ' + el.textContent);
    const result = el.querySelector('.step-block p');
    if (result && box(result).bottom > box(el).bottom + 1) out.push('punti fuori dal gradino: ' + el.textContent);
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
  const measure = async (state: string, expression: string) => {
    for (const v of await page.evaluate<string[]>(expression)) failures.push(`${where} ${state}: ${v}`);
  };
  const openMenu = async () => {
    await page.goto(baseURL);
    await shows('^Gioca con Eracle$');
  };
  const startGame = async (mode: string) => {
    await openMenu();
    await click('button', `^Gioca con ${mode}$`);
    await until(`!!document.querySelector('blockquote')`, 'la domanda', 20000);
  };

  try {
    await openMenu();
    await check('menu');
    await measure('menu', HEROES);
    // Tutorial: si prova un volto sbagliato, quello giusto e ogni aiuto, fino alla scelta dell'eroe
    await click('button', 'Tutorial');
    await shows('^Leggi la frase$');
    await check('tutorial, passo 1');
    await click('button', '^Avanti$');
    await shows("^Scegli chi l'ha detta$");
    for (const name of ['Alessandro Magno', 'Gaio Giulio Cesare']) {
      await click('.face', name);
      await check(`tutorial, tocca ${name}`);
    }
    await click('button', '^Avanti$');
    await shows('^Batti il tempo$');
    await check('tutorial, passo 3');
    await click('button', '^Avanti$');
    await shows('^Fatti aiutare$');
    for (const name of ['50/50', 'Hint', 'Super Hint', '2nd Chance']) {
      await click('.aid', `^${name}$`);
      await check(`tutorial, aiuto ${name}`);
    }
    await click('button', '^Avanti$');
    await shows('^Scegli il tuo eroe$');
    await check('tutorial, passo 5');
    await measure('tutorial, passo 5', HEROES);
    await click('button', '^Gioca con Achille$');
    await until(`!!document.querySelector('blockquote.speech') && !document.querySelector('.tutorial')`, 'la partita aperta dal tutorial', 20000);

    await openMenu();
    await click('button', 'Top 5');
    for (const name of ['Achille', 'Eracle']) {
      await click('[role="dialog"] button', `^${name}$`);
      await shows(`^Top 5 ${name}$`);
      await until(`document.querySelectorAll('.step-count').length === 3`, 'il podio');
      await check(`classifica ${name} dal menu`);
      await measure(`classifica ${name} dal menu`, PODIUM);
    }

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
    await measure('Eracle, classifica con salvataggio', PODIUM);
    // A fine partita si sfoglia anche l'altra Top 5; il modulo torna con la classifica giocata
    await click('[role="dialog"] button', '^Achille$');
    await shows('^Top 5 Achille$');
    if (await page.evaluate(`!!document.querySelector('#player-name')`)) failures.push(`${where}: salvataggio visibile nella classifica non giocata`);
    await click('[role="dialog"] button', '^Eracle$');
    await shows('Sei nella Top 5');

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
