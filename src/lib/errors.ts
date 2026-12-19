// Supabase returns plain objects for some failures, so "instanceof Error" is not enough.
export function getErrorMessage(error: unknown, fallback: string) {
  const message = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : ''
  if (!navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(message)) {
    return 'No connection. Check your internet and try again.'
  }
  return message || fallback
}
