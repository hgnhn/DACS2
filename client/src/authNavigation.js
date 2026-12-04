const validationOrigin = 'https://internal.invalid';
const unsafeCharacters = /[\\\u0000-\u001f\u007f]/;
const encodedByte = /%[\da-f]{2}/i;

// Query values arrive decoded once. Check further encoding layers too, while
// retaining the original route so its own query/hash values are not rewritten.
export function safeAuthNext(value) {
  if (typeof value !== 'string' || value !== value.trim()) return null;
  let checked = value;
  for (let layer = 0; layer < 8; layer += 1) {
    if (!checked.startsWith('/') || checked.startsWith('//') || unsafeCharacters.test(checked))
      return null;
    const pathname = checked.split(/[?#]/, 1)[0];
    if (/(?:^|\/)\.{1,2}(?:\/|$)/.test(pathname)) return null;
    try {
      const destination = new URL(checked, validationOrigin);
      if (destination.origin !== validationOrigin || destination.pathname.startsWith('//'))
        return null;
      if (!encodedByte.test(checked)) return value;
      checked = decodeURIComponent(checked);
    } catch {
      return null;
    }
  }
  return null;
}

export function authSwitchPath(register, next) {
  const route = register ? '/login' : '/register';
  const destination = safeAuthNext(next);
  return destination ? `${route}?${new URLSearchParams({ next: destination })}` : route;
}

export function authSuccessPath(user, next) {
  return (
    safeAuthNext(next) ||
    (user?.role === 'employer' ? '/employer/jobs' : user?.role === 'admin' ? '/admin' : '/jobs')
  );
}

export function isJobNext(next) {
  const destination = safeAuthNext(next);
  return Boolean(destination && /^\/jobs\/[^/?#]+\/?(?:[?#]|$)/.test(destination));
}
