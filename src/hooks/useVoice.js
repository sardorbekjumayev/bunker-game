import { useCallback, useEffect, useRef, useState } from 'react';
import { VoiceMesh } from '../net/voice.js';

// Voice chat state for the game screen: join/leave, mute, and the live mesh.
export function useVoice(room, toast) {
  const { pub, me, send, sendSignal, onSignal } = room;
  const meshRef = useRef(null);
  const [on, setOn] = useState(false);
  const [muted, setMuted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [links, setLinks] = useState({});
  const myId = me?.id;
  const meP = pub?.players.find((p) => p.id === myId);

  // after a page refresh the old connection is gone: clear a stale "voice on" flag
  useEffect(() => {
    if (meP?.voice && !meshRef.current) send({ type: 'voice', on: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!meP]);

  useEffect(() => onSignal((sig) => meshRef.current?.handle(sig)), [onSignal]);

  const peerIds = (pub?.players || []).filter((p) => p.voice && p.connected && !p.left).map((p) => p.id);
  const peerKey = peerIds.sort().join(',');
  useEffect(() => {
    meshRef.current?.update(peerKey ? peerKey.split(',') : []);
  }, [peerKey]);
  useEffect(() => {
    const t = setInterval(() => meshRef.current?.update(peerKey ? peerKey.split(',') : []), 4000);
    return () => clearInterval(t);
  }, [peerKey]);

  useEffect(() => () => meshRef.current?.stop(), []);

  const join = useCallback(async () => {
    if (!myId || meshRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) return toast('Voice chat is not supported in this browser.', 'error');
    setBusy(true);
    const mesh = new VoiceMesh({ myId, sendSignal, onChange: setLinks });
    try {
      await mesh.start();
      meshRef.current = mesh;
      setOn(true);
      setMuted(false);
      send({ type: 'voice', on: true, muted: false });
    } catch {
      mesh.stop();
      toast('Microphone access was blocked. Allow it in the browser settings to talk.', 'error');
    } finally {
      setBusy(false);
    }
  }, [myId, sendSignal, send, toast]);

  const leave = useCallback(() => {
    meshRef.current?.stop();
    meshRef.current = null;
    setOn(false);
    setLinks({});
    send({ type: 'voice', on: false });
  }, [send]);

  const toggleMute = useCallback(() => {
    if (!meshRef.current) return;
    const next = !muted;
    meshRef.current.setMuted(next);
    setMuted(next);
    send({ type: 'voice', on: true, muted: next });
  }, [muted, send]);

  return { on, muted, busy, links, join, leave, toggleMute, myId };
}
