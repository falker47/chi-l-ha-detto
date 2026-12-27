import React, { useState, useEffect } from 'react';
import { leaderboardApi, LeaderboardApiError, readCache, writeCache, localUpsert, type LeaderboardData, type LeaderboardEntry } from '../lib/leaderboard';
import { THEME_TEXT, formatPoints } from '../lib/modes';
import { Icon, Segmented } from './ui';

interface LeaderboardProps {
  onClose: () => void;
  gameMode: 'achille' | 'millionaire' | 'classic';
  currentTheme?: 'classica' | 'intrattenimento' | 'trash' | 'mista';
  currentStreak?: number;
  currentScore?: number;
  onSaveRecord?: (name: string) => void;
  disableModeSwitch?: boolean; // Nuovo parametro per disabilitare i bottoni di switch
}

const Leaderboard: React.FC<LeaderboardProps> = ({ 
  onClose, 
  gameMode, 
  currentTheme = 'classica',
  currentStreak = 0, 
  currentScore = 0,
  onSaveRecord,
  disableModeSwitch = false
}) => {
  const [leaderboard, setLeaderboard] = useState<LeaderboardData>({ 
    achille: [], 
    eracle: [],
    intrattenimento_achille: [],
    intrattenimento_eracle: [],
    trash_achille: [],
    trash_eracle: [],
    mista_achille: [],
    mista_eracle: []
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSaveForm, setShowSaveForm] = useState(false);
  
  // Reset del form quando si apre la leaderboard
  useEffect(() => {
    setShowSaveForm(false);
  }, []);
  const [playerName, setPlayerName] = useState('');
  const [saving, setSaving] = useState(false);
  const [recordAlreadySaved, setRecordAlreadySaved] = useState(false);
  const [showMode, setShowMode] = useState<'achille' | 'eracle'>(
    (gameMode === 'millionaire' || gameMode === 'classic') ? 'eracle' : 'achille'
  );

  // Funzione per ottenere la chiave della leaderboard in base al tema e modalità
  const getLeaderboardKey = (theme: string, mode: 'achille' | 'eracle'): keyof LeaderboardData => {
    if (theme === 'classica') {
      return mode;
    }
    return `${theme}_${mode}` as keyof LeaderboardData;
  };

  // Blocca il cambio di modalità se disableModeSwitch è true
  useEffect(() => {
    if (disableModeSwitch) {
      const currentMode = (gameMode === 'millionaire' || gameMode === 'classic') ? 'eracle' : 'achille';
      setShowMode(currentMode);
    }
  }, [disableModeSwitch, gameMode]);

  // The API returns only this theme's two Top 5 lists.
  useEffect(() => {
    let cancelled = false;
    const cached = readCache();
    setLeaderboard(cached);
    setLoading(true);
    setError(null);
    leaderboardApi.getAll(currentTheme).then(data => {
      if (cancelled) return;
      const merged = { ...cached };
      for (const mode of ['achille', 'eracle'] as const) {
        const key = getLeaderboardKey(currentTheme, mode);
        merged[key] = data[key];
      }
      setLeaderboard(merged);
      writeCache(merged);
    }).catch(() => {
      if (!cancelled) setError('Classifica online temporaneamente non disponibile - usando dati locali');
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [currentTheme]);

  // Controlla se il punteggio attuale merita di essere salvato
  useEffect(() => {
    
    // Solo se abbiamo un punteggio valido, non è già stato salvato, e la leaderboard è stata caricata
    if (currentStreak > 0 && currentScore > 0 && !recordAlreadySaved && !loading) {
      const currentMode = (gameMode === 'millionaire' || gameMode === 'classic') ? 'eracle' : 'achille';
      const leaderboardKey = getLeaderboardKey(currentTheme, currentMode);
      const currentModeLeaderboard = leaderboard[leaderboardKey];
      
      
      let isTop5 = false;
      
      if (currentModeLeaderboard.length < 5) {
        // Se ci sono meno di 5 record, c'è spazio
        isTop5 = true;
      } else if (currentModeLeaderboard.length >= 5) {
        // Se ci sono già 5 record, controlla se il punteggio è migliore del 5° posto
        const fifthPlace = currentModeLeaderboard[4];
        
        if (currentStreak > fifthPlace.streak) {
          isTop5 = true;
        } else if (currentStreak === fifthPlace.streak && currentScore > fifthPlace.score) {
          isTop5 = true;
        }
      }
      
      if (isTop5) {
        setShowSaveForm(true);
      } else {
        setShowSaveForm(false);
      }
    } else {
      setShowSaveForm(false);
    }
  }, [leaderboard, currentStreak, currentScore, gameMode, currentTheme, recordAlreadySaved, loading]);

  // Reset del flag quando si chiude la leaderboard
  useEffect(() => {
    return () => {
      setRecordAlreadySaved(false);
    };
  }, []);



  const handleSaveRecord = async () => {
    if (!playerName.trim() || saving || recordAlreadySaved) return;
    
    try {
      setSaving(true);
      const currentMode = (gameMode === 'millionaire' || gameMode === 'classic') ? 'eracle' : 'achille';
      const leaderboardKey = getLeaderboardKey(currentTheme, currentMode);

      // Salva su classifica online
      const updatedRecords = await leaderboardApi.addRecord(
        currentMode,
        currentTheme,
        playerName.trim(),
        currentStreak,
        currentScore
      );

      // Aggiorna la leaderboard locale
      const newLeaderboard = {
        ...leaderboard,
        [leaderboardKey]: updatedRecords
      };
      setLeaderboard(newLeaderboard);
      setError(null);
      
      // Aggiorna anche il backup locale
      writeCache(newLeaderboard);
      
      setShowSaveForm(false);
      setPlayerName('');
      setRecordAlreadySaved(true); // Previene salvataggi duplicati
      
      if (onSaveRecord) {
        onSaveRecord(playerName.trim());
      }
      
    } catch (err) {
      console.error('Errore nel salvataggio:', err);
      // Invalid requests must not be disguised as successful offline saves.
      if (err instanceof LeaderboardApiError && (err.status === 400 || err.status === 415)) {
        setError('Record non valido: controlla nome e punteggio');
        return;
      }
      
      // Fallback: salva localmente anche se classifica online non risponde
      const currentMode = (gameMode === 'millionaire' || gameMode === 'classic') ? 'eracle' : 'achille';
      const leaderboardKey = getLeaderboardKey(currentTheme, currentMode);
      const currentModeLeaderboard = leaderboard[leaderboardKey] || [];
      
      // Crea il nuovo record
      const newRecord: LeaderboardEntry = {
        id: Date.now(), // ID temporaneo
        mode: currentMode,
        theme: currentTheme,
        name: playerName.trim(),
        streak: currentStreak,
        score: currentScore,
        timestamp: new Date().toISOString()
      };
      
      // Aggiungi il record alla leaderboard locale
      const updatedLeaderboard = localUpsert(currentModeLeaderboard, newRecord);

      const newLeaderboard = {
        ...leaderboard,
        [leaderboardKey]: updatedLeaderboard
      };
      
      setLeaderboard(newLeaderboard);
      const stored = writeCache(newLeaderboard);
      
      setShowSaveForm(false);
      setPlayerName('');
      setRecordAlreadySaved(true);
      
      setError(stored
        ? 'Classifica online non disponibile - record salvato solo su questo dispositivo'
        : 'Classifica online non disponibile - record conservato solo in questa schermata');
      
      if (onSaveRecord) {
        onSaveRecord(playerName.trim());
      }
    } finally {
      setSaving(false);
    }
  };

  // Crea una versione temporanea della leaderboard con il nuovo record se presente
  const getCurrentLeaderboard = () => {
    const leaderboardKey = getLeaderboardKey(currentTheme, showMode);
    const baseLeaderboard = leaderboard[leaderboardKey] || [];
    
    // Se c'è un nuovo record da salvare, inseriscilo temporaneamente nella classifica
    if (showSaveForm && currentStreak > 0 && currentScore > 0) {
      const newRecord = {
        id: 'temp-' + Date.now(),
        name: 'Tu',
        streak: currentStreak,
        score: currentScore,
        timestamp: new Date().toISOString(),
        isTemporary: true
      };
      
      // Inserisci il nuovo record nella posizione corretta
      const updatedLeaderboard = [...baseLeaderboard, newRecord]
        .sort((a, b) => {
          if (b.streak !== a.streak) return b.streak - a.streak;
          if (b.score !== a.score) return b.score - a.score;
          return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
        })
        .slice(0, 5); // Mantieni solo i top 5
      
      return updatedLeaderboard;
    }
    
    return baseLeaderboard;
  };

  const currentModeLeaderboard = getCurrentLeaderboard();
  const { name: themeName, level, modes } = THEME_TEXT[currentTheme];
  const isLevels = showMode === 'eracle';

  return (
    <div className="appear fixed inset-0 z-50 flex items-center justify-center bg-deep/80 p-2 md:p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="leaderboard-title" className="flex max-h-full w-full max-w-xl flex-col overflow-y-auto rounded-2xl border border-line bg-night p-4 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="leaderboard-title" className="text-2xl font-semibold leading-8 md:text-[28px]">Classifica {modes[showMode].name}</h2>
            <p className="text-soft">{themeName}, Top 5</p>
          </div>
          <button onClick={onClose} aria-label="Chiudi" className="link -mr-3 -mt-1 h-11 w-11 shrink-0 justify-center">
            <Icon name="close" size={20} />
          </button>
        </div>

        {!disableModeSwitch && (
          <Segmented
            label="Modalità"
            className="mt-4 grid-cols-2"
            options={(['eracle', 'achille'] as const).map((mode) => ({ value: mode, label: modes[mode].name }))}
            value={showMode}
            onChange={setShowMode}
          />
        )}

        {/* Form per salvare nuovo record */}
        {showSaveForm && (
          <div className="mt-4 rounded-xl bg-raised p-3 md:p-4">
            <h3 className="text-base font-semibold text-gold">Sei nella Top 5</h3>
            <label htmlFor="player-name" className="text-soft">Inserisci il tuo nome per confermare il record</label>
            <div className="mt-2 flex gap-2">
              <input
                id="player-name"
                type="text"
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                placeholder="Il tuo nome"
                className="h-12 min-w-0 flex-1 rounded-[10px] border border-line bg-deep px-3 text-base text-cream placeholder:text-muted"
                maxLength={20}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveRecord()}
              />
              <button onClick={handleSaveRecord} disabled={!playerName.trim() || saving} className="btn shrink-0 px-4 disabled:bg-night">
                {saving ? 'Salvo' : 'Conferma'}
              </button>
            </div>
          </div>
        )}

        {error && <p role="alert" className="mt-4 text-brick">{error}</p>}

        {/* Altezza di cinque righe anche mentre carica o se è vuota, così la finestra non salta */}
        <ol className="mt-3 min-h-[280px]" aria-busy={loading}>
          {loading ? (
            <li className="py-4 text-soft">Carico la classifica</li>
          ) : currentModeLeaderboard.length === 0 ? (
            <li className="py-4 text-soft">Nessun record ancora, il primo posto è libero</li>
          ) : (
            currentModeLeaderboard.map((entry, index) => {
              const isTemporary = 'isTemporary' in entry;
              return (
                <li key={isTemporary ? 'temp' : entry.id} className={`flex h-14 items-center gap-3 border-b border-line last:border-0 ${isTemporary ? 'text-gold' : ''}`}>
                  <span className={`w-6 font-read text-2xl tabular-nums ${index === 0 || isTemporary ? 'text-gold' : 'text-soft'}`}>{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-base font-semibold leading-6">{entry.name}</span>
                    <span className="block text-xs text-soft">
                      {isTemporary ? 'Nuovo record' : new Date(entry.timestamp).toLocaleDateString('it-IT')}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="block text-base font-semibold leading-6">
                      {isLevels ? `${entry.streak} ${(entry.streak === 1 ? level.one : level.many).toLowerCase()}` : `Streak ${entry.streak}`}
                    </span>
                    <span className="block text-xs text-soft">{formatPoints(entry.score)} punti</span>
                  </span>
                </li>
              );
            })
          )}
        </ol>

        <p className="mt-2 text-xs text-muted">
          In ordine di {isLevels ? `${level.many.toLowerCase()} ${level.passedMany}` : 'streak raggiunta'}, poi di punteggio
        </p>
      </div>
    </div>
  );
};

export default Leaderboard;
