import React, { useState, useEffect } from 'react';
import { leaderboardApi, LeaderboardApiError, readCache, writeCache, localUpsert, type LeaderboardData, type LeaderboardEntry } from '../lib/leaderboard';
import { heroArt } from '../lib/art';
import { MODES, THEME_TEXT, formatPoints, openThemes } from '../lib/modes';
import { emptyLeaderboard, leaderboardKey, type Mode, type Theme } from '../../shared/leaderboard';
import { Icon, Segmented } from './ui';

// Corona d'alloro del primo posto: due rami simmetrici di foglie
const LAUREL = [1, -1].flatMap((side) => Array.from({ length: 13 }, (_, k) => {
  const outer = k % 2 === 0; // foglie alterne, fuori e dentro il ramo
  const row = Math.floor(k / 2);
  const angle = 100 - row * 24;
  const [radians, radius, tilt, scale] = [(angle * Math.PI) / 180, outer ? 37 : 35, outer ? 24 : -30, (outer ? 1 : 0.8) - row * 0.045];
  const x = 50 + side * radius * Math.cos(radians);
  const y = 50 + radius * Math.sin(radians);
  const turn = side === 1 ? angle - 90 + tilt : 270 - angle - tilt;
  return `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(0)}) scale(${scale.toFixed(2)})`;
}));

const formatDate = (timestamp: string) => new Date(timestamp).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
// Un nome lungo senza spazi può andare a capo dopo le virgole
const breakable = (name: string) => name.replace(/,/g, ',\u200b');

interface LeaderboardProps {
  onClose: () => void;
  mode: Mode; // classifica da cui si parte: quella dell'ultima partita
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
  const { level, modes } = THEME_TEXT[showTheme];
  const places = [0, 1, 2, 3, 4].map((index) => {
    const entry = loading ? undefined : currentModeLeaderboard[index];
    if (!entry) return { place: index + 1, name: loading ? '' : 'Libero' };
    const isNew = 'isTemporary' in entry;
    return {
      place: index + 1,
      name: breakable(entry.name),
      result: {
        count: entry.streak,
        unit: showMode === 'achille' ? 'di fila' : (entry.streak === 1 ? level.one : level.many).toLowerCase(),
        points: `${formatPoints(entry.score)} punti`,
        date: isNew ? 'Nuovo record' : formatDate(entry.timestamp),
        isNew,
      },
    };
  });

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="leaderboard-title" className="top5 appear" data-mode={showMode}>
      <img key={heroArt(showTheme, showMode)} src={heroArt(showTheme, showMode)} alt="" className="top5-art appear" />

      <header className="top5-head">
        <h2 id="leaderboard-title">Top 5<span className="sr-only"> {modes[showMode].name}</span></h2>
        <button onClick={onClose} aria-label="Chiudi" className="btn-quiet top5-close"><Icon name="close" size={20} /></button>
        <div className="top5-picks">
          <Segmented
            label="Modalità"
            className="grid-cols-2"
            options={MODES.map((value) => ({ value, label: modes[value].name }))}
            value={showMode}
            onChange={setShowMode}
          />
          {openThemes.length > 1 && (
            <Segmented
              label="Tema"
              options={openThemes.map((value) => ({ value, label: THEME_TEXT[value].name }))}
              value={showTheme}
              onChange={setShowTheme}
            />
          )}
        </div>
      </header>

      {/* Form per salvare nuovo record */}
      {showSaveForm && showsPlayed && (
        <div className="top5-save">
          <div className="top5-save-text">
            <h3>Sei nella Top 5</h3>
            <label htmlFor="player-name">Inserisci il tuo nome per confermare il record</label>
          </div>
          <input
            id="player-name"
            type="text"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            placeholder="Il tuo nome"
            maxLength={20}
            onKeyDown={(e) => e.key === 'Enter' && handleSaveRecord()}
          />
          <button onClick={handleSaveRecord} disabled={!playerName.trim() || saving} className="btn shrink-0 px-4">
            {saving ? 'Salvo' : 'Conferma'}
          </button>
        </div>
      )}

      {error && <p role="alert" className="top5-note text-brick">{error}</p>}
      {loading && <p role="status" className="sr-only">Carico la classifica</p>}
      {!loading && currentModeLeaderboard.length === 0 && <p className="top5-note">Nessun record ancora, il primo posto è libero</p>}

      {/* Il podio sale a ogni cambio di classifica; i gradini restano anche mentre carica o se un posto è libero */}
      <ol key={`${showTheme}-${showMode}`} className="podium" aria-busy={loading}>
        {places.slice(0, 3).map(({ place, name, result }) => (
          <li key={place} className="step" data-place={place} data-new={result?.isNew || undefined}>
            <div className="step-who">
              {place === 1 ? (
                <span className="crown">
                  <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
                    {LAUREL.map((transform) => <path key={transform} transform={transform} d="M0 0C5 -6 13 -6 19 0C13 5 5 5 0 0Z" />)}
                  </svg>
                  1
                </span>
              ) : (
                <span className="coin">{place}</span>
              )}
              <span className="step-name" data-long={name.length > 10 || undefined} data-free={!result || undefined}>{name}</span>
              {result && <span className="step-date">{result.date}</span>}
            </div>
            <div className="step-block">
              <svg className="meander" aria-hidden="true">
                <pattern id={`meander-${place}`} width="26" height="26" patternUnits="userSpaceOnUse">
                  <path d="M0 21H21V5H6V15H14V10" fill="none" stroke="#0b1129" strokeOpacity="0.62" strokeWidth="2.6" />
                </pattern>
                <rect width="100%" height="26" fill={`url(#meander-${place})`} />
              </svg>
              {result && (
                <p>
                  <span className="step-count">{result.count}</span>
                  <span className="step-unit">{result.unit}</span>
                  <span className="step-points">{result.points}</span>
                </p>
              )}
            </div>
          </li>
        ))}
      </ol>
      <ol className="runners" start={4}>
        {places.slice(3).map(({ place, name, result }) => (
          <li key={place} data-new={result?.isNew || undefined}>
            <span className="runner-place">{place}</span>
            <span className="runner-name" data-free={!result || undefined}>{name}</span>
            {result && (
              <span className="runner-result">
                <strong>{result.count} {result.unit}</strong>
                {result.points}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};

export default Leaderboard;
