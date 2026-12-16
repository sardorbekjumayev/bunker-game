// Bunker game engine. Pure state transitions, executed only on the host device.
// Every action returns a NEW state object; invalid actions throw GameError.
import CARDS from '../data/cards.en.json';

export const TYPES = ['profession', 'bio', 'health', 'hobby', 'goods', 'facts'];
const SOURCE = {
  profession: 'professions',
  bio: 'bio',
  health: 'health',
  hobby: 'hobby',
  goods: 'goods',
  facts: 'facts',
};
export const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t, CARDS[SOURCE[t]].label]));
export const ROUNDS = 5;
export const MIN_PLAYERS = CARDS.options.min_players;
export const MAX_PLAYERS = CARDS.options.max_players;
const BUNKER_CARDS = CARDS.options.layout.board.bunkers;
const BASE_THREATS = CARDS.options.layout.board.threats;

export const PASSIVE_EFFECTS = ['protect_oldest', 'protect_youngest', 'protect_left', 'protect_right'];
export const EXILE_ONLY_EFFECTS = ['took_with_me', 'secret_threat', 'diversion'];
export const VOTE_EFFECTS = ['loud_voice', 'plan_b', 'compromat', 'discredit'];

export class GameError extends Error {}
const fail = (msg) => {
  throw new GameError(msg);
};

export const DEFAULT_SETTINGS = { speechSec: 30, discussSec: 60, finalSec: 180, lastExiledVotes: true };

// ---------- helpers ----------
const uniq = (a) => [...new Set(a)];
export function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const uid = (s) => `c${++s.seq}`;
const byId = (s, id) => s.players.find((p) => p.id === id);
const need = (s, id) => byId(s, id) || fail('Player not found');
const isHost = (s, id) => s.hostId === id;
export const activePlayers = (s) => s.players.filter((p) => !p.exiled);
const tablePlayers = (s) => s.players.filter((p) => !p.left);

function log(s, now, text) {
  s.log.push({ t: now, text });
  if (s.log.length > 200) s.log.splice(0, s.log.length - 200);
}
function setTimer(s, now, sec, label) {
  s.timer = sec > 0 ? { label, sec, endsAt: now + sec * 1000 } : null;
}

export function placesFor(n) {
  return Math.max(1, Math.floor(n / 2));
}

// How many players are exiled in each of the 5 rounds. Round 1 is always an
// introduction round without a vote; the remaining exiles are spread over
// rounds 2-5, with extra votes pushed to the later rounds.
export function exilePlan(n) {
  const total = Math.max(0, n - placesFor(n));
  const plan = [0, 0, 0, 0, 0];
  if (total <= 4) {
    for (let i = 0; i < total; i++) plan[4 - i] = 1;
    return plan;
  }
  const base = Math.floor(total / 4);
  const rem = total % 4;
  for (let r = 1; r <= 4; r++) plan[r] = base;
  for (let i = 0; i < rem; i++) plan[4 - i]++;
  return plan;
}

export function ageOf(value) {
  const m = /(\d+)\s*years?/i.exec(value || '');
  return m ? Number(m[1]) : null;
}

function cardOf(p, type) {
  return p.cards.find((c) => c.type === type && !c.discarded);
}
function revealedCardOf(p, type) {
  return p.cards.find((c) => c.type === type && c.revealed && !c.discarded);
}

function drawValue(s, type, rng) {
  if (!s.decks[type].length) s.decks[type] = shuffle(uniq(CARDS[SOURCE[type]].items), rng);
  return s.decks[type].pop();
}
function drawSpecial(s, rng) {
  if (!s.specialDeck.length) return null;
  const idx = s.specialDeck.pop();
  const c = CARDS.specials.items[idx];
  return { uid: uid(s), title: c.title, description: c.description, effect: c.effect, used: false, revealed: false };
}

// Neighbours at the table. "Left" = previous seat, "right" = next seat.
function neighbour(s, id, side, { skipExiled = false } = {}) {
  const table = tablePlayers(s);
  const i = table.findIndex((p) => p.id === id);
  if (i < 0 || table.length < 2) return null;
  const step = side === 'left' ? -1 : 1;
  for (let k = 1; k < table.length; k++) {
    const p = table[(i + step * k + table.length * k) % table.length];
    if (p.id === id) return null;
    if (!skipExiled || !p.exiled) return p;
  }
  return null;
}
export const leftOf = (s, id, o) => neighbour(s, id, 'left', o);
export const rightOf = (s, id, o) => neighbour(s, id, 'right', o);

// ---------- room / lobby ----------
function newPlayer(id, name) {
  return { id, name, connected: true, exiled: false, left: false, exiledRound: null, cards: [], specials: [] };
}

function cleanName(s, name, selfId) {
  let base = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20) || 'Survivor';
  let n = base;
  let i = 2;
  while (s.players.some((p) => p.id !== selfId && p.name.toLowerCase() === n.toLowerCase())) n = `${base} ${i++}`;
  return n;
}

