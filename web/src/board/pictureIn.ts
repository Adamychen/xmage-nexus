/** The picture an element is showing, never a piece of a card drawn as text nor the back it waits behind (FX-21). */
export function pictureIn(el: Element | null | undefined): string | undefined {
  const img = [...(el?.querySelectorAll('img') ?? [])].find((i) => !i.closest('.rc, [data-played-back]'))
  return img?.currentSrc || undefined
}
