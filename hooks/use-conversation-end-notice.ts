import { useEffect, useRef, type MutableRefObject } from "react";
import { trpc } from "@/lib/trpc";
import { speakText } from "@/lib/azure-tts-service";

/**
 * When the member leaves a chat that had a real question, save and speak the
 * one-line notice that a link may bring profit to UR Platform.
 */
export function useConversationEndNotice(
  creatorId: string,
  hadExchangeRef: MutableRefObject<boolean>,
) {
  const closeThread = trpc.aiCreators.closeThread.useMutation();
  const closeRef = useRef(closeThread.mutateAsync);
  closeRef.current = closeThread.mutateAsync;
  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
    hadExchangeRef.current = false;
    const id = creatorId;
    return () => {
      if (firedRef.current || !hadExchangeRef.current) return;
      firedRef.current = true;
      void closeRef
        .current({ creatorId: id })
        .then((result) => {
          if (result.added) void speakText(result.line).catch(() => undefined);
        })
        .catch(() => undefined);
    };
  }, [creatorId, hadExchangeRef]);
}
