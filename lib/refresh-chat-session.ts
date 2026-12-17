import { getAccessToken, setAccessToken, setRefreshToken } from "./auth-storage";
import { getSupabaseClientAsync } from "./supabase";

function sessionIsStale(expiresAt: number | undefined): boolean {
  if (!expiresAt) return true;
  return expiresAt * 1000 < Date.now() + 60_000;
}

/** Copy a fresh sign-in into the token the chat request sends. */
export async function refreshChatAccessToken(): Promise<boolean> {
  try {
    const supabase = await getSupabaseClientAsync();
    const { data } = await supabase.auth.getSession();
    let session = data.session;
    if (!session?.access_token || sessionIsStale(session.expires_at)) {
      const refreshed = await supabase.auth.refreshSession();
      if (refreshed.data.session?.access_token) {
        session = refreshed.data.session;
      }
    }
    if (session?.access_token) {
      await setAccessToken(session.access_token);
      if (session.refresh_token) {
        await setRefreshToken(session.refresh_token);
      }
      return true;
    }
  } catch {
    /* The stored token is still worth trying. */
  }
  return Boolean(await getAccessToken());
}