export function createRoom({ code, hostId, hostName, now = Date.now() }) {
  const s = {
    v: 1,
    code,
    hostId,
    phase: 'lobby',
    seq: 0,
    round: 0,
    settings: { ...DEFAULT_SETTINGS },
    players: [],
    log: [],
    game: 0,
  };
  s.players.push(newPlayer(hostId, cleanName(s, hostName, hostId)));
  log(s, now, `${s.players[0].name} opened the bunker room.`);
  return s;
}

// Called by the host transport when a join message arrives.
export function addPlayer(state, id, name, now = Date.now()) {
  const s = structuredClone(state);
  const existing = byId(s, id);
  if (existing) {
    if (existing.left) fail('You have left this game.');
    existing.connected = true;
    if (s.phase === 'lobby' && name) existing.name = cleanName(s, name, id);
    return s;
  }
  if (s.phase !== 'lobby') fail('This game has already started. New players cannot join.');
  if (s.players.length >= MAX_PLAYERS) fail(`The room is full (${MAX_PLAYERS} players max).`);
  const p = newPlayer(id, cleanName(s, name, id));
  s.players.push(p);
  log(s, now, `${p.name} joined.`);
  return s;
}

export function setConnected(state, id, connected) {
  const p = byId(state, id);
  if (!p || p.connected === connected) return state;
  const s = structuredClone(state);
  byId(s, id).connected = connected;
  return s;
}

// ---------- game setup ----------
function resetGameFields(s) {
  Object.assign(s, {
    round: 0,
    places: 0,
    plan: [0, 0, 0, 0, 0],
    decks: {},
    specialDeck: [],
    catastrophe: null,
    bunker: [],
    bunkerDeck: [],
    threatDeck: [],
    threats: [],
    marauders: 0,
    outside: [],
    turn: null,
    tiebreak: null,
    vote: null,
    lastExile: null,
    lastExiledId: null,
    exilesThisRound: 0,
    forcedType: null,
    silenceRound: null,
    friends: [],
    obligations: [],
    final: null,
    timer: null,
  });
}

function startGame(s, actor, rng, now) {
  if (!isHost(s, actor)) fail('Only the host can start the game.');
  if (s.phase !== 'lobby') fail('The game is already running.');
  s.players = s.players.filter((p) => !p.left);
  const n = s.players.length;
  if (n < MIN_PLAYERS) fail(`At least ${MIN_PLAYERS} players are needed.`);
  resetGameFields(s);
  s.game += 1;
  s.log = [];
  s.places = placesFor(n);
  s.plan = exilePlan(n);
  for (const t of TYPES) s.decks[t] = shuffle(uniq(CARDS[SOURCE[t]].items), rng);
  s.specialDeck = shuffle(CARDS.specials.items.map((_, i) => i), rng);
  s.players = shuffle(s.players, rng); // random seating around the table
  for (const p of s.players) {
    Object.assign(p, { exiled: false, exiledRound: null, cards: [], specials: [] });
    for (const t of TYPES) p.cards.push({ uid: uid(s), type: t, value: drawValue(s, t, rng), revealed: false, discarded: false });
    const sp = drawSpecial(s, rng);
    if (sp) p.specials.push(sp);
  }
  s.catastrophe = pick(CARDS.catastrophes.items, rng);
  const bunkerIdx = shuffle(CARDS.bunkers.items.map((_, i) => i), rng);
  s.bunker = bunkerIdx.slice(0, BUNKER_CARDS).map((i) => ({ ...CARDS.bunkers.items[i], revealed: false, status: 'in' }));
  s.bunkerDeck = bunkerIdx.slice(BUNKER_CARDS);
  s.threatDeck = shuffle(CARDS.threats.items.map((_, i) => i), rng);
  log(s, now, `The game has started. Catastrophe: ${s.catastrophe.title}. The bunker has ${s.places} place(s) for ${n} players.`);
  startRound(s, 1, now);
}

function startRound(s, r, now) {
  s.round = r;
  s.exilesThisRound = 0;
  s.forcedType = null;
  s.vote = null;
  s.tiebreak = null;
  const b = s.bunker[r - 1];
  if (b && !b.revealed) {
    b.revealed = true;
    if (b.status === 'in') log(s, now, `Round ${r}. Bunker card revealed: ${b.title}.`);
    else log(s, now, `Round ${r}.`);
  } else log(s, now, `Round ${r}.`);
  const act = activePlayers(s);
  const off = (r - 1) % act.length;
  const order = [...act.slice(off), ...act.slice(0, off)].map((p) => p.id);
  s.turn = { order, index: 0, revealed: false };
  s.phase = 'reveal';
  s.timer = null;
  skipEmptyTurns(s, now);
}

