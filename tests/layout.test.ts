import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Regola «niente scroll verticale non necessario»: ogni schermata e ogni stato del
// gioco sta nella prima vista ai quattro formati. Può scorrere solo il testo lungo per
// natura (la spiegazione della risposta, marcata data-long-content), mai i controlli.
// Il test usa la citazione più lunga del dataset per ogni domanda: è il caso peggiore.
//
// Serve Playwright con Chromium (npm i -D playwright && npx playwright install chromium).
// Senza Playwright il test viene saltato. LAYOUT_BASE_URL usa un server già avviato
// invece di avviare Vite.

const VIEWPORTS = [
  { width: 390, height: 664 }, // telefono, sotto le barre del browser
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
];

const playwrightModule = 'playwright';
const playwright: any = await import(playwrightModule).catch(() => null);

type Quote = { quote: string; author: string; choices: string[]; context: string; ambiguity_note: string };
const root = process.cwd();
const datasets = ['quotes', 'entertainmentQuotes', 'trashQuotes'];
const quotes: Quote[] = (await Promise.all(datasets.map(async (name) =>
  JSON.parse(await readFile(path.join(root, 'src/data', `${name}.json`), 'utf8')) as Quote[]))).flat();
const size = (q: Quote) => q.quote.length + q.context.length + q.ambiguity_note.length;
const longest = quotes.reduce((a, b) => (size(b) > size(a) ? b : a));

// Top 5 piena con il quinto a 0: un risultato di 1 livello entra e mostra il modulo di salvataggio.
const names = ['Supergiu,Hank,Cucix', 'Falker', 'Ajeje Brazorf', 'Gnomo armato', 'Angy'];
const rows = (mode: string) => names.map((name, i) => ({
  id: String(i + 1), mode, theme: 'classica', name, streak: i === 4 ? 0 : 12 - i,
  score: 8000 - i * 1000, timestamp: '2026-10-13T09:32:49.958Z',
}));

/** Violazioni della regola nello stato corrente della pagina. */
function violations(): string[] {
  const vh = window.innerHeight;
  const out: string[] = [];
  const overflow = document.documentElement.scrollHeight - vh;
  if (overflow > 1) out.push(`la pagina scorre di ${overflow}px`);
  for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [role="tab"]')) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const label = (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    const long = el.closest('[data-long-content]');
    // Dentro il testo lungo basta che il riquadro che scorre sia tutto in vista.
    const box = long ? long.getBoundingClientRect() : r;
    if (box.top < -1 || box.bottom > vh + 1) { out.push(`«${label}» fuori dalla prima vista (${Math.round(box.top)}–${Math.round(box.bottom)}px)`); continue; }
    if (long) continue;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowY)) continue;
      const clip = p.getBoundingClientRect();
      if (r.bottom > clip.bottom + 1) { out.push(`«${label}» nascosto in un riquadro che scorre`); break; }
    }
  }
  return out;
}

async function checkViewport(browser: any, baseURL: string, viewport: { width: number; height: number }) {
  const mobile = viewport.width < 500;
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
  const failures: string[] = [];
  try {
    await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route: any) => route.abort());
    await context.route('**/api/leaderboard**', (route: any) => route.fulfill({
      contentType: 'application/json', body: JSON.stringify({ data: { achille: rows('achille'), eracle: rows('eracle') } }),
    }));
    await context.route(/\/src\/data\/(quotes|entertainmentQuotes|trashQuotes)\.json/, (route: any) => {
      const clones = Array.from({ length: 160 }, (_, i) => ({ ...longest, id: `layout${i}`, difficulty: (i % 10) + 1 }));
      return route.fulfill({ contentType: 'text/javascript', body: `export default ${JSON.stringify(clones)};` });
    });
    const page = await context.newPage();
    const check = async (state: string) => {
      await page.waitForTimeout(200);
      for (const v of await page.evaluate(violations)) failures.push(`${viewport.width}×${viewport.height} ${state}: ${v}`);
    };
    const button = (name: RegExp) => page.getByRole('button', { name }).first();
    const openMenu = async () => {
      await page.goto(baseURL);
      await button(/Inizia la Partita/).waitFor();
      await page.getByText("Preparando l'epica").waitFor({ state: 'detached', timeout: 10000 });
    };
    const choice = (label: string) => page.locator('button').filter({ has: page.locator(`img[alt="${label}"]`) }).first();
    const startGame = async (mode: RegExp) => {
      await openMenu();
      await button(mode).click();
      await button(/Inizia la Partita/).click();
      await page.locator('blockquote').first().waitFor({ timeout: 20000 });
    };

    await openMenu();
    await check('menu');
    await button(/Eracle/).click();
    await check('menu, modalità scelta');
    await button(/Tutorial/).click();
    await page.getByRole('heading', { name: 'Tutorial' }).waitFor();
    const tabs = page.getByRole('tab');
    for (let i = 0, n = await tabs.count(); i < Math.max(n, 1); i++) {
      if (n) await tabs.nth(i).click();
      await check(n ? `tutorial, scheda ${await tabs.nth(i).textContent()}` : 'tutorial');
    }
    await openMenu();
    await button(/Top 5/).click();
    await page.getByText(/^Leaderboard /).waitFor();
    await check('classifica dal menu');

    await startGame(/Eracle/);
    await check('Eracle, domanda');
    await button(/^(?!.*Super).*Hint$/).click();
    await button(/Super Hint/).click();
    await check('Eracle, domanda con aiuti');
    await choice(longest.author).click();
    await button(/Prossima Domanda/).waitFor({ timeout: 8000 });
    await check('Eracle, risposta giusta');
    await button(/Prossima Domanda/).click();
    await page.locator('blockquote').first().waitFor();
    await page.waitForTimeout(500);
    await choice(longest.choices.find((c) => c !== longest.author)!).click();
    await page.waitForTimeout(300);
    await check('Eracle, risposta sbagliata (animazione)');
    await button(/Nuova Partita/).waitFor({ timeout: 8000 });
    await check('Eracle, risultato');
    await page.getByText('Sei nella Top 5!').waitFor({ timeout: 8000 });
    await check('Eracle, classifica con salvataggio');

    await startGame(/Achille/);
    await check('Achille, domanda');
    await choice(longest.author).click();
    await button(/Prossima Domanda/).waitFor({ timeout: 8000 });
    await check('Achille, risposta giusta');
  } finally {
    await context.close();
  }
  return failures;
}

test('nessuna schermata scorre senza bisogno ai quattro formati', {
  skip: playwright ? false : 'Playwright non installato (npm i -D playwright && npx playwright install chromium)',
  timeout: 300_000,
}, async () => {
  let server: any = null;
  let baseURL = process.env.LAYOUT_BASE_URL;
  if (!baseURL) {
    const { createServer } = await import('vite');
    server = await createServer({ root, logLevel: 'error', server: { port: 5191, strictPort: false } });
    await server.listen();
    baseURL = server.resolvedUrls.local[0];
  }
  const browser = await playwright.chromium.launch();
  try {
    const failures = (await Promise.all(VIEWPORTS.map((vp) => checkViewport(browser, baseURL!, vp)))).flat();
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
    await server?.close();
  }
});
