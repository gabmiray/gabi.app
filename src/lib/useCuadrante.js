import { useCallback, useEffect, useRef, useState } from "react";
import { emptyData, settle } from "./data.js";
import { loadData, saveData } from "./storage.js";

const UNDO_LIMIT = 50;

export function useCuadrante() {
  const [data, setData] = useState(null);
  const [canUndo, setCanUndo] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const current = useRef(null);
  const past = useRef([]);
  const lastKey = useRef({ key: null, at: 0 });
  const dirty = useRef(false);

  const flush = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    saveData(current.current).then(() => setSaveError(false), () => { dirty.current = true; setSaveError(true); });
  }, []);

  useEffect(() => {
    let alive = true;
    loadData().catch(() => null).then((d) => {
      if (!alive) return;
      current.current = d || emptyData();
      setData(current.current);
    });
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onHide);
    return () => { alive = false; window.removeEventListener("pagehide", onHide); document.removeEventListener("visibilitychange", onHide); };
  }, [flush]);

  useEffect(() => {
    if (!data) return undefined;
    const t = setTimeout(flush, 300);
    return () => clearTimeout(t);
  }, [data, flush]);

  const commit = (next) => {
    current.current = next;
    dirty.current = true;
    setCanUndo(past.current.length > 0);
    setData(next);
    return next;
  };

  // key agrupa las pulsaciones seguidas en un mismo campo en un solo paso de deshacer.
  const update = useCallback((fn, key = null) => {
    const prev = current.current;
    const next = settle(prev, fn(prev));
    if (next === prev) return prev;
    const now = Date.now();
    if (!key || key !== lastKey.current.key || now - lastKey.current.at > 1500) past.current = [...past.current.slice(-UNDO_LIMIT + 1), prev];
    lastKey.current = { key, at: now };
    return commit(next);
  }, []);

  const undo = useCallback(() => {
    if (!past.current.length) return;
    const prev = past.current.pop();
    lastKey.current = { key: null, at: 0 };
    commit(prev);
  }, []);

  return { data, update, undo, canUndo, saveError, current };
}
