import { useState, useEffect } from "react";
import ChiLHaDetto from "./components/ChiLHaDetto";
import Leaderboard from "./components/Leaderboard";
import MainMenu from "./components/MainMenu";
import Tutorial from "./components/Tutorial";
import { Loading } from "./components/ui";
import { heroArt } from "./lib/art";
import { MODES, openThemes, toGameMode } from "./lib/modes";
import type { Mode, Theme } from "../shared/leaderboard";

function App() {
  const [screen, setScreen] = useState<'menu' | 'tutorial' | 'game'>('menu');
  const [mode, setMode] = useState<Mode>('eracle'); // ultima modalità giocata: la classifica si apre da lì
  const [theme, setTheme] = useState<Theme>(openThemes[0]);
  const [imagesPreloaded, setImagesPreloaded] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  // Il menu si apre appena sono pronti i due eroi; le illustrazioni degli altri temi arrivano intanto
  useEffect(() => {
    const load = (src: string) => new Promise<void>((resolve) => {
      const image = new Image();
      image.onload = image.onerror = () => resolve();
      image.src = src;
    });
    const ready = () => setImagesPreloaded(true);
    const [first, ...others] = openThemes.map((value) => MODES.map((name) => heroArt(value, name)));
    Promise.all(first.map(load)).then(ready);
    others.flat().forEach(load);

    // Fallback: dopo 2 secondi apri comunque
    const timer = setTimeout(ready, 2000);
    return () => clearTimeout(timer);
  }, []);

  if (!imagesPreloaded) return <Loading>Preparando l'epica</Loading>;

  const play = (chosen: Mode) => { setMode(chosen); setScreen('game'); };

  return (
    <>
      {screen === 'game' ? (
        <ChiLHaDetto gameMode={toGameMode(mode)} onBackToMenu={() => setScreen('menu')} currentTheme={theme} />
      ) : screen === 'tutorial' ? (
        <Tutorial theme={theme} onBackToMenu={() => setScreen('menu')} onPlay={play} />
      ) : (
        <MainMenu
          theme={theme}
          onTheme={setTheme}
          onPlay={play}
          onShowTutorial={() => setScreen('tutorial')}
          onShowLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {showLeaderboard && <Leaderboard onClose={() => setShowLeaderboard(false)} mode={mode} theme={theme} />}
    </>
  );
}

export default App;
