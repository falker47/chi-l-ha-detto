import React, { useEffect, useMemo, useState, useCallback } from "react";
import type { Item } from "../types";
import itemsRaw from "../data/quotes.json";
import entertainmentQuotes from "../data/entertainmentQuotes.json";
import trashQuotes from "../data/trashQuotes.json";
import { personaggiImageMap } from "../data/imageMappings";
import { THEME_TEXT, formatPoints, toMode, type GameMode } from "../lib/modes";
import type { Theme } from "../../shared/leaderboard";
import Leaderboard from "./Leaderboard";
import { BackButton, Icon, Loading } from "./ui";

// Importa tutti i file JSON
const CLASSIC_QUOTES = itemsRaw as Item[];
const ENTERTAINMENT_QUOTES = entertainmentQuotes as Item[];
const TRASH_QUOTES = trashQuotes as Item[];

// Funzione per ottenere le domande corrette in base al tema
const getQuotesByTheme = (theme: string | undefined): Item[] => {
  switch (theme) {
    case 'intrattenimento':
      return ENTERTAINMENT_QUOTES;
    case 'trash':
      return TRASH_QUOTES;
    case 'mista':
      // Per il tema misto, combina tutte le domande
      return [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
    case 'classica':
    default:
      return CLASSIC_QUOTES;
  }
};

function shuffle<T>(arr: T[]) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Funzione per selezionare domande con probabilità ponderate per il tema misto (Gran Sapiarca)
const selectWeightedQuestions = (questionsCount: number, usedQuestions: Set<string>): Item[] => {
  const selectedQuestions: Item[] = [];
  const usedQuestionIds = new Set(usedQuestions);
  
  // Probabilità: 50% CLASSIC_QUOTES, 35% ENTERTAINMENT_QUOTES, 15% TRASH_QUOTES
  const weights = [
    { source: CLASSIC_QUOTES, weight: 0.50, name: 'classic' },
    { source: ENTERTAINMENT_QUOTES, weight: 0.35, name: 'entertainment' },
    { source: TRASH_QUOTES, weight: 0.15, name: 'trash' }
  ];
  
  // Calcola quante domande selezionare da ogni categoria
  const categoryCounts = weights.map(w => ({
    ...w,
    count: Math.round(questionsCount * w.weight)
  }));
  
  // Aggiusta per assicurarsi che la somma sia esattamente questionsCount
  const totalAllocated = categoryCounts.reduce((sum, cat) => sum + cat.count, 0);
  if (totalAllocated !== questionsCount) {
    const difference = questionsCount - totalAllocated;
    // Aggiungi la differenza alla categoria con peso maggiore (classic)
    categoryCounts[0].count += difference;
  }
  
  // Seleziona domande da ogni categoria
  for (const category of categoryCounts) {
    const availableQuestions = category.source.filter(item => !usedQuestionIds.has(item.id));
    
    if (availableQuestions.length === 0) {
      // Se non ci sono domande disponibili in questa categoria, prendi da tutte le categorie
      const allAvailable = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES]
        .filter(item => !usedQuestionIds.has(item.id));
      if (allAvailable.length > 0) {
        const randomQuestion = allAvailable[Math.floor(Math.random() * allAvailable.length)];
        selectedQuestions.push(randomQuestion);
        usedQuestionIds.add(randomQuestion.id);
      }
      continue;
    }
    
    // Seleziona casualmente le domande da questa categoria
    const shuffled = shuffle(availableQuestions);
    const selectedFromCategory = shuffled.slice(0, category.count);
    
    selectedQuestions.push(...selectedFromCategory);
    selectedFromCategory.forEach(q => usedQuestionIds.add(q.id));
  }
  
  // Se non abbiamo abbastanza domande, riempiamo con domande casuali da tutte le categorie
  while (selectedQuestions.length < questionsCount) {
    const allAvailable = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES]
      .filter(item => !usedQuestionIds.has(item.id));
    
    if (allAvailable.length === 0) break; // Non ci sono più domande disponibili
    
    const randomQuestion = allAvailable[Math.floor(Math.random() * allAvailable.length)];
    selectedQuestions.push(randomQuestion);
    usedQuestionIds.add(randomQuestion.id);
  }
  
  return selectedQuestions;
};

