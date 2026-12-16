import { useState } from 'react';
import { EXILE_ONLY_EFFECTS, PASSIVE_EFFECTS, TYPES, VOTE_EFFECTS } from '../game/engine.js';
import { Modal, TypeIcon, typeLabel } from './ui.jsx';

export function canPlay(sp, pub, meP) {
  if (sp.used) return { ok: false, reason: 'Already used' };
  if (PASSIVE_EFFECTS.includes(sp.effect)) return { ok: false, reason: 'Passive — triggers automatically' };
  if (['lobby', 'over', 'finalVote'].includes(pub.phase)) return { ok: false, reason: 'Not now' };
  const exOnly = EXILE_ONLY_EFFECTS.includes(sp.effect);
  if (exOnly && !meP.exiled) return { ok: false, reason: 'Only after you are exiled' };
  if (!exOnly && meP.exiled) return { ok: false, reason: 'Exiles can only play exile cards' };
  if (pub.phase === 'final' && !exOnly) return { ok: false, reason: 'Too late — the doors are closed' };
  if (VOTE_EFFECTS.includes(sp.effect) && pub.phase !== 'voting') return { ok: false, reason: 'Only during a vote' };
  if (sp.effect === 'plan_b' && !pub.vote?.cast.length) return { ok: false, reason: 'Wait until someone votes' };
  if (['loud_voice'].includes(sp.effect) && !pub.vote?.voters.includes(meP.id)) return { ok: false, reason: 'You are not voting' };
  return { ok: true };
}

const hasRevealed = (p, type) => p.cards.some((c) => c.type === type && c.revealed && !c.discarded);

function neighbour(pub, myId, side) {
  const table = pub.players.filter((p) => !p.left);
  const i = table.findIndex((p) => p.id === myId);
  const step = side === 'left' ? -1 : 1;
  for (let k = 1; k < table.length; k++) {
    const p = table[(i + step * k + table.length * k) % table.length];
    if (p.id === myId) return null;
    if (!p.exiled) return p;
  }
  return null;
}

export default function SpecialModal({ sp, pub, myId, onPlay, onClose }) {
  const [choice, setChoice] = useState(null);
  const others = pub.players.filter((p) => !p.left && p.id !== myId);
  let kind = 'none';
  let options = [];
  let prompt = '';

  switch (sp.effect) {
    case 'be_friend':
      kind = 'target';
      prompt = 'Who can no longer vote against you?';
      options = others.filter((p) => !p.exiled);
      break;
    case 'expired_pills':
    case 'good_pills':
      kind = 'target';
      prompt = 'Whose revealed health card?';
      options = pub.players.filter((p) => !p.left && hasRevealed(p, 'health'));
      break;
    case 'fake_diploma':
      kind = 'target';
      prompt = 'Whose revealed profession?';
      options = pub.players.filter((p) => !p.left && hasRevealed(p, 'profession'));
      break;
    case 'need_more':
      kind = 'target';
      prompt = 'Take a baggage card from…';
      options = others.filter((p) => p.cards.some((c) => c.type === 'goods' && !c.discarded));
      break;
    case 'compromat':
      kind = 'target';
      prompt = 'Votes against whom are doubled?';
      options = pub.players.filter((p) => pub.vote?.candidates.includes(p.id));
      break;
    case 'discredit':
      kind = 'target';
      prompt = "Whose vote doesn't count?";
      options = pub.players.filter((p) => pub.vote?.voters.includes(p.id));
      break;
    case 'took_with_me':
    case 'diversion':
    case 'light_on':
      kind = 'bunker';
      prompt = 'Which revealed bunker card?';
      options = pub.bunker.filter((b) => b.revealed && b.status === 'in');
      break;
    case 'direct_question':
      kind = 'type';
      prompt = 'Which card type must everyone reveal this round?';
      options = TYPES;
      break;
    case 'swap_goods':
    case 'swap_bio':
      kind = 'side';
      prompt = 'Swap with the player on your…';
      options = ['left', 'right'].map((side) => ({ side, p: neighbour(pub, myId, side) })).filter((x) => x.p);
      break;
    default:
      kind = 'none';
  }

  const payload = () => {
    if (kind === 'target') return { target: choice };
    if (kind === 'bunker') return { bunkerIdx: choice };
    if (kind === 'type') return { cardType: choice };
    if (kind === 'side') return { side: choice };
    return {};
  };
  const ready = kind === 'none' || choice != null;

  return (
    <Modal
      title={sp.title}
      onClose={onClose}
      actions={
        <>
          <button className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-gold" disabled={!ready} onClick={() => onPlay({ type: 'special', uid: sp.uid, ...payload() })}>
            Play card
          </button>
        </>
      }
    >
      <p className="sp-desc">{sp.description}</p>
      {kind !== 'none' && <p className="muted">{prompt}</p>}
      {kind !== 'none' && options.length === 0 && <p className="warn">No valid choice right now.</p>}
      <div className="choice-list">
        {kind === 'target' &&
          options.map((p) => (
            <button key={p.id} className={`choice ${choice === p.id ? 'on' : ''}`} onClick={() => setChoice(p.id)}>
              {p.name}
              {p.exiled && <span className="muted"> · exiled</span>}
            </button>
          ))}
        {kind === 'bunker' &&
          options.map((b) => (
            <button key={b.idx} className={`choice ${choice === b.idx ? 'on' : ''}`} onClick={() => setChoice(b.idx)}>
              {b.title}
            </button>
          ))}
        {kind === 'type' &&
          options.map((t) => (
            <button key={t} className={`choice ${choice === t ? 'on' : ''}`} onClick={() => setChoice(t)}>
              <TypeIcon type={t} size={14} /> {typeLabel(t)}
            </button>
          ))}
        {kind === 'side' &&
          options.map(({ side, p }) => (
            <button key={side} className={`choice ${choice === side ? 'on' : ''}`} onClick={() => setChoice(side)}>
              {side === 'left' ? '← Left' : 'Right →'}: {p.name}
            </button>
          ))}
      </div>
    </Modal>
  );
}
