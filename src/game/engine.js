// Bunker game engine. Pure state transitions, executed only on the host device
// (the host is the authoritative "server"). Every action returns a NEW state
// object; invalid actions throw GameError. Phases advance on their own: `tick()`
// moves the game forward when a phase timer runs out — nobody presses "next".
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

// Short fixed pauses so everyone can see what happened before the game moves on.
export const RESULTS_SEC = 7;
export const EXILE_SEC = 8;
export const MIN_DEFENSE_SEC = 15;

export const PACES = {
  fast: { revealSec: 20, speechSec: 20, discussSec: 45, voteSec: 30, finalSec: 60 },
  standard: { revealSec: 30, speechSec: 30, discussSec: 90, voteSec: 45, finalSec: 120 },
  relaxed: { revealSec: 45, speechSec: 60, discussSec: 180, voteSec: 60, finalSec: 240 },
};
// [min, max] for every timer; 0 seconds of speech skips the introductions.
const TIMER_LIMITS = {
  revealSec: [10, 180],
  speechSec: [0, 180],
  discussSec: [15, 600],
  voteSec: [15, 180],
  finalSec: [30, 600],
};

export const DEFAULT_SETTINGS = {
  roomName: '',
  maxPlayers: 8,
  survivors: 3,
  ...PACES.standard,
  lastExiledVotes: true,
};

export const REACTIONS = ['👍', '👎', '😂', '😮', '😡', '🤔', '🔥', '💀'];
const REACT_GAP_MS = 600;

export class GameError extends Error {}
const fail = (msg) => {
  throw new GameError(msg);
};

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
const nameOf = (s, id) => byId(s, id)?.name || '?';

// Only the latest notable event is kept — the UI shows it as a one-line notice.
function log(s, now, text) {
  s.event = { t: now, text };
}
function setTimer(s, now, sec, label) {
  s.timer = { label, sec, startsAt: now, endsAt: now + sec * 1000 };
}

export function clampSurvivors(survivors, n) {
  return Math.max(1, Math.min(Math.round(survivors) || 1, n - 1));
}

// How many players are exiled in each of the 5 rounds. Round 1 is always an
// introduction round without a vote; the exiles are spread over rounds 2-5,
// with extra votes pushed to the later rounds.
export function exilePlan(n, places) {
  const total = Math.max(0, n - places);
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
function drawSpecial(s) {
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

// ---------- settings ----------
// Validates a settings patch against the room. Throws GameError on bad input.
export function sanitizeSettings(current, patch = {}, playerCount = 1) {
  const s = { ...DEFAULT_SETTINGS, ...current };
  const num = (v) => {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) fail('Settings must be numbers.');
    return n;
  };
  if (patch.roomName != null) s.roomName = String(patch.roomName).replace(/\s+/g, ' ').trim().slice(0, 30);
  if (patch.pace != null) {
    if (!PACES[patch.pace]) fail('Unknown game pace.');
    Object.assign(s, PACES[patch.pace]);
  }
  for (const [k, [lo, hi]] of Object.entries(TIMER_LIMITS)) if (patch[k] != null) s[k] = Math.max(lo, Math.min(hi, num(patch[k])));
  if (patch.lastExiledVotes != null) s.lastExiledVotes = !!patch.lastExiledVotes;
  if (patch.maxPlayers != null) s.maxPlayers = num(patch.maxPlayers);
  if (patch.survivors != null) s.survivors = num(patch.survivors);
  if (s.maxPlayers < MIN_PLAYERS || s.maxPlayers > MAX_PLAYERS) fail(`A room holds ${MIN_PLAYERS}–${MAX_PLAYERS} players.`);
  if (s.maxPlayers < playerCount) fail(`${playerCount} players are already in the room. Remove someone before lowering the limit.`);
  if (s.survivors < 1) fail('The bunker needs at least 1 place.');
  if (s.survivors >= s.maxPlayers) fail(`With ${s.maxPlayers} player slots the bunker can have at most ${s.maxPlayers - 1} places.`);
  return s;
}

export function paceOf(settings) {
  return Object.keys(PACES).find((k) => Object.entries(PACES[k]).every(([key, v]) => settings[key] === v)) || 'custom';
}

// ---------- bunker conditions ----------
const SPACE = [30, 45, 60, 80, 100, 120, 150, 200];
const STAY = ['3 months', '6 months', '1 year', '18 months', '2 years', '3 years', '5 years'];
const FOOD = ['1 month', '3 months', '6 months', '1 year', '2 years'];
const WATER = ['Artesian well', 'Filtration plant', 'Rainwater tanks', 'Bottled stock only', 'Underground river', 'None'];
const KITCHEN = ['Full kitchen', 'Camp stove', 'Microwave only', 'No kitchen'];
function rollConditions(rng) {
  return { space: pick(SPACE, rng), stay: pick(STAY, rng), food: pick(FOOD, rng), water: pick(WATER, rng), kitchen: pick(KITCHEN, rng) };
}

// ---------- room / lobby ----------
function newPlayer(id, name, bot = false) {
  return { id, name, bot, connected: true, exiled: false, left: false, exiledRound: null, cards: [], specials: [] };
}

function cleanName(s, name, selfId) {
  const base = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 20) || 'Survivor';
  let n = base;
  let i = 2;
  while (s.players.some((p) => p.id !== selfId && p.name.toLowerCase() === n.toLowerCase())) n = `${base} ${i++}`;
  return n;
}

