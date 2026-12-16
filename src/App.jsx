import { useCallback, useEffect, useRef, useState } from 'react';
import { useRoom } from './hooks/useRoom.js';
import Home from './components/Home.jsx';
import Lobby from './components/Lobby.jsx';
import Game from './components/Game.jsx';
import { Modal, Toasts, useTheme } from './components/ui.jsx';

function useToasts() {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const toast = useCallback((text, kind = 'info') => {
    const t = { id: ++id.current, text, kind };
    setItems((xs) => [...xs.slice(-3), t]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 3800);
  }, []);
  return [items, toast];
}

// Keep the screen awake during a game (very important for the host's phone).
function useWakeLock(active) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    const acquire = async () => {
      try {
        if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
      } catch {
        /* not allowed */
      }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      document.removeEventListener('visibilitychange', acquire);
      lock?.release().catch(() => {});
    };
  }, [active]);
}

export default function App() {
  const [toasts, toast] = useToasts();
  const room = useRoom(toast);
  const [theme, cycleTheme] = useTheme();
  useWakeLock(!!room.session);

  useEffect(() => {
    // drop ?room=... from the address bar once we are in a game
    if (room.session && window.location.search) window.history.replaceState(null, '', window.location.pathname);
  }, [room.session]);

  let screen;
  if (!room.session) screen = <Home room={room} />;
  else if (!room.pub || (!room.isHost && !room.me && room.pub.phase !== 'lobby'))
    screen = (
      <div className="connecting">
        <div className="pulse" />
        <p>{room.status === 'offline' ? 'Connection problem — retrying…' : `Connecting to room ${room.session.code}…`}</p>
        <button className="btn btn-ghost btn-sm" onClick={room.leave}>
          Cancel
        </button>
      </div>
    );
  else if (room.pub.phase === 'lobby') screen = <Lobby room={room} toast={toast} theme={theme} cycleTheme={cycleTheme} />;
  else screen = <Game room={room} toast={toast} theme={theme} cycleTheme={cycleTheme} />;

  return (
    <>
      {screen}
      <Toasts items={toasts} />
      {room.notice && (
        <Modal
          title={room.notice.title}
          onClose={room.clearNotice}
          actions={
            <button className="btn btn-gold" onClick={room.clearNotice}>
              OK
            </button>
          }
        >
          <p>{room.notice.message}</p>
        </Modal>
      )}
    </>
  );
}
