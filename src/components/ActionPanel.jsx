import { useState } from 'react';
import { Timer, TYPE_ICON, typeLabel } from './ui.jsx';
import { nameOf } from './PlayerBoard.jsx';

function HostBar({ children }) {
  return (
    <div className="hostbar">
      <span className="hostbar-label">Host</span>
      {children}
    </div>
  );
}

function VoteCollect({ pub, me, send, isHost }) {
  const v = pub.vote;
  const amVoter = v.voters.includes(me.id);
  const allowed = new Set(me.allowed || []);
  const mine = me.myBallot;
  return (
    <>
      <h2 className="ap-title">{v.kind === 'revote' ? 'Re-vote' : 'Vote: who leaves?'}</h2>
      <p className="ap-sub">
        {v.planB && 'Plan B: choose a different candidate than before. '}
        {amVoter ? (mine ? `You voted for ${nameOf(pub, mine)}. You can still change it.` : 'Tap a player to vote. Votes are secret until everyone has voted.') : 'You are not voting this time.'}
      </p>
      {amVoter && (
        <div className="vote-grid">
          {v.candidates.map((id) => {
            const ok = allowed.has(id);
            return (
              <button key={id} className={`vote-btn ${mine === id ? 'on' : ''}`} disabled={!ok} onClick={() => send({ type: 'vote', target: id })}>
                <span>{nameOf(pub, id)}</span>
                {id === me.id && <small>you</small>}
                {!ok && id !== me.id && <small>blocked</small>}
              </button>
            );
          })}
        </div>
      )}
      <div className="progress-line">
        <div className="progress">
          <div style={{ width: `${(v.cast.length / Math.max(1, v.voters.length)) * 100}%` }} />
        </div>
        <span>
          {v.cast.length}/{v.voters.length} voted
        </span>
      </div>
      {pub.obligations.includes(me.id) && <p className="warn">Your protection card triggered: you must vote against yourself.</p>}
      {isHost && (
        <HostBar>
          <button className="btn btn-sm" onClick={() => send({ type: 'closeVoting' })}>
            Close vote now
          </button>
        </HostBar>
      )}
    </>
  );
}

function VoteResults({ pub, send, isHost }) {
  const v = pub.vote;
  const rows = [...v.candidates].sort((a, b) => v.tally[b] - v.tally[a]);
  const max = Math.max(1, ...Object.values(v.tally));
  const top = v.tally[rows[0]];
  const leaders = rows.filter((id) => v.tally[id] === top);
  return (
    <>
      <h2 className="ap-title">Results</h2>
      <div className="tally">
        {rows.map((id) => {
          const voters = Object.entries(v.ballots)
            .filter(([, t]) => t === id)
            .map(([voter]) => nameOf(pub, voter) + (v.double.includes(voter) ? ' ×2' : '') + (v.discredited.includes(voter) ? ' (void)' : ''));
          return (
            <div key={id} className={`tally-row ${v.tally[id] === top ? 'lead' : ''}`}>
              <div className="tally-name">
                {nameOf(pub, id)}
                {v.compromat.some((c) => c.target === id) && <small> · kompromat ×2</small>}
              </div>
              <div className="tally-bar">
                <div style={{ width: `${(v.tally[id] / max) * 100}%` }} />
              </div>
              <div className="tally-num">{v.tally[id]}</div>
              {voters.length > 0 && <div className="tally-voters">{voters.join(', ')}</div>}
            </div>
          );
        })}
      </div>
      <p className="ap-sub">
        {leaders.length > 1
          ? v.kind === 'revote'
            ? 'Still a tie — the exile will be drawn by lot.'
            : 'Tie! The tied players get a final word, then a re-vote.'
          : `${nameOf(pub, leaders[0])} will be exiled. Last chance for special cards!`}
      </p>
      {isHost ? (
        <HostBar>
          <button className="btn btn-primary btn-sm" onClick={() => send({ type: 'next' })}>
            {leaders.length > 1 && v.kind !== 'revote' ? 'Go to final words' : 'Confirm exile'}
          </button>
        </HostBar>
      ) : (
        <p className="muted small">Waiting for the host to confirm…</p>
      )}
    </>
  );
}