export function createRoom({ code, hostId, hostName, settings = {}, now = Date.now() }) {
  const s = {
    v: 2,
    code,
    hostId,
    phase: 'lobby',
    seq: 0,
    round: 0,
    settings: sanitizeSettings(DEFAULT_SETTINGS, settings, 1),
    players: [],
    event: null,
    reactions: [],
    game: 0,
  };
  s.players.push(newPlayer(hostId, cleanName(s, hostName, hostId)));
  void now;
  return s;
}

// Called by the host transport when a join message arrives.
export function addPlayer(state, id, name) {
  const s = structuredClone(state);
  const existing = byId(s, id);
  if (existing) {
    if (existing.left) fail('You have left this game.');
    existing.connected = true;
    if (s.phase === 'lobby' && name) existing.name = cleanName(s, name, id);
    return s;
  }
  if (s.phase !== 'lobby') fail('This game has already started. New players cannot join.');
  if (s.players.length >= s.settings.maxPlayers) fail(`The room is full (${s.settings.maxPlayers} players).`);
  s.players.push(newPlayer(id, cleanName(s, name, id)));
  return s;
}

const BOT_NAMES = ['Ada', 'Boris', 'Cleo', 'Dima', 'Eva', 'Farid', 'Gulya', 'Hugo', 'Iris', 'Jasur', 'Kira', 'Leon', 'Mira', 'Nodir', 'Olga'];
function addBot(s, actor) {
  if (!isHost(s, actor)) fail('Only the room creator can add bots.');
  if (s.phase !== 'lobby') fail('Bots can only be added in the lobby.');
  if (s.players.length >= s.settings.maxPlayers) fail('The room is full.');
  const free = BOT_NAMES.filter((n) => !s.players.some((p) => p.name === `Bot ${n}`));
  const id = `bot${++s.seq}`;
  s.players.push(newPlayer(id, cleanName(s, `Bot ${free[0] || s.seq}`, id), true));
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
    conditions: null,
    bunker: [],
    bunkerDeck: [],
    threatDeck: [],
    threats: [],
    marauders: 0,
    outside: [],
    opened: null,
    turn: null,
    ready: [],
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
    event: null,
  });
}

