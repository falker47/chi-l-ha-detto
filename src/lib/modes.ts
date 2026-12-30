import type { Mode, Theme } from '../../shared/leaderboard';

// Nomi e testi delle modalità: un posto solo per menu, gioco, tutorial e classifica.
// «eracle» è la modalità a livelli con gli aiuti, «achille» quella infinita.
export type GameMode = 'classic' | 'millionaire';
export const toMode = (gameMode: GameMode): Mode => (gameMode === 'millionaire' ? 'eracle' : 'achille');
export const toGameMode = (mode: Mode): GameMode => (mode === 'eracle' ? 'millionaire' : 'classic');
export const MODES = ['eracle', 'achille'] as const satisfies readonly Mode[]; // nell'ordine in cui si mostrano

// Una tappa della modalità a livelli, con le parole già concordate
const FATICA = { one: 'Fatica', many: 'Fatiche', at: 'alla fatica', passed: 'superata', passedMany: 'superate', all: 'tutte le fatiche', climb: "Continua la scalata verso l'Olimpo" };
const LIVELLO: typeof FATICA = { one: 'Livello', many: 'Livelli', at: 'al livello', passed: 'superato', passedMany: 'superati', all: 'tutti i livelli', climb: 'Continua la scalata' };

// «about» è la descrizione estesa: oggi nessuna schermata la mostra
interface ModeText { name: string; tagline: string; about: string }
interface ThemeText { name: string; level: typeof FATICA; levels: number; modes: Record<Mode, ModeText> }

export const THEME_TEXT: Record<Theme, ThemeText> = {
  classica: {
    name: 'Classica',
    level: FATICA,
    levels: 12,
    modes: {
      eracle: {
        name: 'Eracle',
        tagline: "Scala l'Olimpo, diventa un Dio",
        about: "12 fatiche di difficoltà crescente. Ogni risposta ti porta più in alto nella scalata verso la vetta dell'Olimpo. Riuscirai a diventare un Dio?",
      },
      achille: {
        name: 'Achille',
        tagline: "Porta la tua aristeia nell'Iliade",
        about: "Partita infinita senza aiuti. Più vai avanti e resisti, maggiore è la gloria. Quando cadrai, le tue gesta saranno degne di essere ricordate nell'Iliade?",
      },
    },
  },
  intrattenimento: {
    name: 'Intrattenimento',
    level: LIVELLO,
    levels: 12,
    modes: {
      eracle: {
        name: 'Hollywood',
        tagline: 'Scala il firmamento hollywoodiano',
        about: '12 livelli di difficoltà crescente. Ogni risposta ti porta più vicino alla fama. Riuscirai a ottenere la stella sulla Hollywood Walk of Fame?',
      },
      achille: {
        name: 'Superstar',
        tagline: "Diventa l'icona dell'intrattenimento",
        about: 'Partita infinita senza aiuti. Più vai avanti e resisti, maggiore è la fama. Quando finirà, sarai ricordato come una Superstar?',
      },
    },
  },
  trash: {
    name: 'Trash',
    level: LIVELLO,
    levels: 12,
    modes: {
      eracle: {
        name: 'Memelord',
        tagline: 'Il percorso di redenzione del boomer',
        about: '12 livelli di trash crescente. Ogni risposta ti porta più in alto nel regno del meme. Riuscirai a ottenere il titolo di Memelord?',
      },
      achille: {
        name: 'Memegod',
        tagline: "Diventa l'autorità del sapere più inutile",
        about: 'Partita infinita senza aiuti. Più vai avanti e resisti, maggiore è il trash. Quando cadrai, sarai ricordato come il Memegod?',
      },
    },
  },
  mista: {
    name: 'Mista',
    level: LIVELLO,
    levels: 15,
    modes: {
      eracle: {
        name: 'Gran Sapiarca',
        tagline: 'Diventa maestro del sapere',
        about: '15 livelli di difficoltà crescente. Ogni risposta ti porta più vicino alla sapienza universale. Riuscirai a ottenere il titolo di Gran Sapiarca?',
      },
      achille: {
        name: 'Il Supremo',
        tagline: 'Combatti per il titolo definitivo',
        about: 'Partita infinita senza aiuti. Più vai avanti e resisti, maggiore sarà la tua supremazia. Quando cadrai, sarai ricordato come il Supremo?',
      },
    },
  },
};

// I numeri di una modalità, come li mostrano menu e tutorial
export const modeFacts = (theme: Theme, mode: Mode) => {
  const { level, levels } = THEME_TEXT[theme];
  return mode === 'eracle'
    ? [{ value: String(levels), label: level.many.toLowerCase() }, { value: '60', label: 'secondi' }, { value: '4', label: 'aiuti' }]
    : [{ value: '∞', label: 'domande' }, { value: '45', label: 'secondi' }, { value: '0', label: 'aiuti' }];
};

// Temi giocabili: menu, tutorial e classifica mostrano solo questi. Quando un tema è pronto si aggiunge qui
// (gli altri sono 'intrattenimento', 'trash' e 'mista', che pesca da tutti e tre).
export const openThemes: readonly Theme[] = ['classica'];

export const formatPoints = (points: number) => points.toLocaleString('it-IT', { useGrouping: true });
