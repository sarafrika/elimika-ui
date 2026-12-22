export type PasswordStrength = 'weak' | 'strong';
export const WEAK_PASSWORD_MESSAGE =
  'Use 12+ characters with upper and lower case letters, a number, and a symbol.';

export function passwordStrength(password: string): PasswordStrength {
  const strong =
    password.length >= 12 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9]/.test(password);
  return strong ? 'strong' : 'weak';
}

export function passwordStrengthMessage(password: string): string {
  return passwordStrength(password) === 'strong'
    ? 'Strong password'
    : `Weak password. ${WEAK_PASSWORD_MESSAGE}`;
}
