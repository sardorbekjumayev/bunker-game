import { describe, it, expect } from 'vitest';
import {
  createRoom,
  addPlayer,
  applyAction,
  publicView,
  privateView,
  exilePlan,
  activePlayers,
  allowedTargets,
  hiddenCards,
  requiredType,
  sanitizeSettings,
  tick,
  GameError,
  RESULTS_SEC,
  EXILE_SEC,
} from '../src/game/engine.js';

function seeded(seed = 1) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

const rng = seeded(42);
let clock = 1_000_000;
const act = (s, who, a) => applyAction(s, who, a, { rng, now: clock });
// Moves the clock forward and lets the engine react, like the host's interval does.
const wait = (s, sec) => {
  clock += sec * 1000;
  return tick(s, { now: clock, rng });
};
const expire = (s) => wait(s, Math.max(0, (s.timer.endsAt - clock) / 1000) + 0.01);

function room(n, settings = {}) {
  let s = createRoom({ code: 'ABCDE', hostId: 'p0', hostName: 'Host', settings: { maxPlayers: 16, survivors: Math.max(1, Math.floor(n / 2)), ...settings } });
  for (let i = 1; i < n; i++) s = addPlayer(s, `p${i}`, `Player ${i}`);
  return s;
}

const openFirst = (s, id) => {
  const p = s.players.find((x) => x.id === id);
  const req = requiredType(s, p);
  return act(s, id, { type: 'reveal', cardUid: hiddenCards(p).find((c) => !req || c.type === req).uid });
};

// Plays the game with real actions where possible and lets timers do the rest.
function playToEnd(s) {
  for (let guard = 0; s.phase !== 'over' && guard < 2000; guard++) {
    if (s.phase === 'reveal') {
      for (const p of activePlayers(s)) if (s.phase === 'reveal' && !s.opened.includes(p.id)) s = openFirst(s, p.id);
    } else if (s.phase === 'speech') s = act(s, s.turn.order[s.turn.index], { type: 'endTurn' });
    else if (s.phase === 'tiebreak') s = act(s, s.tiebreak.speakers[s.tiebreak.index], { type: 'endTurn' });
    else if (s.phase === 'discussion') for (const p of activePlayers(s)) s.phase === 'discussion' && (s = act(s, p.id, { type: 'ready' }));
    else if (s.phase === 'voting' && s.vote.stage === 'collect') {
      const target = s.vote.candidates[0];
      for (const id of s.vote.voters) {
        if (s.phase !== 'voting' || s.vote.stage !== 'collect') break;
        const t = allowedTargets(s, id);
        s = act(s, id, { type: 'vote', target: t.includes(target) ? target : t[0] });
      }
    } else if (s.phase === 'finalVote') for (const p of s.players) s.phase === 'finalVote' && !p.left && (s = act(s, p.id, { type: 'finalVote', yes: true }));
    else s = expire(s);
  }
  return s;
}

describe('settings', () => {
  it('lets the creator choose the bunker capacity', () => {
    expect(exilePlan(6, 3)).toEqual([0, 0, 1, 1, 1]);
    expect(exilePlan(16, 2)).toEqual([0, 3, 3, 4, 4]);
    const s = room(6, { survivors: 2 });
    expect(publicView(s).places).toBe(2);
  });

  it('rejects a capacity that does not fit the room', () => {
    expect(() => sanitizeSettings({}, { maxPlayers: 6, survivors: 6 })).toThrow(GameError);
    expect(() => sanitizeSettings({}, { maxPlayers: 6, survivors: 0 })).toThrow(GameError);
    expect(() => sanitizeSettings({}, { maxPlayers: 40 })).toThrow(GameError);
    expect(sanitizeSettings({}, { maxPlayers: 6, survivors: 5 }).survivors).toBe(5);
    expect(() => createRoom({ code: 'X', hostId: 'h', hostName: 'H', settings: { maxPlayers: 4, survivors: 4 } })).toThrow(GameError);
  });

  it('blocks starting when there are not more players than places', () => {
    const s = room(3, { survivors: 3 });
    expect(() => act(s, 'p0', { type: 'start' })).toThrow('at least 4 players');
  });

  it('enforces the maximum number of players', () => {
    let s = room(3, { maxPlayers: 3, survivors: 1 });
    expect(() => addPlayer(s, 'p9', 'Late')).toThrow('full');
    expect(() => act(s, 'p0', { type: 'settings', settings: { maxPlayers: 2 } })).toThrow(GameError);
  });

  it('only the creator changes settings, and only in the lobby', () => {
    let s = room(4);
    expect(() => act(s, 'p1', { type: 'settings', settings: { survivors: 1 } })).toThrow('Only the room creator');
    s = act(s, 'p0', { type: 'start' });
    expect(() => act(s, 'p0', { type: 'settings', settings: { survivors: 1 } })).toThrow('locked');
  });
});

