import { useCallback, useEffect, useRef, useState } from "react";
import ActionDialog from "./ActionDialog.jsx";

export default function useActionDialog() {
  const [request, setRequest] = useState(null);
  const resolverRef = useRef(null);
  const ask = useCallback((config) => {
    resolverRef.current?.(null);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setRequest({ config, key: Date.now() + Math.random() });
    });
  }, []);
  const close = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setRequest(null);
    resolve?.(result);
  }, []);
  useEffect(() => () => resolverRef.current?.(null), []);
  return [
    request ? (
      <ActionDialog key={request.key} config={request.config} onClose={close} />
    ) : null,
    ask,
  ];
}
