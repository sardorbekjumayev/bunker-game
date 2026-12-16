import { useState } from 'react';
import { Check, DoorClosed, Gavel, Hand, Megaphone, RotateCcw, Skull, Trophy, VolumeX } from 'lucide-react';
import { Avatar, TypeIcon, nameOf, typeLabel } from './ui.jsx';

function Progress({ done, total, label }) {
  return (
    <div className="progress-line">
      <div className="progress">
        <div style={{ width: `${(done / Math.max(1, total)) * 100}%` }} />
      </div>
      <span>
        {done}/{total} {label}
      </span>
    </div>
  );
}

function Speaker({ pub, id, verb }) {
  const p = pub.players.find((x) => x.id === id);
  if (!p) return null;
  const fresh = p.cards.filter((c) => c.revealed && c.round === pub.round);
  return (
    <div className="speaker">
      <Avatar name={p.name} bot={p.bot} size={52} />
      <div>
        <div className="speaker-name">{p.name}</div>
        <div className="muted small">{verb}</div>
        {fresh.length > 0 && (
          <div className="prow-cards">
            {fresh.map((c) => (
              <span key={c.uid} className="chip fresh">
                <TypeIcon type={c.type} size={12} /> {c.value}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Voting({ pub, me, send }) {
  const v = pub.vote;
  const [pick, setPick] = useState(null);
  const amVoter = v.voters.includes(me.id);
  const mine = me.myBallot;
  const allowed = new Set(me.allowed || []);
  return (
    <>
      <h3 className="ac-title">
        <Gavel size={18} /> {v.kind === 'revote' ? 'Re-vote between the tied players' : 'Who stays outside?'}
      </h3>
      <p className="ac-sub">
        {v.planB && 'Plan B: pick someone other than last time. '}
        {!amVoter
          ? 'You are not voting this time. Watch the count.'
          : mine
            ? `You voted against ${nameOf(pub, mine)}. Your vote is locked.`
            : 'Pick a player, then confirm. You get one vote and cannot change it.'}
      </p>
      <div className="vote-grid">
        {v.candidates.map((id) => {
          const p = pub.players.find((x) => x.id === id);
          const ok = amVoter && !mine && allowed.has(id);
          return (
            <button
              key={id}
              className={`vote-btn ${pick === id ? 'on' : ''} ${mine === id ? 'cast' : ''}`}
              disabled={!ok}
              onClick={() => setPick(pick === id ? null : id)}
              aria-pressed={pick === id}
            >
              <Avatar name={p?.name} bot={p?.bot} size={30} />
              <span className="vote-name">{p?.name}</span>
              {id === me.id && <small>you</small>}
              {mine === id && <Check size={16} />}
            </button>
          );
        })}
      </div>
      {pick && !mine && (
        <button
          className="btn btn-gold btn-block"
          onClick={async () => {
            if ((await send({ type: 'vote', target: pick })) !== false) setPick(null);
          }}
        >
          Vote against {nameOf(pub, pick)}
        </button>
      )}
      <Progress done={v.cast.length} total={v.voters.length} label="voted" />
      {pub.obligations.includes(me.id) && <p className="warn">Your protection card triggered: you must vote against yourself.</p>}
    </>
  );
}

function Results({ pub }) {
  const v = pub.vote;
  const rows = [...v.candidates].sort((a, b) => v.tally[b] - v.tally[a]);
  const max = Math.max(1, ...Object.values(v.tally));
  const top = v.tally[rows[0]];
  const leaders = rows.filter((id) => v.tally[id] === top);
  return (
    <>
      <h3 className="ac-title">
        <Gavel size={18} /> The count
      </h3>
      <div className="tally">
        {rows.map((id) => {
          const voters = Object.entries(v.ballots)
            .filter(([, t]) => t === id)
            .map(([voter]) => nameOf(pub, voter) + (v.double.includes(voter) ? ' ×2' : '') + (v.discredited.includes(voter) ? ' (void)' : ''));
          return (
            <div key={id} className={`tally-row ${v.tally[id] === top && top > 0 ? 'lead' : ''}`}>
              <span className="tally-name">{nameOf(pub, id)}</span>
              <span className="tally-bar">
                <span style={{ width: `${(v.tally[id] / max) * 100}%` }} />
              </span>
              <span className="tally-num">{v.tally[id]}</span>
              {voters.length > 0 && <span className="tally-voters">{voters.join(', ')}</span>}
            </div>
          );
        })}
      </div>
      <p className="ac-sub strong">
        {top === 0
          ? 'Nobody voted. Fate picks one of them by lot.'
          : leaders.length > 1
            ? v.kind === 'revote'
              ? 'Still a tie. The exile is drawn by lot.'
              : 'A tie. Each tied player gets a short defence, then everyone re-votes between them.'
            : `${nameOf(pub, leaders[0])} has the most votes and will be eliminated.`}
      </p>
    </>
  );
}

export default function ActionCard({ pub, me, send, isHost }) {
  const [confirmRestart, setConfirmRestart] = useState(false);
  if (!me) return null;
  const meP = pub.players.find((p) => p.id === me.id);
  const active = pub.players.filter((p) => !p.exiled);
  let body = null;

  switch (pub.phase) {
    case 'reveal':
      body = (
        <>
          <h3 className="ac-title">
            <Hand size={18} /> {me.canOpen ? 'Open one of your cards' : meP?.exiled ? 'The others are opening cards' : 'Card opened'}
          </h3>
          <p className="ac-sub">
            {me.canOpen
              ? me.required
                ? `This round everyone opens their ${typeLabel(me.required)}. Tap it in Your cards.`
                : 'Choose what to show the group. If time runs out, a random card opens for you.'
              : meP?.exiled
                ? 'You are out of the bunker race, but you can still talk.'
                : 'Waiting for the others. Introductions start as soon as everyone has opened a card.'}
          </p>
          <Progress done={pub.opened?.length || 0} total={active.length} label="opened" />
        </>
      );
      break;
    case 'speech': {
      const cur = pub.turn.current;
      const mine = cur === me.id;
      body = (
        <>
          <h3 className="ac-title">
            <Megaphone size={18} /> {mine ? 'Your turn: make your case' : 'Introductions'}
          </h3>
          <Speaker pub={pub} id={cur} verb={mine ? 'Explain why the bunker needs you.' : 'is making their case'} />
          {mine && (
            <button className="btn btn-gold btn-block" onClick={() => send({ type: 'endTurn' })}>
              <Check size={16} /> I'm done speaking
            </button>
          )}
          <div className="queue" aria-label="Speaking order">
            {pub.turn.order.map((id, i) => (
              <span key={id} className={i < pub.turn.index ? 'done' : i === pub.turn.index ? 'now' : ''}>
                {nameOf(pub, id)}
              </span>
            ))}
          </div>
        </>
      );
      break;
    }
    case 'discussion': {
      const amReady = pub.ready.includes(me.id);
      const online = active.filter((p) => p.connected);
      body = (
        <>
          <h3 className="ac-title">
            <Megaphone size={18} /> Open discussion
          </h3>
          <p className="ac-sub">
            {pub.needed > 0
              ? `${pub.needed} ${pub.needed > 1 ? 'players' : 'player'} will be voted out when the discussion ends.`
              : pub.round >= pub.rounds
                ? 'Last words before the doors close.'
                : 'No vote this round. Ask questions and find the weak links.'}
          </p>
          {!meP?.exiled && (
            <button className={`btn btn-block ${amReady ? 'btn-ghost' : 'btn-gold'}`} onClick={() => send({ type: 'ready' })}>
              {amReady ? 'Not ready yet' : pub.needed > 0 ? 'Ready to vote' : 'Ready for the next round'}
            </button>
          )}
          <Progress done={pub.ready.length} total={online.length} label="ready" />
        </>
      );
      break;
    }
    case 'voting':
      body = pub.vote.stage === 'collect' ? <Voting key={`${pub.vote.kind}-${pub.vote.planB}`} pub={pub} me={me} send={send} /> : <Results pub={pub} />;
      break;
    case 'tiebreak': {
      const cur = pub.tiebreak.speakers[pub.tiebreak.index];
      body = (
        <>
          <h3 className="ac-title">
            <Gavel size={18} /> Tie: last words
          </h3>
          <Speaker pub={pub} id={cur} verb={cur === me.id ? 'Defend yourself.' : 'is defending themselves'} />
          <p className="ac-sub">Then everyone re-votes between {pub.tiebreak.speakers.map((id) => nameOf(pub, id)).join(' and ')}.</p>
          {cur === me.id && (
            <button className="btn btn-gold btn-block" onClick={() => send({ type: 'endTurn' })}>
              <Check size={16} /> I'm done
            </button>
          )}
        </>
      );
      break;
    }
    case 'exiled': {
      const ex = pub.players.find((p) => p.id === pub.lastExile?.playerId);
      body = (
        <div className="elim">
          <Avatar name={ex?.name} bot={ex?.bot} size={60} />
          <div className="elim-main">
            <div className="elim-kicker">
              <Skull size={14} /> {pub.lastExile?.left ? 'Left the game' : pub.lastExile?.byLot ? 'Eliminated by lot' : 'Eliminated'}
            </div>
            <div className="elim-name">{ex?.id === me.id ? 'You are out' : ex?.name}</div>
            <div className="prow-cards">
              {ex?.cards.map((c) => (
                <span key={c.uid} className="chip">
                  <TypeIcon type={c.type} size={12} /> {c.value}
                </span>
              ))}
            </div>
          </div>
        </div>
      );
      break;
    }
    case 'final':
      body = (
        <>
          <h3 className="ac-title">
            <DoorClosed size={18} /> The doors are closed
          </h3>
          <p className="ac-sub">
            Inside: {active.map((p) => p.name).join(', ')}. Every card is open and the threats are on the disaster card. Can this group
            survive them? The final vote starts when the timer ends.
          </p>
        </>
      );
      break;
    case 'finalVote': {
      const mineV = me.myFinal;
      body = (
        <>
          <h3 className="ac-title">
            <DoorClosed size={18} /> Will they survive?
          </h3>
          <p className="ac-sub">Everyone votes, the eliminated players too. A majority or a tie means the group survives.</p>
          <div className="final-btns">
            <button className={`btn btn-lg ${mineV === true ? 'btn-ok' : ''}`} disabled={mineV != null} onClick={() => send({ type: 'finalVote', yes: true })}>
              They survive
            </button>
            <button className={`btn btn-lg ${mineV === false ? 'btn-danger' : ''}`} disabled={mineV != null} onClick={() => send({ type: 'finalVote', yes: false })}>
              They perish
            </button>
          </div>
          <Progress done={pub.final.cast.length} total={pub.final.voters.length} label="voted" />
        </>
      );
      break;
    }
    case 'over': {
      const r = pub.final?.result;
      const inside = pub.players.filter((p) => !p.exiled);
      const out = pub.players.filter((p) => p.exiled);
      body = (
        <div className={`result ${r?.survived ? 'win' : 'lose'}`}>
          <Trophy size={28} />
          <h3 className="result-title">{r?.survived ? 'The bunker survives' : 'The bunker falls'}</h3>
          <p className="muted small">
            {r?.yes} voted they survive, {r?.no} voted they perish.
          </p>
          <div className="result-cols">
            <div>
              <div className="result-h">Survived ({inside.length})</div>
              {inside.map((p) => (
                <div key={p.id} className="result-p">
                  <Avatar name={p.name} bot={p.bot} size={24} /> {p.name}
                </div>
              ))}
            </div>
            <div>
              <div className="result-h">Eliminated ({out.length})</div>
              {out.map((p) => (
                <div key={p.id} className="result-p out">
                  <Avatar name={p.name} bot={p.bot} size={24} dim /> {p.name}
                </div>
              ))}
            </div>
          </div>
          {isHost &&
            (confirmRestart ? (
              <div className="row-gap">
                <button className="btn btn-ghost btn-sm" onClick={() => setConfirmRestart(false)}>
                  Cancel
                </button>
                <button className="btn btn-gold btn-sm" onClick={() => send({ type: 'restart' })}>
                  Back to the lobby
                </button>
              </div>
            ) : (
              <button className="btn btn-gold" onClick={() => setConfirmRestart(true)}>
                <RotateCcw size={16} /> Play again with this group
              </button>
            ))}
        </div>
      );
      break;
    }
    default:
      body = null;
  }

  return (
    <section className={`panel action ac-${pub.phase}`} aria-label="What to do now">
      {pub.silence && (
        <div className="note note-silence">
          <VolumeX size={14} /> Silence until the end of this round. Gestures only.
        </div>
      )}
      {pub.forcedType && pub.phase === 'reveal' && (
        <div className="note">
          Direct question: everyone opens <TypeIcon type={pub.forcedType} size={13} /> {typeLabel(pub.forcedType)} this round.
        </div>
      )}
      {meP?.exiled && pub.phase !== 'over' && pub.phase !== 'exiled' && (
        <div className="note note-out">
          You are eliminated.{' '}
          {pub.lastExile?.playerId === me.id && pub.settings.lastExiledVotes ? 'You still vote once more.' : 'You vote again in the final.'} Exile cards are
          still yours to play.
        </div>
      )}
      {body}
    </section>
  );
}