export function hiddenCards(p) {
  return p.cards.filter((c) => !c.revealed && !c.discarded);
}

export function requiredType(s, p) {
  const hidden = hiddenCards(p);
  if (s.round === 1 && hidden.some((c) => c.type === 'profession')) return 'profession';
  if (s.forcedType && hidden.some((c) => c.type === s.forcedType)) return s.forcedType;
  return null;
}

function currentTurnId(s) {
  return s.turn ? s.turn.order[s.turn.index] : null;
}

function skipEmptyTurns(s, now) {
  while (s.turn && s.turn.index < s.turn.order.length) {
    const p = byId(s, currentTurnId(s));
    if (p && !p.exiled && hiddenCards(p).length) return;
    if (p && !p.exiled) log(s, now, `${p.name} has nothing left to reveal.`);
    s.turn.index++;
    s.turn.revealed = false;
  }
  if (s.turn) {
    s.turn = null;
    s.phase = 'discussion';
    setTimer(s, now, s.settings.discussSec, 'Discussion');
    log(s, now, 'Everyone has spoken. Open discussion.');
  }
}

function doReveal(s, p, card, now) {
  card.revealed = true;
  s.turn.revealed = true;
  setTimer(s, now, s.settings.speechSec, `${p.name} speaks`);
  log(s, now, `${p.name} revealed ${TYPE_LABEL[card.type]}: ${card.value}.`);
}

function reveal(s, actor, { cardUid }, now) {
  if (s.phase !== 'reveal') fail('You cannot reveal cards right now.');
  if (currentTurnId(s) !== actor) fail('It is not your turn.');
  if (s.turn.revealed) fail('You have already revealed a card this turn.');
  const p = need(s, actor);
  const card = p.cards.find((c) => c.uid === cardUid);
  if (!card || card.revealed || card.discarded) fail('That card cannot be revealed.');
  const req = requiredType(s, p);
  if (req && card.type !== req) fail(`You must reveal your ${TYPE_LABEL[req]} card this turn.`);
  doReveal(s, p, card, now);
}

function revealRandom(s, actor, rng, now) {
  if (!isHost(s, actor)) fail('Only the host can do that.');
  if (s.phase !== 'reveal' || s.turn.revealed) fail('Nothing to reveal now.');
  const p = need(s, currentTurnId(s));
  const req = requiredType(s, p);
  const options = hiddenCards(p).filter((c) => !req || c.type === req);
  if (!options.length) fail('Nothing to reveal.');
  doReveal(s, p, pick(options, rng), now);
}

function endTurn(s, actor, now) {
  if (s.phase === 'reveal') {
    const cur = currentTurnId(s);
    if (cur !== actor && !isHost(s, actor)) fail('It is not your turn.');
    if (!s.turn.revealed && !isHost(s, actor)) fail('Reveal a card first.');
    if (!s.turn.revealed) log(s, now, `${byId(s, cur)?.name} was skipped by the host.`);
    s.turn.index++;
    s.turn.revealed = false;
    s.timer = null;
    skipEmptyTurns(s, now);
    return;
  }
  if (s.phase === 'tiebreak') {
    const cur = s.tiebreak.speakers[s.tiebreak.index];
    if (cur !== actor && !isHost(s, actor)) fail('It is not your turn to speak.');
    s.tiebreak.index++;
    if (s.tiebreak.index >= s.tiebreak.speakers.length) {
      const carry = s.tiebreak.carry;
      const cands = s.tiebreak.speakers.filter((id) => !byId(s, id)?.exiled);
      s.tiebreak = null;
      startVote(s, 'revote', cands, now, carry);
    } else {
      setTimer(s, now, s.settings.speechSec, `${byId(s, s.tiebreak.speakers[s.tiebreak.index]).name} defends`);
    }
    return;
  }
  fail('Nothing to end right now.');
}

// ---------- voting ----------
export function remainingExiles(s) {
  const excess = activePlayers(s).length - s.places;
  if (excess <= 0) return 0;
  if (s.round >= ROUNDS) return excess;
  return Math.max(0, Math.min(s.plan[s.round - 1] - s.exilesThisRound, excess));
}

function voterIds(s, carry) {
  const ids = activePlayers(s).map((p) => p.id);
  const last = s.lastExiledId && byId(s, s.lastExiledId);
  if (s.settings.lastExiledVotes && last && last.exiled && !last.left) ids.push(last.id);
  const silenced = (carry?.compromat || []).map((c) => c.by);
  return ids.filter((id) => !silenced.includes(id));
}

function startVote(s, kind, candidates, now, carry = null) {
  s.vote = {
    kind,
    candidates,
    voters: voterIds(s, carry),
    ballots: {},
    stage: 'collect',
    double: carry?.double || [],
    discredited: carry?.discredited || [],
    compromat: carry?.compromat || [],
    planB: null,
  };
  s.phase = 'voting';
  s.timer = null;
  log(s, now, kind === 'revote' ? 'Re-vote between the tied players.' : 'Voting has started: who will be exiled from the bunker?');
}

