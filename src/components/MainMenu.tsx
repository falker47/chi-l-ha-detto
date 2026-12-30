import { heroArt } from '../lib/art';
import { MODES, THEME_TEXT, openThemes } from '../lib/modes';
import type { Mode, Theme } from '../../shared/leaderboard';
import { Icon, ModeFacts, Segmented } from './ui';

// I due eroi si dividono lo schermo: ognuno è una modalità, con il suo pulsante per partire subito.
export default function MainMenu({ theme, onTheme, onPlay, onShowTutorial, onShowLeaderboard }: {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  onPlay: (mode: Mode) => void;
  onShowTutorial: () => void;
  onShowLeaderboard: () => void;
}) {
  const { modes } = THEME_TEXT[theme];

  return (
    <main className="menu">
      <header className="menu-title">
        <h1>Chi l'ha detto?</h1>
        <p>Testa la tua conoscenza su citazioni e il loro contesto storico</p>
      </header>

      <div className="duel">
        {MODES.map((mode) => (
          <section key={mode} className="hero" data-mode={mode} aria-labelledby={`hero-${mode}`}>
            <img src={heroArt(theme, mode)} alt="" />
            <div className="hero-body">
              <h2 id={`hero-${mode}`}>{modes[mode].name}</h2>
              <p className="hero-tagline">{modes[mode].tagline}</p>
              <ModeFacts theme={theme} mode={mode} />
              <button onClick={() => onPlay(mode)} className="btn hero-play">Gioca<span className="sr-only"> con {modes[mode].name}</span></button>
            </div>
          </section>
        ))}
      </div>

      <div className="menu-dock">
        {openThemes.length > 1 && (
          <Segmented
            label="Tema"
            options={openThemes.map((value) => ({ value, label: THEME_TEXT[value].name }))}
            value={theme}
            onChange={onTheme}
          />
        )}
        <nav aria-label="Menu">
          <button onClick={onShowLeaderboard} className="btn-quiet"><Icon name="trophy" />Top 5</button>
          <button onClick={onShowTutorial} className="btn-quiet"><Icon name="help" />Tutorial</button>
        </nav>
        <a href="https://falker47.github.io/" target="_blank" rel="noopener noreferrer" className="link menu-credit">
          © {new Date().getFullYear()} Maurizio Falconi falker47
        </a>
      </div>
    </main>
  );
}
