import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { conversationDrafts } from "../utils/conversationDrafts";
import { tokenStore } from "../utils/tokenStore";

/** Keep a keyed chat's unsent text without letting old sessions recreate it. */
export function useConversationDraft(userId: string, conversationId: string) {
  const scope = JSON.stringify([userId, conversationId]);
  const session = useMemo(() => tokenStore.get(), [userId, conversationId]);
  const mounted = useRef(true);
  const [state, setState] = useState(() => ({
    scope,
    text: conversationDrafts.read(userId, conversationId),
  }));
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const setValue = useCallback(
    (next: string) => {
      if (!mounted.current || tokenStore.get() !== session) return;
      const text = next.slice(0, 10_000);
      setState({ scope, text });
      if (session) conversationDrafts.write(userId, conversationId, text);
    },
    [userId, conversationId, scope, session],
  );
  const value =
    state.scope === scope
      ? state.text
      : conversationDrafts.read(userId, conversationId);
  return { value, setValue };
}
