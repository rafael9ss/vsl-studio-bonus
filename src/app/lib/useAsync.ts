import { useCallback, useEffect, useRef, useState } from "react";

type State<T> = { data: T | null; error: unknown; loading: boolean };

/**
 * Busca assíncrona com guarda de corrida: quando os filtros mudam rápido, só
 * a resposta da última chamada pode escrever no estado.
 */
export function useAsync<T>(factory: () => Promise<T>, deps: unknown[], enabled = true) {
  const [state, setState] = useState<State<T>>({ data: null, error: null, loading: enabled });
  const runId = useRef(0);
  const factoryRef = useRef(factory);
  factoryRef.current = factory;

  const run = useCallback(() => {
    if (!enabled) {
      setState({ data: null, error: null, loading: false });
      return;
    }

    const id = ++runId.current;
    setState((previous) => ({ ...previous, loading: true, error: null }));

    factoryRef
      .current()
      .then((data) => {
        if (id === runId.current) setState({ data, error: null, loading: false });
      })
      .catch((error: unknown) => {
        if (id === runId.current) setState({ data: null, error, loading: false });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  useEffect(run, [run]);

  return { ...state, reload: run };
}

/** Repete um efeito num intervalo fixo — usado pela visão "ao vivo". */
export function useInterval(callback: () => void, ms: number | null) {
  const saved = useRef(callback);
  saved.current = callback;

  useEffect(() => {
    if (ms === null) return;
    const id = window.setInterval(() => saved.current(), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}
