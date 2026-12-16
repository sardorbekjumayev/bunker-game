import { useState } from 'react';
import TopBar from './TopBar.jsx';
import PhaseHeader from './PhaseHeader.jsx';
import Scenario from './Scenario.jsx';
import ActionCard from './ActionCard.jsx';
import MyCards from './MyCards.jsx';
import PlayerList from './PlayerList.jsx';
import Rules from './Rules.jsx';
import { Modal, nameOf, useNow } from './ui.jsx';
import { useVoice } from '../hooks/useVoice.js';

// Floating emoji reactions from the last few seconds (host clock).
function Reactions({ pub, offset }) {
  const now = useNow(500);
  const live = pub.reactions.filter((r) => now + offset - r.at < 4500);
  return (
    <div className="reactions" aria-hidden="true">
      {live.map((r, i) => (
        <span key={r.id} className="reaction" style={{ '--x': `${(i * 37) % 70}%` }}>
          <b>{r.emoji}</b>
          <small>{nameOf(pub, r.by)}</small>
        </span>
      ))}
    </div>
  );
}

// The whole game on one screen: no tabs, no pages.
export default function Game({ room, toast, theme, cycleTheme }) {
  const { pub, me, send, isHost, offset, status, hostSeen } = room;
  const voice = useVoice(room, toast);
  const [rules, setRules] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const now = useNow(1000);
  const hostOffline = !isHost && now - hostSeen > 12000;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pub.code);
      toast('Room code copied', 'ok');
    } catch {
      toast(pub.code, 'info');
    }
  };

  return (
    <div className="game">
      <div className="sticky-top">
        <TopBar
          pub={pub}
          status={status}
          theme={theme}
          cycleTheme={cycleTheme}
          voice={voice}
          isHost={isHost}
          onReact={(emoji) => send({ type: 'react', emoji })}
          onRules={() => setRules(true)}
          onLeave={() => setConfirmLeave(true)}
          onCopy={copy}
        />
        <PhaseHeader pub={pub} offset={offset} />
        {hostOffline && <div className="banner">The room creator's device is offline. The game resumes when it reconnects.</div>}
        {status !== 'online' && status !== 'idle' && <div className="banner">Connection lost. Reconnecting…</div>}
      </div>

      <main className="board">
        <div className="board-main">
          <Scenario pub={pub} />
          <ActionCard pub={pub} me={me} send={send} isHost={isHost} />
          <MyCards pub={pub} me={me} send={send} />
        </div>
        <aside className="board-side">
          <PlayerList pub={pub} myId={me?.id} voiceLinks={voice.links} />
        </aside>
      </main>

      <Reactions pub={pub} offset={offset} />

      {rules && (
        <Modal title="How to play" onClose={() => setRules(false)} wide>
          <Rules />
        </Modal>
      )}
      {confirmLeave && (
        <Modal
          title={isHost ? 'Close the room for everyone?' : 'Leave the game?'}
          onClose={() => setConfirmLeave(false)}
          actions={
            <>
              <button className="btn btn-ghost" onClick={() => setConfirmLeave(false)}>
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={() => {
                  voice.leave();
                  room.leave();
                }}
              >
                {isHost ? 'Close the room' : 'Leave for good'}
              </button>
            </>
          }
        >
          <p>
            {isHost
              ? 'Your device runs this game. Closing it disconnects everyone and the room code stops working.'
              : 'You will count as eliminated and cannot come back into this game.'}
          </p>
        </Modal>
      )}
    </div>
  );
}
