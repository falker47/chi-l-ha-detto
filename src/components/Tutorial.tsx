import { useState } from 'react';
import { heroArt } from '../lib/art';
import { MODES, THEME_TEXT } from '../lib/modes';
import type { Mode, Theme } from '../../shared/leaderboard';
import { BackButton, ModeFacts } from './ui';

// Partita di prova: i pezzi veri del gioco, accesi uno alla volta. La domanda è la q62 del tema Classica.
const SAMPLE = {
  quote: 'Alea iacta est ("Il dado è tratto").',
  faces: [
    { name: 'Gaio Giulio Cesare', image: 'gaio-giulio-cesare' }, // la risposta giusta
    { name: 'Ottaviano Augusto', image: 'ottaviano-augusto' },
    { name: 'Marco Tullio Cicerone', image: 'cicerone' },
    { name: 'Alessandro Magno', image: 'alessandro-magno' },
  ],
  halved: [1, 3], // i volti che toglie il 50/50
};
const AIDS = [
  { label: '50/50', done: 'Due risposte sbagliate in meno' },
  { label: 'Hint', done: 'Un indizio breve', hint: 'Romagna, gennaio del 49 a.C.' },
  { label: 'Super Hint', done: 'Un indizio più ricco', hint: "Stava per passare un fiume con l'esercito. Secondo Plutarco lo disse in greco." },
  { label: '2nd Chance', done: "Se sbagli, hai un'altra possibilità" },
];
const FACES_STEP = 1;
const AIDS_STEP = 3;
const LAST_STEP = 4;

export default function Tutorial({ theme, onBackToMenu, onPlay }: { theme: Theme; onBackToMenu: () => void; onPlay: (mode: Mode) => void }) {
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<number | null>(null); // volto toccato
  const [aid, setAid] = useState<number | null>(null); // aiuto toccato
  const [tail, setTail] = useState('50%'); // la coda del fumetto indica chi l'ha detto

  const goTo = (next: number) => { setStep(next); setPicked(null); setAid(null); setTail('50%'); };
  const { modes, level, levels } = THEME_TEXT[theme];
  const { eracle, achille } = modes;
  const hint = aid === null ? undefined : AIDS[aid].hint;

  const steps = [
    { title: 'Leggi la frase', text: "Ogni domanda è una citazione celebre. Attento: non sempre l'ha detta chi pensi." },
    {
      title: "Scegli chi l'ha detta",
      text: 'Quattro volti, uno solo è giusto. Se sbagli, la partita finisce.',
      todo: picked === null ? 'Prova: tocca un volto' : picked === 0 ? 'Esatto. Dopo ogni risposta, contesto e fonte' : 'No, riprova. Qui non si perde',
    },
    { title: 'Batti il tempo', text: `60 secondi con ${eracle.name}, 45 con ${achille.name}. Prima rispondi, più punti fai.` },
    {
      title: 'Fatti aiutare',
      text: `Quattro aiuti, ciascuno una volta sola. Se completi ${level.all}, ognuno che risparmi vale +50%.`,
      todo: aid === null ? 'Prova: tocca un aiuto' : AIDS[aid].done,
    },
    { title: 'Scegli il tuo eroe', text: `${eracle.name} ha un traguardo, ${achille.name} va avanti finché reggi. I primi cinque vanno in classifica.` },
  ];
  const { title, text, todo } = steps[step];
  const dim = (...lit: number[]) => !lit.includes(step) || undefined;

  const faceState = (index: number) => {
    if (step === AIDS_STEP) return aid === 0 && SAMPLE.halved.includes(index) ? 'out' : undefined;
    if (picked === null) return undefined;
    if (index === picked) return picked === 0 ? 'right' : 'wrong';
    return picked === 0 ? 'out' : undefined;
  };

  return (
    <main className="tutorial">
      <section className="coach">
        <BackButton onClick={onBackToMenu} />
        <div className="coach-text" aria-live="polite">
          <p className="coach-number" aria-hidden="true">{step + 1}</p>
          <h1>{title}</h1>
          <p className="coach-lead">{text}</p>
          <p className="coach-todo">{todo}</p>
        </div>
        <div className="coach-dots" role="img" aria-label={`Passo ${step + 1} di ${steps.length}`}>
          {steps.map((item, index) => <span key={item.title} data-on={index <= step || undefined} />)}
        </div>
        <div className="flex gap-2.5">
          {step > 0 && <button onClick={() => goTo(step - 1)} className="btn-quiet px-4 text-sm">Indietro</button>}
          {step < LAST_STEP
            ? <button onClick={() => goTo(step + 1)} className="btn flex-1">Avanti</button>
            : <button onClick={() => goTo(0)} className="btn-quiet flex-1">Rivedi</button>}
        </div>
      </section>

      {step < LAST_STEP ? (
        <section className="trial" aria-label="Partita di prova">
          <header className="flex h-12 shrink-0 items-center gap-3" data-dim={dim(2)}>
            <div>
              <p className="text-xs leading-4 text-soft">{eracle.name}</p>
              <p className="text-base font-semibold leading-6">{level.one} 1 di {levels}</p>
            </div>
            <p className="ml-auto text-soft">0 punti</p>
            <div className="trial-clock" data-big={step === 2 || undefined}>
              <svg viewBox="0 0 44 44" fill="none" strokeWidth="3" className="absolute inset-0 -rotate-90" aria-hidden="true">
                <circle cx="22" cy="22" r="19" className="stroke-raised" />
                <circle cx="22" cy="22" r="19" pathLength="100" strokeDasharray="100" strokeDashoffset="22" className="stroke-gold" />
              </svg>
              47
            </div>
          </header>

          <blockquote className="speech mt-3 md:mt-4" data-dim={dim(0, FACES_STEP)}>
            “{SAMPLE.quote}”
            <span className="speech-tail" style={{ transform: `translateX(${tail})` }} aria-hidden="true" />
          </blockquote>

          <div className="mt-7 flex h-10 shrink-0 items-center gap-2 md:h-11" data-dim={dim(AIDS_STEP)}>
            {AIDS.map(({ label }, index) => (
              <button key={label} aria-pressed={aid === index} onClick={() => { goTo(AIDS_STEP); setAid(index); }} className="aid" data-active={aid === index || undefined}>
                {label}
              </button>
            ))}
          </div>
          {hint && aid !== null && (
            <p className="hints rise"><span className="mr-1.5 font-semibold text-gold">{AIDS[aid].label}</span>{hint}</p>
          )}

          <div className="faces-box mt-2 md:mt-4" data-dim={dim(FACES_STEP, AIDS_STEP)}>
            <div className="faces">
              {SAMPLE.faces.map(({ name, image }, index) => (
                <button
                  key={name}
                  onClick={({ currentTarget: face }) => {
                    goTo(FACES_STEP);
                    setPicked(index);
                    if (index === 0) setTail(`${face.offsetLeft + face.offsetWidth / 2}px`);
                  }}
                  className="face"
                  data-state={faceState(index)}
                >
                  <img src={`images/personaggi/${image}.jpg`} alt="" />
                  <span className="face-name">{name}</span>
                </button>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section className="trial trial-heroes appear" aria-label="Le due modalità">
          {MODES.map((mode) => (
            <article key={mode} className="hero" data-mode={mode}>
              <img src={heroArt(theme, mode)} alt="" />
              <div className="hero-body">
                <h2>{modes[mode].name}</h2>
                <ModeFacts theme={theme} mode={mode} />
                <button onClick={() => onPlay(mode)} className="btn hero-play">Gioca<span className="sr-only"> con {modes[mode].name}</span></button>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
