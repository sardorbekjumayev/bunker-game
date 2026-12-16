import { DoorClosed, Skull, Users } from 'lucide-react';
import { fmtTime, phaseLabel, useCountdown, useNow } from './ui.jsx';

function Ring({ frac, low }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  return (
    <svg className={`ring ${low ? 'ring-low' : ''}`} viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r={r} className="ring-track" />
      <circle cx="26" cy="26" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
    </svg>
  );
}

// The always-visible strip: phase, server-driven countdown and the head count.
export default function PhaseHeader({ pub, offset }) {
  const cd = useCountdown(pub.timer, offset);
  const now = useNow(1000);
  const late = ['final', 'finalVote', 'over'].includes(pub.phase);
  const low = cd && cd.left <= 10;
  const event = pub.event && now + offset - pub.event.t < 12000 ? pub.event.text : null;
  const { stats } = pub;

  return (
    <div className="phasebar" role="status" aria-live="polite">
      <div className="phasebar-row">
        <div className="phase-text">
          <div className="phase-round">{late ? 'After round 5' : `Round ${pub.round} of ${pub.rounds}`}</div>
          <h1 className="phase-name" key={pub.phase + (pub.vote?.stage || '')}>
            {phaseLabel(pub)}
          </h1>
          {pub.timer && <div className="phase-label">{pub.timer.label}</div>}
        </div>
        {cd ? (
          <div className={`clock ${low ? 'clock-low' : ''}`} aria-label={`${cd.left} seconds left`}>
            <Ring frac={cd.frac} low={low} />
            <span className="clock-num">{fmtTime(cd.left)}</span>
          </div>
        ) : (
          <div className="clock clock-idle">
            <span className="clock-num">—</span>
          </div>
        )}
      </div>
      <div className="phase-pips" aria-hidden="true">
        {Array.from({ length: pub.rounds }, (_, i) => (
          <span key={i} className={i + 1 < pub.round || late ? 'done' : i + 1 === pub.round ? 'now' : ''} />
        ))}
      </div>
      <div className="counts">
        <span title="Players in the game">
          <Users size={14} /> {stats.total}/{pub.settings.maxPlayers} players
        </span>
        <span className="count-gold" title="Places in the bunker">
          <DoorClosed size={14} /> {pub.places} {pub.places === 1 ? 'place' : 'places'}
        </span>
        <span title="Still in the running">{stats.active} still in</span>
        <span title="Eliminated">
          <Skull size={14} /> {stats.exiled} out
        </span>
        {!late && stats.toExile > 0 && <span className="count-warn">{stats.toExile} more to go</span>}
      </div>
      {event && <div className="event-line">{event}</div>}
    </div>
  );
}
