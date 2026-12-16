import { useState } from 'react';
import { ArrowLeft, DoorOpen, Plus } from 'lucide-react';
import { loadName } from '../net/session.js';
import { normalizeCode } from '../net/broker.js';
import { DEFAULT_SETTINGS, GameError, sanitizeSettings } from '../game/engine.js';
import Rules from './Rules.jsx';
import RoomSettings from './RoomSettings.jsx';
import { Modal } from './ui.jsx';

const SAVED = 'bunker.lastSettings';
function loadSettings() {
  try {
    return sanitizeSettings(DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SAVED)) || {});
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export default function Home({ room }) {
  const params = new URLSearchParams(window.location.search);
  const [name, setName] = useState(loadName());
  const [code, setCode] = useState(normalizeCode(params.get('room') || ''));
  const [mode, setMode] = useState(params.get('room') ? 'join' : null); // null | 'create' | 'join'
  const [settings, setSettings] = useState(loadSettings);
  const [error, setError] = useState('');
  const [rules, setRules] = useState(false);
  const trimmed = name.trim();

  const patch = (p) => {
    try {
      setSettings((s) => sanitizeSettings(s, p));
      setError('');
    } catch (e) {
      setError(e instanceof GameError ? e.message : 'Invalid setting.');
    }
  };

  const create = (e) => {
    e.preventDefault();
    if (!trimmed) return setError('Enter your name first.');
    localStorage.setItem(SAVED, JSON.stringify(settings));
    room.create(trimmed, settings);
  };

  return (
    <div className="home">
      <div className="hero">
        <h1 className="logo">Bunker</h1>
        <p className="tagline">The world is ending. The bunker has room for some of you. Talk your way inside.</p>
      </div>

      <div className="panel home-card">
        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={20} placeholder="e.g. Alex" onChange={(e) => setName(e.target.value)} autoComplete="nickname" />
        </label>

        {mode === null && (
          <div className="home-actions">
            <button className="btn btn-gold btn-lg" disabled={!trimmed} onClick={() => setMode('create')}>
              <Plus size={18} /> Create a room
            </button>
            <button className="btn btn-lg" disabled={!trimmed} onClick={() => setMode('join')}>
              <DoorOpen size={18} /> Join with a code
            </button>
          </div>
        )}

        {mode === 'create' && (
          <form className="home-actions" onSubmit={create}>
            <RoomSettings value={settings} onChange={patch} />
            {error && <p className="form-error">{error}</p>}
            <button className="btn btn-gold btn-lg" type="submit" disabled={!trimmed || room.busy}>
              {room.busy ? 'Opening the bunker…' : `Create room · ${settings.survivors} of ${settings.maxPlayers} survive`}
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>
              <ArrowLeft size={16} /> Back
            </button>
          </form>
        )}

        {mode === 'join' && (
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
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setCode(normalizeCode(e.target.value))}
              />
            </label>
            <button className="btn btn-gold btn-lg" type="submit" disabled={!trimmed || code.length !== 5 || room.busy}>
              Join the room
            </button>
            <button className="btn btn-ghost" type="button" onClick={() => setMode(null)}>
              <ArrowLeft size={16} /> Back
            </button>
          </form>
        )}
        <button className="link-btn center" onClick={() => setRules(true)}>
          How to play
        </button>
      </div>

      <p className="fineprint">No sign-up. One device is one player. The room creator's device runs the game, so keep it open.</p>

      {rules && (
        <Modal title="How to play" onClose={() => setRules(false)} wide>
          <Rules />
        </Modal>
      )}
    </div>
  );
}