export function allowedTargets(s, voterId) {
  const v = s.vote;
  if (!v) return [];
  const all = [...v.candidates];
  if (s.obligations.includes(voterId) && all.includes(voterId)) return [voterId];
  const others = all.filter((id) => id !== voterId);
  const blocked = s.friends.filter((f) => f.target === voterId).map((f) => f.owner);
  let ok = others.filter((id) => !blocked.includes(id));
  const prev = v.planB?.prev?.[voterId];
  if (prev) {
    const alt = ok.filter((id) => id !== prev);
    if (alt.length) ok = alt;
  }
  if (ok.length) return ok;
  if (others.length) return others;
  return all;
}

export function tally(s) {
  const v = s.vote;
  const t = Object.fromEntries(v.candidates.map((id) => [id, 0]));
  for (const [voter, target] of Object.entries(v.ballots)) {
    if (v.discredited.includes(voter) || !(target in t)) continue;
    t[target] += v.double.includes(voter) ? 2 : 1;
  }
  for (const c of v.compromat) if (c.target in t) t[c.target] *= 2;
  return t;
}

function maybeCloseVote(s, now) {
  const v = s.vote;
  if (v && v.stage === 'collect' && v.voters.length && v.voters.every((id) => id in v.ballots)) {
    v.stage = 'results';
    log(s, now, 'All votes are in.');
  }
}

function castVote(s, actor, { target }, now) {
  const v = s.vote;
  if (s.phase !== 'voting' || !v || v.stage !== 'collect') fail('Voting is not open.');
  if (!v.voters.includes(actor)) fail('You cannot vote in this round.');
  if (!allowedTargets(s, actor).includes(target)) fail('You cannot vote for that player.');
  v.ballots[actor] = target;
  maybeCloseVote(s, now);
}

function closeVoting(s, actor, now) {
  if (!isHost(s, actor)) fail('Only the host can close the vote.');
  if (s.phase === 'voting' && s.vote?.stage === 'collect') {
    s.vote.stage = 'results';
    log(s, now, 'The host closed the vote. Missing votes count as abstentions.');
    return;
  }
  if (s.phase === 'finalVote') return finishFinal(s, now);
  fail('Nothing to close.');
}

function resolveVote(s, rng, now) {
  const v = s.vote;
  const t = tally(s);
  const max = Math.max(...Object.values(t));
  const leaders = v.candidates.filter((id) => t[id] === max);
  s.obligations = s.obligations.filter((id) => !(id in v.ballots));
  const carry = { double: v.double, discredited: v.discredited, compromat: v.compromat };
  if (leaders.length === 1) return exile(s, leaders[0], false, now);
  if (v.kind === 'exile') {
    s.vote = null;
    s.phase = 'tiebreak';
    s.tiebreak = { speakers: leaders, index: 0, carry };
    setTimer(s, now, s.settings.speechSec, `${byId(s, leaders[0]).name} defends`);
    log(s, now, `Tie between ${leaders.map((id) => byId(s, id).name).join(', ')}. Each gets a final word, then a re-vote.`);
    return;
  }
  exile(s, pick(leaders, rng), true, now);
}

function checkProtectCards(s, exiled, now) {
  const withAge = s.players
    .map((p) => ({ p, card: revealedCardOf(p, 'bio') }))
    .map(({ p, card }) => ({ p, age: card ? ageOf(card.value) : null }))
    .filter((x) => x.age != null);
  const ages = withAge.map((x) => x.age);
  const exAge = withAge.find((x) => x.p.id === exiled.id)?.age ?? null;
  for (const q of s.players) {
    if (q.exiled || q.left || q.id === exiled.id) continue;
    for (const sp of q.specials) {
      if (sp.used || !PASSIVE_EFFECTS.includes(sp.effect)) continue;
      let hit = false;
      if (sp.effect === 'protect_left') hit = leftOf(s, q.id)?.id === exiled.id;
      if (sp.effect === 'protect_right') hit = rightOf(s, q.id)?.id === exiled.id;
      if (sp.effect === 'protect_oldest') hit = exAge != null && exAge === Math.max(...ages);
      if (sp.effect === 'protect_youngest') hit = exAge != null && exAge === Math.min(...ages);
      if (hit) {
        sp.used = true;
        sp.revealed = true;
        if (!s.obligations.includes(q.id)) s.obligations.push(q.id);
        log(s, now, `${q.name}'s card "${sp.title}" triggered: next time ${q.name} must vote against themselves.`);
      }
    }
  }
}