describe('lobby', () => {
  it('blocks joining after start and enforces unique names', () => {
    let s = room(3);
    s = addPlayer(s, 'dup', 'host');
    expect(s.players.find((p) => p.id === 'dup').name).toBe('host 2');
    s = act(s, 'p0', { type: 'start' });
    expect(() => addPlayer(s, 'late', 'Late')).toThrow(GameError);
    expect(() => addPlayer(s, 'p1', 'Player 1')).not.toThrow();
  });

  it('only the creator can start', () => {
    expect(() => act(room(3), 'p1', { type: 'start' })).toThrow('Only the room creator');
  });
});

describe('automatic phases', () => {
  it('nobody has a "next" button: the host cannot skip phases', () => {
    const s = act(room(4), 'p0', { type: 'start' });
    expect(() => act(s, 'p0', { type: 'next' })).toThrow('Unknown action');
    expect(() => act(s, 'p0', { type: 'revealRandom' })).toThrow('Unknown action');
  });

  it('each player opens only their own card, once per round', () => {
    let s = act(room(4), 'p0', { type: 'start' });
    expect(s.phase).toBe('reveal');
    const other = s.players.find((p) => p.id === 'p1');
    expect(() => act(s, 'p0', { type: 'reveal', cardUid: other.cards[0].uid })).toThrow(GameError);
    const hobby = s.players.find((p) => p.id === 'p0').cards.find((c) => c.type === 'hobby');
    expect(() => act(s, 'p0', { type: 'reveal', cardUid: hobby.uid })).toThrow('Profession');
    s = openFirst(s, 'p0');
    expect(() => openFirst(s, 'p0')).toThrow('already opened');
  });

  it('opens a random card for players who run out of time, then moves on', () => {
    let s = act(room(4), 'p0', { type: 'start' });
    s = openFirst(s, 'p0');
    s = expire(s);
    expect(s.phase).toBe('speech');
    for (const p of s.players) expect(p.cards.find((c) => c.type === 'profession').revealed).toBe(true);
  });

  it('runs a whole round on timers alone', () => {
    let s = act(room(6, { survivors: 3 }), 'p0', { type: 'start' });
    const seen = [];
    for (let i = 0; i < 80 && s.round < 4; i++) {
      if (seen.at(-1) !== s.phase) seen.push(s.phase);
      s = expire(s);
    }
    expect(seen.slice(0, 3)).toEqual(['reveal', 'speech', 'discussion']);
    expect(seen).toContain('voting');
  });

  it('keeps the deadline in the state, so a refresh does not reset the timer', () => {
    let s = act(room(4), 'p0', { type: 'start' });
    const { endsAt } = s.timer;
    s = wait(s, 5);
    const restored = JSON.parse(JSON.stringify(s));
    expect(restored.timer.endsAt).toBe(endsAt);
    expect(tick(restored, { now: clock, rng })).toBe(restored);
  });

  it('ends the discussion early when everyone is ready', () => {
    let s = act(room(4, { speechSec: 0 }), 'p0', { type: 'start' });
    s = expire(s);
    expect(s.phase).toBe('discussion');
    for (const p of s.players) s = act(s, p.id, { type: 'ready' });
    expect(s.phase).not.toBe('discussion');
  });
});

