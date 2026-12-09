export function getSafeReturnPath(value) {
  if (
    typeof value !== "string"
    || !value.startsWith("/")
    || value.startsWith("//")
    || value.includes("\\")
  ) {
    return null;
  }

  try {
    const destination = new URL(value, window.location.origin);
    if (destination.origin !== window.location.origin) {
      return null;
    }
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return null;
  }
}

export function authLink(path, returnPath) {
  const safePath = getSafeReturnPath(returnPath);
  if (!safePath) {
    return path;
  }

  const params = new URLSearchParams({ next: safePath });
  return `${path}?${params.toString()}`;
}