function startGame(s, actor, rng, now) {
  if (!isHost(s, actor)) fail('Only the room creator can start the game.');
  if (s.phase !== 'lobby') fail('The game is already running.');
  s.players = s.players.filter((p) => !p.left);
  const n = s.players.length;
  if (n < MIN_PLAYERS) fail(`At least ${MIN_PLAYERS} players are needed.`);
  if (s.settings.survivors >= n)
    fail(`The bunker has ${s.settings.survivors} place(s): at least ${s.settings.survivors + 1} players are needed, or lower the bunker capacity.`);
  resetGameFields(s);
  s.game += 1;
  s.places = s.settings.survivors;
  s.plan = exilePlan(n, s.places);
  for (const t of TYPES) s.decks[t] = shuffle(uniq(CARDS[SOURCE[t]].items), rng);
  s.specialDeck = shuffle(CARDS.specials.items.map((_, i) => i), rng);
  s.players = shuffle(s.players, rng); // random seating around the table
  for (const p of s.players) {
    Object.assign(p, { exiled: false, exiledRound: null, cards: [], specials: [] });
    for (const t of TYPES) p.cards.push({ uid: uid(s), type: t, value: drawValue(s, t, rng), revealed: false, discarded: false, round: null });
    const sp = drawSpecial(s);
    if (sp) p.specials.push(sp);
  }
  s.catastrophe = pick(CARDS.catastrophes.items, rng);
  s.conditions = rollConditions(rng);
  const bunkerIdx = shuffle(CARDS.bunkers.items.map((_, i) => i), rng);
  s.bunker = bunkerIdx.slice(0, BUNKER_CARDS).map((i) => ({ ...CARDS.bunkers.items[i], revealed: false, status: 'in' }));
  s.bunkerDeck = bunkerIdx.slice(BUNKER_CARDS);
  s.threatDeck = shuffle(CARDS.threats.items.map((_, i) => i), rng);
  startRound(s, 1, now);
}

// ---------- phase machine ----------
// reveal (everyone opens one card) → speech (each player pitches in turn) →
// discussion → [voting → results → (tiebreak → re-vote) → exiled]* → next round
// After round 5, or once only `places` players are left: final → finalVote → over.