function exile(s, id, byLot, now) {
  const p = need(s, id);
  checkProtectCards(s, p, now); // before revealing everything: age must have been public
  p.exiled = true;
  p.exiledRound = s.round;
  for (const c of p.cards) c.revealed = true;
  for (const sp of p.specials) if (PASSIVE_EFFECTS.includes(sp.effect)) sp.revealed = true;
  s.lastExiledId = id;
  s.exilesThisRound++;
  s.lastExile = { playerId: id, byLot };
  s.vote = null;
  s.tiebreak = null;
  s.phase = 'exiled';
  s.timer = null;
  s.obligations = s.obligations.filter((x) => x !== id);
  log(s, now, `${p.name} has been exiled from the bunker${byLot ? ' (drawn by lot after a second tie)' : ''}.`);
}

function endRound(s, now) {
  s.forcedType = null;
  if (s.round >= ROUNDS || activePlayers(s).length <= s.places) return startFinal(s, now);
  startRound(s, s.round + 1, now);
}

// ---------- final ----------
function threatCount(s) {
  let n = BASE_THREATS;
  for (const b of s.bunker) {
    if (!b.revealed || b.status !== 'in') continue;
    if (b.effect === 'extra_threat') n++;
    if (b.effect === 'fewer_threat') n--;
  }
  return Math.max(0, n);
}

const MARAUDERS = {
  title: 'Marauders',
  description: 'A gang of marauders found out about the bunker (played by an exile with "Secret threat"). Defend yourselves or negotiate.',
};

function startFinal(s, now) {
  s.phase = 'final';
  s.turn = null;
  s.vote = null;
  s.tiebreak = null;
  for (const p of activePlayers(s)) for (const c of p.cards) c.revealed = true;
  for (const b of s.bunker) b.revealed = true;
  s.threats = s.threatDeck.slice(0, threatCount(s)).map((i) => ({ ...CARDS.threats.items[i] }));
  for (let i = 0; i < s.marauders; i++) s.threats.push({ ...MARAUDERS });
  s.final = { ballots: {}, result: null };
  setTimer(s, now, s.settings.finalSec, 'Final discussion');
  const names = activePlayers(s).map((p) => p.name).join(', ');
  log(s, now, `The bunker doors close. Inside: ${names}. ${s.threats.length} threat(s) revealed.`);
}

function finalVoters(s) {
  return tablePlayers(s).map((p) => p.id);
}

function castFinal(s, actor, { yes }, now) {
  if (s.phase !== 'finalVote') fail('The final vote is not open.');
  if (!finalVoters(s).includes(actor)) fail('You cannot vote.');
  s.final.ballots[actor] = !!yes;
  if (finalVoters(s).every((id) => id in s.final.ballots)) finishFinal(s, now);
}

function finishFinal(s, now) {
  const vals = Object.values(s.final.ballots);
  const yes = vals.filter(Boolean).length;
  const no = vals.length - yes;
  const survived = yes >= no;
  s.final.result = { survived, yes, no };
  s.phase = 'over';
  s.timer = null;
  log(s, now, survived ? `The group survives the threats (${yes} vs ${no}).` : `The group does not survive the threats (${yes} vs ${no}).`);
}

// ---------- host "next" ----------
function next(s, actor, rng, now) {
  if (!isHost(s, actor)) fail('Only the host can move the game forward.');
  switch (s.phase) {
    case 'reveal':
      return endTurn(s, actor, now);
    case 'tiebreak':
      return endTurn(s, actor, now);
    case 'discussion':
      if (remainingExiles(s) > 0) return startVote(s, 'exile', activePlayers(s).map((p) => p.id), now);
      return endRound(s, now);
    case 'voting':
      if (s.vote.stage === 'collect') return closeVoting(s, actor, now);
      return resolveVote(s, rng, now);
    case 'exiled':
      if (remainingExiles(s) > 0) return startVote(s, 'exile', activePlayers(s).map((p) => p.id), now);
      return endRound(s, now);
    case 'final':
      s.phase = 'finalVote';
      s.timer = null;
      log(s, now, 'Final vote: will the people in the bunker survive the threats? Everyone votes, including the exiles.');
      return;
    case 'finalVote':
      return finishFinal(s, now);
    default:
      fail('Nothing to do now.');
  }
}

