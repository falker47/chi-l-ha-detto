import type { ReactNode } from 'react';
import PosterTitle from './PosterTitle';

// Pezzi usati da più schermate: icone, pulsante Esci, scelta a segmenti, caricamento.
const ICONS = {
  back: 'M19 12H5M12 19l-7-7 7-7',
  close: 'M18 6L6 18M6 6l12 12',
  check: 'M5 13l4 4L19 7',
  source: 'M7 17L17 7M9 7h8v8',
} as const;

export function Icon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label="Esci" className="link -ml-3 h-11 min-w-11 self-start justify-center gap-2 px-3">
      <Icon name="back" />
      <span className="hidden md:inline">Esci</span>
    </button>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange, className = '' }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`segmented ${className}`}>
      {options.map((option) => (
        <button key={option.value} aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-dvh place-content-center justify-items-center gap-6 bg-night px-6 text-center" role="status">
      <PosterTitle className="w-[min(82vw,440px)]" />
      <p className="flex items-center gap-3 text-soft">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-raised border-t-gold" aria-hidden="true" />
        {children}
      </p>
    </div>
  );
}
