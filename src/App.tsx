import React, { useState, useEffect, useRef } from "react";
import ChiLHaDetto from "./components/ChiLHaDetto";
import Leaderboard from "./components/Leaderboard";
import { BackButton, Loading, Segmented } from "./components/ui";
import { THEME_TEXT, toMode, type GameMode } from "./lib/modes";
import { themes, type Theme } from "../shared/leaderboard";

// Illustrazioni del manifesto: il punto da tenere in vista quando il riquadro le taglia
// e, per Eracle, il viola riportato al blu notte della palette.
type ArtName = 'hero-bg' | 'hero-bg-entertainment' | 'hero-bg-trash' | 'eracle-mode' | 'achille-mode';
const ART: Record<ArtName, { focus: string; filter?: string }> = {
  'hero-bg': { focus: '62%' },
  'hero-bg-entertainment': { focus: '50%' },
  'hero-bg-trash': { focus: '50%' },
  'eracle-mode': { focus: '14%', filter: 'hue-rotate(-22deg) saturate(0.62) brightness(0.9)' },
  'achille-mode': { focus: '82%' },
};
const artUrl = (name: ArtName) => `images/${name}.png`;

// Il tema sceglie l'illustrazione; Classica e Mista mostrano l'eroe della modalità scelta.
const getArt = (theme: Theme, gameMode: GameMode | null): ArtName => {
  if (theme === 'intrattenimento') return 'hero-bg-entertainment';
  if (theme === 'trash') return 'hero-bg-trash';
  if (gameMode === 'millionaire') return 'eracle-mode';
  if (gameMode === 'classic') return 'achille-mode';
  return 'hero-bg';
};

