export type ChatSendNoticeKind = "signin" | "timeout" | "retry";

const SIGN_IN_NOTICE =
  "Your sign-in expired. Sign in again, then press Send. Your question stays in the box.";
const TIMEOUT_NOTICE =
  "That answer took too long. Your question stays in the box. Press Send to try again.";
const RETRY_NOTICE = "The AI service hit an error. Your question stays in the box. Press Try again.";

/** Short sentence for a failed AI send. The matching button sits next to it. */
export function plainAiSendFailure(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/please login|\b10001\b|unauthorized|sign in again|jwt|token is expired/i.test(raw)) {
    return SIGN_IN_NOTICE;
  }
  if (/timed out|aborted|abort/i.test(raw)) return TIMEOUT_NOTICE;
  if (/fetch|network|failed to connect|ECONNREFUSED/i.test(raw)) {
    return "The website could not be reached. Your question stays in the box. Press Try again.";
  }
  if (/rate limit|429|quota/i.test(raw)) {
    return "The AI is busy right now. Wait a minute, then press Try again.";
  }
  return RETRY_NOTICE;
}

/** Which one-tap action belongs next to a failed chat notice. */
export function chatSendNoticeKind(status: string | null | undefined): ChatSendNoticeKind | null {
  const text = status?.trim() ?? "";
  if (!text) return null;
  if (/working on|queued|generating|playback|speaking|reply ready|tap clear again|this chat is cleared|could not be cleared|in the chat box|photo stays/i.test(text)) {
    return null;
  }
  if (/sign-in expired|sign in again|sign in, then press send|unauthorized|token is expired/i.test(text)) {
    return "signin";
  }
  if (/took too long|timed out/i.test(text)) return "timeout";
  return "retry";
}
