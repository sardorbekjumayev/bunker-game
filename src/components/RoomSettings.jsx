import { useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Plus } from 'lucide-react';
import { MAX_PLAYERS, MIN_PLAYERS, PACES, paceOf } from '../game/engine.js';

export function Stepper({ label, hint, value, min, max, onChange }) {
  return (
    <div className="stepper">
      <div className="stepper-text">
        <span className="stepper-label">{label}</span>
        {hint && <span className="muted small">{hint}</span>}
      </div>
      <div className="stepper-ctl">
        <button type="button" className="icon-btn" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer: ${label}`}>
          <Minus size={16} />
        </button>
        <output aria-live="polite">{value}</output>
        <button type="button" className="icon-btn" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More: ${label}`}>
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

const PACE_INFO = {
  fast: 'Fast, about 15 minutes',
  standard: 'Standard, about 30 minutes',
  relaxed: 'Relaxed, 45 minutes or more',
};

const TIMERS = [
  ['revealSec', 'Opening a card', [10, 20, 30, 45, 60]],
  ['speechSec', 'Each introduction', [0, 15, 20, 30, 45, 60, 90]],
  ['discussSec', 'Discussion', [30, 45, 60, 90, 120, 180, 300]],
  ['voteSec', 'Voting', [15, 20, 30, 45, 60, 90]],
  ['finalSec', 'Final discussion', [60, 120, 180, 240, 300]],
];
const fmt = (s) => (s === 0 ? 'Skip' : s < 60 ? `${s} s` : `${s / 60} min`);

// Shared by the create form (local state) and the lobby (sent to the host).
// `onChange(patch)` receives only the changed keys.
export default function RoomSettings({ value, onChange, playerCount = 1, withName = true }) {
  const [more, setMore] = useState(false);
  const pace = paceOf(value);
  const minMax = Math.max(MIN_PLAYERS, playerCount, value.survivors + 1);
  return (
    <div className="settings">
      {withName && (
        <label className="field">
          <span>Room name</span>
          <input value={value.roomName} maxLength={30} placeholder="Friday night bunker" onChange={(e) => onChange({ roomName: e.target.value })} />
        </label>
      )}
      <Stepper
        label="Maximum players"
        value={value.maxPlayers}
        min={minMax}
        max={MAX_PLAYERS}
        onChange={(maxPlayers) => onChange({ maxPlayers })}
      />
      <Stepper
        label="Places in the bunker"
        hint="This many players survive"
        value={value.survivors}
        min={1}
        max={value.maxPlayers - 1}
        onChange={(survivors) => onChange({ survivors })}
      />
      <div className="field">
        <span>Game pace</span>
        <div className="seg" role="radiogroup" aria-label="Game pace">
          {Object.keys(PACES).map((k) => (
            <button type="button" key={k} role="radio" aria-checked={pace === k} className={pace === k ? 'on' : ''} onClick={() => onChange({ pace: k })}>
              {k[0].toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>
        <span className="muted small">{PACE_INFO[pace] || 'Custom timers'}</span>
      </div>
      <button type="button" className="link-btn" onClick={() => setMore((m) => !m)} aria-expanded={more}>
        Timers and rules {more ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {more && (
        <div className="timers">
          {TIMERS.map(([k, label, opts]) => (
            <label key={k}>
              <span>{label}</span>
              <select value={value[k]} onChange={(e) => onChange({ [k]: +e.target.value })}>
                {[...new Set([...opts, value[k]])]
                  .sort((a, b) => a - b)
                  .map((v) => (
                    <option key={v} value={v}>
                      {fmt(v)}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={value.lastExiledVotes} onChange={(e) => onChange({ lastExiledVotes: e.target.checked })} />
            <span>The most recently eliminated player votes once more</span>
          </label>
        </div>
      )}
    </div>
  );
}
