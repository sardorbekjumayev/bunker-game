import { useState } from 'react';
import { TYPES } from '../game/engine.js';
import { TYPE_ICON, typeLabel } from './ui.jsx';
import SpecialModal, { canPlay } from './SpecialModal.jsx';

export default function MyHand({ pub, me, send }) {
  const [selected, setSelected] = useState(null);
  const [special, setSpecial] = useState(null);
  if (!me) return <div className="panel muted">Loading your cards…</div>;
  const meP = pub.players.find((p) => p.id === me.id);
  const myTurn = pub.phase === 'reveal' && pub.turn?.current === me.id && !pub.turn.revealed;
  const cards = TYPES.flatMap((t) => me.cards.filter((c) => c.type === t));
  const canReveal = (c) => myTurn && !c.revealed && !c.discarded && (!me.required || c.type === me.required);

  return (
    <div className="hand">
      <div className="section-title">Your character</div>
      <div className="hand-cards">
        {cards.map((c) => {
          const able = canReveal(c);
          const isSel = selected === c.uid && able;
          return (
            <div
              key={c.uid}
              className={`hcard t-${c.type} ${c.revealed ? 'is-public' : ''} ${c.discarded ? 'discarded' : ''} ${able ? 'revealable' : ''} ${isSel ? 'selected' : ''}`}
              onClick={() => able && setSelected(c.uid)}
              role={able && !isSel ? 'button' : undefined}
              tabIndex={able && !isSel ? 0 : undefined}
              onKeyDown={(e) => able && (e.key === 'Enter' || e.key === ' ') && setSelected(c.uid)}
            >
              <div className="hcard-top">
                <span>
                  {TYPE_ICON[c.type]} {typeLabel(c.type)}
                </span>
                <span className="hcard-state">{c.discarded ? 'Discarded' : c.revealed ? 'Public' : 'Hidden'}</span>
              </div>
              <div className="hcard-value">{c.value}</div>
              {isSel && (
                <button
                  className="btn btn-primary btn-block btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected(null);
                    send({ type: 'reveal', cardUid: c.uid });
                  }}
                >
                  Reveal to everyone
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="section-title">Special cards</div>
      <div className="specials">
        {me.specials.length === 0 && <p className="muted small">No special cards.</p>}
        {me.specials.map((sp) => {
          const st = canPlay(sp, pub, meP);
          return (
            <div key={sp.uid} className={`spcard ${sp.used ? 'used' : ''}`}>
              <div className="spcard-title">★ {sp.title}</div>
              <p className="spcard-desc">{sp.description}</p>
              {sp.used ? (
                <span className="muted small">{sp.revealed && !sp.used ? '' : 'Used'}</span>
              ) : st.ok ? (
                <button className="btn btn-accent btn-sm" onClick={() => setSpecial(sp)}>
                  Play this card
                </button>
              ) : (
                <span className="muted small">{st.reason}</span>
              )}
            </div>
          );
        })}
      </div>

      {special && (
        <SpecialModal
          sp={special}
          pub={pub}
          myId={me.id}
          onClose={() => setSpecial(null)}
          onPlay={async (action) => {
            const ok = await send(action);
            if (ok !== false) setSpecial(null);
          }}
        />
      )}
    </div>
  );
}
