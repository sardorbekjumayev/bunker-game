import { useEffect, useState } from 'react';
import ActionPanel from './ActionPanel.jsx';
import PlayerBoard from './PlayerBoard.jsx';
import MyHand from './MyHand.jsx';
import BunkerPanel, { LogPanel } from './BunkerPanel.jsx';
import Rules from './Rules.jsx';
import { Modal, PHASE_LABEL, useNow } from './ui.jsx';

const TABS = [
  { id: 'you', label: 'You', icon: '🪪' },
  { id: 'players', label: 'Players', icon: '👥' },
  { id: 'bunker', label: 'Bunker', icon: '🛖' },
  { id: 'log', label: 'Log', icon: '📻' },
];

function needsMe(pub, me) {
  if (!me) return false;
  if (pub.phase === 'reveal') return pub.turn?.current === me.id;
  if (pub.phase === 'voting') return pub.vote?.stage === 'collect' && pub.vote.voters.includes(me.id) && !me.myBallot;
  if (pub.phase === 'finalVote') return me.myFinal == null;
  if (pub.phase === 'tiebreak') return pub.tiebreak?.speakers[pub.tiebreak.index] === me.id;
  return false;
}

export default function Game({ room }) {
  const { pub, me, send, isHost, offset, status, hostSeen } = room;
  const [tab, setTab] = useState('you');
  const [menu, setMenu] = useState(false);
  const [rules, setRules] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const now = useNow(1000);
  const hostOffline = !isHost && now - hostSeen > 12000;
  const attention = needsMe(pub, me);

  // jump to the action tab when it's my move
  useEffect(() => {
    if (attention) setTab('you');
  }, [attention, pub.phase]);

  const nextVote = pub.plan.findIndex((x, i) => i + 1 >= pub.round && x > 0);
  const exilesInfo = pub.phase === 'final' || pub.phase === 'finalVote' || pub.phase === 'over' ? null : pub.plan[pub.round - 1] > 0 ? `${pub.plan[pub.round - 1]} exile${pub.plan[pub.round - 1] > 1 ? 's' : ''} this round` : nextVote >= 0 ? `first vote in round ${nextVote + 1}` : '';

  return (
    <div className="game">
      <header className="topbar">
        <div className="topbar-left">
          <span className="logo-sm">BUNKER</span>
          <span className="code-chip" title="Room code">
            {pub.code}
          </span>
        </div>
        <div className="topbar-mid">
          <div className="round-pips" aria-label={`Round ${pub.round} of ${pub.rounds}`}>
            {Array.from({ length: pub.rounds }, (_, i) => (
              <span key={i} className={i + 1 < pub.round ? 'done' : i + 1 === pub.round ? 'now' : ''} />
            ))}
          </div>
          <div className="phase-name">
            {pub.phase === 'final' || pub.phase === 'finalVote' || pub.phase === 'over' ? '' : `Round ${pub.round} · `}
            {PHASE_LABEL[pub.phase]}
          </div>
          <div className="phase-sub">
            {pub.places} places · {pub.players.filter((p) => !p.exiled).length} in the running{exilesInfo ? ` · ${exilesInfo}` : ''}
          </div>
        </div>
        <div className="topbar-right">
          <span className={`net net-${status}`} title={`Connection: ${status}`} />
          <button className="icon-btn" onClick={() => setMenu((m) => !m)} aria-label="Menu">
            ☰
          </button>
          {menu && (
            <div className="menu" onMouseLeave={() => setMenu(false)}>
              <button
                onClick={() => {
                  setRules(true);
                  setMenu(false);
                }}
              >
                How to play
              </button>
              <button
                className="danger"
                onClick={() => {
                  setConfirmLeave(true);
                  setMenu(false);
                }}
              >
                {isHost ? 'End game & close room' : 'Leave game'}
              </button>
            </div>
          )}
        </div>
      </header>

      {hostOffline && <div className="banner banner-warn sticky">The host is offline. Waiting for them to reconnect…</div>}
      {status !== 'online' && status !== 'idle' && <div className="banner banner-warn sticky">Connection lost — reconnecting…</div>}

      <main className={`layout tab-${tab}`}>
        <section className="col col-bunker">
          <BunkerPanel pub={pub} />
          <div className="desktop-only">
            <LogPanel pub={pub} />
          </div>
        </section>
        <section className="col col-players">
          <PlayerBoard pub={pub} myId={me?.id} />
        </section>
        <section className="col col-you">
          <ActionPanel pub={pub} me={me} send={send} isHost={isHost} offset={offset} />
          <MyHand pub={pub} me={me} send={send} />
        </section>
        <section className="col col-log mobile-only">
          <LogPanel pub={pub} />
        </section>
      </main>

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{t.icon}</span>
            <span>{t.label}</span>
            {t.id === 'you' && attention && tab !== 'you' && <span className="tab-dot" />}
          </button>
        ))}
      </nav>

      {rules && (
        <Modal title="How to play" onClose={() => setRules(false)} wide>
          <Rules />
        </Modal>
      )}
      {confirmLeave && (
        <Modal
          title={isHost ? 'End the game for everyone?' : 'Leave the game?'}
          onClose={() => setConfirmLeave(false)}
          actions={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmLeave(false)}>
                Cancel
              </button>
              <button className="btn btn-danger" onClick={room.leave}>
                {isHost ? 'Close room' : 'Leave for good'}
              </button>
            </>
          }
        >
          <p>
            {isHost
              ? 'Your device runs this game. Closing it disconnects everyone and the room code stops working.'
              : 'You will be counted as exiled and cannot come back into this game.'}
          </p>
        </Modal>
      )}
    </div>
  );
}
