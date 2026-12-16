// Realtime relay. No database and no own server: messages travel through a free
// public MQTT broker over secure WebSockets. The host's browser is the game server.
import mqtt from 'mqtt';

const CUSTOM = import.meta.env?.VITE_MQTT_URL;
export const BROKERS = CUSTOM
  ? [CUSTOM]
  : ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];

// Room codes: 5 characters without look-alikes (no I, O, 0, 1).
export const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LEN = 5;

// The first character of the code tells every device which broker the room lives on,
// so players never have to pick a server.
export const brokerIndexOf = (code) => ALPHABET.indexOf(code[0]) % BROKERS.length;

export function makeCode(brokerIdx) {
  const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const firsts = [...ALPHABET].filter((_, i) => i % BROKERS.length === brokerIdx);
  let code = firsts[rnd(firsts.length)];
  while (code.length < CODE_LEN) code += ALPHABET[rnd(ALPHABET.length)];
  return code;
}

export const normalizeCode = (raw) =>
  String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LEN);
export const isValidCode = (code) => code.length === CODE_LEN && [...code].every((ch) => ALPHABET.includes(ch));

const ROOT = 'bunker-game-x7/v1';
export const topics = (code) => ({
  meta: `${ROOT}/${code}/meta`,
  state: `${ROOT}/${code}/state`,
  hb: `${ROOT}/${code}/hb`,
  hello: `${ROOT}/${code}/hello`,
  host: `${ROOT}/${code}/host`,
  to: (id) => `${ROOT}/${code}/to/${id}`,
  evt: (id) => `${ROOT}/${code}/evt/${id}`,
});

export function connectBroker(url, { onStatus } = {}) {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(url, {
      clientId: `bkr_${Math.random().toString(36).slice(2, 12)}`,
      clean: true,
      keepalive: 30,
      reconnectPeriod: 2000,
      connectTimeout: 8000,
      protocolVersion: 4,
    });
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        client.end(true);
        reject(new Error('Could not reach the relay server.'));
      }
    }, 9000);
    client.on('connect', () => {
      onStatus?.('online');
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(client);
      }
    });
    client.on('reconnect', () => onStatus?.('reconnecting'));
    client.on('offline', () => onStatus?.('offline'));
    client.on('close', () => onStatus?.('offline'));
    client.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        client.end(true);
        reject(err);
      }
    });
  });
}

export const pub = (client, topic, payload, opts = {}) =>
  new Promise((resolve) => {
    client.publish(topic, typeof payload === 'string' ? payload : JSON.stringify(payload), { qos: 1, ...opts }, () => resolve());
  });
