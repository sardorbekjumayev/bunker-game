// Voice chat: a WebRTC audio mesh between the players who switched voice on.
// Signalling messages travel through the host over the encrypted game channel.
//
// For every pair, the player with the larger id says "hello" and the one with
// the smaller id answers with an offer. That way there is never an offer collision.
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }];
const RETRY_MS = 9000;

export class VoiceMesh {
  constructor({ myId, sendSignal, onChange }) {
    this.myId = myId;
    this.sendSignal = sendSignal;
    this.onChange = onChange; // (peerId -> 'connecting'|'connected') map
    this.peers = new Map(); // id -> { pc, audio, queue, state, helloAt }
    this.stream = null;
    this.muted = false;
    this.wanted = new Set();
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    this.setMuted(false);
  }

  setMuted(muted) {
    this.muted = muted;
    for (const t of this.stream?.getAudioTracks() || []) t.enabled = !muted;
  }

  stop() {
    for (const id of [...this.peers.keys()]) this.drop(id);
    for (const t of this.stream?.getTracks() || []) t.stop();
    this.stream = null;
    this.wanted.clear();
    this.emit();
  }

  // Called whenever the list of players with voice switched on changes.
  update(ids) {
    if (!this.stream) return;
    this.wanted = new Set(ids.filter((id) => id !== this.myId));
    for (const id of [...this.peers.keys()]) if (!this.wanted.has(id)) this.drop(id);
    const now = Date.now();
    for (const id of this.wanted) {
      const p = this.peers.get(id);
      const stale = !p || (p.state !== 'connected' && now - p.helloAt > RETRY_MS);
      if (this.myId > id && stale) this.hello(id);
    }
  }

  hello(id) {
    const p = this.peers.get(id);
    if (p) p.helloAt = Date.now();
    else this.peers.set(id, { pc: null, audio: null, queue: [], state: 'connecting', helloAt: Date.now() });
    this.sendSignal(id, { kind: 'hello' });
    this.emit();
  }

  makePc(id) {
    this.drop(id, true);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const entry = { pc, audio: null, queue: [], state: 'connecting', helloAt: Date.now() };
    this.peers.set(id, entry);
    for (const t of this.stream.getTracks()) pc.addTrack(t, this.stream);
    pc.onicecandidate = (e) => e.candidate && this.sendSignal(id, { kind: 'ice', candidate: e.candidate.toJSON() });
    pc.ontrack = (e) => {
      if (!entry.audio) {
        entry.audio = new Audio();
        entry.audio.autoplay = true;
      }
      entry.audio.srcObject = e.streams[0];
      entry.audio.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      entry.state = st === 'connected' ? 'connected' : 'connecting';
      if (st === 'failed') entry.helloAt = 0; // retry on the next update
      this.emit();
    };
    return entry;
  }

  async handle({ from, data }) {
    if (!this.stream || !data || !this.wanted.has(from)) return;
    try {
      if (data.kind === 'hello' && this.myId < from) {
        const { pc } = this.makePc(from);
        await pc.setLocalDescription(await pc.createOffer());
        this.sendSignal(from, { kind: 'offer', sdp: pc.localDescription.toJSON() });
      } else if (data.kind === 'offer' && this.myId > from) {
        const entry = this.makePc(from);
        await entry.pc.setRemoteDescription(data.sdp);
        await entry.pc.setLocalDescription(await entry.pc.createAnswer());
        this.sendSignal(from, { kind: 'answer', sdp: entry.pc.localDescription.toJSON() });
        await this.flush(entry);
      } else if (data.kind === 'answer') {
        const entry = this.peers.get(from);
        if (!entry?.pc || entry.pc.signalingState !== 'have-local-offer') return;
        await entry.pc.setRemoteDescription(data.sdp);
        await this.flush(entry);
      } else if (data.kind === 'ice') {
        const entry = this.peers.get(from);
        if (!entry?.pc) return;
        if (entry.pc.remoteDescription) await entry.pc.addIceCandidate(data.candidate);
        else entry.queue.push(data.candidate);
      }
    } catch (err) {
      console.warn('voice signal failed', err);
    }
    this.emit();
  }

  async flush(entry) {
    for (const c of entry.queue.splice(0)) await entry.pc.addIceCandidate(c).catch(() => {});
  }

  drop(id, keep = false) {
    const p = this.peers.get(id);
    if (!p) return;
    p.pc?.close();
    if (p.audio) p.audio.srcObject = null;
    if (!keep) this.peers.delete(id);
    this.emit();
  }

  emit() {
    this.onChange?.(Object.fromEntries([...this.peers].map(([id, p]) => [id, p.state])));
  }
}
