import { useState } from 'react';
import { MIN_PLAYERS, MAX_PLAYERS, placesFor, exilePlan } from '../game/engine.js';
import { Badge, Modal } from './ui.jsx';
import Rules from './Rules.jsx';

function shareUrl(code) {
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}

export default function Lobby({ room, toast }) {
  const { pub, isHost, send, session } = room;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [rules, setRules] = useState(false);
  const players = pub.players;
  const n = players.length;
  const plan = exilePlan(n);

  const copy = async (text, what) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`, 'ok');
    } catch {
      toast(text, 'info');
    }
  };
  const share = async () => {
    const url = shareUrl(pub.code);
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Bunker', text: `Join my Bunker game. Code: ${pub.code}`, url });
        return;
      } catch {
        /* cancelled */
      }
    }
    copy(url, 'Link');
  };

  const set = (k, v) => send({ type: 'settings', settings: { [k]: v } });

  return (
    <div className="lobby">
      <div className="lobby-code-card">
        <span className="eyebrow">Room code</span>
        <button className="room-code" onClick={() => copy(pub.code, 'Code')} title="Copy code">
          {pub.code.split('').map((ch, i) => (
            <span key={i}>{ch}</span>
          ))}
        </button>
        <p className="muted">Friends open this site, tap “Join with a code” and type it in.</p>
        <div className="row-gap">
          <button className="btn" onClick={share}>
            Share invite link
          </button>
          <button className="btn btn-ghost" onClick={() => setRules(true)}>
            How to play
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>
            Survivors <span className="muted">({n}/{MAX_PLAYERS})</span>
          </h3>
          {n >= 2 && (
            <span className="muted small">
              Bunker places: <b className="accent">{placesFor(n)}</b>
            </span>
          )}
        </div>
        <ul className="lobby-list">
          {players.map((p) => (
            <li key={p.id}>
              <span className={`dot ${p.connected ? 'on' : ''}`} />
              <span className="grow">
                {p.name}
                {p.id === session.playerId && <span className="muted"> (you)</span>}
              </span>
              {p.id === pub.hostId && <Badge kind="badge-accent">Host</Badge>}
              {isHost && p.id !== pub.hostId && (
                <button className="btn btn-xs btn-ghost" onClick={() => send({ type: 'kick', target: p.id })}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {n >= 2 && (
          <p className="muted small">
            Vote schedule: {plan.map((x, i) => `R${i + 1}: ${x}`).join(' · ')} exile(s)
          </p>
        )}
      </div>

      {isHost ? (
        <div className="panel">
          <div className="panel-head">
            <h3>Settings</h3>
          </div>
          <div className="settings">
            <label>
              <span>Speech per turn</span>
              <select value={pub.settings.speechSec} onChange={(e) => set('speechSec', +e.target.value)}>
                {[0, 20, 30, 45, 60, 90].map((v) => (
                  <option key={v} value={v}>
                    {v ? `${v} s` : 'No timer'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Discussion</span>
              <select value={pub.settings.discussSec} onChange={(e) => set('discussSec', +e.target.value)}>
                {[0, 30, 60, 90, 120, 180].map((v) => (
                  <option key={v} value={v}>
                    {v ? `${v} s` : 'No timer'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Final discussion</span>
              <select value={pub.settings.finalSec} onChange={(e) => set('finalSec', +e.target.value)}>
                {[0, 60, 120, 180, 300].map((v) => (
                  <option key={v} value={v}>
                    {v ? `${v / 60} min` : 'No timer'}
                  </option>
                ))}
              </select>
            </label>
            <label className="check">
              <input type="checkbox" checked={pub.settings.lastExiledVotes} onChange={(e) => set('lastExiledVotes', e.target.checked)} />
              <span>The most recently exiled player still votes</span>
            </label>
          </div>
          <button className="btn btn-primary btn-lg btn-block" disabled={n < MIN_PLAYERS} onClick={() => send({ type: 'start' })}>
            {n < MIN_PLAYERS ? `Waiting for players (min ${MIN_PLAYERS})` : `Start the game · ${n} players`}
          </button>
          {n < 4 && n >= MIN_PLAYERS && <p className="muted small center">Best with 6–12 players, but you can start now.</p>}
        </div>
      ) : (
        <div className="panel waiting">
          <div className="pulse" />
          <p>Waiting for the host to start the game…</p>
        </div>
      )}

      <button className="btn btn-ghost btn-danger-text" onClick={() => setConfirmLeave(true)}>
        {isHost ? 'Close room' : 'Leave room'}
      </button>

      {confirmLeave && (
        <Modal
          title={isHost ? 'Close the room?' : 'Leave the room?'}
          onClose={() => setConfirmLeave(false)}
          actions={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmLeave(false)}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={room.leave}>
                {isHost ? 'Close room' : 'Leave'}
              </button>
            </>
          }
        >
          <p>{isHost ? 'Everyone will be disconnected and the code will stop working.' : 'You can join again with the code while the game has not started.'}</p>
        </Modal>
      )}
      {rules && (
        <Modal title="How to play" onClose={() => setRules(false)} wide>
          <Rules />
        </Modal>
      )}
    </div>
  );
}
