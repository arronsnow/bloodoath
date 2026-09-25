import {
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithEmailLink,
  type Auth,
} from "firebase/auth";

/**
 * Passwordless sign-in by emailed link.
 *
 * Native to Firebase, so unlike Discord, Battle.net and Twitch there is no
 * client to register and no secret to hold. It is also the most robust recovery
 * route on offer: nothing to forget, and it proves control of the address,
 * which is exactly what account recovery needs to establish.
 *
 * Firebase requires the address again when the link is opened, to stop a
 * forwarded or intercepted link signing somebody else in. We keep it in
 * localStorage so the common case (same browser) needs no retyping, and fall
 * back to asking when the link is opened somewhere else.
 */

const KEY = "bo-emaillink-address";

export const linkSettings = () => ({
  url: `${location.origin}/login`,
  handleCodeInApp: true,
});

export async function sendLink(auth: Auth, email: string) {
  const address = email.trim();
  await sendSignInLinkToEmail(auth, address, linkSettings());
  try {
    localStorage.setItem(KEY, address);
  } catch {
    // Private mode: the link still works, we just have to ask on arrival.
  }
}

export const pendingAddress = (): string | null => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export const clearPending = () => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clean up */
  }
};

export const isLink = (auth: Auth, url: string) => isSignInWithEmailLink(auth, url);

export async function completeLink(auth: Auth, email: string, url: string) {
  await signInWithEmailLink(auth, email.trim(), url);
  clearPending();
}
