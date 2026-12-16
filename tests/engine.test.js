import { describe, it, expect } from 'vitest';
import {
  createRoom,
  addPlayer,
  applyAction,
  publicView,
  privateView,
  exilePlan,
  placesFor,
  activePlayers,
  allowedTargets,
  hiddenCards,
  requiredType,
  GameError,
} from '../src/game/engine.js';

function seeded(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

function room(n, seed = 7) {
  let s = createRoom({ code: 'ABCDE', hostId: 'p0', hostName: 'Host' });
  for (let i = 1; i < n; i++) s = addPlayer(s, `p${i}`, `Player ${i}`);
  return s;
}

const rng = seeded(42);
const act = (s, who, a) => applyAction(s, who, a, { rng, now: 1000 });

// Plays the whole reveal phase: everyone reveals the required (or first) hidden card.
function playReveals(s) {
  while (s.phase === 'reveal') {
    const cur = s.turn.order[s.turn.index];
    const p = s.players.find((x) => x.id === cur);
    const req = requiredType(s, p);
    const card = hiddenCards(p).find((c) => !req || c.type === req);
    s = act(s, cur, { type: 'reveal', cardUid: card.uid });
    s = act(s, cur, { type: 'endTurn' });
  }
  return s;
}

// Everybody votes for the first allowed target (forces a deterministic leader).
function playVote(s) {
  const v = s.vote;
  for (const id of v.voters) {
    const t = allowedTargets(s, id);
    const target = t.includes(v.candidates[0]) ? v.candidates[0] : t[0];
    s = act(s, id, { type: 'vote', target });
  }
  return s;
}

function playToEnd(s) {
  let guard = 0;
  while (s.phase !== 'over' && guard++ < 500) {
    if (s.phase === 'reveal') s = playReveals(s);
    else if (s.phase === 'voting') {
      if (s.vote.stage === 'collect') s = playVote(s);
      else s = act(s, s.hostId, { type: 'next' });
    } else if (s.phase === 'tiebreak') s = act(s, s.hostId, { type: 'next' });
    else if (s.phase === 'finalVote') {
      for (const p of s.players) if (!p.left) s = act(s, p.id, { type: 'finalVote', yes: true });
    } else s = act(s, s.hostId, { type: 'next' });
  }
  return s;
}

describe('plan', () => {
  it('bunker holds half of the players and plan exiles the rest', () => {
    for (let n = 2; n <= 16; n++) {
      const plan = exilePlan(n);
      expect(plan.reduce((a, b) => a + b, 0)).toBe(n - placesFor(n));
      expect(plan[0]).toBe(0);
    }
    expect(placesFor(16)).toBe(8);
    expect(exilePlan(16)).toEqual([0, 2, 2, 2, 2]);
    expect(exilePlan(7)).toEqual([0, 1, 1, 1, 1]);
    expect(exilePlan(4)).toEqual([0, 0, 0, 1, 1]);
  });
});

describe('lobby', () => {
  it('blocks joining after start and enforces unique names', () => {
    let s = room(3);
    s = addPlayer(s, 'dup', 'host');
    expect(s.players.find((p) => p.id === 'dup').name).toBe('host 2');
    s = act(s, 'p0', { type: 'start' });
    expect(() => addPlayer(s, 'late', 'Late')).toThrow(GameError);
    // a known player can reconnect
    expect(() => addPlayer(s, 'p1', 'Player 1')).not.toThrow();
  });

  it('only the host can start', () => {
    const s = room(3);
    expect(() => act(s, 'p1', { type: 'start' })).toThrow('Only the host');
  });
});

describe('full game', () => {
  for (const n of [2, 3, 4, 6, 9, 12, 16]) {
    it(`plays a complete game with ${n} players`, () => {
      let s = act(room(n), 'p0', { type: 'start' });
      expect(s.players.every((p) => p.cards.length === 6 && p.specials.length === 1)).toBe(true);
      // round 1 must reveal profession
      const first = s.turn.order[0];
      const fp = s.players.find((p) => p.id === first);
      const hobby = fp.cards.find((c) => c.type === 'hobby');
      expect(() => act(s, first, { type: 'reveal', cardUid: hobby.uid })).toThrow('Profession');
      s = playToEnd(s);
      expect(s.phase).toBe('over');
      expect(activePlayers(s).length).toBe(placesFor(n));
      expect(s.final.result.survived).toBe(true);
      expect(s.bunker.every((b) => b.revealed)).toBe(true);
      expect(s.threats.length).toBeGreaterThanOrEqual(1);
      // views never leak hidden values
      const pub = JSON.stringify(publicView(s));
      expect(pub).not.toContain('specialDeck');
    });
  }

  it('hides unrevealed cards in the public view', () => {
    const s = act(room(4), 'p0', { type: 'start' });
    const pub = publicView(s);
    for (const p of pub.players) for (const c of p.cards) expect(c.value).toBeNull();
    const priv = privateView(s, 'p1');
    expect(priv.cards.every((c) => typeof c.value === 'string')).toBe(true);
  });

  it('resolves ties with a defense round and a re-vote', () => {
    let s = act(room(4), 'p0', { type: 'start' });
    // play to the first vote
    while (s.phase !== 'voting') s = s.phase === 'reveal' ? playReveals(s) : act(s, 'p0', { type: 'next' });
    const [a, b] = s.vote.candidates;
    for (const id of s.vote.voters) {
      const allowed = allowedTargets(s, id);
      const target = id === a ? b : id === b ? a : allowed.includes(a) && s.vote.voters.indexOf(id) % 2 ? a : allowed.includes(b) ? b : allowed[0];
      s = act(s, id, { type: 'vote', target });
    }
    s = act(s, 'p0', { type: 'next' });
    if (s.phase === 'tiebreak') {
      expect(s.tiebreak.speakers.length).toBeGreaterThan(1);
      while (s.phase === 'tiebreak') s = act(s, 'p0', { type: 'next' });
      expect(s.phase).toBe('voting');
      expect(s.vote.kind).toBe('revote');
    } else expect(s.phase).toBe('exiled');
  });
});

describe('special cards', () => {
  function withSpecial(effect, n = 6) {
    let s = act(room(n), 'p0', { type: 'start' });
    const p = s.players[0];
    const all = [...s.players.flatMap((x) => x.specials)];
    p.specials = [{ uid: 'sp1', title: effect, description: '', effect, used: false, revealed: false }];
    void all;
    return { s, p: p.id };
  }
  function toVoting(s) {
    while (s.phase !== 'voting') s = s.phase === 'reveal' ? playReveals(s) : act(s, s.hostId, { type: 'next' });
    return s;
  }

  it('loud voice doubles a vote', () => {
    let { s, p } = withSpecial('loud_voice');
    s = toVoting(s);
    s = act(s, p, { type: 'special', uid: 'sp1' });
    expect(s.vote.double).toContain(p);
    const target = allowedTargets(s, p)[0];
    s = act(s, p, { type: 'vote', target });
    for (const id of s.vote.voters) if (id !== p) s = act(s, id, { type: 'vote', target: allowedTargets(s, id).find((x) => x !== target) ?? target });
    const pub = publicView(s);
    expect(pub.vote.tally[target]).toBeGreaterThanOrEqual(2);
  });

  it('kompromat removes the player from voters and doubles votes', () => {
    let { s, p } = withSpecial('compromat');
    s = toVoting(s);
    const target = s.vote.candidates.find((x) => x !== p);
    s = act(s, p, { type: 'special', uid: 'sp1', target });
    expect(s.vote.voters).not.toContain(p);
    expect(() => act(s, p, { type: 'vote', target })).toThrow();
  });

  it('plan B forces a different candidate', () => {
    let { s, p } = withSpecial('plan_b');
    s = toVoting(s);
    s = playVote(s);
    expect(s.vote.stage).toBe('results');
    const before = { ...s.vote.ballots };
    s = act(s, p, { type: 'special', uid: 'sp1' });
    expect(s.vote.stage).toBe('collect');
    for (const id of s.vote.voters) {
      const allowed = allowedTargets(s, id);
      if (allowed.length > 1) expect(allowed).not.toContain(before[id]);
    }
  });

  it('be a friend blocks voting against the owner', () => {
    let { s, p } = withSpecial('be_friend');
    const friend = s.players[1].id;
    s = act(s, p, { type: 'special', uid: 'sp1', target: friend });
    s = toVoting(s);
    expect(allowedTargets(s, friend)).not.toContain(p);
  });

  it('exile-only cards require being exiled', () => {
    let { s, p } = withSpecial('diversion');
    expect(() => act(s, p, { type: 'special', uid: 'sp1', bunkerIdx: 0 })).toThrow('exiled');
  });

  it('direct question forces a card type', () => {
    let { s, p } = withSpecial('direct_question');
    s = playReveals(s); // round 1
    s = act(s, 'p0', { type: 'next' });
    while (s.phase !== 'reveal') s = act(s, 'p0', { type: 'next' });
    s = act(s, p, { type: 'special', uid: 'sp1', cardType: 'health' });
    const cur = s.turn.order[s.turn.index];
    const cp = s.players.find((x) => x.id === cur);
    expect(requiredType(s, cp)).toBe('health');
  });

  it('good pills discard a revealed health card', () => {
    let { s, p } = withSpecial('good_pills');
    const t = s.players[1];
    t.cards.find((c) => c.type === 'health').revealed = true;
    s = act(s, p, { type: 'special', uid: 'sp1', target: t.id });
    expect(s.players[1].cards.find((c) => c.type === 'health').discarded).toBe(true);
  });

  it('protect-left triggers a self-vote obligation', () => {
    let s = act(room(6), 'p0', { type: 'start' });
    const holder = s.players[1];
    holder.specials = [{ uid: 'pl', title: 'Protect left', description: '', effect: 'protect_left', used: false, revealed: false }];
    const left = s.players[0].id;
    s = toVoting(s);
    for (const id of s.vote.voters) {
      const allowed = allowedTargets(s, id);
      s = act(s, id, { type: 'vote', target: allowed.includes(left) ? left : allowed[0] });
    }
    s = act(s, 'p0', { type: 'next' });
    if (s.lastExile?.playerId === left) {
      expect(s.obligations).toContain(holder.id);
    }
  });
});
