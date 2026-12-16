import { useEffect, useState } from 'react';
import { TYPE_LABEL } from '../game/engine.js';

export const TYPE_ICON = {
  profession: '💼',
  bio: '🧬',
  health: '❤️',
  hobby: '🎯',
  goods: '🎒',
  facts: '📜',
};

export const PHASE_LABEL = {
  lobby: 'Lobby',
  reveal: 'Revealing cards',
  discussion: 'Discussion',
  voting: 'Voting',
  tiebreak: 'Tie — final words',
  exiled: 'Exile',
  final: 'Final — threats',
  finalVote: 'Final vote',
  over: 'Game over',
};

export function typeLabel(t) {
  return TYPE_LABEL[t] || t;
}

export function Modal({ title, onClose, children, actions, wide }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              ✕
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

export function Timer({ timer, offset }) {
  const now = useNow();
  if (!timer) return null;
  const left = Math.max(0, Math.ceil((timer.endsAt - (now + offset)) / 1000));
  const pct = timer.sec ? Math.max(0, Math.min(100, (left / timer.sec) * 100)) : 0;
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className={`timer ${left === 0 ? 'timer-done' : left <= 10 ? 'timer-low' : ''}`}>
      <div className="timer-row">
        <span className="timer-label">{timer.label}</span>
        <span className="timer-value">{left === 0 ? "Time's up" : `${mm}:${ss}`}</span>
      </div>
      <div className="timer-bar">
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Badge({ kind = '', children, title }) {
  return (
    <span className={`badge ${kind}`} title={title}>
      {children}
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
