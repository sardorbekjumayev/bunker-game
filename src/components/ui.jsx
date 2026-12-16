import { useEffect, useState } from 'react';
import { Backpack, Briefcase, Dna, HeartPulse, ScrollText, Target, X } from 'lucide-react';
import { TYPE_LABEL } from '../game/engine.js';

export const TYPE_ICON = {
  profession: Briefcase,
  bio: Dna,
  health: HeartPulse,
  hobby: Target,
  goods: Backpack,
  facts: ScrollText,
};

export function TypeIcon({ type, size = 16 }) {
  const I = TYPE_ICON[type];
  return I ? <I size={size} aria-hidden="true" /> : null;
}

export const PHASE_LABEL = {
  lobby: 'Lobby',
  reveal: 'Card opening',
  speech: 'Introductions',
  discussion: 'Discussion',
  voting: 'Voting',
  tiebreak: 'Tiebreak',
  exiled: 'Elimination',
  final: 'Doors closing',
  finalVote: 'Final vote',
  over: 'Final results',
};

export function phaseLabel(pub) {
  if (pub.phase === 'voting' && pub.vote?.stage === 'results') return 'Vote results';
  if (pub.phase === 'voting' && pub.vote?.kind === 'revote') return 'Re-vote';
  return PHASE_LABEL[pub.phase] || pub.phase;
}

export function typeLabel(t) {
  return TYPE_LABEL[t] || t;
}

export const nameOf = (pub, id) => pub.players.find((p) => p.id === id)?.name || '?';

export function Modal({ title, onClose, children, actions, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {actions && <div className="modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export function useNow(interval = 250) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

// Seconds left on the host's clock. `offset` = host clock − local clock.
export function useCountdown(timer, offset) {
  const now = useNow(250);
  if (!timer) return null;
  const msLeft = Math.max(0, timer.endsAt - (now + offset));
  const total = Math.max(1, timer.endsAt - timer.startsAt);
  return { left: Math.ceil(msLeft / 1000), frac: Math.min(1, msLeft / total) };
}

export const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

// Warm, earthy avatar colours picked from the player's name.
const AVATAR_HUES = [28, 38, 14, 48, 8, 58, 20, 33];
export function Avatar({ name, bot, size = 36, dim }) {
  const h = AVATAR_HUES[[...(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_HUES.length];
  const initials = (name || '?')
    .replace(/^Bot\s+/, '')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <span
      className={`avatar ${bot ? 'avatar-bot' : ''} ${dim ? 'avatar-dim' : ''}`}
      style={{ width: size, height: size, fontSize: size * 0.38, '--h': h }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

const THEMES = ['gold', 'ember', 'ash'];
export const THEME_NAME = { gold: 'Gold', ember: 'Ember', ash: 'Ash' };
export function useTheme() {
  const [theme, setTheme] = useState(() => localStorage.getItem('bunker.theme') || 'gold');
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('bunker.theme', theme);
  }, [theme]);
  const cycle = () => setTheme((t) => THEMES[(THEMES.indexOf(t) + 1) % THEMES.length]);
  return [theme, cycle];
}
