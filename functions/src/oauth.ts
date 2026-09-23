import { HttpsError } from "firebase-functions/v2/https";

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

/**
 * Exchange an authorization code for an access token.
 *
 * Both providers use a standard OAuth2 authorization-code exchange with the
 * client secret in the POST body. Blizzard also accepts HTTP Basic; the body
 * form works for both, so we only have one code path.
 */
export async function exchangeCode(opts: {
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
}): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    redirect_uri: opts.redirectUri,
    client_id: opts.clientId,
    client_secret: opts.clientSecret,
  });

  const res = await fetch(opts.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // Never echo the raw body back to the client: it can contain the code.
    console.error("token exchange failed", opts.tokenUrl, res.status, detail.slice(0, 500));
    throw new HttpsError("permission-denied", "Could not verify that sign-in with the provider.");
  }

  return (await res.json()) as TokenResponse;
}

export async function getJson<T>(url: string, accessToken: string, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, ...headers },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("api call failed", url, res.status, detail.slice(0, 300));
    throw new HttpsError("unavailable", `Provider request failed (${res.status}).`);
  }
  return (await res.json()) as T;
}

/** Redirect URIs must be on a host we control, or the code can be stolen. */
export function assertAllowedRedirect(redirectUri: string, allowed: string[]) {
  if (!allowed.includes(redirectUri)) {
    console.error("rejected redirect_uri", redirectUri);
    throw new HttpsError("invalid-argument", "Unrecognised redirect URI.");
  }
}
