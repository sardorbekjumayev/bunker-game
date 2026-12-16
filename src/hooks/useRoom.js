import { useCallback, useEffect, useRef, useState } from 'react';
import { HostRoom } from '../net/host.js';
import { ClientRoom } from '../net/client.js';
import { generateKeys } from '../net/crypto.js';
import { clearSession, loadHostData, loadSession, randomId, saveName, saveSession } from '../net/session.js';
import { isValidCode, normalizeCode } from '../net/broker.js';

export function useRoom(toast) {
  const [session, setSession] = useState(loadSession);
  const [view, setView] = useState({ pub: null, me: null });
  const [status, setStatus] = useState('idle');
  const [offset, setOffset] = useState(0);
  const [hostSeen, setHostSeen] = useState(Date.now());
  const [notice, setNotice] = useState(null); // { title, message } shown after we drop out of a game
  const [busy, setBusy] = useState(false);
  const roomRef = useRef(null);
  const signalFns = useRef(new Set());
  const emitSignal = useCallback((sig) => {
    for (const fn of signalFns.current) fn(sig);
  }, []);

  const end = useCallback((title, message) => {
    roomRef.current?.stop();
    roomRef.current = null;
    clearSession();
    setSession(null);
    setView({ pub: null, me: null });
    setStatus('idle');
    if (title) setNotice({ title, message });
  }, []);

  // (Re)connect whenever there is a session — this is how a refresh resumes the game.
  useEffect(() => {
    if (!session) return undefined;
    if (roomRef.current && roomRef.current.code === session.code) return undefined;
    let cancelled = false;
    setStatus('connecting');
    (async () => {
      try {
        if (session.role === 'host') {
          const data = loadHostData();
          if (!data?.state || data.state.code !== session.code) {
            end('Game lost', 'The saved game on this device could not be found.');
            return;
          }
          const room = await HostRoom.resume({
            code: session.code,
            hostId: session.playerId,
            keys: session.keys,
            data,
            onStatus: setStatus,
          });
          if (cancelled) return room.stop();
          roomRef.current = room;
          room.subscribe(setView);
          room.onSignal(emitSignal);
          setView(room.views());
          setStatus('online');
        } else {
          const room = new ClientRoom({
            code: session.code,
            playerId: session.playerId,
            keys: session.keys,
            name: session.name,
            on: {
              state: (pub) => setView((v) => ({ ...v, pub })),
              private: (me) => setView((v) => ({ ...v, me })),
              status: setStatus,
              offset: setOffset,
              hostSeen: setHostSeen,
              event: (e) => {
                if (e.type === 'signal') emitSignal({ from: e.from, data: e.data });
                else if (e.type === 'error') toast(e.message, 'error');
                else if (e.type === 'rejected') end('Could not join', e.message);
                else if (e.type === 'notfound') end('Room not found', `There is no open room with the code ${session.code}. Check the code and try again.`);
                else if (e.type === 'closed') end('Room closed', 'The host has closed this room.');
                else if (e.type === 'removed') end('Removed', e.message);
              },
            },
          });
          roomRef.current = room;
          await room.start();
          if (cancelled) return room.stop();
          setStatus('online');
        }
      } catch (err) {
        if (!cancelled) {
          setStatus('offline');
          toast(err.message || 'Connection failed', 'error');
          roomRef.current = null;
          setTimeout(() => !cancelled && setSession((s) => (s ? { ...s } : s)), 4000); // retry
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session, end, toast, emitSignal]);

  useEffect(() => () => roomRef.current?.stop(), []);

  const create = useCallback(
    async (name, settings) => {
      if (session) return toast('You are already in a game. Leave it first.', 'error');
      setBusy(true);
      try {
        saveName(name);
        const keys = await generateKeys();
        const hostId = randomId();
        setStatus('connecting');
        const room = await HostRoom.create({ name, hostId, keys, settings, onStatus: setStatus });
        roomRef.current = room;
        room.subscribe(setView);
        room.onSignal(emitSignal);
        setView(room.views());
        const s = { code: room.code, playerId: hostId, role: 'host', name, keys };
        saveSession(s);
        setSession(s);
        setStatus('online');
      } catch (err) {
        setStatus('idle');
        toast(err.message, 'error');
      } finally {
        setBusy(false);
      }
    },
    [session, toast, emitSignal],
  );

  const join = useCallback(
    async (name, rawCode) => {
      if (session) return toast('You are already in a game. Leave it first.', 'error');
      const code = normalizeCode(rawCode);
      if (!isValidCode(code)) return toast('Enter the 5-character room code.', 'error');
      setBusy(true);
      try {
        saveName(name);
        const keys = await generateKeys();
        const s = { code, playerId: randomId(), role: 'player', name, keys };
        saveSession(s);
        setSession(s);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        setBusy(false);
      }
    },
    [session, toast],
  );

  const send = useCallback(
    async (action) => {
      const room = roomRef.current;
      if (!room) return toast('Not connected yet.', 'error');
      try {
        if (room instanceof HostRoom) room.dispatch(action);
        else await room.send(action);
        return true;
      } catch (err) {
        toast(err.message, 'error');
        return false;
      }
    },
    [toast],
  );

  // Voice-chat signalling: always relayed through the host.
  const sendSignal = useCallback((to, data) => {
    const room = roomRef.current;
    if (!room) return;
    if (room instanceof HostRoom) room.sendSignal(to, data);
    else room.send({ type: 'signal', to, data }).catch(() => {});
  }, []);
  const onSignal = useCallback((fn) => {
    signalFns.current.add(fn);
    return () => signalFns.current.delete(fn);
  }, []);

  const leave = useCallback(async () => {
    const room = roomRef.current;
    try {
      if (room instanceof HostRoom) await room.close();
      else if (room) await room.send({ type: 'leave' });
    } catch {
      /* leaving anyway */
    }
    end(null);
  }, [end]);

  return {
    session,
    pub: view.pub,
    me: view.me,
    isHost: session?.role === 'host',
    status,
    offset: session?.role === 'host' ? 0 : offset,
    hostSeen: session?.role === 'host' ? Date.now() : hostSeen,
    busy,
    notice,
    clearNotice: () => setNotice(null),
    create,
    join,
    send,
    leave,
    sendSignal,
    onSignal,
  };
}
