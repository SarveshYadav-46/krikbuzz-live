/**
 * Centralized JWT and password-hashing configuration.
 * - Requires a cryptographically strong JWT_SECRET (>= 32 chars) from environment variables.
 * - Never falls back to a weak or hardcoded secret.
 */
export const MIN_JWT_SECRET_LENGTH = 32;
export const DEFAULT_JWT_EXPIRES_IN = "24h";
export const DEFAULT_BCRYPT_ROUNDS = 12;

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be configured in backend/.env with at least ${MIN_JWT_SECRET_LENGTH} characters.`
    );
  }
  return secret;
}

export function getJwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN?.trim() || DEFAULT_JWT_EXPIRES_IN;
}

export function getBcryptRounds() {
  const raw = Number(process.env.BCRYPT_ROUNDS);
  if (Number.isInteger(raw) && raw >= 10 && raw <= 14) {
    return raw;
  }
  return DEFAULT_BCRYPT_ROUNDS;
}
