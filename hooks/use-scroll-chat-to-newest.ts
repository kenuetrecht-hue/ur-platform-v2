import { useCallback, useEffect, useRef } from "react";
import type { ScrollView } from "react-native";

/** Keep the newest exchange (top of an inverted thread) on screen. */
export function useScrollChatToNewest(trigger: number) {
  const ref = useRef<ScrollView>(null);

  const scrollToNewest = useCallback(() => {
    const run = () => {
      const view = ref.current;
      view?.scrollTo({ y: 0, animated: false });
      const node = view as { getScrollableNode?: () => { scrollTop?: number } } | null;
      const el = node?.getScrollableNode?.();
      if (el && typeof el.scrollTop === "number") el.scrollTop = 0;
    };
    requestAnimationFrame(run);
    setTimeout(run, 80);
  }, []);

  useEffect(() => {
    scrollToNewest();
  }, [trigger, scrollToNewest]);

  return { ref, scrollToNewest };
}
