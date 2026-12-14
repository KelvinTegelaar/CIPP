import { nativeMenuItems } from '../layouts/config'

// Every menu page with the top-level section it sits under
export const menuPages = (() => {
  const pages = []
  const walk = (items, trail) => {
    for (const item of items ?? []) {
      if (item.items?.length) {
        walk(item.items, [...trail, item.title])
      } else if (item.path && !item.external) {
        pages.push({
          label: [...trail, item.title].join(' > '),
          value: item.path,
          title: item.title,
          category: trail[0] ?? '',
        })
      }
    }
  }
  walk(nativeMenuItems, [])
  return pages
})()

export const menuPageByPath = new Map(
  menuPages.map((page) => [page.value, page])
)