// ---------- special cards ----------
function useSpecial(s, actor, payload, rng, now) {
  const p = need(s, actor);
  if (p.left) fail('You have left the game.');
  if (['lobby', 'over', 'finalVote'].includes(s.phase)) fail('Special cards cannot be played now.');
  const sp = p.specials.find((x) => x.uid === payload.uid);
  if (!sp || sp.used) fail('You do not have that card.');
  if (PASSIVE_EFFECTS.includes(sp.effect)) fail('This card is passive: it triggers automatically.');
  const exOnly = EXILE_ONLY_EFFECTS.includes(sp.effect);
  if (exOnly && !p.exiled) fail('This card can only be played after you are exiled.');
  if (!exOnly && p.exiled) fail('Exiled players can only play exile cards.');
  if (s.phase === 'final' && !exOnly) fail('Only exile cards can be played in the final.');

  const target = payload.target ? need(s, payload.target) : null;
  const bunkerCard = () => {
    const b = s.bunker[payload.bunkerIdx];
    if (!b || !b.revealed || b.status !== 'in') fail('Pick a revealed bunker card that is still in the bunker.');
    return b;
  };
  const needTarget = (cond = () => true) => {
    if (!target || target.left || !cond(target)) fail('Pick a valid player.');
    return target;
  };
  const votePhase = () => {
    if (s.phase !== 'voting' || !s.vote) fail('This card can only be played during a vote.');
    return s.vote;
  };
  let msg;

  switch (sp.effect) {
    case 'took_with_me': {
      const b = bunkerCard();
      b.status = 'stolen';
      s.outside.push({ title: b.title, description: b.description, by: p.id });
      msg = `took the bunker card "${b.title}" outside to the exiles`;
      break;
    }
    case 'diversion': {
      const b = bunkerCard();
      b.status = 'discarded';
      msg = `sabotaged the bunker card "${b.title}"`;
      break;
    }
    case 'secret_threat': {
      s.marauders++;
      if (s.phase === 'final') s.threats.push({ ...MARAUDERS });
      msg = 'told a gang of marauders about the bunker — an extra threat in the final';
      break;
    }
    case 'light_on': {
      const b = bunkerCard();
      if (!s.bunkerDeck.length) fail('The bunker deck is empty.');
      const old = b.title;
      const fresh = CARDS.bunkers.items[s.bunkerDeck.pop()];
      Object.assign(b, { title: fresh.title, description: fresh.description, effect: fresh.effect });
      if (!fresh.effect) delete b.effect;
      msg = `replaced the bunker card "${old}" with "${b.title}"`;
      break;
    }
    case 'be_friend': {
      const t = needTarget((x) => x.id !== p.id && !x.exiled);
      s.friends.push({ owner: p.id, target: t.id });
      msg = `made friends with ${t.name}: ${t.name} can no longer vote against ${p.name}`;
      break;
    }
    case 'loud_voice': {
      const v = votePhase();
      if (!v.voters.includes(p.id)) fail('You are not voting in this vote.');
      if (!v.double.includes(p.id)) v.double.push(p.id);
      msg = 'used a loud voice: their vote counts twice';
      break;
    }
    case 'compromat': {
      const v = votePhase();
      const t = needTarget((x) => v.candidates.includes(x.id));
      v.compromat.push({ by: p.id, target: t.id });
      v.voters = v.voters.filter((id) => id !== p.id);
      delete v.ballots[p.id];
      msg = `released kompromat on ${t.name}: votes against them are doubled, and ${p.name} does not vote`;
      break;
    }
    case 'discredit': {
      const v = votePhase();
      const t = needTarget((x) => v.voters.includes(x.id));
      if (!v.discredited.includes(t.id)) v.discredited.push(t.id);
      msg = `discredited ${t.name}: their vote does not count`;
      break;
    }
    case 'plan_b': {
      const v = votePhase();
      if (!Object.keys(v.ballots).length) fail('Nobody has voted yet.');
      v.planB = { prev: { ...v.ballots } };
      v.ballots = {};
      v.stage = 'collect';
      msg = 'played Plan B: everyone must re-vote for a different candidate';
      break;
    }
    case 'silence': {
      if (!['discussion', 'voting', 'tiebreak', 'exiled', 'reveal'].includes(s.phase)) fail('Not now.');
      s.silenceRound = s.round;
      msg = 'demanded silence: nobody speaks until the end of this round — gestures only';
      break;
    }
    case 'direct_question': {
      if (!TYPES.includes(payload.cardType)) fail('Pick a card type.');
      s.forcedType = payload.cardType;
      msg = `asked a direct question: everyone must reveal ${TYPE_LABEL[payload.cardType]} on their turn this round`;
      break;
    }
    case 'honest': {
      const cards = activePlayers(s)
        .map((x) => revealedCardOf(x, 'goods'))
        .filter(Boolean);
      if (cards.length < 2) fail('At least two revealed baggage cards are needed.');
      const vals = shuffle(cards.map((c) => c.value), rng);
      cards.forEach((c, i) => (c.value = vals[i]));
      msg = 'collected all revealed baggage, shuffled it and dealt it out again';
      break;
    }
    case 'expired_pills':
    case 'good_pills': {
      const t = needTarget((x) => !!revealedCardOf(x, 'health'));
      const c = revealedCardOf(t, 'health');
      if (sp.effect === 'good_pills') {
        c.discarded = true;
        msg = `cured ${t.name}: their health card "${c.value}" is discarded`;
      } else {
        const old = c.value;
        c.value = drawValue(s, 'health', rng);
        msg = `gave ${t.name} expired pills: "${old}" became "${c.value}"`;
      }
      break;
    }
    case 'fake_diploma': {
      const t = needTarget((x) => !!revealedCardOf(x, 'profession'));
      const c = revealedCardOf(t, 'profession');
      const old = c.value;
      c.value = drawValue(s, 'profession', rng);
      msg = `exposed ${t.name}'s fake diploma: "${old}" became "${c.value}"`;
      break;
    }
    case 'swap_goods':
    case 'swap_bio': {
      const type = sp.effect === 'swap_goods' ? 'goods' : 'bio';
      if (!['left', 'right'].includes(payload.side)) fail('Pick left or right.');
      const t = neighbour(s, p.id, payload.side, { skipExiled: true });
      if (!t) fail('There is no player on that side.');
      const mine = revealedCardOf(p, type);
      const theirs = revealedCardOf(t, type);
      if (!mine || !theirs) fail(`Both of you need a revealed ${TYPE_LABEL[type]} card.`);
      [mine.value, theirs.value] = [theirs.value, mine.value];
      msg = `swapped ${TYPE_LABEL[type]} cards with ${t.name}`;
      break;
    }
    case 'need_more': {
      const t = needTarget((x) => x.id !== p.id && !!cardOf(x, 'goods'));
      const c = cardOf(t, 'goods');
      t.cards = t.cards.filter((x) => x !== c);
      p.cards.push(c);
      const extra = drawSpecial(s, rng);
      if (extra) t.specials.push(extra);
      msg = `took a baggage card from ${t.name}${extra ? `; ${t.name} draws an extra special card` : ''}`;
      break;
    }
    default:
      fail('Unknown card.');
  }
  sp.used = true;
  sp.revealed = true;
  log(s, now, `★ ${p.name} played "${sp.title}" and ${msg}.`);
  maybeCloseVote(s, now);
}

