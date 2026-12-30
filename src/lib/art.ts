import type { Mode, Theme } from '../../shared/leaderboard';

// Illustrazioni del manifesto usate da menu, tutorial e classifica.
// Classica e Mista mostrano l'eroe della modalità; gli altri temi hanno un'illustrazione sola.
export const heroArt = (theme: Theme, mode: Mode) => {
  const name = theme === 'intrattenimento' ? 'hero-bg-entertainment' : theme === 'trash' ? 'hero-bg-trash' : `${mode}-mode`;
  return `images/${name}.png`;
};