describe('voting', () => {
  function toVoting(s) {
    for (let i = 0; i < 100 && s.phase !== 'voting'; i++) s = expire(s);
    return s;
  }

  it('accepts one vote per player and closes when everyone voted', () => {
    let s = toVoting(act(room(6, { survivors: 3 }), 'p0', { type: 'start' }));
    const [a, b] = s.vote.candidates;
    s = act(s, a, { type: 'vote', target: b });
    expect(() => act(s, a, { type: 'vote', target: b })).toThrow('already voted');
    expect(() => act(s, b, { type: 'vote', target: b })).toThrow('cannot vote for that');
    for (const id of s.vote.voters) if (!(id in s.vote.ballots)) s = act(s, id, { type: 'vote', target: id === b ? a : b });
    expect(s.vote.stage).toBe('results');
    s = wait(s, RESULTS_SEC + 1);
    expect(s.phase).toBe('exiled');
    expect(s.players.find((p) => p.id === b).exiled).toBe(true);
    expect(publicView(s).stats.active).toBe(5);
    s = wait(s, EXILE_SEC + 1);
    expect(() => s.vote && act(s, b, { type: 'vote', target: a })).not.toThrow();
  });

  it('a tie gets a defence and a re-vote; a second tie is drawn by lot', () => {
    let s = toVoting(act(room(4, { survivors: 2 }), 'p0', { type: 'start' }));
    const [a, b, c, d] = s.vote.candidates;
    s = act(s, a, { type: 'vote', target: b });
    s = act(s, b, { type: 'vote', target: a });
    s = act(s, c, { type: 'vote', target: a });
    s = act(s, d, { type: 'vote', target: b });
    s = wait(s, RESULTS_SEC + 1);
    expect(s.phase).toBe('tiebreak');
    expect(s.tiebreak.speakers.sort()).toEqual([a, b].sort());
    s = expire(s);
    s = expire(s);
    expect(s.phase).toBe('voting');
    expect(s.vote.kind).toBe('revote');
    s = act(s, c, { type: 'vote', target: a });
    s = act(s, d, { type: 'vote', target: b });
    s = expire(s); // a and b do not vote: abstain
    s = expire(s);
    expect(s.phase).toBe('exiled');
    expect(s.lastExile.byLot).toBe(true);
  });

  it('nobody voting at all draws the exile by lot', () => {
    let s = toVoting(act(room(4, { survivors: 2 }), 'p0', { type: 'start' }));
    s = expire(s);
    s = expire(s);
    expect(s.phase).toBe('exiled');
    expect(s.lastExile.byLot).toBe(true);
  });
});

describe('full game', () => {
  for (const [n, places] of [
    [2, 1],
    [4, 2],
    [6, 3],
    [6, 1],
    [9, 5],
    [16, 2],
  ]) {
    it(`${n} players, ${places} place(s): exactly ${places} survive`, () => {
      let s = act(room(n, { survivors: places }), 'p0', { type: 'start' });
      expect(s.players.every((p) => p.cards.length === 6 && p.specials.length === 1)).toBe(true);
      s = playToEnd(s);
      expect(s.phase).toBe('over');
      expect(activePlayers(s).length).toBe(places);
      expect(s.final.result.survived).toBe(true);
      expect(s.bunker.every((b) => b.revealed)).toBe(true);
    });
  }

  it('finishes with bots and timers only', () => {
    let s = room(1, { survivors: 2 });
    for (let i = 0; i < 4; i++) s = act(s, 'p0', { type: 'addBot' });
    expect(s.players.filter((p) => p.bot)).toHaveLength(4);
    s = act(s, 'p0', { type: 'start' });
    for (let i = 0; i < 400 && s.phase !== 'over'; i++) s = wait(s, 3);
    expect(s.phase).toBe('over');
    expect(activePlayers(s)).toHaveLength(2);
  });

  it('hides unrevealed cards in the public view', () => {
    const s = act(room(4), 'p0', { type: 'start' });
    const pub = publicView(s);
    for (const p of pub.players) for (const c of p.cards) expect(c.value).toBeNull();
    expect(JSON.stringify(pub)).not.toContain('specialDeck');
    expect(privateView(s, 'p1').cards.every((c) => typeof c.value === 'string')).toBe(true);
  });

  it('a player who leaves mid-vote counts as that vote’s exile', () => {
    let s = act(room(4, { survivors: 2 }), 'p0', { type: 'start' });
    for (let i = 0; i < 100 && s.phase !== 'voting'; i++) s = expire(s);
    s = act(s, 'p3', { type: 'leave' });
    expect(['exiled', 'voting']).toContain(s.phase);
    expect(s.players.find((p) => p.id === 'p3').exiled).toBe(true);
  });
});