// ---------- membership ----------
function removePlayer(s, id, reason, now) {
  const p = need(s, id);
  if (s.phase === 'lobby') {
    s.players = s.players.filter((x) => x.id !== id);
    log(s, now, `${p.name} ${reason}.`);
    return;
  }
  p.left = true;
  p.connected = false;
  if (!p.exiled) {
    p.exiled = true;
    p.exiledRound = s.round;
  }
  log(s, now, `${p.name} ${reason}.`);
  if (s.turn) {
    const cur = currentTurnId(s);
    const i = s.turn.order.indexOf(id);
    if (i >= 0) {
      s.turn.order.splice(i, 1);
      if (i < s.turn.index) s.turn.index--;
      if (cur === id) s.turn.revealed = false;
      skipEmptyTurns(s, now);
    }
  }
  if (s.vote) {
    const v = s.vote;
    v.voters = v.voters.filter((x) => x !== id);
    v.candidates = v.candidates.filter((x) => x !== id);
    delete v.ballots[id];
    for (const [voter, target] of Object.entries(v.ballots)) if (target === id) delete v.ballots[voter];
    if (v.candidates.length <= 1 || activePlayers(s).length <= s.places) {
      s.vote = null;
      s.phase = 'exiled';
      s.lastExile = { playerId: id, byLot: false, left: true };
    } else maybeCloseVote(s, now);
  }
  if (s.tiebreak) {
    s.tiebreak.speakers = s.tiebreak.speakers.filter((x, k) => x !== id || k < s.tiebreak.index);
    if (s.tiebreak.index >= s.tiebreak.speakers.length) {
      const carry = s.tiebreak.carry;
      const cands = s.tiebreak.speakers.filter((x) => !byId(s, x).exiled);
      s.tiebreak = null;
      if (cands.length > 1) startVote(s, 'revote', cands, now, carry);
      else {
        s.phase = 'exiled';
        s.lastExile = { playerId: id, byLot: false, left: true };
      }
    }
  }
  if (s.phase === 'finalVote' && finalVoters(s).every((x) => x in s.final.ballots)) finishFinal(s, now);
}

