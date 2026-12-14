import { describe, expect, it, vi } from 'vitest'
import {
  buildUserAuditFilter,
  getUserAuditChanges,
  toUserAuditRow,
} from '../../src/utils/user-audit'

const USER = 'e00d6885-747e-4b68-aafb-fd3a6ae0bdcf'
const OTHER = '1d45e31e-cfef-4705-b8b9-68f970a15c0f'

const event = (initiatorId, targetIds) => ({
  activityDisplayName: 'Update user',
  initiatedBy: {
    user: { id: initiatorId, userPrincipalName: `${initiatorId}@contoso.com` },
  },
  targetResources: targetIds.map((id) => ({
    id,
    userPrincipalName: `${id}@contoso.com`,
  })),
})

describe('toUserAuditRow', () => {
  it('marks a change someone else made to the user as Target', () => {
    expect(toUserAuditRow(event(OTHER, [USER]), USER).Relation).toBe('Target')
  })

  it('marks a change the user made to something else as Initiator', () => {
    expect(toUserAuditRow(event(USER, [OTHER]), USER).Relation).toBe(
      'Initiator'
    )
  })

  it('marks a change the user made to themselves as Both', () => {
    expect(toUserAuditRow(event(USER, [OTHER, USER]), USER).Relation).toBe(
      'Both'
    )
  })

  it('matches ids regardless of casing', () => {
    expect(
      toUserAuditRow(event(USER.toUpperCase(), [OTHER]), USER).Relation
    ).toBe('Initiator')
  })

  it('names the app when no user initiated the event', () => {
    const row = toUserAuditRow(
      {
        initiatedBy: { user: null, app: { displayName: 'CIPP-SAM' } },
        targetResources: [
          { id: USER, displayName: 'Ada', userPrincipalName: null },
        ],
      },
      USER
    )
    expect(row.InitiatedBy).toBe('CIPP-SAM')
    expect(row.Target).toBe('Ada')
    expect(row.Relation).toBe('Target')
  })
})

describe('getUserAuditChanges', () => {
  it('unwraps the JSON text Graph stores for old and new values', () => {
    const changes = getUserAuditChanges({
      targetResources: [
        {
          id: USER,
          userPrincipalName: 'ada@contoso.com',
          modifiedProperties: [
            {
              displayName: 'Department',
              oldValue: '["Sales"]',
              newValue: '["Finance","HR"]',
            },
            {
              displayName: 'AccountEnabled',
              oldValue: null,
              newValue: '[true]',
            },
            { displayName: 'Note', oldValue: 'not json', newValue: '"plain"' },
          ],
        },
        { id: OTHER, displayName: 'No changes here', modifiedProperties: [] },
      ],
    })
    expect(changes).toEqual([
      {
        target: 'ada@contoso.com',
        property: 'Department',
        oldValue: 'Sales',
        newValue: 'Finance, HR',
      },
      {
        target: 'ada@contoso.com',
        property: 'AccountEnabled',
        oldValue: '',
        newValue: 'true',
      },
      {
        target: 'ada@contoso.com',
        property: 'Note',
        oldValue: 'not json',
        newValue: 'plain',
      },
    ])
  })

  it('keeps a list of objects readable', () => {
    const [change] = getUserAuditChanges({
      targetResources: [
        {
          id: USER,
          modifiedProperties: [
            {
              displayName: 'StrongAuthenticationPhoneAppDetail',
              oldValue: '[]',
              newValue: '[{"DeviceName":"Pixel"}]',
            },
          ],
        },
      ],
    })
    expect(change.oldValue).toBe('')
    expect(change.newValue).toBe('{"DeviceName":"Pixel"}')
  })

  it('shows a JSON null as not set', () => {
    const [change] = getUserAuditChanges({
      targetResources: [
        {
          id: USER,
          modifiedProperties: [
            { displayName: 'Manager', oldValue: 'null', newValue: '[null]' },
          ],
        },
      ],
    })
    expect(change).toMatchObject({ oldValue: '', newValue: '' })
  })

  it('returns nothing for an event without targets', () => {
    expect(getUserAuditChanges({})).toEqual([])
  })
})

describe('buildUserAuditFilter', () => {
  it('asks for events where the user is the target or the initiator', () => {
    const filter = buildUserAuditFilter(USER, 7)
    expect(filter).toMatch(
      /^activityDateTime ge \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z and \(/
    )
    expect(filter).toContain(`targetResources/any(s:s/id eq '${USER}')`)
    expect(filter).toContain(`or initiatedBy/user/id eq '${USER}')`)
  })

  it('starts the window the requested number of days ago', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-10T12:00:00Z'))
    expect(buildUserAuditFilter(USER, 1)).toContain('ge 2026-12-09T12:00:00Z')
    expect(buildUserAuditFilter(USER, 30)).toContain('ge 2026-11-10T12:00:00Z')
    vi.useRealTimers()
  })

  it('keeps a quote in the id inside the filter string', () => {
    expect(buildUserAuditFilter("a' or 1 eq 1 or 'b", 7)).toContain(
      "s/id eq 'a'' or 1 eq 1 or ''b')"
    )
  })
})
