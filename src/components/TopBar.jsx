import { useEffect, useRef, useState } from 'react';
import { BookOpen, Copy, EllipsisVertical, Headphones, LogOut, Mic, MicOff, Palette, Smile } from 'lucide-react';
import { REACTIONS } from '../game/engine.js';
import { THEME_NAME } from './ui.jsx';

function Pop({ open, onClose, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => !ref.current?.contains(e.target) && onClose();
    const key = (e) => e.key === 'Escape' && onClose();
    setTimeout(() => document.addEventListener('pointerdown', off));
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', key);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div ref={ref} className={`pop ${className}`}>
      {children}
    </div>
  );
}

export default function TopBar({ pub, status, theme, cycleTheme, voice, onReact, onRules, onLeave, onCopy, isHost, inGame = true }) {
  const [menu, setMenu] = useState(null); // 'voice' | 'react' | 'more'
  const close = () => setMenu(null);
  const toggle = (m) => setMenu((x) => (x === m ? null : m));
  const VoiceIcon = voice?.on ? (voice.muted ? MicOff : Mic) : Headphones;

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo-sm">Bunker</span>
        <button className="code-chip" onClick={onCopy} title="Copy room code">
          {pub.code}
        </button>
        {pub.settings.roomName && <span className="room-name">{pub.settings.roomName}</span>}
      </div>
      <div className="tools">
        <span className={`net net-${status}`} title={status === 'online' ? 'Connected' : 'Reconnecting…'} />
        <button className="icon-btn" onClick={cycleTheme} aria-label={`Theme: ${THEME_NAME[theme]}. Change theme`} title={`Theme: ${THEME_NAME[theme]}`}>
          <Palette size={18} />
        </button>
        {inGame && (
          <div className="tool-wrap">
            <button
              className={`icon-btn ${voice?.on ? 'icon-on' : ''} ${voice?.muted ? 'icon-muted' : ''}`}
              onClick={() => toggle('voice')}
              aria-label="Voice chat"
              aria-expanded={menu === 'voice'}
            >
              <VoiceIcon size={18} />
            </button>
            <Pop open={menu === 'voice'} onClose={close} className="pop-menu">
              <div className="pop-title">Voice chat</div>
              {!voice.on ? (
                <button
                  disabled={voice.busy}
                  onClick={() => {
                    voice.join();
                    close();
                  }}
                >
                  <Mic size={16} /> {voice.busy ? 'Connecting…' : 'Join voice chat'}
                </button>
              ) : (
                <>
                  <button onClick={voice.toggleMute}>
                    {voice.muted ? <Mic size={16} /> : <MicOff size={16} />} {voice.muted ? 'Unmute microphone' : 'Mute microphone'}
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      voice.leave();
                      close();
                    }}
                  >
                    <LogOut size={16} /> Leave voice chat
                  </button>
                  <div className="pop-note">
                    Connected to {Object.values(voice.links).filter((x) => x === 'connected').length} of{' '}
                    {pub.players.filter((p) => p.voice && p.id !== voice.myId).length} players
                  </div>
                </>
              )}
            </Pop>
          </div>
        )}
        {inGame && (
          <div className="tool-wrap">
            <button className="icon-btn" onClick={() => toggle('react')} aria-label="Send a reaction" aria-expanded={menu === 'react'}>
              <Smile size={18} />
            </button>
            <Pop open={menu === 'react'} onClose={close} className="pop-react">
              {REACTIONS.map((e) => (
                <button key={e} onClick={() => onReact(e)} aria-label={`React ${e}`}>
                  {e}
                </button>
              ))}
            </Pop>
          </div>
        )}
        <div className="tool-wrap">
          <button className="icon-btn" onClick={() => toggle('more')} aria-label="More options" aria-expanded={menu === 'more'}>
            <EllipsisVertical size={18} />
          </button>
          <Pop open={menu === 'more'} onClose={close} className="pop-menu">
            <button
              onClick={() => {
                onRules();
                close();
              }}
            >
              <BookOpen size={16} /> How to play
            </button>
            <button
              onClick={() => {
                onCopy();
                close();
              }}
            >
              <Copy size={16} /> Copy room code
            </button>
            <button
              className="danger"
              onClick={() => {
                onLeave();
                close();
              }}
            >
              <LogOut size={16} /> {isHost ? 'Close the room' : 'Leave the game'}
            </button>
          </Pop>
        </div>
      </div>
    </header>
  );
}
