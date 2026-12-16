// Local persistence (localStorage only — no database).
// A device can be in exactly ONE game at a time: while a session exists the app
// always returns to that game, and creating/joining another room is impossible.
const SESSION = 'bunker.session.v1';
const HOST = 'bunker.host.v1';
const NAME = 'bunker.name';

const read = (k) => {
  try {
    return JSON.parse(localStorage.getItem(k));
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* storage full or disabled */
  }
};

// { code, playerId, role: 'host'|'player', name, keys: {priv, pub} }
export const loadSession = () => read(SESSION);
export const saveSession = (s) => write(SESSION, s);

// Host-only: full game state + bound player public keys, so a refresh resumes the game.
export const loadHostData = () => read(HOST);
export const saveHostData = (d) => write(HOST, d);

export function clearSession() {
  localStorage.removeItem(SESSION);
  localStorage.removeItem(HOST);
}

export const loadName = () => localStorage.getItem(NAME) || '';
export const saveName = (n) => localStorage.setItem(NAME, n);

export const randomId = (len = 12) => {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint32Array(len))].map((n) => a[n % a.length]).join('');
};
