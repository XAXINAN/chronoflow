import { useCallback, useRef, useState } from 'react';

/** 会话令牌与代际计数：所有异步会话回调都通过 generation 判断是否已过期。 */
export function useTokenState() {
  const [token, setTokenState] = useState<string | null>(null);
  const currentToken = useRef<string | null>(null);
  const sessionGeneration = useRef(0);
  const setToken = useCallback((value: string | null) => {
    currentToken.current = value;
    setTokenState(value);
  }, []);
  return { token, sessionToken: token ?? '', setToken, currentToken, sessionGeneration };
}