describe('special cards', () => {
  function withSpecial(effect, n = 6) {
    const s = act(room(n, { survivors: 3 }), 'p0', { type: 'start' });
    s.players[0].specials = [{ uid: 'sp1', title: effect, description: '', effect, used: false, revealed: false }];
    return { s, p: s.players[0].id };
  }
  function toVoting(s) {
    for (let i = 0; i < 100 && s.phase !== 'voting'; i++) s = expire(s);
    return s;
  }

  it('loud voice doubles a vote', () => {
    let { s, p } = withSpecial('loud_voice');
    s = toVoting(s);
    s = act(s, p, { type: 'special', uid: 'sp1' });
    const target = allowedTargets(s, p)[0];
    s = act(s, p, { type: 'vote', target });
    s = expire(s);
    expect(publicView(s).vote.tally[target]).toBeGreaterThanOrEqual(2);
  });

  it('kompromat removes the player from voters', () => {
    let { s, p } = withSpecial('compromat');
    s = toVoting(s);
    const target = s.vote.candidates.find((x) => x !== p);
    s = act(s, p, { type: 'special', uid: 'sp1', target });
    expect(s.vote.voters).not.toContain(p);
    expect(() => act(s, p, { type: 'vote', target })).toThrow();
  });

  it('plan B reopens the vote with a fresh timer and a different candidate', () => {
    let { s, p } = withSpecial('plan_b');
    s = toVoting(s);
    for (const id of s.vote.voters) s.vote.stage === 'collect' && (s = act(s, id, { type: 'vote', target: allowedTargets(s, id)[0] }));
    expect(s.vote.stage).toBe('results');
    const before = { ...s.vote.ballots };
    s = act(s, p, { type: 'special', uid: 'sp1' });
    expect(s.vote.stage).toBe('collect');
    expect(s.timer.label).toContain('Plan B');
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
    const { s, p } = withSpecial('diversion');
    expect(() => act(s, p, { type: 'special', uid: 'sp1', bunkerIdx: 0 })).toThrow('exiled');
  });

  it('direct question forces a card type', () => {
    let { s, p } = withSpecial('direct_question');
    for (let i = 0; i < 100 && !(s.phase === 'reveal' && s.round === 2); i++) s = expire(s);
    s = act(s, p, { type: 'special', uid: 'sp1', cardType: 'health' });
    const other = s.players.find((x) => x.id !== p && !x.exiled);
    expect(requiredType(s, other)).toBe('health');
  });

  it('good pills discard a revealed health card', () => {
    let { s, p } = withSpecial('good_pills');
    const t = s.players[1];
    t.cards.find((c) => c.type === 'health').revealed = true;
    s = act(s, p, { type: 'special', uid: 'sp1', target: t.id });
    expect(s.players[1].cards.find((c) => c.type === 'health').discarded).toBe(true);
  });
});

describe('reactions', () => {
  it('accepts known emoji and throttles spam', () => {
    let s = room(3);
    s = act(s, 'p1', { type: 'react', emoji: '🔥' });
    s = act(s, 'p1', { type: 'react', emoji: '🔥' });
    expect(s.reactions).toHaveLength(1);
    expect(() => act(s, 'p1', { type: 'react', emoji: '<script>' })).toThrow(GameError);
  });
});
