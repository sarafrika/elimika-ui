export function isMinor(dob?: string | Date | null, today = new Date()): boolean {
  if (!dob) return false;
  const parsed =
    dob instanceof Date
      ? dob
      : /^\d{4}-\d{2}-\d{2}$/.test(dob)
        ? new Date(`${dob}T00:00:00`)
        : new Date(dob);
  if (Number.isNaN(parsed.getTime())) return false;
  const age =
    today.getFullYear() -
    parsed.getFullYear() -
    (today.getMonth() < parsed.getMonth() ||
    (today.getMonth() === parsed.getMonth() && today.getDate() < parsed.getDate())
      ? 1
      : 0);
  return age < 18;
}
