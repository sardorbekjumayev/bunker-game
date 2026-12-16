import { useState } from 'react';
import { Eye, Lock, Star } from 'lucide-react';
import { TYPES } from '../game/engine.js';
import { TypeIcon, typeLabel } from './ui.jsx';
import SpecialModal, { canPlay } from './SpecialModal.jsx';

export default function MyCards({ pub, me, send }) {
  const [selected, setSelected] = useState(null);
  const [special, setSpecial] = useState(null);
  if (!me) return null;
  const meP = pub.players.find((p) => p.id === me.id);
  const cards = TYPES.flatMap((t) => me.cards.filter((c) => c.type === t));
  const canOpen = (c) => me.canOpen && !c.revealed && !c.discarded && (!me.required || c.type === me.required);
  const opening = me.canOpen;

  return (
    <section className={`panel mycards ${opening ? 'is-opening' : ''}`} aria-label="Your cards">
      <header className="panel-head">
        <h2>Your cards</h2>
        <span className="muted small">
          {opening ? (me.required ? `Open your ${typeLabel(me.required)} card` : 'Tap a card to open it') : 'Hidden cards are seen only by you'}
        </span>
      </header>
      <div className="cgrid">
        {cards.map((c) => {
          const able = canOpen(c);
          const isSel = able && selected === c.uid;
          return (
            <div
              key={`${c.uid}-${c.revealed}`}
              className={`ccard ${c.revealed ? 'is-public' : 'is-hidden'} ${c.discarded ? 'is-void' : ''} ${able ? 'can-open' : ''} ${isSel ? 'is-sel' : ''} ${
                c.revealed && c.round === pub.round ? 'just-opened' : ''
              }`}
              onClick={() => able && setSelected(isSel ? null : c.uid)}
              role={able ? 'button' : undefined}
              tabIndex={able ? 0 : undefined}
              aria-pressed={able ? isSel : undefined}
              onKeyDown={(e) => able && (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelected(c.uid))}
            >
              <div className="ccard-top">
                <span className="ccard-type">
                  <TypeIcon type={c.type} size={14} />
                  {typeLabel(c.type)}
                </span>
                <span className="ccard-state" title={c.revealed ? 'Everyone can see this card' : 'Only you can see this card'}>
                  {c.discarded ? 'Void' : c.revealed ? <Eye size={13} /> : <Lock size={13} />}
                </span>
              </div>
              <div className="ccard-value">{c.value}</div>
              {isSel && (
                <button
                  className="btn btn-gold btn-sm btn-block"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected(null);
                    send({ type: 'reveal', cardUid: c.uid });
                  }}
                >
                  Open for everyone
                </button>
              )}
            </div>
          );
        })}
      </div>

      {me.specials.length > 0 && (
        <div className="specials">
          {me.specials.map((sp) => {
            const st = canPlay(sp, pub, meP);
            return (
              <div key={sp.uid} className={`spcard ${sp.used ? 'used' : ''}`}>
                <div className="spcard-head">
                  <Star size={14} />
                  <span className="spcard-title">{sp.title}</span>
                  {sp.used ? (
                    <span className="muted small">Used</span>
                  ) : st.ok ? (
                    <button className="btn btn-gold btn-xs" onClick={() => setSpecial(sp)}>
                      Play
                    </button>
                  ) : (
                    <span className="muted small">{st.reason}</span>
                  )}
                </div>
                <p className="spcard-desc">{sp.description}</p>
              </div>
            );
          })}
        </div>
      )}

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
    </section>
  );
}
