import { AppError } from '../middleware/errorHandler.js';

export async function verifyGoogleIdToken(idToken) {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new AppError(401, 'Invalid Google ID token');
  }

  const payload = await response.json();
  if (!payload.email || payload.email_verified === 'false') {
    throw new AppError(401, 'Google account email is not verified');
  }

  return {
    email: payload.email,
    name: payload.name || null,
    avatarUrl: payload.picture || null,
    sub: payload.sub,
  };
}