export default function ChiLHaDetto({
  gameMode,
  onBackToMenu,
  currentTheme
}: { 
  gameMode: GameMode;
  onBackToMenu: () => void;
  currentTheme: Theme;
}) {
  const [order, setOrder] = useState<number[]>([]);
  const [i, setI] = useState(0);
  const [timeLeft, setTimeLeft] = useState(gameMode === 'millionaire' ? 60 : 45);
  const [revealed, setRevealed] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [finalStreak, setFinalStreak] = useState(0);
  const [questionScores, setQuestionScores] = useState<number[]>([]); // Punteggi delle singole domande
  const [usedQuestions, setUsedQuestions] = useState<Set<string>>(new Set());
  const [sessionUsedQuestions, setSessionUsedQuestions] = useState<Set<string>>(new Set()); // Domande usate nella sessione corrente
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [recordSaved, setRecordSaved] = useState(false);
  const [hintsUnused, setHintsUnused] = useState(0); // Contatore hints non utilizzati (modalità Eracle)
  
  // Funzione per caricare le domande usate dal localStorage
  const loadUsedQuestions = useCallback((): Set<string> => {
    try {
      const stored = localStorage.getItem('chiLHaDetto_usedQuestions');
      if (stored) {
        const parsed = JSON.parse(stored) as string[];
        return new Set(parsed);
      }
    } catch (error) {
      console.warn('Errore nel caricamento delle domande usate:', error);
    }
    return new Set<string>();
  }, []);
  
  // Funzione per salvare le domande usate nel localStorage
  const saveUsedQuestions = useCallback((questions: Set<string>) => {
    try {
      localStorage.setItem('chiLHaDetto_usedQuestions', JSON.stringify([...questions]));
    } catch (error) {
      console.warn('Errore nel salvataggio delle domande usate:', error);
    }
  }, []);
  
  // Funzione per resettare le domande usate
  const resetUsedQuestions = useCallback(() => {
    const emptySet = new Set<string>();
    setUsedQuestions(emptySet);
    setSessionUsedQuestions(new Set()); // Reset anche delle domande della sessione
    saveUsedQuestions(emptySet);
  }, [saveUsedQuestions]);
  const [used5050, setUsed5050] = useState(false);
  const [disabledOptions, setDisabledOptions] = useState<number[]>([]);
  const [usedHint, setUsedHint] = useState(false);
  const [usedSuperHint, setUsedSuperHint] = useState(false);
  const [used2ndChance, setUsed2ndChance] = useState(false);
  const [is2ndChanceActive, setIs2ndChanceActive] = useState(false);
  const [hintRevealed, setHintRevealed] = useState(false);
  const [superHintRevealed, setSuperHintRevealed] = useState(false);
  const [showClimbingAnimation, setShowClimbingAnimation] = useState(false);
  const [currentLevel, setCurrentLevel] = useState(0);
  const [completedLevels, setCompletedLevels] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [imagesPreloaded, setImagesPreloaded] = useState(false);
  const [showGameOverAnimation, setShowGameOverAnimation] = useState(false);
  const [isTimeoutGameOver, setIsTimeoutGameOver] = useState(false);
  const [chosenX, setChosenX] = useState(0); // Centro del volto scelto: lì punta la coda del fumetto
  const [loadedImagesCache, setLoadedImagesCache] = useState<Set<string>>(new Set());
  const [isPreloading, setIsPreloading] = useState(false);
  
  // Funzione per ottenere il numero di domande in base al tema e modalità
  const getQuestionsPerGame = (theme: string | undefined, mode: string): number => {
    if (mode === 'millionaire' && theme === 'mista') {
      return 15; // Gran Sapiarca ha 15 domande
    }
    return 12; // Tutte le altre modalità hanno 12 domande
  };
  
  // Funzione per ottenere la mappa delle difficoltà in base al numero di domande
  const getDifficultyMap = (questionsCount: number) => {
    if (questionsCount === 15) {
      // Mappa per 15 domande (Gran Sapiarca)
      return [
        { min: 1, max: 1 },    // Q1: difficoltà 1
        { min: 1, max: 2 },    // Q2: difficoltà 1-2
        { min: 2, max: 2 },    // Q3: difficoltà 2
        { min: 2, max: 3 },    // Q4: difficoltà 2-3
        { min: 3, max: 3 },    // Q5: difficoltà 3
        { min: 3, max: 4 },    // Q6: difficoltà 3-4
        { min: 4, max: 4 },    // Q7: difficoltà 4
        { min: 4, max: 5 },    // Q8: difficoltà 4-5
        { min: 5, max: 5 },    // Q9: difficoltà 5
        { min: 5, max: 6 },    // Q10: difficoltà 5-6
        { min: 6, max: 6 },    // Q11: difficoltà 6
        { min: 6, max: 7 },    // Q12: difficoltà 6-7
        { min: 6, max: 7 },    // Q13: difficoltà 6-7
        { min: 7, max: 7 },    // Q14: difficoltà 7
        { min: 7, max: 7 }     // Q15: difficoltà 7 (massima)
      ];
    } else {
      // Mappa per 12 domande (tutte le altre modalità)
      return [
        { min: 1, max: 1 },    // Q1: difficoltà 1
        { min: 1, max: 2 },    // Q2: difficoltà 1-2
        { min: 2, max: 2 },    // Q3: difficoltà 2
        { min: 3, max: 3 },    // Q4: difficoltà 3
        { min: 3, max: 4 },    // Q5: difficoltà 3-4
        { min: 4, max: 4 },    // Q6: difficoltà 4
        { min: 4, max: 5 },    // Q7: difficoltà 4-5
        { min: 5, max: 5 },    // Q8: difficoltà 5
        { min: 5, max: 6 },    // Q9: difficoltà 5-6
        { min: 6, max: 6 },    // Q10: difficoltà 6
        { min: 6, max: 7 },    // Q11: difficoltà 6-7
        { min: 7, max: 7 }     // Q12: difficoltà 7
      ];
    }
  };

  useEffect(() => {
    // Reset delle domande usate per ogni nuova partita
    resetUsedQuestions();
    
    if (gameMode === 'millionaire') {
      // Modalità milionario: seleziona domande per difficoltà progressiva
      const selectedQuestions: number[] = [];
      const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
      const difficultyMap = getDifficultyMap(questionsPerGame);
      
      if (currentTheme === 'mista') {
        // Per il tema misto (Gran Sapiarca), usa selezione ponderata
        const weightedQuestions = selectWeightedQuestions(questionsPerGame, usedQuestions);
        const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
        
        // Trova gli indici delle domande selezionate
        for (const question of weightedQuestions) {
          const originalIndex = allItems.findIndex(item => item.id === question.id);
          if (originalIndex !== -1) {
            selectedQuestions.push(originalIndex);
          }
        }
      } else {
        // Per gli altri temi, usa la logica originale
        const currentItems = getQuotesByTheme(currentTheme);
        
        for (let i = 0; i < questionsPerGame; i++) {
          const difficultyRange = difficultyMap[i];
          const availableQuestions = currentItems.filter(item => 
            item.difficulty >= difficultyRange.min && 
            item.difficulty <= difficultyRange.max
          );
          
          if (availableQuestions.length > 0) {
            const randomQuestion = availableQuestions[Math.floor(Math.random() * availableQuestions.length)];
            const originalIndex = currentItems.findIndex(item => item.id === randomQuestion.id);
            selectedQuestions.push(originalIndex);
          } else {
            // Fallback: se non ci sono domande per questa difficoltà, prendi una casuale
            const availableFallback = currentItems;
            if (availableFallback.length > 0) {
              const randomIndex = Math.floor(Math.random() * availableFallback.length);
              const fallbackQuestion = availableFallback[randomIndex];
              const originalIndex = currentItems.findIndex(item => item.id === fallbackQuestion.id);
              selectedQuestions.push(originalIndex);
            } else {
              // Se non ci sono domande disponibili, prendi una casuale
              const randomIndex = Math.floor(Math.random() * currentItems.length);
              const fallbackQuestion = currentItems[randomIndex];
              const originalIndex = currentItems.findIndex(item => item.id === fallbackQuestion.id);
              selectedQuestions.push(originalIndex);
            }
          }
        }
      }
      
      setOrder(selectedQuestions);
    } else {
      // Modalità Battaglia di Achille: inizializza con array vuoto, le domande verranno selezionate dinamicamente
      setOrder([]);
    }
    
    // Reset completo dello stato del gioco quando cambia la modalità
    setI(0);
    setScore(0);
    setStreak(0);
    setFinalStreak(0);
    setQuestionScores([]);
    setIsPreloading(false);
    setUsed5050(false);
    setUsedHint(false);
    setUsedSuperHint(false);
    setUsed2ndChance(false);
    setIs2ndChanceActive(false);
    setHintRevealed(false);
    setSuperHintRevealed(false);
    setIs2ndChanceActive(false);
    setDisabledOptions([]);
    setGameOver(false);
    setRevealed(false);
    setSelected(null);
    setTimeLeft(gameMode === 'millionaire' ? 60 : 45);
    setShowClimbingAnimation(false);
    setCurrentLevel(0);
    setCompletedLevels(0);
    setIsTimeoutGameOver(false);
    setImagesPreloaded(false);
    setLoadedImagesCache(new Set()); // Reset del cache delle immagini
    
    // Inizializza il contatore hints per modalità Eracle (4 hints disponibili)
    if (gameMode === 'millionaire') {
      setHintsUnused(4);
    } else {
      setHintsUnused(0);
    }
    
    // Non resettare showGameOverAnimation qui, viene gestito in onAnswer
  }, [gameMode, resetUsedQuestions]);

  // Funzione per selezionare la prossima domanda nella modalità classic
  const selectNextQuestion = useCallback(() => {
    if (gameMode !== 'classic') return;
    
    // Per il tema misto, usa la distribuzione garantita anche nella modalità classic
    if (currentTheme === 'mista') {
      // Usa la selezione ponderata per garantire la distribuzione 50/35/15
      const weightedQuestions = selectWeightedQuestions(1, usedQuestions); // Seleziona solo 1 domanda
      const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
      
      if (weightedQuestions.length > 0) {
        const selectedQuestion = weightedQuestions[0];
        const originalIndex = allItems.findIndex(item => item.id === selectedQuestion.id);
        
        if (originalIndex !== -1) {
          // Aggiungi la domanda selezionata alle domande usate in questa sessione
          setSessionUsedQuestions(prev => new Set([...prev, selectedQuestion.id]));
          setOrder([originalIndex]);
          return;
        }
      }
    }
    
    // Per gli altri temi, usa la logica originale
    const currentItems = getQuotesByTheme(currentTheme);
    
    // Filtra le domande che non sono state usate né globalmente né in questa sessione
    const availableItems = currentItems.filter(item => 
      !usedQuestions.has(item.id) && !sessionUsedQuestions.has(item.id)
    );
    
    if (availableItems.length === 0) {
      // Se non ci sono più domande disponibili, resetta le domande usate
      // ma mantieni le domande della sessione per evitare duplicati nella stessa partita
      setUsedQuestions(new Set());
      saveUsedQuestions(new Set());
      return;
    }
    
    // Esclude la domanda corrente per evitare duplicati consecutivi
    const currentQuestionId = order.length > 0 ? currentItems[order[0]]?.id : null;
    const availableItemsNoCurrent = availableItems.filter(item => item.id !== currentQuestionId);
    
    // Se dopo aver escluso la domanda corrente non ci sono più domande disponibili,
    // usa tutte le domande disponibili (evitando solo quella corrente se possibile)
    const finalAvailableItems = availableItemsNoCurrent.length > 0 ? availableItemsNoCurrent : availableItems;
    
    // Calcola la difficoltà target basata sulla progressione
    // Per la modalità Achille, raggiungiamo difficoltà 7 dopo 25 domande
    const streakBonus = Math.min(2, Math.floor(streak / 8)); // Bonus difficoltà per streak alti (ridotto)
    const baseDifficulty = Math.min(7, Math.max(1, Math.floor(1 + (i * 6) / 25))); // Progressione: 1->7 in 25 domande
    const targetDifficulty = Math.min(7, baseDifficulty + streakBonus);
    
    // Trova domande con difficoltà vicina alla target
    // Per le prime domande (difficoltà 1-3), accettiamo solo difficoltà esatta
    // Per le domande più difficili (4-7), accettiamo ±1
    const tolerance = targetDifficulty <= 3 ? 0 : 1;
    const availableQuestions = finalAvailableItems.filter(item => 
      Math.abs(item.difficulty - targetDifficulty) <= tolerance
    );
    
    let selectedQuestion;
    if (availableQuestions.length > 0) {
      selectedQuestion = availableQuestions[Math.floor(Math.random() * availableQuestions.length)];
    } else {
      selectedQuestion = finalAvailableItems[Math.floor(Math.random() * finalAvailableItems.length)];
    }
    
    const originalIndex = currentItems.findIndex(item => item.id === selectedQuestion.id);
    
    // Aggiungi la domanda selezionata alle domande usate in questa sessione
    setSessionUsedQuestions(prev => new Set([...prev, selectedQuestion.id]));
    
    setOrder([originalIndex]);
  }, [gameMode, usedQuestions, sessionUsedQuestions, i, resetUsedQuestions, order, streak, currentTheme]);

  const current: Item | null = useMemo(() => {
    if (gameMode === 'classic') {
      // Per la modalità classic, seleziona dinamicamente la domanda
      if (order.length === 0) {
        selectNextQuestion();
        return null;
      }
      
      // Per il tema misto, usa l'array combinato anche nella modalità classic
      if (currentTheme === 'mista') {
        const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
        return allItems[order[0]];
      } else {
        // Per gli altri temi, usa getQuotesByTheme
        const currentItems = getQuotesByTheme(currentTheme);
        return currentItems[order[0]];
      }
    } else {
      // Per la modalità millionaire, usa l'ordine predefinito
      if (order.length === 0) return null;
      
      // Per il tema misto, usa l'array combinato
      if (currentTheme === 'mista') {
        const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
        return allItems[order[i]];
      } else {
        // Per gli altri temi, usa getQuotesByTheme
        const currentItems = getQuotesByTheme(currentTheme);
        return currentItems[order[i]];
      }
    }
  }, [order, i, gameMode, selectNextQuestion, currentTheme]);

  // Funzione per preload delle immagini dei personaggi
  const preloadCharacterImages = useCallback((choices: string[]) => {
    // Evita chiamate multiple contemporanee
    if (isPreloading) {
      return;
    }
    
    // Controlla se tutte le immagini sono già nel cache
    const imageUrls = choices.map(characterName => getPortrait(characterName));
    const allImagesCached = imageUrls.every(url => loadedImagesCache.has(url));
    
    if (allImagesCached) {
      // Se tutte le immagini sono già caricate, non mostrare il preload
      setImagesPreloaded(true);
      return;
    }
    
    // Altrimenti, mostra il preload e carica le immagini
    setIsPreloading(true);
    setImagesPreloaded(false);
    
    // Timeout di sicurezza più lungo per evitare caricamento infinito
    const safetyTimeout = setTimeout(() => {
      console.warn('Timeout del preload immagini, forzando il caricamento');
      setIsPreloading(false);
      setImagesPreloaded(true);
    }, 10000); // 10 secondi di timeout (aumentato da 6)
    
    const imagePromises = choices.map(characterName => {
      return new Promise<void>((resolve) => {
        const imageUrl = getPortrait(characterName);
        const img = new Image();
        
        // Timeout individuale più lungo per ogni immagine
        const imageTimeout = setTimeout(() => {
          console.warn(`Timeout immagine: ${imageUrl}`);
          resolve();
        }, 5000); // 5 secondi per immagine (aumentato da 3)
        
        img.onload = () => {
          clearTimeout(imageTimeout);
          // Aggiungi l'immagine al cache
          setLoadedImagesCache(prev => new Set([...prev, imageUrl]));
          resolve();
        };
        img.onerror = () => {
          clearTimeout(imageTimeout);
          console.warn(`Errore nel caricamento dell'immagine: ${imageUrl}`);
          resolve(); // Anche in caso di errore, continua
        };
        img.src = imageUrl;
      });
    });
    
    Promise.all(imagePromises).then(() => {
      clearTimeout(safetyTimeout);
      setIsPreloading(false);
      setImagesPreloaded(true);
    }).catch((error) => {
      console.error('Errore nel preload delle immagini:', error);
      clearTimeout(safetyTimeout);
      setIsPreloading(false);
      setImagesPreloaded(true);
    });
  }, [isPreloading, loadedImagesCache]); // Aggiunte le dipendenze necessarie

  const [choiceOrder, setChoiceOrder] = useState<number[]>([]);
  useEffect(() => {
    if (!current) return;
    setChoiceOrder(shuffle([0, 1, 2, 3]));
    setTimeLeft(gameMode === 'millionaire' ? 60 : 45);
    setRevealed(false);
    setSelected(null);
    setDisabledOptions([]);
    setHintRevealed(false);
    setSuperHintRevealed(false);
    
    // Preload delle immagini dei personaggi per questa domanda
    preloadCharacterImages(current.choices);
  }, [current]); // Rimossa la dipendenza preloadCharacterImages per evitare loop infiniti

  const mappedChoices = useMemo(() => {
    if (!current) return [] as { label: string; isCorrect: boolean }[];
    return choiceOrder.map((orig) => ({
      label: current.choices[orig],
      isCorrect: orig === current.correctIndex,
    }));
  }, [choiceOrder, current]);

  useEffect(() => {
    if (!current || revealed || gameOver) return;
    const id = setInterval(() => setTimeLeft((t) => (t > 0 ? t - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [current, revealed, gameOver]);

  useEffect(() => {
    if (timeLeft === 0 && !revealed) {
      
      // Salva la streak finale prima di resettarla (solo se è maggiore di 0)
      if (streak > 0) {
        setFinalStreak(streak);
      }
      setStreak(0);
      
      // Entrambe le modalità: game over se il timer scade
      setIsTimeoutGameOver(true); // Marca come game over per timeout
      
      if (gameMode === 'millionaire') {
        // Modalità Le 12 Fatiche: mostra animazione game over e poi va in game over definitivo
        setShowGameOverAnimation(true);
        setTimeout(() => {
          setShowGameOverAnimation(false);
          setRevealed(true);
          setGameOver(true); // Game over definitivo per Le 12 Fatiche
        }, 2000);
      } else {
        // Modalità Battaglia di Achille: mostra animazione game over
        setShowGameOverAnimation(true);
        
        // Marca la domanda corrente come usata anche in caso di timeout
        if (current) {
          const newUsedQuestions = new Set([...usedQuestions, current.id]);
          setUsedQuestions(newUsedQuestions);
          setSessionUsedQuestions(prev => new Set([...prev, current.id]));
          saveUsedQuestions(newUsedQuestions);
        }
        
        setTimeout(() => {
          setShowGameOverAnimation(false);
          setRevealed(true);
          setGameOver(true); // Imposta game over per mostrare la leaderboard
          // Mostra la leaderboard dopo un breve delay
          setTimeout(() => {
            setShowLeaderboard(true);
          }, 1000);
        }, 2000);
      }
    }
  }, [timeLeft, revealed, gameMode, streak]);

  // Fallback di sicurezza per evitare caricamento infinito
  useEffect(() => {
    if (current && !imagesPreloaded && !isPreloading) {
      const fallbackTimeout = setTimeout(() => {
        console.warn('Fallback: forzando imagesPreloaded a true dopo 15 secondi');
        setImagesPreloaded(true);
      }, 15000); // 15 secondi di fallback totale
      
      return () => clearTimeout(fallbackTimeout);
    }
  }, [current, imagesPreloaded, isPreloading]);

  if (!current || !imagesPreloaded) {
    return <Loading>Preparo la prossima sfida</Loading>;
  }

  const answered = revealed || selected !== null;
  const correctness = mappedChoices.findIndex((c) => c.isCorrect);
  const spiciness =
    current.spiciness === 0 ? "" : current.spiciness === 1 ? "🌶️" : "🌶️🌶️";

  // Funzione helper per calcolare il bonus tempo nella modalità Battaglia di Achille
  function getTimeBonus(timeLeft: number): { multiplier: number; label: string; color: string } {
    if (timeLeft >= 40) {
      return { multiplier: 1.0, label: '100%', color: 'text-green-400' };
    } else if (timeLeft >= 30) {
      return { multiplier: 0.8, label: '80%', color: 'text-yellow-400' };
    } else if (timeLeft >= 20) {
      return { multiplier: 0.7, label: '70%', color: 'text-orange-400' };
    } else {
      return { multiplier: 0.6, label: '60%', color: 'text-red-400' };
    }
  }

  // Funzione helper per calcolare il time ladder (modalità Eracle)
  function getTimeLadder(timeLeft: number): number {
    if (timeLeft < 5) {
      return 5; // Minimo per evitare moltiplicazione per zero
    }
    return Math.floor(timeLeft / 5) * 5; // Arrotondato per difetto al multiplo di 5 più vicino
  }

  // Funzione per calcolare il punteggio di una singola domanda (modalità Eracle)
  function calculateEracleQuestionScore(fatiche: number, timeLeft: number): number {
    const levelMultiplier = 0.75 + (0.25 * fatiche);
    const timeLadder = getTimeLadder(timeLeft);
    const timeMultiplier = 0.01 * timeLadder + 0.45;
    
    return Math.round(100 * levelMultiplier * timeMultiplier);
  }

  // Funzione per calcolare il punteggio di una singola domanda (modalità Achille)
  function calculateQuestionScore(difficulty: number, timeLeft: number): number {
    const difficultyMultiplier = 0.9 + (0.1 * difficulty);
    const timeBonus = getTimeBonus(timeLeft);
    return Math.round(50 * difficultyMultiplier * timeBonus.multiplier);
  }

  // Funzione per calcolare il punteggio finale con moltiplicatore streak (modalità Achille)
  function calculateFinalScore(questionScores: number[], streak: number): number {
    const sumQuestions = questionScores.reduce((sum, score) => sum + score, 0);
    
    let streakMultiplier;
    if (streak <= 5) {
      // Streak 1-5: formula originale
      streakMultiplier = 0.75 + (0.25 * streak);
    } else {
      // Streak 6+: moltiplicatore base + incremento di 0.1 per ogni streak oltre la 5
      const baseMultiplier = 0.75 + (0.25 * 5); // = 2.0 per streak 5
      const additionalStreak = streak - 5;
      streakMultiplier = baseMultiplier + (0.2 * additionalStreak);
    }
    
    return Math.round(sumQuestions * streakMultiplier);
  }

  // Funzione per calcolare il punteggio finale con moltiplicatore hints (modalità Eracle)
  function calculateEracleFinalScore(questionScores: number[], hintsUnused: number): number {
    const sumQuestions = questionScores.reduce((sum, score) => sum + score, 0);
    const hintsMultiplier = 1 + (0.5 * hintsUnused);
    
    return Math.round(sumQuestions * hintsMultiplier);
  }

  function onAnswer(k: number) {
    if (revealed || gameOver) return;
    setSelected(k);
    const correct = mappedChoices[k]?.isCorrect;
    if (correct) {
      const newStreak = streak + 1;
      
      // Sistema di punteggio diverso per ogni modalità
      if (gameMode === 'millionaire') {
        // Modalità Verso l'Olimpo: nuovo sistema rivoluzionario
        const questionScore = calculateEracleQuestionScore(newStreak, timeLeft);
        
        // Aggiungi il punteggio della domanda all'array
        setQuestionScores(prev => [...prev, questionScore]);
        
        // Calcola il punteggio finale con il moltiplicatore hints (solo se vittoria)
        const newQuestionScores = [...questionScores, questionScore];
        const maxLevel = getQuestionsPerGame(currentTheme, gameMode);
        if (newStreak === maxLevel) {
          // Vittoria: applica moltiplicatore hints
          const finalScore = calculateEracleFinalScore(newQuestionScores, hintsUnused);
          setScore(finalScore);
        } else {
          // Durante il gioco: somma semplice
          const currentScore = newQuestionScores.reduce((sum, score) => sum + score, 0);
          setScore(currentScore);
        }
      } else {
        // Modalità Battaglia di Achille: sistema esistente
        const questionScore = calculateQuestionScore(current?.difficulty || 1, timeLeft);
        
        // Aggiungi il punteggio della domanda all'array
        setQuestionScores(prev => [...prev, questionScore]);
        
        // Calcola il punteggio finale con il moltiplicatore streak
        const newQuestionScores = [...questionScores, questionScore];
        const finalScore = calculateFinalScore(newQuestionScores, newStreak);
        setScore(finalScore);
      }
      
      setStreak(newStreak);
      
              // Modalità Verso l'Olimpo: mostra animazione di scalata
        if (gameMode === 'millionaire') {
          const newLevel = i + 1;
          setCurrentLevel(newLevel);
          setCompletedLevels(newLevel); // Aggiorna i livelli completati
          setShowClimbingAnimation(true);
          setRevealed(true); // Importante: imposta revealed per mostrare l'animazione
          
          // Se 2nd Chance era attivo, ora è usato (anche se la risposta era giusta)
          if (is2ndChanceActive) {
            setUsed2ndChance(true);
            setIs2ndChanceActive(false);
          }
          
          // Durata diversa per vittoria finale vs livelli normali
          const maxLevel = getQuestionsPerGame(currentTheme, gameMode);
          const animationDuration = newLevel === maxLevel ? 3000 : 1500;
          setTimeout(() => {
            setShowClimbingAnimation(false);
            // Se è vittoria finale, mostra la leaderboard
            if (newLevel === maxLevel) {
              setTimeout(() => {
                setShowLeaderboard(true);
              }, 1000);
            }
          }, animationDuration);
        } else {
        // Modalità Battaglia di Achille: mostra animazione di vittoria
        setShowClimbingAnimation(true);
        setRevealed(true); // Importante: imposta revealed per mostrare l'animazione
        
        // Animazione più breve per la battaglia (1000ms)
        setTimeout(() => {
          setShowClimbingAnimation(false);
        }, 1000);
      }
    } else {
      // Salva la streak finale prima di resettarla
      setFinalStreak(streak);
      setStreak(0);
      
      if (gameMode === 'millionaire') {
        // Modalità Verso l'Olimpo: gestisce 2nd Chance
        if (is2ndChanceActive && !used2ndChance) {
          // Seconda chance attiva e prima risposta errata: marca come usata e permette nuovo tentativo
          setUsed2ndChance(true);
          setIs2ndChanceActive(false);
          setSelected(null); // Reset della selezione per permettere nuovo tentativo
          
          // Aggiungi l'opzione errata alle disabilitate per renderla evidente
          setDisabledOptions([k]);
          return; // Non mostra ancora la risposta, permette nuovo tentativo
        } else {
          // Nessun 2nd chance o già usato: game over definitivo
          setShowGameOverAnimation(true);
          
          // Marca la domanda corrente come usata anche in caso di errore
          if (current) {
            const newUsedQuestions = new Set([...usedQuestions, current.id]);
            setUsedQuestions(newUsedQuestions);
            setSessionUsedQuestions(prev => new Set([...prev, current.id]));
            saveUsedQuestions(newUsedQuestions);
          }
          
          // Dopo 2 secondi di animazione game over, mostra la risposta corretta
          setTimeout(() => {
            setShowGameOverAnimation(false);
            setRevealed(true);
            // Mostra la leaderboard dopo un breve delay
            setTimeout(() => {
              setShowLeaderboard(true);
            }, 1000);
          }, 2000);
          return;
        }
      } else {
        // Modalità Battaglia di Achille: game over immediato
        setShowGameOverAnimation(true); // Mostra animazione game over
        
        // Marca la domanda corrente come usata anche in caso di timeout
        if (current) {
          const newUsedQuestions = new Set([...usedQuestions, current.id]);
          setUsedQuestions(newUsedQuestions);
          setSessionUsedQuestions(prev => new Set([...prev, current.id]));
          saveUsedQuestions(newUsedQuestions);
        }
        
        // Dopo 2 secondi di animazione, mostra la spiegazione
        setTimeout(() => {
          setShowGameOverAnimation(false);
          setRevealed(true); // Imposta revealed solo dopo l'animazione
          setGameOver(true); // Imposta game over solo dopo l'animazione
          // Mostra la leaderboard dopo un breve delay
          setTimeout(() => {
            setShowLeaderboard(true);
          }, 1000);
        }, 2000);
      }
    }
  }

    function next() {
    // Modalità Verso l'Olimpo: se si è sbagliato, non permettere di continuare
    if (gameMode === 'millionaire' && selected !== null && !mappedChoices[selected]?.isCorrect) {
      return;
    }
    
    if (gameMode === 'millionaire') {
      // Modalità Verso l'Olimpo: domande fisse in base al tema
      const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
      if (i < questionsPerGame - 1) {
        setI((v) => v + 1);
        
        // Reset dello stato per la nuova domanda (mantiene punteggio e streak)
        setRevealed(false);
        setSelected(null);
        setDisabledOptions([]);
        setTimeLeft(60); // Reset timer per la nuova domanda
        // Non resettare imagesPreloaded qui - viene gestito dal preloadCharacterImages
        
        // Reset degli hints per la nuova domanda (mantiene il contatore hintsUnused)
        // NON resettare gli aiuti in modalità Eracle - devono essere tracciati per tutta la partita
        // In modalità Eracle (millionaire) gli aiuti non si resettano tra le domande
        setIs2ndChanceActive(false);
        setHintRevealed(false);
        setSuperHintRevealed(false);
      } else {
        // Fine partita Verso l'Olimpo - ricarica le domande
        
        // Modalità milionario: seleziona domande per difficoltà progressiva
        const selectedQuestions: number[] = [];
        const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
        const difficultyMap = getDifficultyMap(questionsPerGame);
        
        if (currentTheme === 'mista') {
          // Per il tema misto (Gran Sapiarca), usa selezione ponderata
          const weightedQuestions = selectWeightedQuestions(questionsPerGame, usedQuestions);
          const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];
          
          // Trova gli indici delle domande selezionate
          for (const question of weightedQuestions) {
            const originalIndex = allItems.findIndex(item => item.id === question.id);
            if (originalIndex !== -1) {
              selectedQuestions.push(originalIndex);
            }
          }
        } else {
          // Per gli altri temi, usa la logica originale
          const currentItems = getQuotesByTheme(currentTheme);
          
          for (let i = 0; i < questionsPerGame; i++) {
            const difficultyRange = difficultyMap[i];
            const availableQuestions = currentItems.filter(item => 
              item.difficulty >= difficultyRange.min && item.difficulty <= difficultyRange.max
            );
            
            if (availableQuestions.length > 0) {
              const randomQuestion = availableQuestions[Math.floor(Math.random() * availableQuestions.length)];
              const originalIndex = currentItems.findIndex(item => item.id === randomQuestion.id);
              selectedQuestions.push(originalIndex);
            } else {
              // Fallback: se non ci sono domande per questa difficoltà, prendi una casuale
              const randomIndex = Math.floor(Math.random() * currentItems.length);
              const fallbackQuestion = currentItems[randomIndex];
              const originalIndex = currentItems.findIndex(item => item.id === fallbackQuestion.id);
              selectedQuestions.push(originalIndex);
            }
          }
        }
        
        setOrder(selectedQuestions);
        setI(0);
        setScore(0);
        setStreak(0);
        setQuestionScores([]);
        setIsPreloading(false);
        setUsed5050(false);
        setUsedHint(false);
        setUsedSuperHint(false);
        setUsed2ndChance(false);
        setHintRevealed(false);
        setSuperHintRevealed(false);
        setDisabledOptions([]);
        setGameOver(false);
        
        // NON resettare il contatore hints - deve rimanere per tutta la partita
      }
    } else {
      // Modalità Battaglia di Achille: partita infinita, continua con la prossima domanda
      setI((v) => v + 1);
      
      // Marca la domanda corrente come usata
      if (current) {
        const newUsedQuestions = new Set([...usedQuestions, current.id]);
        setUsedQuestions(newUsedQuestions);
        setSessionUsedQuestions(prev => new Set([...prev, current.id]));
        saveUsedQuestions(newUsedQuestions);
      }
      
      // Reset dello stato per la nuova domanda (mantiene punteggio e streak)
      setRevealed(false);
      setSelected(null);
      setDisabledOptions([]);
      setTimeLeft(45); // Reset timer per la nuova domanda
      // Non resettare imagesPreloaded qui - viene gestito dal preloadCharacterImages
      
      // Reset degli hints per la nuova domanda (modalità Achille non ha hints)
      // In modalità Achille non ci sono hints, quindi non serve resettare
      setIs2ndChanceActive(false);
      setHintRevealed(false);
      setSuperHintRevealed(false);
      
      // Seleziona la prossima domanda
      selectNextQuestion();
    }
  }

  function use5050() {
    if (used5050 || revealed) return;
    setUsed5050(true);
    const wrongs = mappedChoices
      .map((c, idx) => ({ ...c, idx }))
      .filter((c) => !c.isCorrect)
      .map((c) => c.idx);
    const keepWrong = wrongs[Math.floor(Math.random() * wrongs.length)];
    const toDisable = [0, 1, 2, 3].filter(
      (idx) => idx !== keepWrong && !mappedChoices[idx].isCorrect
    );
    setDisabledOptions(toDisable);
    
    // Decrementa il contatore hints non utilizzati (modalità Eracle)
    if (gameMode === 'millionaire') {
      setHintsUnused(prev => Math.max(0, prev - 1));
    }
  }

  function use2ndChance() {
    if (used2ndChance || revealed || gameOver) return;
    setIs2ndChanceActive(true);
    
    // Decrementa il contatore hints non utilizzati (modalità Eracle)
    if (gameMode === 'millionaire') {
      setHintsUnused(prev => Math.max(0, prev - 1));
    }
  }

  function useHint() {
    if (revealed || hintRevealed || usedHint) return;
    setHintRevealed(true);
    setUsedHint(true);
    
    // Decrementa il contatore hints non utilizzati (modalità Eracle)
    if (gameMode === 'millionaire') {
      setHintsUnused(prev => Math.max(0, prev - 1));
    }
  }

  function useSuperHint() {
    if (revealed || superHintRevealed || usedSuperHint) return;
    setSuperHintRevealed(true);
    setUsedSuperHint(true);
    
    // Decrementa il contatore hints non utilizzati (modalità Eracle)
    if (gameMode === 'millionaire') {
      setHintsUnused(prev => Math.max(0, prev - 1));
    }
  }

  function getPortrait(name: string) {
    // Se esiste immagine personalizzata, usala
    if (personaggiImageMap[name]) {
      return personaggiImageMap[name];
    }
    
    // Altrimenti le iniziali, disegnate qui nello stile del gioco (colori: raised-hover e soft)
    const initials = name.split(/[\s("']+/).map((word) => word.charAt(0)).filter((c) => c !== c.toLowerCase()).slice(0, 2).join('') || name.charAt(0);
    return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" style="background:#243365"><text x="50%" y="50%" text-anchor="middle" dominant-baseline="central" style="font:30vmin Iowan Old Style,Palatino Linotype,Palatino,Georgia,serif" fill="#c8c2b6">${initials}</text></svg>`)}`;
  }

  // Nuova partita dalla schermata finale
  function restart() {
    // Reset completo dello stato
    setI(0);
    setScore(0);
    setStreak(0);
    setQuestionScores([]);
    setIsPreloading(false);
    setUsed5050(false);
    setUsedHint(false);
    setUsedSuperHint(false);
                                setUsed2ndChance(false);
    setIs2ndChanceActive(false);
    setHintRevealed(false);
    setSuperHintRevealed(false);
    setDisabledOptions([]);
    setRevealed(false);
    setSelected(null);
    setTimeLeft(gameMode === 'millionaire' ? 60 : 45);
    setShowClimbingAnimation(false);
    setCurrentLevel(0);
    setCompletedLevels(0);
    setShowGameOverAnimation(false);
    setGameOver(false);
    setIsTimeoutGameOver(false);

    // Reset del contatore hints per modalità Eracle (solo per nuova partita)
    if (gameMode === 'millionaire') {
      setHintsUnused(4);
    } else {
      setHintsUnused(0);
    }

    // Rimescola le domande per la nuova partita

    // Ottieni le domande corrette in base al tema
    const currentItems = getQuotesByTheme(currentTheme);

    if (gameMode === 'millionaire') {
      // Modalità Verso l'Olimpo: seleziona nuove domande per difficoltà progressiva
      const selectedQuestions: number[] = [];
      const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
      const difficultyMap = getDifficultyMap(questionsPerGame);

      if (currentTheme === 'mista') {
        // Per il tema misto (Gran Sapiarca), usa selezione ponderata
        const weightedQuestions = selectWeightedQuestions(questionsPerGame, usedQuestions);
        const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];

        // Trova gli indici delle domande selezionate
        for (const question of weightedQuestions) {
          const originalIndex = allItems.findIndex(item => item.id === question.id);
          if (originalIndex !== -1) {
            selectedQuestions.push(originalIndex);
          }
        }
      } else {
        // Per gli altri temi, usa la logica originale
        for (let i = 0; i < questionsPerGame; i++) {
          const difficultyRange = difficultyMap[i];
          const availableQuestions = currentItems.filter(item =>
            item.difficulty >= difficultyRange.min && item.difficulty <= difficultyRange.max
          );

          if (availableQuestions.length > 0) {
            const randomQuestion = availableQuestions[Math.floor(Math.random() * availableQuestions.length)];
            const originalIndex = currentItems.findIndex(item => item.id === randomQuestion.id);
            selectedQuestions.push(originalIndex);
          } else {
            // Fallback: se non ci sono domande per questa difficoltà, prendi una casuale
            const randomIndex = Math.floor(Math.random() * currentItems.length);
            const fallbackQuestion = currentItems[randomIndex];
            const originalIndex = currentItems.findIndex(item => item.id === fallbackQuestion.id);
            selectedQuestions.push(originalIndex);
          }
        }
      }

      setOrder(selectedQuestions);
    } else {
      // Modalità classica: estrai casualmente nuove domande
      if (currentTheme === 'mista') {
        // Per il tema misto, usa la selezione ponderata anche per la modalità classic
        const weightedQuestions = selectWeightedQuestions(1, usedQuestions);
        const allItems = [...CLASSIC_QUOTES, ...ENTERTAINMENT_QUOTES, ...TRASH_QUOTES];

        if (weightedQuestions.length > 0) {
          const selectedQuestion = weightedQuestions[0];
          const originalIndex = allItems.findIndex(item => item.id === selectedQuestion.id);
          if (originalIndex !== -1) {
            setOrder([originalIndex]);
          } else {
            setOrder([]);
          }
        } else {
          setOrder([]);
        }
      } else {
        // Per gli altri temi, usa la logica originale
        const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
        const shuffledIndices = shuffle(currentItems.map((_, k) => k));
        setOrder(shuffledIndices.slice(0, questionsPerGame));
      }
    }
  }

  const { level, modes } = THEME_TEXT[currentTheme];
  const mode = toMode(gameMode);
  const isLevels = gameMode === 'millionaire';
  const questionsPerGame = getQuestionsPerGame(currentTheme, gameMode);
  const isCorrect = selected !== null && !!mappedChoices[selected]?.isCorrect;

  // Fasi della domanda: scelta, esito (i volti restano al loro posto), risposta con la spiegazione
  const phase = showGameOverAnimation ? 'lost' : showClimbingAnimation ? 'won' : revealed ? 'answer' : 'asking';
  const isFinished = !isCorrect || (isLevels && i === questionsPerGame - 1); // vale nella fase 'answer'

  const outcome = (() => {
    if (phase === 'lost') {
      return { title: `${isTimeoutGameOver ? 'Tempo scaduto' : 'Hai sbagliato'} ${isLevels ? level.at : 'alla domanda'} ${i + 1}`, text: 'Arriva la risposta corretta' };
    }
    if (!isLevels) return { title: `Streak ${streak}`, text: `Continua la battaglia, ${formatPoints(score)} punti` };
    if (currentLevel === questionsPerGame) return { title: 'Vittoria finale', text: `Hai completato ${level.all}` };
    return { title: `${level.one} ${currentLevel} ${level.passed}`, text: level.climb };
  })();

  const aids = [
    { label: '50/50', onUse: use5050, used: used5050 },
    { label: 'Hint', onUse: useHint, used: usedHint },
    { label: 'Super Hint', onUse: useSuperHint, used: usedSuperHint },
    { label: is2ndChanceActive ? 'Attiva' : '2nd Chance', onUse: use2ndChance, used: used2ndChance, active: is2ndChanceActive },
  ];
  const hints = [
    { label: 'Hint', text: current.hint_short, shown: hintRevealed },
    { label: 'Super Hint', text: current.hint_more, shown: superHintRevealed },
  ].filter((hint) => hint.shown);

  // La coda del fumetto non indica nessuno finché non si scopre l'autore
  const tail = phase === 'answer' ? 'calc(var(--portrait) / 2)' : phase === 'won' ? `${chosenX}px` : '50%';
  const faceState = (idx: number) => {
    if (phase === 'won') return idx === selected ? 'right' : 'out';
    if (phase === 'lost') return idx === selected ? 'wrong' : 'out';
    if (disabledOptions.includes(idx)) return used2ndChance ? 'wrong' : 'out';
    return undefined;
  };

  return (
    <>
      <main className="game">
        <header className="flex h-12 shrink-0 items-center gap-3">
          <BackButton onClick={onBackToMenu} />
          <div>
            <h1 className="text-xs leading-4 text-soft">{modes[mode].name}</h1>
            <p className="text-base font-semibold leading-6 tabular-nums">
              {isLevels ? `${level.one} ${i + 1} di ${questionsPerGame}` : `Streak ${streak}`}
            </p>
          </div>
          <p className="ml-auto tabular-nums text-soft">{formatPoints(score)} punti</p>
          <div className="relative grid h-11 w-11 place-items-center text-[15px] font-semibold tabular-nums" role="timer" aria-label={`${timeLeft} secondi`}>
            <svg viewBox="0 0 44 44" fill="none" strokeWidth="3" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle cx="22" cy="22" r="19" className="stroke-raised" />
              <circle cx="22" cy="22" r="19" pathLength="100" strokeDasharray="100" strokeDashoffset={100 - (timeLeft / (isLevels ? 60 : 45)) * 100} className="stroke-gold transition-[stroke-dashoffset] duration-1000 ease-linear" />
            </svg>
            {timeLeft}
          </div>
        </header>

        {isLevels && (
          <div className="mt-1 flex h-1 shrink-0 gap-1" role="img" aria-label={`${completedLevels} di ${questionsPerGame} ${level.passedMany}`}>
            {Array.from({ length: questionsPerGame }, (_, index) => (
              <span key={index} className={`flex-1 rounded-sm transition-colors duration-300 ${index < completedLevels ? 'bg-gold' : 'bg-muted/30'}`} />
            ))}
          </div>
        )}

        <blockquote className="speech mt-3 md:mt-4" data-length={current.quote.length > 160 ? 'long' : current.quote.length > 90 ? 'medium' : undefined}>
          “{current.quote}”
          <span className="speech-tail" style={{ transform: `translateX(${tail})` }} aria-hidden="true" />
        </blockquote>

        {phase !== 'answer' ? (
          <>
            {/* Aiuti e, al loro posto, l'esito: stessa altezza, così i volti non si spostano */}
            <div className="mt-7 flex h-10 shrink-0 items-center gap-2 md:h-11" aria-live="polite">
              {phase !== 'asking' ? (
                <p className="rise leading-5 md:text-base">
                  <span className={`mr-2 text-base font-semibold md:text-lg ${phase === 'won' ? 'text-gold' : 'text-brick'}`}>{outcome.title}</span>
                  <span className="inline-block text-soft">{outcome.text}</span>
                </p>
              ) : isLevels ? (
                aids.map(({ label, onUse, used, active }) => (
                  <button key={label} onClick={onUse} disabled={used} className="aid" data-active={active || undefined}>
                    {label}
                  </button>
                ))
              ) : (
                <p className="text-base text-soft">Chi l'ha detto?</p>
              )}
            </div>

            {hints.length > 0 && (
              <dl className="hints">
                {hints.map(({ label, text }) => (
                  <div key={label} className="rise">
                    <dt className="mr-1.5 inline font-semibold text-gold">{label}</dt>
                    <dd className="inline">{text}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="faces-box mt-2 md:mt-4">
              <div className="faces">
                {mappedChoices.map((c, idx) => (
                  <button key={idx} disabled={phase !== 'asking' || disabledOptions.includes(idx)} onClick={({ currentTarget: face }) => { setChosenX(face.offsetLeft + face.offsetWidth / 2); onAnswer(idx); }} className="face" data-state={faceState(idx)}>
                    <img src={getPortrait(c.label)} alt={c.label} />
                    <span className="face-name" aria-hidden="true">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <section className="answer rise mt-7">
            <img className="answer-face" src={getPortrait(current.choices[current.correctIndex])} alt="" />
            <div className="self-center lg:self-start md:mt-4 lg:mt-0">
              <p className={`flex items-center gap-1.5 font-semibold md:text-base ${isCorrect ? 'text-gold' : 'text-brick'}`}>
                {isCorrect && <Icon name="check" />}
                {isTimeoutGameOver ? "Tempo scaduto, l'ha detto" : isCorrect ? "Esatto, l'ha detto" : "Sbagliato, l'ha detto"}
              </p>
              <h2 className="text-balance font-read text-2xl leading-7 md:text-[34px] md:leading-10">{current.author}</h2>
            </div>

            {/* Spiegazione: testo lungo, scorre nel suo riquadro; le azioni restano sempre visibili sotto */}
            <div data-long-content className="answer-text">
              <h3 className="font-semibold text-gold">Contesto</h3>
              <p>{current.context}</p>
              <h3 className="mt-3 font-semibold text-gold">Perché trae in inganno</h3>
              <p>{current.ambiguity_note}</p>
              <a href={current.source_link} target="_blank" rel="noreferrer" className="link min-h-11 gap-1.5 py-2 text-sm underline underline-offset-4">
                <span>Fonte: {current.source_title}</span>
                <Icon name="source" size={16} />
              </a>
            </div>

            <div className="answer-actions">
              {/* Livello e punti restano nella testata; la streak lì è già tornata a zero */}
              {isFinished && !isLevels && (
                <p className="mb-2 tabular-nums text-soft md:text-base">
                  Hai chiuso con una streak di <span className="font-semibold text-cream">{finalStreak}</span>
                </p>
              )}
              <div className="flex gap-2 md:gap-3">
                {isFinished ? (
                  <>
                    <button onClick={onBackToMenu} className="btn-quiet">Torna al menu</button>
                    <button onClick={restart} className="btn">Nuova partita</button>
                  </>
                ) : (
                  <button onClick={next} className="btn">Prossima domanda</button>
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      {showLeaderboard && (
        <Leaderboard
          onClose={() => setShowLeaderboard(false)}
          gameMode={gameMode === 'classic' ? 'achille' : gameMode}
          currentTheme={currentTheme}
          currentStreak={gameMode === 'millionaire' ? currentLevel : finalStreak}
          currentScore={score}
          onSaveRecord={() => {
            setRecordSaved(true);
          }}
          disableModeSwitch={true} // Disabilita i bottoni di switch nella schermata game over
        />
      )}
    </>
  );
}
