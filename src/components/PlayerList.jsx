import { Bot, Crown, Mic, MicOff, Star, WifiOff } from 'lucide-react';
import { TYPES } from '../game/engine.js';
import { Avatar, TypeIcon, typeLabel } from './ui.jsx';

// One status per player, derived from the public game state.
export function playerStatus(pub, p) {
  const v = pub.vote;
  if (pub.phase === 'over') return p.exiled ? { k: 'out', t: 'Eliminated' } : { k: 'safe', t: 'Survived' };
  if (p.left) return { k: 'out', t: 'Left' };
  if (pub.phase === 'voting' && v?.stage === 'collect' && v.voters.includes(p.id))
    return v.cast.includes(p.id) ? { k: 'ok', t: 'Voted' } : { k: 'wait', t: 'Voting' };
  if (p.exiled) return { k: 'out', t: 'Eliminated' };
  if (pub.phase === 'reveal') return pub.opened?.includes(p.id) ? { k: 'ok', t: 'Card opened' } : { k: 'wait', t: 'Opening cards' };
  if (pub.phase === 'speech' && pub.turn?.current === p.id) return { k: 'live', t: 'Speaking' };
  if (pub.phase === 'tiebreak' && pub.tiebreak?.speakers[pub.tiebreak.index] === p.id) return { k: 'live', t: 'Defending' };
  if (pub.phase === 'tiebreak' && pub.tiebreak?.speakers.includes(p.id)) return { k: 'danger', t: 'On the line' };
  if (pub.phase === 'discussion' && pub.ready.includes(p.id)) return { k: 'ok', t: 'Ready' };
  if (pub.phase === 'final' || pub.phase === 'finalVote') return { k: 'safe', t: 'Inside' };
  return { k: 'active', t: 'Active' };
}

function PlayerRow({ p, pub, myId, voiceLinks }) {
  const st = playerStatus(pub, p);
  const cards = TYPES.flatMap((t) => p.cards.filter((c) => c.type === t));
  const prof = cards.find((c) => c.type === 'profession' && c.revealed);
  const others = cards.filter((c) => c.revealed && c.type !== 'profession');
  const hidden = cards.filter((c) => !c.revealed).length;
  const votes = pub.vote?.stage === 'results' ? pub.vote.tally?.[p.id] : null;
  const fresh = (c) => c.round === pub.round && ['reveal', 'speech'].includes(pub.phase);
  const mine = p.id === myId;
  return (
    <li className={`prow st-${st.k} ${mine ? 'prow-me' : ''} ${p.exiled ? 'prow-out' : ''}`}>
      <div className="prow-av">
        <Avatar name={p.name} bot={p.bot} size={40} dim={p.exiled && pub.phase !== 'over'} />
        {p.voice && (
          <span className={`prow-mic ${voiceLinks?.[p.id] === 'connected' ? 'live' : ''}`} title={p.muted ? 'Muted' : 'In voice chat'}>
            {p.muted ? <MicOff size={11} /> : <Mic size={11} />}
          </span>
        )}
      </div>
      <div className="prow-main">
        <div className="prow-top">
          <span className="prow-name">{p.name}</span>
          {mine && <span className="tag tag-me">You</span>}
          {p.bot && (
            <span className="tag" title="Bot">
              <Bot size={12} /> Bot
            </span>
          )}
          {p.id === pub.hostId && (
            <span className="tag" title="Room creator">
              <Crown size={12} />
            </span>
          )}
          {!p.connected && !p.left && (
            <span className="tag tag-warn" title="Offline">
              <WifiOff size={12} />
            </span>
          )}
        </div>
        <div className={`prow-prof ${prof ? '' : 'muted'} ${prof && fresh(prof) ? 'fresh' : ''}`}>{prof ? prof.value : 'Profession hidden'}</div>
        {(others.length > 0 || hidden > 0 || p.specials.length > 0) && (
          <div className="prow-cards">
            {others.map((c) => (
              <span key={c.uid} className={`chip ${c.discarded ? 'chip-void' : ''} ${fresh(c) ? 'fresh' : ''}`} title={typeLabel(c.type)}>
                <TypeIcon type={c.type} size={12} />
                {c.value}
              </span>
            ))}
            {p.specials.map((s) => (
              <span key={s.uid} className="chip chip-special" title={s.description}>
                <Star size={12} />
                {s.title}
              </span>
            ))}
            {hidden > 0 && <span className="chip chip-hidden">{hidden} hidden</span>}
          </div>
        )}
      </div>
      <div className="prow-side">
        {votes != null ? (
          <span className="vote-count" title="Votes against">
            {votes}
          </span>
        ) : (
          <span className={`status status-${st.k}`}>{st.t}</span>
        )}
      </div>
    </li>
  );
}

export default function PlayerList({ pub, myId, voiceLinks }) {
  const order = [...pub.players].sort((a, b) => (a.id === myId ? -1 : b.id === myId ? 1 : Number(a.exiled) - Number(b.exiled)));
  const active = pub.players.filter((p) => !p.exiled).length;
  return (
    <section className="panel players" aria-label="Players">
      <header className="panel-head">
        <h2>Players</h2>
        <span className="muted small">
          {active} in the running, {pub.players.length - active} out
        </span>
      </header>
      <ul className="plist">
        {order.map((p) => (
          <PlayerRow key={p.id} p={p} pub={pub} myId={myId} voiceLinks={voiceLinks} />
        ))}
      </ul>
    </section>
  );
}
