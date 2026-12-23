/**
 * The absolute URL of a file under `public/symbols`, for the symbols painted through a CSS mask
 * (BRD-47, BRD-53). Their `url()` travels in a custom property, and the browser resolves it against
 * the stylesheet that reads it, not against the page: with the relative base of the desktop build
 * (`./`) a relative path would be looked up under `/assets/`.
 */
export function symbolUrl(path: string): string {
  const base = import.meta.env.BASE_URL
  return new URL(`${base}symbols/${path}`, document.baseURI).href
}
