import { TYPES } from '../game/engine.js';
import { Badge, TYPE_ICON, typeLabel } from './ui.jsx';

export const nameOf = (pub, id) => pub.players.find((p) => p.id === id)?.name || '—';

function CardLine({ c }) {
  return (
    <div className={`cline t-${c.type} ${c.revealed ? '' : 'hidden'} ${c.discarded ? 'discarded' : ''}`}>
      <span className="cline-icon" title={typeLabel(c.type)}>
        {TYPE_ICON[c.type]}
      </span>
      <span className="cline-label">{typeLabel(c.type)}</span>
      <span className="cline-value">{c.revealed ? c.value : '• • •'}</span>
    </div>
  );
}

function PlayerTile({ p, pub, myId, seat }) {
  const current = pub.turn?.current === p.id || (pub.tiebreak && pub.tiebreak.speakers[pub.tiebreak.index] === p.id);
  const voted = pub.vote?.cast.includes(p.id);
  const isVoter = pub.vote?.voters.includes(p.id);
  const cards = TYPES.flatMap((t) => p.cards.filter((c) => c.type === t));
  const friends = pub.friends.filter((f) => f.owner === p.id).map((f) => nameOf(pub, f.target));
  const candidate = pub.vote?.candidates.includes(p.id);
  return (
    <div className={`ptile ${p.exiled ? 'exiled' : ''} ${current ? 'current' : ''} ${p.id === myId ? 'mine' : ''}`}>
      <div className="ptile-head">
        <span className="seat">#{seat}</span>
        <span className={`dot ${p.connected ? 'on' : ''}`} title={p.connected ? 'Online' : 'Offline'} />
        <span className="ptile-name">{p.name}</span>
        <div className="ptile-badges">
          {p.id === myId && <Badge kind="badge-you">You</Badge>}
          {p.id === pub.hostId && <Badge kind="badge-accent">Host</Badge>}
          {current && <Badge kind="badge-live">Speaking</Badge>}
          {p.left && <Badge kind="badge-muted">Left</Badge>}
          {p.exiled && !p.left && <Badge kind="badge-danger">Exiled R{p.exiledRound}</Badge>}
          {pub.phase === 'voting' && isVoter && (voted ? <Badge kind="badge-ok">Voted</Badge> : <Badge kind="badge-muted">Thinking…</Badge>)}
          {pub.phase === 'voting' && pub.vote?.kind === 'revote' && candidate && <Badge kind="badge-danger">On the line</Badge>}
          {pub.obligations.includes(p.id) && <Badge kind="badge-danger" title="Must vote against themselves next time">Self-vote</Badge>}
        </div>
      </div>
      <div className="ptile-cards">
        {cards.map((c) => (
          <CardLine key={c.uid} c={c} />
        ))}
      </div>
      {(p.specials.length > 0 || p.hiddenSpecials > 0 || friends.length > 0) && (
        <div className="ptile-foot">
          {p.specials.map((s) => (
            <span key={s.uid} className="sp-chip" title={s.description}>
              ★ {s.title}
            </span>
          ))}
          {p.hiddenSpecials > 0 && <span className="sp-chip sp-hidden">★ {p.hiddenSpecials} special card hidden</span>}
          {friends.length > 0 && <span className="sp-chip">🤝 protected from {friends.join(', ')}</span>}
        </div>
      )}
    </div>
  );
}

export default function PlayerBoard({ pub, myId }) {
  const seatOf = (id) => pub.players.findIndex((p) => p.id === id) + 1;
  const inside = pub.players.filter((p) => !p.exiled);
  const out = pub.players.filter((p) => p.exiled);
  const insideLabel = pub.phase === 'final' || pub.phase === 'finalVote' || pub.phase === 'over' ? 'In the bunker' : 'Still in the running';
  return (
    <div className="board">
      <div className="section-title">
        {insideLabel} <span className="muted">· {inside.length}</span>
        <span className="muted small grow-right">Seats go clockwise: your left is the seat before yours.</span>
      </div>
      <div className="ptiles">
        {inside.map((p) => (
          <PlayerTile key={p.id} p={p} pub={pub} myId={myId} seat={seatOf(p.id)} />
        ))}
      </div>
      {out.length > 0 && (
        <>
          <div className="section-title">
            Exiled <span className="muted">· {out.length}</span>
          </div>
          <div className="ptiles">
            {out.map((p) => (
              <PlayerTile key={p.id} p={p} pub={pub} myId={myId} seat={seatOf(p.id)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
