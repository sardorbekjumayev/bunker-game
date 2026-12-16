// End-to-end encryption between the host and each player (ECDH P-256 + AES-GCM).
// The public MQTT broker only ever sees ciphertext for private data (cards, votes).
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const subtle = () => {
  if (!globalThis.crypto?.subtle) throw new Error('This page must be opened over HTTPS (or localhost) to play.');
  return globalThis.crypto.subtle;
};

const toB64 = (buf) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
};
const fromB64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

export async function generateKeys() {
  const kp = await subtle().generateKey(ECDH, true, ['deriveKey']);
  return {
    priv: await subtle().exportKey('jwk', kp.privateKey),
    pub: await subtle().exportKey('jwk', kp.publicKey),
  };
}

export async function deriveShared(privJwk, pubJwk) {
  const priv = await subtle().importKey('jwk', privJwk, ECDH, false, ['deriveKey']);
  const pub = await subtle().importKey('jwk', pubJwk, ECDH, false, []);
  return subtle().deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

export async function seal(key, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(obj));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, data);
  return { iv: toB64(iv), ct: toB64(ct) };
}

export async function unseal(key, box) {
  const pt = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(box.iv) }, key, fromB64(box.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

export const pubId = (jwk) => `${jwk.x}.${jwk.y}`;