// ---------- dispatcher ----------
export function applyAction(state, actor, action, { rng = Math.random, now = Date.now() } = {}) {
  const s = structuredClone(state);
  if (!byId(s, actor)) fail('You are not in this room.');
  switch (action?.type) {
    case 'start':
      startGame(s, actor, rng, now);
      break;
    case 'settings': {
      if (!isHost(s, actor)) fail('Only the host can change settings.');
      const allowed = ['speechSec', 'discussSec', 'finalSec'];
      for (const k of allowed)
        if (action.settings?.[k] != null) s.settings[k] = Math.max(0, Math.min(900, Math.round(Number(action.settings[k]) || 0)));
      if (action.settings?.lastExiledVotes != null) s.settings.lastExiledVotes = !!action.settings.lastExiledVotes;
      break;
    }
    case 'rename':
      if (s.phase !== 'lobby') fail('Names can only be changed in the lobby.');
      need(s, actor).name = cleanName(s, action.name, actor);
      break;
    case 'kick':
      if (!isHost(s, actor)) fail('Only the host can remove players.');
      if (action.target === actor) fail('The host cannot remove themselves.');
      removePlayer(s, action.target, 'was removed by the host', now);
      break;
    case 'leave':
      if (isHost(s, actor)) fail('The host closes the room instead of leaving.');
      removePlayer(s, actor, 'left the game', now);
      break;
    case 'reveal':
      reveal(s, actor, action, now);
      break;
    case 'revealRandom':
      revealRandom(s, actor, rng, now);
      break;
    case 'endTurn':
      endTurn(s, actor, now);
      break;
    case 'next':
      next(s, actor, rng, now);
      break;
    case 'vote':
      castVote(s, actor, action, now);
      break;
    case 'closeVoting':
      closeVoting(s, actor, now);
      break;
    case 'finalVote':
      castFinal(s, actor, action, now);
      break;
    case 'special':
      useSpecial(s, actor, action, rng, now);
      break;
    case 'timer':
      if (!isHost(s, actor)) fail('Only the host controls the timer.');
      setTimer(s, now, Math.max(0, Math.min(900, Number(action.sec) || 0)), action.label || 'Timer');
      break;
    case 'restart':
      if (!isHost(s, actor)) fail('Only the host can restart.');
      s.players = s.players.filter((p) => !p.left);
      for (const p of s.players) Object.assign(p, { exiled: false, exiledRound: null, cards: [], specials: [] });
      resetGameFields(s);
      s.phase = 'lobby';
      log(s, now, 'The host started a new game with the same group. Waiting in the lobby.');
      break;
    default:
      fail('Unknown action.');
  }
  return s;
}

// ---------- views ----------
export function publicView(s) {
  const v = s.vote;
  return {
    code: s.code,
    game: s.game,
    phase: s.phase,
    round: s.round,
    rounds: ROUNDS,
    places: s.places,
    plan: s.plan,
    settings: s.settings,
    hostId: s.hostId,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connected,
      exiled: p.exiled,
      left: p.left,
      exiledRound: p.exiledRound,
      cards: (p.cards || []).map((c) => ({
        uid: c.uid,
        type: c.type,
        revealed: c.revealed,
        discarded: c.discarded,
        value: c.revealed ? c.value : null,
      })),
      hiddenSpecials: (p.specials || []).filter((x) => !x.used && !x.revealed).length,
      specials: (p.specials || []).filter((x) => x.revealed).map(({ uid, title, description, effect, used }) => ({ uid, title, description, effect, used })),
    })),
    catastrophe: s.catastrophe || null,
    bunker: (s.bunker || []).map((b, idx) => (b.revealed ? { ...b, idx } : { idx, revealed: false, status: b.status })),
    threats: s.phase === 'final' || s.phase === 'finalVote' || s.phase === 'over' ? s.threats : [],
    outside: s.outside || [],
    turn: s.turn ? { order: s.turn.order, index: s.turn.index, revealed: s.turn.revealed, current: currentTurnId(s) } : null,
    forcedType: s.forcedType || null,
    silence: s.silenceRound != null && s.silenceRound === s.round && s.phase !== 'final' && s.phase !== 'over',
    vote: v
      ? {
          kind: v.kind,
          candidates: v.candidates,
          voters: v.voters,
          cast: Object.keys(v.ballots),
          stage: v.stage,
          double: v.double,
          discredited: v.discredited,
          compromat: v.compromat,
          planB: !!v.planB,
          ballots: v.stage === 'results' ? v.ballots : null,
          tally: v.stage === 'results' ? tally(s) : null,
        }
      : null,
    tiebreak: s.tiebreak ? { speakers: s.tiebreak.speakers, index: s.tiebreak.index } : null,
    lastExile: s.lastExile || null,
    timer: s.timer || null,
    friends: s.friends || [],
    obligations: s.obligations || [],
    needed: s.phase && s.places ? remainingExiles(s) : 0,
    exilesThisRound: s.exilesThisRound || 0,
    final: s.final
      ? {
          cast: Object.keys(s.final.ballots),
          voters: finalVoters(s),
          result: s.final.result,
          ballots: s.final.result ? s.final.ballots : null,
        }
      : null,
    log: s.log.slice(-80),
  };
}

export function privateView(s, id) {
  const p = byId(s, id);
  if (!p) return null;
  return {
    id,
    cards: p.cards,
    specials: p.specials,
    myBallot: s.vote ? s.vote.ballots[id] ?? null : null,
    allowed: s.vote && s.vote.stage === 'collect' && s.vote.voters.includes(id) ? allowedTargets(s, id) : [],
    myFinal: s.final ? s.final.ballots[id] ?? null : null,
    required: s.phase === 'reveal' && currentTurnId(s) === id ? requiredType(s, p) : null,
  };
}
