// Display one short public subject. Skip contact details, account identifiers
// embedded in URLs, credential-like material, local paths and raw message bodies.
export function subject(message: unknown): string | undefined {
  if (typeof message !== 'string') return
  const line = message
    .split(/[\r\n\u2028\u2029]/, 1)[0]
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (
    !line ||
    /\S+@\S+\.\S+|https?:\/\/|(?:\/Users\/|\/home\/|[a-z]:\\)|(?:gh[pousr]_|github_pat_|AKIA|sk-)[a-z0-9_-]{12,}|[a-z0-9+/_-]{48,}|\b(?:password|secret|token|key)\s*[:=]|bearer\s+|private key/i.test(
      line,
    )
  )
    return
  const points = Array.from(line)
  return points.length <= 140 ? line : points.slice(0, 139).join('').trimEnd() + '…'
}
