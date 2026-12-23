/**
 * Return a Cameroon phone number in the canonical form used by the User model.
 *
 * Accepted examples include:
 *   +237 6XX XXX XXX
 *   2376XXXXXXXX
 *   06XXXXXXXX
 *   6XXXXXXXX
 */
export function normalizeCameroonPhone(input: string): string {
  const digits = String(input ?? '').replace(/\D/g, '')
  if (!digits) return ''

  let national = digits
  if (digits.startsWith('237')) national = digits.slice(3)
  else if (digits.startsWith('0')) national = digits.slice(1)

  if (!/^[256]\d{8}$/.test(national)) return ''
  return `+237${national}`
}

/**
 * Build the legacy representations that may already exist in MongoDB.
 * New and updated accounts should always be stored canonically, but accepting
 * these forms prevents an existing account from becoming unreachable after
 * the login fix.
 */
export function phoneLookupCandidates(input: string): string[] {
  const canonical = normalizeCameroonPhone(input)
  if (!canonical) return []

  const national = canonical.slice(4)
  return [...new Set([
    canonical,
    canonical.slice(1),
    `0${national}`,
    national,
    `+237 ${national.slice(0, 3)} ${national.slice(3, 6)} ${national.slice(6)}`,
  ])]
}