export default function ActionPanel({ pub, me, send, isHost, offset }) {
  const [confirmRestart, setConfirmRestart] = useState(false);
  if (!me) return null;
  const meP = pub.players.find((p) => p.id === me.id);
  const banners = (
    <>
      {pub.silence && <div className="banner banner-silence">🤫 Silence! Nobody speaks until the end of this round — gestures only.</div>}
      {pub.forcedType && pub.phase === 'reveal' && (
        <div className="banner">
          ❓ Direct question: everyone reveals {TYPE_ICON[pub.forcedType]} {typeLabel(pub.forcedType)} this round.
        </div>
      )}
      {meP?.exiled && !['over'].includes(pub.phase) && (
        <div className="banner banner-exiled">You are exiled. Keep arguing — {pub.lastExile?.playerId === me.id && pub.settings.lastExiledVotes ? 'you still vote in the next vote' : 'you vote in the final'} — and you may play exile cards.</div>
      )}
    </>
  );

  let body = null;
  switch (pub.phase) {
    case 'reveal': {
      const cur = pub.turn.current;
      const mine = cur === me.id;
      body = (
        <>
          <h2 className="ap-title">{mine ? 'Your turn' : `${nameOf(pub, cur)}'s turn`}</h2>
          {mine && !pub.turn.revealed && (
            <p className="ap-sub">
              Pick one of your hidden cards below and reveal it
              {me.required ? (
                <>
                  {' '}
                  — this turn it must be your <b>{typeLabel(me.required)}</b>
                </>
              ) : (
                ''
              )}
              .
            </p>
          )}
          {mine && pub.turn.revealed && <p className="ap-sub">Now convince everyone why the bunker needs you.</p>}
          {!mine && <p className="ap-sub">{pub.turn.revealed ? 'Listen to their pitch.' : 'Waiting for them to reveal a card…'}</p>}
          <Timer timer={pub.timer} offset={offset} />
          {mine && pub.turn.revealed && (
            <button className="btn btn-primary btn-block" onClick={() => send({ type: 'endTurn' })}>
              I'm done — next player
            </button>
          )}
          <div className="turn-strip">
            {pub.turn.order.map((id, i) => (
              <span key={id} className={i < pub.turn.index ? 'done' : i === pub.turn.index ? 'now' : ''}>
                {nameOf(pub, id)}
              </span>
            ))}
          </div>
          {isHost && !mine && (
            <HostBar>
              {!pub.turn.revealed && (
                <button className="btn btn-sm" onClick={() => send({ type: 'revealRandom' })}>
                  Reveal random card for them
                </button>
              )}
              <button className="btn btn-sm" onClick={() => send({ type: 'next' })}>
                {pub.turn.revealed ? 'Next player' : 'Skip turn'}
              </button>
            </HostBar>
          )}
        </>
      );
      break;
    }
    case 'discussion':
      body = (
        <>
          <h2 className="ap-title">Discussion</h2>
          <p className="ap-sub">
            {pub.needed > 0
              ? `Who does the bunker not need? ${pub.needed} player${pub.needed > 1 ? 's' : ''} will be voted out this round.`
              : 'No vote this round. Get to know each other — and find the weak links.'}
          </p>
          <Timer timer={pub.timer} offset={offset} />
          {isHost && (
            <HostBar>
              <button className="btn btn-primary btn-sm" onClick={() => send({ type: 'next' })}>
                {pub.needed > 0 ? 'Start the vote' : pub.round >= pub.rounds ? 'Close the bunker' : `Start round ${pub.round + 1}`}
              </button>
              <button className="btn btn-sm" onClick={() => send({ type: 'timer', sec: pub.settings.discussSec || 60, label: 'Discussion' })}>
                Restart timer
              </button>
            </HostBar>
          )}
        </>
      );
      break;
    case 'voting':
      body = pub.vote.stage === 'collect' ? <VoteCollect pub={pub} me={me} send={send} isHost={isHost} /> : <VoteResults pub={pub} send={send} isHost={isHost} />;
      break;
    case 'tiebreak': {
      const cur = pub.tiebreak.speakers[pub.tiebreak.index];
      body = (
        <>
          <h2 className="ap-title">Tie — final words</h2>
          <p className="ap-sub">
            {cur === me.id ? 'Your last chance: defend yourself!' : `${nameOf(pub, cur)} defends themselves.`} Then everyone re-votes between{' '}
            {pub.tiebreak.speakers.map((id) => nameOf(pub, id)).join(' and ')}.
          </p>
          <Timer timer={pub.timer} offset={offset} />
          {(cur === me.id || isHost) && (
            <button className="btn btn-primary btn-block" onClick={() => send({ type: 'endTurn' })}>
              {cur === me.id ? "I'm done" : 'Next speaker'}
            </button>
          )}
        </>
      );
      break;
    }
    case 'exiled': {
      const ex = pub.players.find((p) => p.id === pub.lastExile?.playerId);
      body = (
        <>
          <div className="exile-card">
            <div className="eyebrow danger">{pub.lastExile?.left ? 'Left the game' : 'Exiled'}</div>
            <h2>{ex?.name}</h2>
            {pub.lastExile?.byLot && <p className="muted">Fate decided — drawn by lot.</p>}
            <div className="exile-cards">
              {ex?.cards.map((c) => (
                <span key={c.uid} className={`chip t-${c.type}`}>
                  {TYPE_ICON[c.type]} {c.value}
                </span>
              ))}
            </div>
          </div>
          <p className="ap-sub">{pub.needed > 0 ? `${pub.needed} more to go this round.` : pub.round >= pub.rounds ? 'The doors are about to close.' : 'The round is over.'}</p>
          {isHost && (
            <HostBar>
              <button className="btn btn-primary btn-sm" onClick={() => send({ type: 'next' })}>
                {pub.needed > 0 ? 'Next vote' : pub.round >= pub.rounds ? 'Close the bunker' : `Start round ${pub.round + 1}`}
              </button>
            </HostBar>
          )}
        </>
      );
      break;
    }
    case 'final':
      body = (
        <>
          <h2 className="ap-title">The doors close</h2>
          <p className="ap-sub">
            Everyone inside has shown all their cards. Read the <b>threats</b> in the Bunker tab and argue: can this group survive them?
            Exiles — make your case too.
          </p>
          <Timer timer={pub.timer} offset={offset} />
          {isHost && (
            <HostBar>
              <button className="btn btn-primary btn-sm" onClick={() => send({ type: 'next' })}>
                Start the final vote
              </button>
            </HostBar>
          )}
        </>
      );
      break;
    case 'finalVote': {
      const mineV = me.myFinal;
      body = (
        <>
          <h2 className="ap-title">Final vote</h2>
          <p className="ap-sub">Be honest: with these people, cards and bunker, will the group inside survive the threats?</p>
          <div className="final-btns">
            <button className={`btn btn-lg ${mineV === true ? 'btn-ok' : ''}`} onClick={() => send({ type: 'finalVote', yes: true })}>
              ✔ They survive
            </button>
            <button className={`btn btn-lg ${mineV === false ? 'btn-danger' : ''}`} onClick={() => send({ type: 'finalVote', yes: false })}>
              ✖ They perish
            </button>
          </div>
          <div className="progress-line">
            <div className="progress">
              <div style={{ width: `${(pub.final.cast.length / Math.max(1, pub.final.voters.length)) * 100}%` }} />
            </div>
            <span>
              {pub.final.cast.length}/{pub.final.voters.length} voted
            </span>
          </div>
          {isHost && (
            <HostBar>
              <button className="btn btn-sm" onClick={() => send({ type: 'closeVoting' })}>
                Close vote now
              </button>
            </HostBar>
          )}
        </>
      );
      break;
    }
    case 'over': {
      const r = pub.final?.result;
      const inside = pub.players.filter((p) => !p.exiled);
      const amInside = !meP?.exiled;
      body = (
        <>
          <div className={`result ${r?.survived ? 'win' : 'lose'}`}>
            <div className="eyebrow">Game over</div>
            <h2>{r?.survived ? 'The bunker survives' : 'The bunker falls'}</h2>
            <p>
              {r?.yes} voted “survive”, {r?.no} voted “perish”.
            </p>
            <p className="muted">Inside: {inside.map((p) => p.name).join(', ')}</p>
            <p className="result-me">
              {amInside ? (r?.survived ? 'You made it. Humanity has a future.' : 'You got in… but it was not enough.') : r?.survived ? 'You were left outside. Maybe next time.' : "The bunker didn't make it — the exiles have the last laugh."}
            </p>
          </div>
          {isHost && (
            <HostBar>
              <button className="btn btn-primary btn-sm" onClick={() => setConfirmRestart(true)}>
                New game, same players
              </button>
            </HostBar>
          )}
          {confirmRestart && (
            <div className="confirm-inline">
              <span>Back to the lobby with everyone?</span>
              <button className="btn btn-sm btn-ghost" onClick={() => setConfirmRestart(false)}>
                Cancel
              </button>
              <button className="btn btn-sm btn-primary" onClick={() => send({ type: 'restart' })}>
                Yes
              </button>
            </div>
          )}
        </>
      );
      break;
    }
    default:
      body = null;
  }

  return (
    <div className={`action-panel phase-${pub.phase}`}>
      {banners}
      {body}
    </div>
  );
}
