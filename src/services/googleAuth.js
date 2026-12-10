// Checks a "Sign in with Google" credential (an ID token) and returns who it belongs to.
// Kept in its own file so tests can replace it with a fake Google.
import { OAuth2Client } from 'google-auth-library';

class GoogleAuthError extends Error {
  constructor(message, status = 401) {
    super(message);
    this.status = status;
  }
}

let client;

// Returns { googleId, email, name } for a valid credential, or throws GoogleAuthError.
const verifyGoogleCredential = async (credential) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new GoogleAuthError('Google sign-in is not set up on this server (GOOGLE_CLIENT_ID is missing)', 500);
  }
  client ??= new OAuth2Client(clientId);

  let payload;
  try {
    // Checks Google's signature, that the token hasn't expired, that Google issued it, and
    // that it was made for OUR Client ID (audience). Without that last check, a token
    // from any other website's Google button could log in here.
    const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    throw new GoogleAuthError('Google sign-in failed. Please try again');
  }

  // Only trust the email if Google itself has confirmed the person owns it
  if (!payload?.email || !payload.email_verified) {
    throw new GoogleAuthError('Your Google account email is not verified');
  }

  return {
    googleId: payload.sub, // stable id; the email on a Google account can change, this can't
    email: payload.email.toLowerCase(),
    name: payload.name || null,
  };
};

export { GoogleAuthError, verifyGoogleCredential };
