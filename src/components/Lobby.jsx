import { useState } from 'react';
import { Bot, Crown, Play, Share2, UserX } from 'lucide-react';
import { MIN_PLAYERS, exilePlan, paceOf } from '../game/engine.js';
import { Avatar, Modal } from './ui.jsx';
import Rules from './Rules.jsx';
import RoomSettings from './RoomSettings.jsx';
import TopBar from './TopBar.jsx';

function shareUrl(code) {
  return `${window.location.origin}${window.location.pathname}?room=${code}`;
}

export default function Lobby({ room, toast, theme, cycleTheme }) {
  const { pub, isHost, send, session, status } = room;
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [rules, setRules] = useState(false);
  const st = pub.settings;
  const players = pub.players;
  const n = players.length;
  const plan = exilePlan(n, st.survivors);
  const tooFew = n < Math.max(MIN_PLAYERS, st.survivors + 1);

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
    copy(url, 'Invite link');
  };

  return (
    <div className="game lobby">
      <div className="sticky-top">
        <TopBar
          pub={pub}
          status={status}
          theme={theme}
          cycleTheme={cycleTheme}
          isHost={isHost}
          inGame={false}
          onRules={() => setRules(true)}
          onLeave={() => setConfirmLeave(true)}
          onCopy={() => copy(pub.code, 'Room code')}
        />
      </div>
      <main className="board">
        <div className="board-main">
          <section className="panel lobby-code">
            <h1 className="lobby-title">{st.roomName || 'Waiting room'}</h1>
            <button className="room-code" onClick={() => copy(pub.code, 'Room code')} title="Copy code" aria-label={`Room code ${pub.code}. Copy`}>
              {pub.code.split('').map((ch, i) => (
                <span key={i}>{ch}</span>
              ))}
            </button>
            <p className="muted small">Friends open this site, tap Join with a code and type it in.</p>
            <button className="btn" onClick={share}>
              <Share2 size={16} /> Share invite link
            </button>
            <div className="lobby-facts">
              <span>
                <b>{st.survivors}</b> {st.survivors === 1 ? 'place' : 'places'} in the bunker
              </span>
              <span>
                <b>{n}</b>/{st.maxPlayers} joined
              </span>
              <span className="cap">{paceOf(st)} pace</span>
            </div>
          </section>

          {isHost ? (
            <section className="panel">
              <header className="panel-head">
                <h2>Room settings</h2>
              </header>
              <RoomSettings value={st} playerCount={n} onChange={(patch) => send({ type: 'settings', settings: patch })} />
              {tooFew && (
                <p className="form-hint">
                  {st.survivors + 1 > n
                    ? `The bunker has ${st.survivors} ${st.survivors === 1 ? 'place' : 'places'}, so at least ${st.survivors + 1} players are needed. Invite more, add bots or lower the places.`
                    : `At least ${MIN_PLAYERS} players are needed.`}
                </p>
              )}
              <button className="btn btn-gold btn-lg btn-block" disabled={tooFew} onClick={() => send({ type: 'start' })}>
                <Play size={18} /> Start the game with {n} players
              </button>
              {!tooFew && plan.some(Boolean) && (
                <p className="muted small center">
                  Votes in rounds {plan.map((x, i) => (x ? i + 1 : null)).filter(Boolean).join(', ')}. {n - st.survivors} will be eliminated.
                </p>
              )}
            </section>
          ) : (
            <section className="panel waiting">
              <div className="pulse" />
              <p>Waiting for the room creator to start the game.</p>
            </section>
          )}
        </div>

        <aside className="board-side">
          <section className="panel players">
            <header className="panel-head">
              <h2>Players</h2>
              <span className="muted small">
                {n}/{st.maxPlayers}
              </span>
            </header>
            <ul className="plist">
              {players.map((p) => (
                <li key={p.id} className={`prow ${p.id === session.playerId ? 'prow-me' : ''}`}>
                  <div className="prow-av">
                    <Avatar name={p.name} bot={p.bot} size={36} />
                  </div>
                  <div className="prow-main">
                    <div className="prow-top">
                      <span className="prow-name">{p.name}</span>
                      {p.id === session.playerId && <span className="tag tag-me">You</span>}
                      {p.bot && (
                        <span className="tag">
                          <Bot size={12} /> Bot
                        </span>
                      )}
                      {p.id === pub.hostId && (
                        <span className="tag" title="Room creator">
                          <Crown size={12} /> Creator
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="prow-side">
                    {isHost && p.id !== pub.hostId ? (
                      <button className="icon-btn" onClick={() => send({ type: 'kick', target: p.id })} aria-label={`Remove ${p.name}`} title="Remove">
                        <UserX size={16} />
                      </button>
                    ) : (
                      <span className={`dot ${p.connected ? 'on' : ''}`} title={p.connected ? 'Online' : 'Offline'} />
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {isHost && n < st.maxPlayers && (
              <button className="btn btn-ghost btn-block" onClick={() => send({ type: 'addBot' })}>
                <Bot size={16} /> Add a bot
              </button>
            )}
          </section>
        </aside>
      </main>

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
                {isHost ? 'Close the room' : 'Leave'}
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
