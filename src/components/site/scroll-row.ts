/**
 * For a row that scrolls sideways on small screens: centers its selected
 * (aria-current) item, so the active filter is never hidden off-screen.
 * Use as a ref callback.
 */
export function keepCurrentInView(row: HTMLElement | null) {
  const current = row?.querySelector<HTMLElement>('[aria-current="page"]')
  if (row && current && row.scrollWidth > row.clientWidth) {
    row.scrollLeft = current.offsetLeft - (row.clientWidth - current.offsetWidth) / 2
  }
}
