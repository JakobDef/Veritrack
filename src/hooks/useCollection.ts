"use client";

import { useEffect, useState } from "react";
import {
  onSnapshot,
  queryEqual,
  refEqual,
  type DocumentReference,
  type FirestoreError,
  type Query,
} from "firebase/firestore";

export type Async<T> = {
  data: T;
  loading: boolean;
  error: FirestoreError | null;
};

/**
 * Live list backed by `onSnapshot`. Unsubscribes on unmount and on query change.
 *
 * Callers build queries inline, which produces a brand new object on every
 * render. Subscribing on that object's identity would tear down and re-create
 * the listener every render, which re-renders again: an infinite loop that
 * silently burns Firestore reads. `queryEqual` compares by content instead, and
 * the swap happens in the render phase (React's documented "adjust state when
 * props change" pattern) so no effect ever has to call setState synchronously.
 */
export function useCollection<T>(query: Query<T> | null): Async<T[]> {
  const [stable, setStable] = useState<Query<T> | null>(query);
  const [state, setState] = useState<Async<T[]>>({
    data: [],
    loading: query !== null,
    error: null,
  });

  const same = query === stable || (query !== null && stable !== null && queryEqual(query, stable));
  if (!same) {
    setStable(query);
    setState({ data: [], loading: query !== null, error: null });
  }
  const active = same ? stable : query;

  useEffect(() => {
    if (!active) return;
    return onSnapshot(
      active,
      (snap) => setState({ data: snap.docs.map((doc) => doc.data()), loading: false, error: null }),
      (error) => {
        console.error("Firestore listener failed:", error);
        setState({ data: [], loading: false, error });
      },
    );
  }, [active]);

  return state;
}

/** Live single document. `data` is null while loading and when the doc is missing. */
export function useDocument<T>(
  ref: DocumentReference<T> | null,
  { requireServer = false, attempt = 0 } = {},
): Async<T | null> {
  const [source, setSource] = useState({ ref, attempt, requireServer });
  const [result, setResult] = useState<(Async<T | null> & { source: typeof source }) | null>(null);
  const same =
    ref === source.ref || (ref !== null && source.ref !== null && refEqual(ref, source.ref));
  if (!same || attempt !== source.attempt || requireServer !== source.requireServer) {
    setSource({ ref, attempt, requireServer });
  }

  useEffect(() => {
    const { ref: active, requireServer } = source;
    if (!active) return;
    return onSnapshot(
      active,
      { includeMetadataChanges: requireServer },
      (snap) => {
        // Cached absence must never trigger band removal or a first-time onboarding redirect.
        if (requireServer && (snap.metadata.fromCache || snap.metadata.hasPendingWrites)) return;
        setResult({
          source,
          data: snap.exists() ? snap.data() : null,
          loading: false,
          error: null,
        });
      },
      (error) => {
        console.error("Firestore listener failed:", error);
        setResult({ source, data: null, loading: false, error });
      },
    );
  }, [source]);

  return result?.source === source ? result : { data: null, loading: ref !== null, error: null };
}