function startRound(s, r, now) {
  s.round = r;
  s.exilesThisRound = 0;
  s.forcedType = null;
  s.vote = null;
  s.tiebreak = null;
  s.turn = null;
  const b = s.bunker[r - 1];
  if (b && !b.revealed) b.revealed = true;
  s.phase = 'reveal';
  s.opened = activePlayers(s)
    .filter((p) => !hiddenCards(p).length)
    .map((p) => p.id);
  setTimer(s, now, s.settings.revealSec, 'Open a card');
  if (allOpened(s)) startSpeech(s, now);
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

const allOpened = (s) => activePlayers(s).every((p) => s.opened.includes(p.id));

function openCard(s, p, card, now) {
  card.revealed = true;
  card.round = s.round;
  s.opened.push(p.id);
  if (allOpened(s)) startSpeech(s, now);
}

function reveal(s, actor, { cardUid }, now) {
  if (s.phase !== 'reveal') fail('Cards can only be opened during the card opening phase.');
  const p = need(s, actor);
  if (p.exiled) fail('Exiled players do not open cards.');
  if (s.opened.includes(actor)) fail('You have already opened a card this round.');
  const card = p.cards.find((c) => c.uid === cardUid);
  if (!card || card.revealed || card.discarded) fail('That card cannot be opened.');
  const req = requiredType(s, p);
  if (req && card.type !== req) fail(`This round you must open your ${TYPE_LABEL[req]} card.`);
  openCard(s, p, card, now);
}

function revealRandomFor(s, p, rng, now) {
  const req = requiredType(s, p);
  const options = hiddenCards(p).filter((c) => !req || c.type === req);
  if (options.length) openCard(s, p, pick(options, rng), now);
  else s.opened.push(p.id);
}

const currentSpeaker = (s) => (s.turn ? s.turn.order[s.turn.index] : null);

function startSpeech(s, now) {
  s.opened = null;
  const order = activePlayers(s).map((p) => p.id);
  const off = (s.round - 1) % Math.max(1, order.length);
  if (!s.settings.speechSec || !order.length) return startDiscussion(s, now);
  s.phase = 'speech';
  s.turn = { order: [...order.slice(off), ...order.slice(0, off)], index: 0 };
  setTimer(s, now, s.settings.speechSec, `${nameOf(s, currentSpeaker(s))} speaks`);
}

function nextSpeaker(s, now) {
  s.turn.index++;
  if (s.turn.index >= s.turn.order.length) {
    s.turn = null;
    return startDiscussion(s, now);
  }
  setTimer(s, now, s.settings.speechSec, `${nameOf(s, currentSpeaker(s))} speaks`);
}

function startDiscussion(s, now) {
  s.phase = 'discussion';
  s.ready = [];
  setTimer(s, now, s.settings.discussSec, 'Discussion');
}

function afterDiscussion(s, now) {
  s.ready = [];
  if (remainingExiles(s) > 0) return startVote(s, 'exile', activePlayers(s).map((p) => p.id), now);
  return endRound(s, now);
}

// Players can cut the discussion short: once everyone still in the running who
// is online says "ready", the vote (or the next round) starts.
function toggleReady(s, actor, now) {
  if (s.phase !== 'discussion') fail('You can only skip the discussion while it is running.');
  const p = need(s, actor);
  if (p.exiled) fail('Only players still in the running decide when to stop talking.');
  s.ready = s.ready.includes(actor) ? s.ready.filter((x) => x !== actor) : [...s.ready, actor];
  const waiting = activePlayers(s).filter((x) => x.connected && !s.ready.includes(x.id));
  if (!waiting.length) afterDiscussion(s, now);
}

function endTurn(s, actor, now) {
  if (s.phase === 'speech') {
    if (currentSpeaker(s) !== actor) fail('It is not your turn to speak.');
    return nextSpeaker(s, now);
  }
  if (s.phase === 'tiebreak') {
    if (s.tiebreak.speakers[s.tiebreak.index] !== actor) fail('It is not your turn to speak.');
    return nextDefender(s, now);
  }
  fail('Nothing to finish right now.');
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
  setTimer(s, now, s.settings.voteSec, kind === 'revote' ? 'Re-vote' : 'Vote');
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

function showResults(s, now) {
  s.vote.stage = 'results';
  setTimer(s, now, RESULTS_SEC, 'Counting votes');
}

function maybeCloseVote(s, now) {
  const v = s.vote;
  if (v && s.phase === 'voting' && v.stage === 'collect' && v.voters.length && v.voters.every((id) => id in v.ballots)) showResults(s, now);
}

// One ballot per voter: a vote is final once cast (only "Plan B" reopens it).
function castVote(s, actor, { target }, now) {
  const v = s.vote;
  if (s.phase !== 'voting' || !v || v.stage !== 'collect') fail('Voting is not open.');
  if (!v.voters.includes(actor)) fail('You cannot vote in this round.');
  if (actor in v.ballots) fail('You have already voted.');
  if (!allowedTargets(s, actor).includes(target)) fail('You cannot vote for that player.');
  v.ballots[actor] = target;
  maybeCloseVote(s, now);
}

// Tie-breaking rule: a tie in the first vote → each tied player gets a short
// defence, then a re-vote between them. A tie in the re-vote (or a vote where
// nobody voted at all) → the exile is drawn by lot among the leaders.
function resolveVote(s, rng, now) {
  const v = s.vote;
  const t = tally(s);
  const max = Math.max(...Object.values(t));
  const leaders = v.candidates.filter((id) => t[id] === max);
  s.obligations = s.obligations.filter((id) => !(id in v.ballots));
  const carry = { double: v.double, discredited: v.discredited, compromat: v.compromat };
  if (leaders.length === 1) return exile(s, leaders[0], false, now);
  if (v.kind === 'exile' && max > 0) {
    s.vote = null;
    s.phase = 'tiebreak';
    s.tiebreak = { speakers: leaders, index: 0, carry };
    setTimer(s, now, Math.max(MIN_DEFENSE_SEC, s.settings.speechSec), `${nameOf(s, leaders[0])} defends`);
    log(s, now, `Tie between ${leaders.map((id) => nameOf(s, id)).join(', ')}. Each defends, then a re-vote.`);
    return;
  }
  exile(s, pick(leaders, rng), true, now);
}

function nextDefender(s, now) {
  s.tiebreak.index++;
  if (s.tiebreak.index >= s.tiebreak.speakers.length) {
    const carry = s.tiebreak.carry;
    const cands = s.tiebreak.speakers.filter((id) => !byId(s, id)?.exiled);
    s.tiebreak = null;
    return startVote(s, 'revote', cands, now, carry);
  }
  setTimer(s, now, Math.max(MIN_DEFENSE_SEC, s.settings.speechSec), `${nameOf(s, s.tiebreak.speakers[s.tiebreak.index])} defends`);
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
  for (const c of p.cards) if (!c.revealed) Object.assign(c, { revealed: true, round: s.round });
  for (const sp of p.specials) if (PASSIVE_EFFECTS.includes(sp.effect)) sp.revealed = true;
  s.lastExiledId = id;
  s.exilesThisRound++;
  s.lastExile = { playerId: id, byLot };
  s.vote = null;
  s.tiebreak = null;
  s.phase = 'exiled';
  s.obligations = s.obligations.filter((x) => x !== id);
  setTimer(s, now, EXILE_SEC, 'Eliminated');
}

function afterExile(s, now) {
  if (remainingExiles(s) > 0) return startVote(s, 'exile', activePlayers(s).map((p) => p.id), now);
  return endRound(s, now);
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
  for (const p of activePlayers(s)) for (const c of p.cards) if (!c.revealed) Object.assign(c, { revealed: true, round: s.round });
  for (const b of s.bunker) b.revealed = true;
  s.threats = s.threatDeck.slice(0, threatCount(s)).map((i) => ({ ...CARDS.threats.items[i] }));
  for (let i = 0; i < s.marauders; i++) s.threats.push({ ...MARAUDERS });
  s.final = { ballots: {}, result: null };
  setTimer(s, now, s.settings.finalSec, 'Final discussion');
}

function startFinalVote(s, now) {
  s.phase = 'finalVote';
  setTimer(s, now, s.settings.voteSec, 'Final vote');
}

function finalVoters(s) {
  return tablePlayers(s).map((p) => p.id);
}

function castFinal(s, actor, { yes }, now) {
  if (s.phase !== 'finalVote') fail('The final vote is not open.');
  if (!finalVoters(s).includes(actor)) fail('You cannot vote.');
  if (actor in s.final.ballots) fail('You have already voted.');
  s.final.ballots[actor] = !!yes;
  if (finalVoters(s).every((id) => id in s.final.ballots)) finishFinal(s, now);
}

function finishFinal(s) {
  const vals = Object.values(s.final.ballots);
  const yes = vals.filter(Boolean).length;
  const no = vals.length - yes;
  s.final.result = { survived: yes >= no, yes, no };
  s.phase = 'over';
  s.timer = null;
}

// ---------- the clock ----------
// What happens when the current phase's time is up.
function onTimeout(s, rng, now) {
  switch (s.phase) {
    case 'reveal':
      // players who did not choose in time get a random (allowed) card opened
      for (const p of activePlayers(s)) if (s.phase === 'reveal' && !s.opened.includes(p.id)) revealRandomFor(s, p, rng, now);
      if (s.phase === 'reveal') startSpeech(s, now);
      return;
    case 'speech':
      return nextSpeaker(s, now);
    case 'discussion':
      return afterDiscussion(s, now);
    case 'voting':
      if (s.vote.stage === 'collect') return showResults(s, now); // missing votes = abstentions
      return resolveVote(s, rng, now);
    case 'tiebreak':
      return nextDefender(s, now);
    case 'exiled':
      return afterExile(s, now);
    case 'final':
      return startFinalVote(s, now);
    case 'finalVote':
      return finishFinal(s, now);
    default:
      s.timer = null;
  }
}

// Bots act a couple of seconds into each phase, at a slightly different moment each.
function botDelay(s, id) {
  const i = s.players.findIndex((p) => p.id === id);
  return 1800 + ((i * 1370) % 3600);
}

function botMoves(s, now) {
  if (!s.timer) return [];
  const due = (id) => now - s.timer.startsAt >= botDelay(s, id);
  const moves = [];
  for (const p of s.players) {
    if (!p.bot || p.left || !due(p.id)) continue;
    if (s.phase === 'reveal' && !p.exiled && !s.opened.includes(p.id)) moves.push([p.id, { type: 'botReveal' }]);
    else if (s.phase === 'speech' && currentSpeaker(s) === p.id) moves.push([p.id, { type: 'endTurn' }]);
    else if (s.phase === 'tiebreak' && s.tiebreak.speakers[s.tiebreak.index] === p.id) moves.push([p.id, { type: 'endTurn' }]);
    else if (s.phase === 'discussion' && !p.exiled && !s.ready.includes(p.id)) moves.push([p.id, { type: 'ready' }]);
    else if (s.phase === 'voting' && s.vote.stage === 'collect' && s.vote.voters.includes(p.id) && !(p.id in s.vote.ballots))
      moves.push([p.id, { type: 'botVote' }]);
    else if (s.phase === 'finalVote' && !(p.id in s.final.ballots)) moves.push([p.id, { type: 'botFinal' }]);
  }
  return moves;
}

function botAction(s, id, action, rng, now) {
  const p = need(s, id);
  if (action.type === 'botReveal') return revealRandomFor(s, p, rng, now);
  if (action.type === 'botVote') return castVote(s, id, { target: pick(allowedTargets(s, id), rng) }, now);
  if (action.type === 'botFinal') return castFinal(s, id, { yes: rng() < 0.6 }, now);
  return dispatch(s, id, action, rng, now);
}

// Advances the game when timers run out and lets bots act. Returns the same
// object when nothing changed. Called by the host every half second.
export function tick(state, { now = Date.now(), rng = Math.random } = {}) {
  if (state.phase === 'lobby' || state.phase === 'over' || !state.timer) return state;
  let s = null;
  const draft = () => (s ||= structuredClone(state));
  for (const [id, action] of botMoves(state, now)) {
    try {
      botAction(draft(), id, action, rng, now);
    } catch {
      /* the move became invalid after another bot's move */
    }
  }
  for (let guard = 0; guard < 20; guard++) {
    const cur = s || state;
    if (!cur.timer || cur.timer.endsAt > now) break;
    onTimeout(draft(), rng, now);
  }
  return s || state;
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
      setTimer(s, now, s.settings.voteSec, 'Re-vote (Plan B)');
      msg = 'played Plan B: everyone must re-vote for a different candidate';
      break;
    }
    case 'silence': {
      if (!['discussion', 'voting', 'tiebreak', 'exiled', 'reveal', 'speech'].includes(s.phase)) fail('Not now.');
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
      const extra = drawSpecial(s);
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
    return;
  }
  p.left = true;
  p.connected = false;
  if (!p.exiled) {
    p.exiled = true;
    p.exiledRound = s.round;
  }
  log(s, now, `${p.name} ${reason}.`);
  if (s.phase === 'reveal' && allOpened(s)) startSpeech(s, now);
  if (s.turn) {
    const cur = currentSpeaker(s);
    const i = s.turn.order.indexOf(id);
    if (i >= 0) {
      s.turn.order.splice(i, 1);
      if (i < s.turn.index) s.turn.index--;
      if (cur === id) {
        s.turn.index--;
        nextSpeaker(s, now);
      }
    }
  }
  if (s.phase === 'discussion') s.ready = s.ready.filter((x) => x !== id);
  if (s.vote) {
    const v = s.vote;
    v.voters = v.voters.filter((x) => x !== id);
    v.candidates = v.candidates.filter((x) => x !== id);
    delete v.ballots[id];
    for (const [voter, target] of Object.entries(v.ballots)) if (target === id) delete v.ballots[voter];
    if (v.candidates.length <= 1 || activePlayers(s).length <= s.places) {
      // the leaver counts as this vote's exile
      s.vote = null;
      s.phase = 'exiled';
      s.exilesThisRound++;
      s.lastExile = { playerId: id, byLot: false, left: true };
      setTimer(s, now, EXILE_SEC, 'Eliminated');
    } else maybeCloseVote(s, now);
  }
  if (s.tiebreak) {
    const cur = s.tiebreak.speakers[s.tiebreak.index];
    const before = s.tiebreak.index;
    s.tiebreak.speakers = s.tiebreak.speakers.filter((x, k) => x !== id || k < before);
    if (cur === id) {
      s.tiebreak.index--;
      nextDefender(s, now);
      if (s.vote && s.vote.candidates.length <= 1) {
        s.vote = null;
        s.phase = 'exiled';
        s.exilesThisRound++;
        s.lastExile = { playerId: id, byLot: false, left: true };
        setTimer(s, now, EXILE_SEC, 'Eliminated');
      }
    }
  }
  if (s.phase === 'finalVote' && finalVoters(s).every((x) => x in s.final.ballots)) finishFinal(s, now);
}

function react(s, actor, { emoji }, now) {
  if (!REACTIONS.includes(emoji)) fail('Unknown reaction.');
  const last = s.reactions.findLast?.((r) => r.by === actor) ?? [...s.reactions].reverse().find((r) => r.by === actor);
  if (last && now - last.at < REACT_GAP_MS) return;
  s.reactions = [...s.reactions.slice(-11), { id: uid(s), by: actor, emoji, at: now }];
}

// ---------- dispatcher ----------
function dispatch(s, actor, action, rng, now) {
  switch (action?.type) {
    case 'start':
      return startGame(s, actor, rng, now);
    case 'settings':
      if (!isHost(s, actor)) fail('Only the room creator can change settings.');
      if (s.phase !== 'lobby') fail('Settings are locked once the game has started.');
      s.settings = sanitizeSettings(s.settings, action.settings, s.players.length);
      return;
    case 'addBot':
      return addBot(s, actor);
    case 'rename':
      if (s.phase !== 'lobby') fail('Names can only be changed in the lobby.');
      need(s, actor).name = cleanName(s, action.name, actor);
      return;
    case 'kick':
      if (!isHost(s, actor)) fail('Only the room creator can remove players.');
      if (action.target === actor) fail('The room creator cannot remove themselves.');
      return removePlayer(s, action.target, 'was removed from the room', now);
    case 'leave':
      if (isHost(s, actor)) fail('The room creator closes the room instead of leaving.');
      return removePlayer(s, actor, 'left the game', now);
    case 'reveal':
      return reveal(s, actor, action, now);
    case 'endTurn':
      return endTurn(s, actor, now);
    case 'ready':
      return toggleReady(s, actor, now);
    case 'vote':
      return castVote(s, actor, action, now);
    case 'finalVote':
      return castFinal(s, actor, action, now);
    case 'special':
      return useSpecial(s, actor, action, rng, now);
    case 'react':
      return react(s, actor, action, now);
    case 'voice': {
      // voice-chat presence, so every device knows whom to connect to
      const p = need(s, actor);
      p.voice = !!action.on;
      p.muted = !!action.muted;
      return;
    }
    case 'restart':
      if (!isHost(s, actor)) fail('Only the room creator can start a new game.');
      if (s.phase !== 'over') fail('Wait until the game is over.');
      s.players = s.players.filter((p) => !p.left);
      for (const p of s.players) Object.assign(p, { exiled: false, exiledRound: null, cards: [], specials: [] });
      resetGameFields(s);
      s.phase = 'lobby';
      if (s.settings.maxPlayers < s.players.length) s.settings.maxPlayers = s.players.length;
      return;
    default:
      fail('Unknown action.');
  }
}

export function applyAction(state, actor, action, { rng = Math.random, now = Date.now() } = {}) {
  const s = structuredClone(state);
  const p = byId(s, actor);
  if (!p) fail('You are not in this room.');
  if (p.left) fail('You have left this game.');
  dispatch(s, actor, action, rng, now);
  return s;
}

// ---------- views ----------
// Everything here is visible to every device. Hidden card values never leave the host.
export function publicView(s) {
  const v = s.vote;
  const active = s.phase !== 'lobby' ? activePlayers(s).length : s.players.length;
  return {
    code: s.code,
    game: s.game,
    phase: s.phase,
    round: s.round,
    rounds: ROUNDS,
    places: s.places || s.settings.survivors,
    plan: s.plan || [0, 0, 0, 0, 0],
    settings: s.settings,
    hostId: s.hostId,
    stats: {
      total: s.players.filter((p) => !p.left || s.phase !== 'lobby').length,
      active,
      exiled: s.phase !== 'lobby' ? s.players.filter((p) => p.exiled).length : 0,
      toExile: s.phase !== 'lobby' ? Math.max(0, active - s.places) : 0,
    },
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      bot: !!p.bot,
      voice: !!p.voice && !p.left,
      muted: !!p.muted,
      connected: p.bot ? true : p.connected,
      exiled: p.exiled,
      left: p.left,
      exiledRound: p.exiledRound,
      cards: (p.cards || []).map((c) => ({
        uid: c.uid,
        type: c.type,
        revealed: c.revealed,
        discarded: c.discarded,
        round: c.round ?? null,
        value: c.revealed ? c.value : null,
      })),
      hiddenSpecials: (p.specials || []).filter((x) => !x.used && !x.revealed).length,
      specials: (p.specials || []).filter((x) => x.revealed).map(({ uid: id, title, description, effect, used }) => ({ uid: id, title, description, effect, used })),
    })),
    catastrophe: s.catastrophe || null,
    conditions: s.conditions || null,
    bunker: (s.bunker || []).map((b, idx) => (b.revealed ? { ...b, idx } : { idx, revealed: false, status: b.status })),
    threats: ['final', 'finalVote', 'over'].includes(s.phase) ? s.threats : [],
    outside: s.outside || [],
    opened: s.opened || null,
    turn: s.turn ? { order: s.turn.order, index: s.turn.index, current: currentSpeaker(s) } : null,
    ready: s.ready || [],
    forcedType: s.forcedType || null,
    silence: s.silenceRound != null && s.silenceRound === s.round && !['final', 'finalVote', 'over'].includes(s.phase),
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
    needed: s.places && s.phase !== 'lobby' ? remainingExiles(s) : 0,
    final: s.final
      ? {
          cast: Object.keys(s.final.ballots),
          voters: finalVoters(s),
          result: s.final.result,
          ballots: s.final.result ? s.final.ballots : null,
        }
      : null,
    event: s.event || null,
    reactions: s.reactions || [],
  };
}

export function privateView(s, id) {
  const p = byId(s, id);
  if (!p) return null;
  const canOpen = s.phase === 'reveal' && !p.exiled && !s.opened?.includes(id);
  return {
    id,
    cards: p.cards,
    specials: p.specials,
    myBallot: s.vote ? s.vote.ballots[id] ?? null : null,
    allowed: s.vote && s.vote.stage === 'collect' && s.vote.voters.includes(id) && !(id in s.vote.ballots) ? allowedTargets(s, id) : [],
    myFinal: s.final ? s.final.ballots[id] ?? null : null,
    canOpen,
    required: canOpen ? requiredType(s, p) : null,
  };
}
