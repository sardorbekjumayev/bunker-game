// The host device runs the authoritative game engine and relays views to players.
import { BROKERS, brokerIndexOf, connectBroker, makeCode, pub, topics } from './broker.js';
import { deriveShared, pubId, seal, unseal } from './crypto.js';
import { saveHostData } from './session.js';
import * as E from '../game/engine.js';

const HEARTBEAT_MS = 3000;
const TICK_MS = 400; // the host's game clock: phases advance on their own
const OFFLINE_AFTER_MS = 16000;

export class HostRoom {
  static async create({ name, hostId, keys, settings, onStatus }) {
    // validate the room settings before touching the network
    E.createRoom({ code: 'CHECK', hostId, hostName: name, settings });
    let client = null;
    let idx = 0;
    let lastErr;
    for (; idx < BROKERS.length; idx++) {
      try {
        client = await connectBroker(BROKERS[idx], { onStatus });
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!client) throw new Error(`Could not reach the relay server (${lastErr?.message || 'network error'}). Check your internet connection.`);
    const code = makeCode(idx);
    const state = E.createRoom({ code, hostId, hostName: name, settings });
    const room = new HostRoom({ code, hostId, keys, state, peers: {} });
    await room.attach(client);
    return room;
  }

  static async resume({ code, hostId, keys, data, onStatus }) {
    const room = new HostRoom({ code, hostId, keys, state: data.state, peers: data.peers || {} });
    const client = await connectBroker(BROKERS[brokerIndexOf(code)], { onStatus });
    await room.attach(client);
    return room;
  }

  constructor({ code, hostId, keys, state, peers }) {
    this.code = code;
    this.hostId = hostId;
    this.keys = keys;
    this.state = state;
    this.peers = peers; // playerId -> bound public JWK
    this.T = topics(code);
    this.keyCache = new Map();
    this.lastSeen = {};
    this.sentPrivate = {};
    this.sentPublic = '';
    this.ver = 0;
    this.seenAids = {};
    this.listeners = new Set();
    this.publishTimer = null;
    this.closed = false;
    this.signalHandlers = new Set();
    const now = Date.now();
    for (const p of state.players) this.lastSeen[p.id] = now;
  }

  async attach(client) {
    this.client = client;
    client.on('message', (topic, buf) => {
      if (topic === this.T.host) this.onHostMessage(buf).catch(() => {});
      // a player is looking for the room: answer right away with our public key
      else if (topic === this.T.hello) this.heartbeat();
    });
    client.on('connect', () => {
      // after a reconnect, republish everything (retained copies may be stale)
      this.sentPublic = '';
      this.sentPrivate = {};
      this.publishMeta();
      this.schedulePublish();
    });
    await new Promise((res) => client.subscribe([this.T.host, this.T.hello], { qos: 1 }, () => res()));
    await this.publishMeta();
    this.persist();
    await this.publishAll();
    this.hb = setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    this.clock = setInterval(() => this.tick(), TICK_MS);
  }

  // The server-side clock. Deadlines live in the persisted state, so a refresh of
  // the host's page continues the same countdown instead of restarting it.
  tick() {
    if (this.closed) return;
    try {
      const next = E.tick(this.state);
      if (next !== this.state) this.commit(next);
    } catch (err) {
      console.error('tick failed', err);
    }
  }

  onSignal(fn) {
    this.signalHandlers.add(fn);
    return () => this.signalHandlers.delete(fn);
  }

  // Voice-chat signalling (WebRTC offers/answers/ICE) is relayed through the host,
  // over the same encrypted channel as everything else.
  relaySignal(from, to, data) {
    const target = this.state.players.find((p) => p.id === to);
    if (!target || target.left || target.bot) return;
    if (JSON.stringify(data ?? null).length > 12000) return;
    if (to === this.hostId) for (const fn of this.signalHandlers) fn({ from, data });
    else this.sendEvent(to, { type: 'signal', from, data });
  }

  sendSignal(to, data) {
    this.relaySignal(this.hostId, to, data);
  }

  publishMeta() {
    return pub(this.client, this.T.meta, { v: 1, hostPub: this.keys.pub, hostId: this.hostId, at: Date.now() }, { retain: true });
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  views() {
    return { pub: E.publicView(this.state), me: E.privateView(this.state, this.hostId) };
  }

  emit() {
    for (const fn of this.listeners) fn(this.views());
  }

  persist() {
    saveHostData({ state: this.state, peers: this.peers });
  }

  commit(next) {
    const before = this.state;
    this.state = next;
    this.persist();
    this.emit();
    this.schedulePublish();
    // notify removed players
    for (const p of before.players) {
      const now = next.players.find((x) => x.id === p.id);
      if ((!now || (now.left && !p.left)) && p.id !== this.hostId) {
        this.sendEvent(p.id, { type: 'removed', message: 'You are no longer in this game.' });
        if (!now) pub(this.client, this.T.to(p.id), '', { retain: true });
      }
    }
  }

  // Local actions of the host player. Throws GameError for invalid moves.
  dispatch(action) {
    this.commit(E.applyAction(this.state, this.hostId, action));
  }

  async onHostMessage(buf) {
    let msg;
    try {
      msg = JSON.parse(buf.toString());
    } catch {
      return;
    }
    const { from, pub: pk, box } = msg || {};
    if (typeof from !== 'string' || from.length > 40 || !box) return;
    const bound = this.peers[from];
    if (bound && pk && pubId(bound) !== pubId(pk)) return; // someone else using this id
    let key = this.keyCache.get(from);
    if (!key) {
      const jwk = bound || pk;
      if (!jwk) return;
      try {
        key = await deriveShared(this.keys.priv, jwk);
      } catch {
        return;
      }
      this.keyCache.set(from, key);
    }
    let action;
    try {
      action = await unseal(key, box);
    } catch {
      return;
    }
    if (!bound) {
      this.peers[from] = pk;
      this.persist();
    }
    this.lastSeen[from] = Date.now();
    if (action.aid) {
      const seen = (this.seenAids[from] ||= []);
      if (seen.includes(action.aid)) return;
      seen.push(action.aid);
      if (seen.length > 50) seen.shift();
    }
    this.handle(from, action);
  }

  handle(from, action) {
    try {
      if (action.type === 'ping') {
        const p = this.state.players.find((x) => x.id === from);
        if (p && !p.connected && !p.left) this.commit(E.setConnected(this.state, from, true));
        return;
      }
      if (action.type === 'sync') {
        // the player missed an update: resend everything to them
        this.sentPrivate[from] = null;
        this.sentPublic = '';
        this.schedulePublish();
        return;
      }
      if (action.type === 'signal') return this.relaySignal(from, action.to, action.data);
      if (action.type === 'join') {
        this.commit(E.addPlayer(this.state, from, action.name));
        this.sentPrivate[from] = null; // force a fresh private copy
        this.schedulePublish();
        return;
      }
      this.commit(E.applyAction(this.state, from, action));
    } catch (err) {
      const type = action.type === 'join' ? 'rejected' : 'error';
      this.sendEvent(from, { type, message: err instanceof E.GameError ? err.message : 'Something went wrong.' });
    }
  }

  async sendEvent(id, evt) {
    const key = this.keyCache.get(id) || (this.peers[id] ? await deriveShared(this.keys.priv, this.peers[id]) : null);
    if (!key) return;
    this.keyCache.set(id, key);
    pub(this.client, this.T.evt(id), await seal(key, evt));
  }

  schedulePublish() {
    if (this.publishTimer || this.closed) return;
    this.publishTimer = setTimeout(() => {
      this.publishTimer = null;
      this.publishAll().catch(() => {});
    }, 40);
  }

  async publishAll() {
    if (this.closed || !this.client?.connected) return;
    const body = JSON.stringify(E.publicView(this.state));
    if (body !== this.sentPublic) {
      if (this.sentPublicBody !== body) this.ver++;
      this.sentPublic = body;
      this.sentPublicBody = body;
      pub(this.client, this.T.state, JSON.stringify({ ...JSON.parse(body), ver: this.ver, hostNow: Date.now() }), { retain: true });
    }
    for (const p of this.state.players) {
      if (p.id === this.hostId || !this.peers[p.id]) continue;
      const priv = JSON.stringify(E.privateView(this.state, p.id));
      if (this.sentPrivate[p.id] === priv) continue;
      this.sentPrivate[p.id] = priv;
      let key = this.keyCache.get(p.id);
      if (!key) {
        key = await deriveShared(this.keys.priv, this.peers[p.id]);
        this.keyCache.set(p.id, key);
      }
      pub(this.client, this.T.to(p.id), await seal(key, JSON.parse(priv)), { retain: true });
    }
  }

  heartbeat() {
    if (!this.client?.connected) return;
    // The heartbeat doubles as room discovery (not every public broker keeps retained messages).
    pub(this.client, this.T.hb, { now: Date.now(), hostPub: this.keys.pub, ver: this.ver }, { qos: 0 });
    const now = Date.now();
    let s = this.state;
    for (const p of s.players) {
      if (p.id === this.hostId || p.left || p.bot) continue;
      const online = now - (this.lastSeen[p.id] || 0) < OFFLINE_AFTER_MS;
      if (p.connected !== online) s = E.setConnected(s, p.id, online);
    }
    if (s !== this.state) this.commit(s);
  }

  // Ends the room for everyone and wipes the retained messages from the relay.
  async close() {
    this.closed = true;
    clearInterval(this.hb);
    clearInterval(this.clock);
    clearTimeout(this.publishTimer);
    if (this.client) {
      for (let i = 0; i < 3; i++) pub(this.client, this.T.hb, { closed: true }, { qos: 1 });
      const wipes = [pub(this.client, this.T.meta, '', { retain: true }), pub(this.client, this.T.state, '', { retain: true })];
      for (const p of this.state.players) wipes.push(pub(this.client, this.T.to(p.id), '', { retain: true }));
      await Promise.race([Promise.all(wipes), new Promise((r) => setTimeout(r, 2500))]);
      this.client.end(true);
    }
  }

  stop() {
    this.closed = true;
    clearInterval(this.hb);
    clearInterval(this.clock);
    clearTimeout(this.publishTimer);
    this.client?.end(true);
  }
}
