//src/hooks/useFocusLoad.ts
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

interface State<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

/**
 * Runs `loader` every time the screen gains focus (so lists refresh after
 * add / edit screens close). The spinner only shows on the first load.
 * `deps` are the values the loader depends on (e.g. familyId, memberId).
 */
export function useFocusLoad<T>(loader: () => Promise<T>, deps: ReadonlyArray<unknown>) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [state, setState] = useState<State<T>>({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setState((s) => ({ ...s, loading: s.data === null, error: null }));
      loaderRef
        .current()
        .then((data) => active && setState({ data, loading: false, error: null }))
        .catch(
          () =>
            active &&
            setState((s) => ({
              ...s,
              loading: false,
              error: "We could not load this. Check your connection and try again.",
            }))
        );
        /* .catch((e) => {
          console.log("useFocusLoad error:", e?.code, e?.message);
          return active && setState((s) => ({ ...s, loading: false, error: "We could not load this. Check your connection and try again." }));
        }) */
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tick, ...deps])
  );

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
