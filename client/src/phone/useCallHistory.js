import { useCallback, useEffect, useRef, useState } from "react";
import api from "../api/axios";
import { callerLookupNumber, historyKey, readHistory, writeHistory } from "./history";

function storage() {
  try { return window.localStorage; } catch { return null; }
}

// The parent remounts this component when the authenticated account changes.
// Only finalized SIP sessions enter history; lookup results belong to the
// unique session ID, never to whichever caller happens to be on screen now.
export default function useCallHistory(userId) {
  const key = historyKey(userId);
  const [rows, setRows] = useState(() => readHistory(storage(), key));
  const [identities, setIdentities] = useState({});
  const memory = useRef(rows);
  const sessions = useRef(new Map());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      for (const session of sessions.current.values()) session.controller?.abort();
      sessions.current.clear();
    };
  }, []);
  useEffect(() => {
    const update = event => {
      if (event.key !== key) return;
      const stored = readHistory(storage(),key);
      memory.current = stored;
      setRows(stored);
    };
    window.addEventListener("storage",update);
    return () => window.removeEventListener("storage",update);
  }, [key]);

  const commit = useCallback(row => {
    if (!key) return;
    const persisted = readHistory(storage(),key);
    const all = new Map([...memory.current, ...persisted].map(item => [item.id,item]));
    all.set(row.id,row);
    const next = writeHistory(storage(),key,[...all.values()]);
    memory.current = next;
    if (alive.current) setRows(next);
  }, [key]);

  const onCall = useCallback(event => {
    if (!key || !event?.id) return;
    // A pending lookup never blocks ringing or call completion.
    if (event.type === "started") {
      const number = callerLookupNumber(event.peer,event.direction);
      if (!number || !alive.current) return;
      const controller = new AbortController();
      const session = { controller, identity:null, completed:null };
      sessions.current.set(event.id,session);
      api.post("/receivers/caller-name",{phone:number},{signal:controller.signal,timeout:5000})
        .then(({data}) => {
          if (!alive.current || sessions.current.get(event.id) !== session) return;
          const identity = { name: typeof data?.name === "string" && !data.ambiguous ? data.name.trim().slice(0,160) : "", ambiguous: data?.ambiguous === true };
          session.identity = identity;
          if (session.completed) {
            if (identity.name) commit({...session.completed,name:identity.name});
            sessions.current.delete(event.id);
          } else {
            setIdentities(previous => ({...previous,[event.id]:identity}));
          }
        },() => {})
        .finally(() => {
          if (sessions.current.get(event.id) === session) {
            session.controller = null;
            if (session.completed || !session.identity) sessions.current.delete(event.id);
          }
        });
      return;
    }
    if (event.type === "completed") {
      const session = sessions.current.get(event.id);
      const row = {...event, name:session?.identity?.name || ""};
      commit(row);
      if (alive.current) setIdentities(previous => {
        const next = {...previous}; delete next[event.id]; return next;
      });
      if (session?.controller) session.completed = row;
      else sessions.current.delete(event.id);
    }
  }, [commit,key]);

  return {rows, identities, onCall};
}
