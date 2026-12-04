import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useUserBookmarks } from '../../src/hooks/use-user-bookmarks'

let userSettings = {}
const mutate = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ setQueryData: vi.fn() }),
}))
vi.mock('../../src/api/ApiCall', () => ({
  ApiGetCall: vi.fn(({ queryKey }) =>
    queryKey === 'userSettings'
      ? { data: userSettings }
      : { data: { clientPrincipal: { userDetails: 'me@contoso.com' } } }
  ),
  ApiPostCall: vi.fn(() => ({ mutate, isPending: false })),
}))

const users = { path: '/identity/administration/users', label: 'Users' }
const mailboxes = {
  path: '/email/administration/mailboxes',
  label: 'Mailboxes',
}
const savedPaths = () =>
  mutate.mock.calls.at(-1)[0].data.currentSettings.bookmarks.map((b) => b.path)

describe('useUserBookmarks with organisation groups', () => {
  beforeEach(() => {
    mutate.mockClear()
    userSettings = {
      UserBookmarks: [users, mailboxes],
      OrgBookmarks: [
        { name: 'Helpdesk', bookmarks: [users] },
        { name: 'Empty', bookmarks: [] },
      ],
    }
  })

  it('shows a page an organisation group lists once, in that group', () => {
    const { result } = renderHook(() => useUserBookmarks())
    expect(result.current.orgBookmarkGroups.map((g) => g.name)).toEqual([
      'Helpdesk',
    ])
    expect(result.current.bookmarks.map((b) => b.path)).toEqual([
      mailboxes.path,
    ])
    expect(result.current.isOrgBookmark(users.path)).toBe(true)
  })

  it('does not let a user add or remove an organisation page', () => {
    const { result } = renderHook(() => useUserBookmarks())
    expect(result.current.toggleBookmark(users)).toBe('organisation')
    expect(mutate).not.toHaveBeenCalled()
  })

  it('keeps the hidden personal copy when the user saves their own list', () => {
    const { result } = renderHook(() => useUserBookmarks())
    result.current.setBookmarks([])
    expect(savedPaths()).toEqual([users.path])
  })
})
