// A player's connection to the host through the relay.
import { BROKERS, brokerIndexOf, connectBroker, pub, topics } from './broker.js';
import { deriveShared, pubId, seal, unseal } from './crypto.js';
import { randomId } from './session.js';

const PING_MS = 5000;
const NOT_FOUND_MS = 8000;

export class ClientRoom {
  constructor({ code, playerId, keys, name, on }) {
    this.code = code;
    this.playerId = playerId;
    this.keys = keys;
    this.name = name;
    this.on = on; // { state, private, event, status, offset, hostSeen }
    this.T = topics(code);
    this.key = null;
    this.hostPubId = null;
    this.pendingPrivate = null;
    this.pendingEvents = [];
    this.stopped = false;
    this.ver = -1;
    this.gotPrivate = false;
    this.lastSync = 0;
  }

  async start() {
    this.client = await connectBroker(BROKERS[brokerIndexOf(this.code)], { onStatus: (s) => this.on.status?.(s) });
    if (this.stopped) return this.client.end(true);
    this.client.on('message', (topic, buf) => this.onMessage(topic, buf.toString()).catch(() => {}));
    this.client.on('connect', () => {
      // re-announce ourselves after every reconnect
      if (this.key) this.send({ type: 'join', name: this.name }).catch(() => {});
    });
    const T = this.T;
    await new Promise((res) =>
      this.client.subscribe([T.meta, T.state, T.hb, T.to(this.playerId), T.evt(this.playerId)], { qos: 1 }, () => res()),
    );
    // knock until the host answers with its key (works even where retained messages are not kept)
    const knock = () => {
      if (!this.key && !this.stopped && this.client.connected) pub(this.client, T.hello, { from: this.playerId }, { qos: 0 });
    };
    knock();
    this.knocker = setInterval(knock, 1500);
    this.notFoundTimer = setTimeout(() => {
      if (!this.key && !this.stopped) this.on.event?.({ type: 'notfound', message: 'No room with this code was found.' });
    }, NOT_FOUND_MS);
    this.pinger = setInterval(() => {
      if (this.key && this.client.connected) this.send({ type: 'ping' }).catch(() => {});
    }, PING_MS);
  }

  async onMessage(topic, str) {
    const T = this.T;
    if (topic === T.meta) {
      if (!str) {
        if (this.key) this.on.event?.({ type: 'closed', message: 'The host closed the room.' });
        return;
      }
      await this.useHostKey(JSON.parse(str).hostPub);
      return;
    }
    if (topic === T.state) {
      if (!str) return;
      const s = JSON.parse(str);
      if (typeof s.ver === 'number') this.ver = s.ver;
      this.on.state?.(s);
      return;
    }
    if (topic === T.hb) {
      const hb = JSON.parse(str);
      if (hb.closed) {
        if (this.key) this.on.event?.({ type: 'closed', message: 'The host closed the room.' });
        return;
      }
      if (hb.hostPub) await this.useHostKey(hb.hostPub);
      this.on.offset?.(hb.now - Date.now());
      this.on.hostSeen?.(Date.now());
      // missed an update (or never got our cards)? ask the host to resend
      if (this.key && (hb.ver !== this.ver || !this.gotPrivate) && Date.now() - this.lastSync > 2500) {
        this.lastSync = Date.now();
        this.send({ type: 'sync' }).catch(() => {});
      }
      return;
    }
    if (topic === T.to(this.playerId)) {
      if (!str) return this.on.private?.(null);
      if (!this.key) this.pendingPrivate = str;
      else await this.handlePrivate(str);
      return;
    }
    if (topic === T.evt(this.playerId)) {
      if (!this.key) this.pendingEvents.push(str);
      else await this.handleEvent(str);
    }
  }

  async useHostKey(hostPub) {
    const id = pubId(hostPub);
    if (id === this.hostPubId) return;
    this.hostPubId = id;
    this.key = await deriveShared(this.keys.priv, hostPub);
    clearTimeout(this.notFoundTimer);
    await this.send({ type: 'join', name: this.name });
    if (this.pendingPrivate) {
      const p = this.pendingPrivate;
      this.pendingPrivate = null;
      await this.handlePrivate(p);
    }
    for (const e of this.pendingEvents.splice(0)) await this.handleEvent(e);
  }

  async handlePrivate(str) {
    try {
      this.on.private?.(await unseal(this.key, JSON.parse(str)));
      this.gotPrivate = true;
    } catch {
      /* encrypted for an older key: ignore */
    }
  }

  async handleEvent(str) {
    try {
      this.on.event?.(await unseal(this.key, JSON.parse(str)));
    } catch {
      /* ignore */
    }
  }

  async send(action) {
    if (!this.key) throw new Error('Not connected to the host yet.');
    const box = await seal(this.key, { ...action, aid: randomId(8) });
    await pub(this.client, this.T.host, { from: this.playerId, pub: this.keys.pub, box });
  }

  stop() {
    this.stopped = true;
    clearInterval(this.pinger);
    clearInterval(this.knocker);
    clearTimeout(this.notFoundTimer);
    this.client?.end(true);
  }
}