// La nuova illustrazione appare in dissolvenza sopra la precedente.
function PosterArt({ name }: { name: ArtName }) {
  const [layers, setLayers] = useState<ArtName[]>([name]);
  const top = layers[layers.length - 1];
  if (top !== name) setLayers([top, name]);

  return (
    <div className="poster-art">
      {layers.map((layer, index) => (
        <img
          key={layer}
          src={artUrl(layer)}
          alt=""
          className={index > 0 ? 'appear' : undefined}
          style={{ '--focus': ART[layer].focus, filter: ART[layer].filter } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

function Credit() {
  return (
    <a href="https://falker47.github.io/" target="_blank" rel="noopener noreferrer" className="link ml-auto h-11 text-xs text-muted">
      © {new Date().getFullYear()} Maurizio Falconi falker47
    </a>
  );
}

function MainMenu({ gameMode, setGameMode, currentTheme, setCurrentTheme, onStartGame, onShowTutorial, onShowLeaderboard }: {
  gameMode: GameMode | null;
  setGameMode: (mode: GameMode) => void;
  currentTheme: Theme;
  setCurrentTheme: (theme: Theme) => void;
  onStartGame: () => void;
  onShowTutorial: () => void;
  onShowLeaderboard: () => void;
}) {
  const { modes } = THEME_TEXT[currentTheme];

  return (
    <main className="poster">
      <PosterArt name={getArt(currentTheme, gameMode)} />
      <section className="poster-panel">
        <h1 className="title">Chi l'ha detto?</h1>
        <p className="mt-1 text-balance text-soft md:text-base">Testa la tua conoscenza su citazioni e il loro contesto storico</p>

        <Segmented
          label="Tema"
          className="mt-3 md:mt-6"
          options={themes.map((theme) => ({ value: theme, label: THEME_TEXT[theme].name }))}
          value={currentTheme}
          onChange={setCurrentTheme}
        />

        <div role="group" aria-label="Modalità di gioco" className="mt-3 grid grid-cols-2 gap-2 md:gap-3">
          {(['millionaire', 'classic'] as const).map((mode) => {
            const text = modes[toMode(mode)];
            return (
              <button key={mode} aria-pressed={gameMode === mode} onClick={() => setGameMode(mode)} className="mode">
                <span className="text-lg font-semibold leading-6 md:text-[22px] md:leading-7">{text.name}</span>
                <span className="min-h-9 text-balance text-xs text-soft md:min-h-10 md:text-sm">{text.tagline}</span>
              </button>
            );
          })}
        </div>

        <p className="mt-3 min-h-[60px] text-pretty text-soft md:mt-4 md:min-h-[66px] md:text-[15px] md:leading-[22px]">
          {gameMode ? modes[toMode(gameMode)].about : 'Seleziona una delle due modalità di gioco'}
        </p>

        <button onClick={onStartGame} disabled={!gameMode} className="btn mt-3 w-full">Inizia la partita</button>

        <div className="mt-2 flex items-center gap-5 md:mt-6">
          <button onClick={onShowLeaderboard} className="link h-11">Top 5</button>
          <button onClick={onShowTutorial} className="link h-11">Tutorial</button>
          <Credit />
        </div>
      </section>
    </main>
  );
}

// Schede del tutorial: ogni scheda sta nella prima vista, anche sul telefono
const TUTORIAL_TABS = [
  { id: 'gioco', label: 'Come si gioca' },
  { id: 'modalita', label: 'Modalità' },
  { id: 'aiuti', label: 'Aiuti e punti' },
  { id: 'classifica', label: 'Classifica' },
] as const;
type TutorialTab = typeof TUTORIAL_TABS[number]['id'];

const TUTORIAL: Record<TutorialTab, { title: string; items: { term: string; text: string }[] }[]> = {
  gioco: [
    {
      title: 'Come giocare',
      items: [
        { term: 'Leggi la citazione', text: 'Ogni domanda presenta una citazione storica famosa' },
        { term: "Scegli l'autore", text: "Indovina fra 4 opzioni l'autore della citazione" },
        { term: 'Attenzione al tempo', text: 'Hai 60 secondi nelle modalità a livelli, 45 in quelle infinite' },
        { term: 'Impara la storia', text: 'Scopri il contesto e approfondisci con le fonti allegate' },
      ],
    },
    {
      title: 'Temi disponibili',
      items: themes.map((theme) => {
        const { name, levels, modes } = THEME_TEXT[theme];
        return { term: name, text: `${modes.eracle.name} (${levels} livelli) e ${modes.achille.name} (infinita)` };
      }),
    },
  ],
  modalita: [
    {
      title: 'Modalità a livelli',
      items: [
        { term: 'Domande', text: '12 di difficoltà crescente, 15 per Gran Sapiarca' },
        { term: 'Aiuti', text: '50/50, Hint, Super Hint e 2nd Chance' },
        { term: 'Errore', text: 'Chiude la partita, tranne con 2nd Chance' },
        { term: 'Obiettivo', text: 'Completare tutti i livelli' },
      ],
    },
    {
      title: 'Modalità infinita',
      items: [
        { term: 'Domande', text: 'Partita infinita, senza aiuti' },
        { term: 'Difficoltà', text: 'Cresce da sola con le risposte' },
        { term: 'Streak', text: 'Conta i successi consecutivi' },
        { term: 'Obiettivo', text: 'Resistere il più a lungo possibile' },
      ],
    },
  ],
  aiuti: [
    {
      title: 'Aiuti, solo nelle modalità a livelli',
      items: [
        { term: '50/50', text: 'Elimina 2 risposte sbagliate' },
        { term: 'Hint', text: "Suggerimento breve sull'autore" },
        { term: 'Super Hint', text: 'Suggerimento dettagliato' },
        { term: '2nd Chance', text: 'Seconda possibilità dopo un errore' },
      ],
    },
    {
      title: 'Punteggio',
      items: [
        { term: 'A livelli', text: '100 × moltiplicatore livello × moltiplicatore tempo' },
        { term: 'Bonus finale', text: '+50% per ogni aiuto non utilizzato' },
        { term: 'Infinita', text: '50 × difficoltà × velocità di risposta' },
        { term: 'Moltiplicatore streak', text: 'Cresce con i successi consecutivi' },
      ],
    },
  ],
  classifica: [
    {
      title: 'Una Top 5 per ogni modalità',
      items: [
        { term: 'A livelli', text: 'Ordinata per livelli superati, poi per punteggio' },
        { term: 'Infinita', text: 'Ordinata per streak raggiunta, poi per punteggio' },
        { term: 'Il tuo record', text: 'Se entri nella Top 5 puoi salvarlo con il tuo nome' },
      ],
    },
  ],
};

function TutorialScreen({ art, onBackToMenu }: { art: ArtName; onBackToMenu: () => void }) {
  const [activeTab, setActiveTab] = useState<TutorialTab>('gioco');
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Frecce, Home e Fine spostano la scheda attiva (pattern ARIA "tabs")
  const onTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TUTORIAL_TABS.length - 1;
    const next =
      event.key === 'ArrowRight' ? (index === last ? 0 : index + 1) :
      event.key === 'ArrowLeft' ? (index === 0 ? last : index - 1) :
      event.key === 'Home' ? 0 :
      event.key === 'End' ? last : null;
    if (next === null) return;
    event.preventDefault();
    setActiveTab(TUTORIAL_TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <main className="poster poster-below">
      <section className="poster-panel pb-4 lg:justify-start lg:pt-12">
        <BackButton onClick={onBackToMenu} />
        <h1 className="title mt-1">Tutorial</h1>

        <div role="tablist" aria-label="Sezioni del tutorial" className="segmented mt-3 md:mt-6">
          {TUTORIAL_TABS.map((tab, index) => (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              id={`tutorial-tab-${tab.id}`}
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls="tutorial-panel"
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
              className="text-xs md:text-sm"
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div id="tutorial-panel" role="tabpanel" aria-labelledby={`tutorial-tab-${activeTab}`}>
          {TUTORIAL[activeTab].map(({ title, items }) => (
            <section key={title} className="mt-4 md:mt-6">
              <h2 className="text-base font-semibold text-gold">{title}</h2>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3">
                {items.map(({ term, text }) => (
                  <div key={term}>
                    <dt className="font-semibold">{term}</dt>
                    <dd className="text-xs text-soft md:text-sm">{text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </section>
      <PosterArt name={art} />
    </main>
  );
}

function App() {
  const [gameStarted, setGameStarted] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode | null>(null); // Default: nessuna modalità selezionata
  const [currentTheme, setCurrentTheme] = useState<Theme>('classica'); // Default: tema classica
  const [imagesPreloaded, setImagesPreloaded] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // Il menu si apre appena è pronta la sua illustrazione; le altre arrivano intanto, per il cambio di tema o modalità
  useEffect(() => {
    const ready = () => setImagesPreloaded(true);
    (Object.keys(ART) as ArtName[]).forEach((name) => {
      const img = new Image();
      if (name === 'hero-bg') img.onload = img.onerror = ready;
      img.src = artUrl(name);
    });

    // Fallback: dopo 2 secondi apri comunque
    const timer = setTimeout(ready, 2000);
    return () => clearTimeout(timer);
  }, []);

  if (!imagesPreloaded) return <Loading>Preparando l'epica</Loading>;

  return (
    <>
      {gameStarted && gameMode ? (
        <ChiLHaDetto gameMode={gameMode} onBackToMenu={() => setGameStarted(false)} currentTheme={currentTheme} />
      ) : showTutorial ? (
        <TutorialScreen art={getArt(currentTheme, gameMode)} onBackToMenu={() => setShowTutorial(false)} />
      ) : (
        <MainMenu
          gameMode={gameMode}
          setGameMode={setGameMode}
          currentTheme={currentTheme}
          setCurrentTheme={setCurrentTheme}
          onStartGame={() => setGameStarted(true)}
          onShowTutorial={() => setShowTutorial(true)}
          onShowLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {showLeaderboard && (
        <Leaderboard
          onClose={() => setShowLeaderboard(false)}
          gameMode={gameMode === 'classic' ? 'achille' : (gameMode || 'millionaire')}
          currentTheme={currentTheme}
          currentStreak={0}
          currentScore={0}
        />
      )}
    </>
  );
}

export default App;
