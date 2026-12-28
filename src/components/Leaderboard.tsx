import React, { useState, useEffect } from 'react';
import { leaderboardApi, LeaderboardApiError, readCache, writeCache, localUpsert, type LeaderboardData, type LeaderboardEntry } from '../lib/leaderboard';
import { THEME_TEXT, formatPoints, openThemes } from '../lib/modes';
import { emptyLeaderboard, leaderboardKey, type Mode, type Theme } from '../../shared/leaderboard';
import { Icon, Segmented } from './ui';

interface LeaderboardProps {
  onClose: () => void;
  mode: Mode; // classifica da cui si parte: quella scelta nel menu o quella appena giocata
  theme: Theme;
  currentStreak?: number;
  currentScore?: number;
  onSaveRecord?: (name: string) => void;
}

const Leaderboard: React.FC<LeaderboardProps> = ({ onClose, mode, theme, currentStreak = 0, currentScore = 0, onSaveRecord }) => {
  const [leaderboard, setLeaderboard] = useState<LeaderboardData>(emptyLeaderboard);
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
  // Classifica in vista: si sfoglia liberamente, il record resta legato alla partita giocata
  const [showMode, setShowMode] = useState(mode);
  const [showTheme, setShowTheme] = useState(theme);
  const playedKey = leaderboardKey(theme, mode);
  const showsPlayed = showMode === mode && showTheme === theme;

  // The API returns only this theme's two Top 5 lists.
  useEffect(() => {
    let cancelled = false;
    const cached = readCache();
    setLeaderboard(cached);
    setLoading(true);
    setError(null);
    leaderboardApi.getAll(showTheme).then(data => {
      if (cancelled) return;
      const merged = { ...cached };
      for (const mode of ['achille', 'eracle'] as const) {
        const key = leaderboardKey(showTheme, mode);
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
  }, [showTheme]);

  // Controlla se il punteggio attuale merita di essere salvato
  useEffect(() => {
    
    // Solo se abbiamo un punteggio valido, non è già stato salvato, e la leaderboard è stata caricata
    if (currentStreak > 0 && currentScore > 0 && !recordAlreadySaved && !loading) {
      const currentModeLeaderboard = leaderboard[playedKey];
      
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
  }, [leaderboard, currentStreak, currentScore, playedKey, recordAlreadySaved, loading]);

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

      // Salva su classifica online
      const updatedRecords = await leaderboardApi.addRecord(
        mode,
        theme,
        playerName.trim(),
        currentStreak,
        currentScore
      );

      // Aggiorna la leaderboard locale
      const newLeaderboard = {
        ...leaderboard,
        [playedKey]: updatedRecords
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
      const currentModeLeaderboard = leaderboard[playedKey] || [];
      
      // Crea il nuovo record
      const newRecord: LeaderboardEntry = {
        id: Date.now(), // ID temporaneo
        mode,
        theme,
        name: playerName.trim(),
        streak: currentStreak,
        score: currentScore,
        timestamp: new Date().toISOString()
      };
      
      // Aggiungi il record alla leaderboard locale
      const updatedLeaderboard = localUpsert(currentModeLeaderboard, newRecord);

      const newLeaderboard = {
        ...leaderboard,
        [playedKey]: updatedLeaderboard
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
    const baseLeaderboard = leaderboard[leaderboardKey(showTheme, showMode)] || [];
    
    // Se c'è un nuovo record da salvare, inseriscilo temporaneamente nella classifica
    if (showSaveForm && showsPlayed) {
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
  const { name: themeName, level, modes } = THEME_TEXT[showTheme];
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

        {openThemes.length > 1 && (
          <Segmented
            label="Tema"
            className="mt-4"
            options={openThemes.map((value) => ({ value, label: THEME_TEXT[value].name }))}
            value={showTheme}
            onChange={setShowTheme}
          />
        )}
        <Segmented
          label="Modalità"
          className={`${openThemes.length > 1 ? 'mt-2' : 'mt-4'} shrink-0 grid-cols-2`}
          options={(['eracle', 'achille'] as const).map((value) => ({ value, label: modes[value].name }))}
          value={showMode}
          onChange={setShowMode}
        />

        {/* Form per salvare nuovo record */}
        {showSaveForm && showsPlayed && (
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
