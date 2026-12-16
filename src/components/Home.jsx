import { useState } from 'react';
import { loadName } from '../net/session.js';
import { normalizeCode } from '../net/broker.js';
import Rules from './Rules.jsx';
import { Modal } from './ui.jsx';

export default function Home({ room }) {
  const params = new URLSearchParams(window.location.search);
  const [name, setName] = useState(loadName());
  const [code, setCode] = useState(normalizeCode(params.get('room') || ''));
  const [mode, setMode] = useState(params.get('room') ? 'join' : null);
  const [rules, setRules] = useState(false);
  const trimmed = name.trim();

  return (
    <div className="home">
      <div className="hero">
        <div className="hazard" />
        <h1 className="logo">BUNKER</h1>
        <p className="tagline">The world is ending. The bunker fits half of you. Talk your way inside.</p>
      </div>

      <div className="home-card">
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={20} placeholder="e.g. Alex" onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </label>

        {mode !== 'join' ? (
          <div className="home-actions">
            <button className="btn btn-primary btn-lg" disabled={!trimmed || room.busy} onClick={() => room.create(trimmed)}>
              {room.busy ? 'Opening the bunker…' : 'Create a room'}
            </button>
            <button className="btn btn-lg" onClick={() => setMode('join')}>
              Join with a code
            </button>
          </div>
        ) : (
          <form
            className="home-actions"
            onSubmit={(e) => {
              e.preventDefault();
              room.join(trimmed, code);
            }}
          >
            <label className="field">
              <span>Room code</span>
              <input
                className="code-input"
                value={code}
                maxLength={5}
                placeholder="ABCDE"
                inputMode="text"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setCode(normalizeCode(e.target.value))}
              />
            </label>
            <button className="btn btn-primary btn-lg" type="submit" disabled={!trimmed || code.length !== 5 || room.busy}>
              Join the room
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>
              ← Back
            </button>
          </form>
        )}
        <button className="link-btn" onClick={() => setRules(true)}>
          How to play
        </button>
      </div>

      <p className="fineprint">
        No sign-up. One device = one player in one game. The host's device runs the game — keep it open.
      </p>

      {rules && (
        <Modal title="How to play" onClose={() => setRules(false)} wide>
          <Rules />
        </Modal>
      )}
    </div>
  );
}
