import { describe, expect, it } from 'vitest'
import {
  getNewUserRequest,
  getOnboardingFixes,
  getScanSelection,
  getSetupFixes,
  getSnapshotDefaults,
  getTemplateSetupDefaults,
  isCalendarLevelMissing,
  isWorkingHoursIncomplete,
} from '../../src/utils/get-onboarding-fixes'

const delegate = {
  Items: [{ User: 'tom@contoso.com', AccessRights: ['FullAccess', 'SendAs'] }],
}
const findings = [
  {
    Id: 'SignInBlocked',
    Fix: { Key: 'EnableSignIn', Default: true, Params: {} },
  },
  {
    Id: 'TemporaryAccessPass',
    Fix: { Key: 'IssueTAP', Default: false, Params: {} },
  },
  { Id: 'NoMfaMethods', Fix: null, Note: 'Report only' },
  {
    Id: 'MailboxDelegate:tom@contoso.com',
    Fix: { Key: 'RemoveMailboxPermissions', Default: true, Params: delegate },
  },
]
const snapshot = {
  Licenses: [
    { skuId: 'sku-1', available: 2 },
    { skuId: 'sku-2', available: 0 },
  ],
  Groups: [
    { id: 'g1', displayName: 'Sales', groupType: 'Security', restorable: true },
    {
      id: 'g2',
      displayName: 'Dynamic',
      groupType: 'Security',
      restorable: false,
    },
  ],
  Manager: { id: 'm1', userPrincipalName: 'boss@contoso.com' },
}

describe('getScanSelection', () => {
  it('starts from each fix default and skips findings with nothing to run', () => {
    expect(getScanSelection(findings)).toEqual({
      SignInBlocked: true,
      TemporaryAccessPass: false,
      'MailboxDelegate:tom@contoso.com': true,
    })
  })

  it('keeps earlier choices across a rescan and never offers RestoreUser as a job step', () => {
    const deleted = [
      { Id: 'SoftDeleted', Fix: { Key: 'RestoreUser', Default: true } },
    ]
    expect(
      getScanSelection(findings, { SignInBlocked: false }).SignInBlocked
    ).toBe(false)
    expect(getScanSelection(deleted)).toEqual({})
  })
})

describe('getOnboardingFixes', () => {
  it('sends only the ticked scan fixes, with their params untouched', () => {
    const ticked = {
      SignInBlocked: false,
      'MailboxDelegate:tom@contoso.com': true,
    }
    expect(getOnboardingFixes({ findings, ticked })).toEqual([
      { Key: 'RemoveMailboxPermissions', Params: delegate },
    ])
  })

  it('enforces per-user MFA when asked, whichever way the user is re-entitled', () => {
    expect(
      getOnboardingFixes({ reentitle: { mode: 'template', perUserMfa: true } })
    ).toEqual([{ Key: 'EnforcePerUserMfa', Params: {} }])
    expect(getOnboardingFixes({ reentitle: { mode: 'template' } })).toEqual([])
  })

  it('maps the snapshot option to SetManager, AssignLicenses and AddGroups', () => {
    const reentitle = {
      mode: 'snapshot',
      ...getSnapshotDefaults(snapshot),
      snapshotGroups: ['g1', 'g2'],
    }
    expect(reentitle.snapshotLicenses).toEqual(['sku-1'])
    expect(getOnboardingFixes({ reentitle, snapshot })).toEqual([
      { Key: 'SetManager', Params: { ManagerId: 'boss@contoso.com' } },
      { Key: 'AssignLicenses', Params: { Licenses: ['sku-1'] } },
      {
        Key: 'AddGroups',
        Params: {
          Items: [{ id: 'g1', displayName: 'Sales', groupType: 'Security' }],
        },
      },
    ])
  })

  it('maps the template option and ignores snapshot ticks left over from the other option', () => {
    const reentitle = {
      mode: 'template',
      ...getSnapshotDefaults(snapshot),
      licenses: [{ label: 'E3 (4 available)', value: 'sku-3' }],
      AddToGroups: [
        {
          label: 'Staff - staff@contoso.com',
          value: 'g3',
          addedFields: { groupType: 'Microsoft 365', displayName: 'Staff' },
        },
      ],
      copyFrom: { value: 'user-9' },
    }
    expect(getOnboardingFixes({ reentitle, snapshot })).toEqual([
      { Key: 'CopyGroupsFrom', Params: { UserId: 'user-9' } },
      { Key: 'AssignLicenses', Params: { Licenses: ['sku-3'] } },
      {
        Key: 'AddGroups',
        Params: {
          Items: [
            { id: 'g3', displayName: 'Staff', groupType: 'Microsoft 365' },
          ],
        },
      },
    ])
  })

  it('maps the mailbox and OneDrive setup options and sends only what was chosen', () => {
    expect(getSetupFixes(undefined)).toEqual([])
    expect(getSetupFixes({ locale: null, calendarUsers: [] })).toEqual([])
    // A time zone or a calendar level alone has nothing to act on.
    expect(
      getSetupFixes({
        timeZone: { value: 'GMT Standard Time' },
        calendarLevel: { value: 'Editor' },
      })
    ).toEqual([])

    // A shortcut on its own still pre-provisions the OneDrive first.
    expect(
      getSetupFixes({ shortcuts: ['https://contoso.sharepoint.com/sites/hr'] })
    ).toEqual([
      { Key: 'ProvisionOneDrive', Params: {} },
      {
        Key: 'AddOneDriveShortcuts',
        Params: {
          Items: [{ URL: 'https://contoso.sharepoint.com/sites/hr' }],
        },
      },
    ])

    const setup = {
      provisionOneDrive: true,
      shortcuts: [
        { label: 'HR', value: 'https://contoso.sharepoint.com/sites/hr' },
        'https://contoso.sharepoint.com/sites/typed',
      ],
      locale: { value: 'en-GB' },
      timeZone: { value: 'GMT Standard Time' },
      enableArchive: true,
      accessNoAutomap: [{ value: 'tom@contoso.com' }],
      accessAutomap: [{ value: 'tom@contoso.com' }],
      accessSendAs: [
        { value: 'tom@contoso.com' },
        { value: 'ann@contoso.com' },
      ],
      calendarUsers: [{ value: 'ann@contoso.com' }],
      calendarLevel: { value: 'Reviewer' },
      calendarPrivateItems: true,
    }
    expect(getSetupFixes(setup)).toEqual([
      { Key: 'ProvisionOneDrive', Params: {} },
      {
        Key: 'AddOneDriveShortcuts',
        Params: {
          Items: [
            { URL: 'https://contoso.sharepoint.com/sites/hr' },
            { URL: 'https://contoso.sharepoint.com/sites/typed' },
          ],
        },
      },
      {
        Key: 'SetMailboxLocale',
        Params: { Locale: 'en-GB', TimeZone: 'GMT Standard Time' },
      },
      { Key: 'EnableArchive', Params: {} },
      {
        Key: 'GrantMailboxAccess',
        Params: {
          Items: [
            {
              User: 'tom@contoso.com',
              AccessRights: ['FullAccess', 'SendAs'],
              AutoMap: true,
            },
            {
              User: 'ann@contoso.com',
              AccessRights: ['SendAs'],
              AutoMap: false,
            },
          ],
        },
      },
      {
        Key: 'GrantCalendarAccess',
        Params: {
          Items: [
            {
              User: 'ann@contoso.com',
              Permissions: 'Reviewer',
              CanViewPrivateItems: false,
            },
          ],
        },
      },
    ])
    // The existing-user path sends them after the scan and re-entitle fixes.
    expect(getOnboardingFixes({ setup: { enableArchive: true } })).toEqual([
      { Key: 'EnableArchive', Params: {} },
    ])
  })

  it('returns nothing when nothing is selected', () => {
    expect(
      getOnboardingFixes({
        findings,
        ticked: {},
        reentitle: { mode: 'template' },
      })
    ).toEqual([])
  })
})

describe('isCalendarLevelMissing', () => {
  it('flags people picked for calendar access without a permission level', () => {
    const people = [{ value: 'tom@contoso.com' }]
    expect(isCalendarLevelMissing({ calendarUsers: people })).toBe(true)
    expect(
      isCalendarLevelMissing({ calendarUsers: people, calendarLevel: null })
    ).toBe(true)
    expect(
      isCalendarLevelMissing({
        calendarUsers: people,
        calendarLevel: { value: 'Reviewer' },
      })
    ).toBe(false)
    expect(isCalendarLevelMissing({ calendarUsers: [] })).toBe(false)
    expect(isCalendarLevelMissing(undefined)).toBe(false)
  })
})

describe('getNewUserRequest', () => {
  it('sends the new user as the first fix, followed by the setup', () => {
    expect(
      getNewUserRequest(
        'contoso.com',
        {
          username: 'maria',
          primDomain: { value: 'contoso.com', rawData: { id: 'contoso.com' } },
          userTemplate: { value: 'template-1' },
          jobTitle: '',
          mobilePhone: null,
          Scheduled: { enabled: false },
        },
        { enableArchive: true }
      )
    ).toEqual({
      tenantFilter: 'contoso.com',
      user: 'maria@contoso.com',
      Fixes: [
        {
          Key: 'CreateUser',
          Params: {
            User: { username: 'maria', primDomain: { value: 'contoso.com' } },
          },
        },
        { Key: 'EnableArchive', Params: {} },
      ],
    })
  })

  it('schedules the whole job when the creation is scheduled', () => {
    const Scheduled = { enabled: true, date: 1800000000 }
    const request = getNewUserRequest(
      'contoso.com',
      { username: 'maria', Domain: 'contoso.com', Scheduled },
      {}
    )
    expect(request.Scheduled).toEqual(Scheduled)
    expect(request.Fixes[0].Params.User.Scheduled).toBeUndefined()
  })
})

describe('getTemplateSetupDefaults', () => {
  const template = {
    provisionOneDrive: true,
    enableArchive: true,
    mailboxLocale: 'da-DK',
    mailboxTimeZone: 'Romance Standard Time',
  }

  it('pre-fills the setup from a template with defaults', () => {
    const defaults = getTemplateSetupDefaults(template, undefined)
    expect(defaults).toMatchObject({
      provisionOneDrive: true,
      enableArchive: true,
      locale: { value: 'da-DK' },
      timeZone: { value: 'Romance Standard Time' },
    })
    expect(defaults.locale.label).toContain('Danish')
    expect(getSetupFixes(defaults)).toEqual([
      { Key: 'ProvisionOneDrive', Params: {} },
      {
        Key: 'SetMailboxLocale',
        Params: { Locale: 'da-DK', TimeZone: 'Romance Standard Time' },
      },
      { Key: 'EnableArchive', Params: {} },
    ])
  })

  it('pre-fills working hours and sends them with the time zone', () => {
    const defaults = getTemplateSetupDefaults(
      {
        ...template,
        workDays: ['Monday', 'Friday'],
        workHoursStart: '08:30',
        workHoursEnd: '17:00',
      },
      { workDays: [] }
    )
    expect(defaults.workDays.map((day) => day.label)).toEqual([
      'Monday',
      'Friday',
    ])
    expect(getSetupFixes(defaults)).toContainEqual({
      Key: 'SetWorkingHours',
      Params: {
        Days: ['Monday', 'Friday'],
        StartTime: '08:30',
        EndTime: '17:00',
        TimeZone: 'Romance Standard Time',
      },
    })
    // Days without hours set nothing, and the wizard says so.
    const partial = { workDays: defaults.workDays }
    expect(getSetupFixes(partial)).toEqual([])
    expect(isWorkingHoursIncomplete(partial)).toBe(true)
    expect(isWorkingHoursIncomplete(defaults)).toBe(false)
    expect(isWorkingHoursIncomplete({})).toBe(false)
  })

  it('leaves the setup unchanged for a template without defaults', () => {
    expect(getTemplateSetupDefaults({ templateName: 'Old' }, {})).toEqual({})
    expect(
      getTemplateSetupDefaults(
        { provisionOneDrive: false, enableArchive: false, mailboxLocale: null },
        {}
      )
    ).toEqual({})
  })

  it('turns on switches the form registered as off', () => {
    expect(
      getTemplateSetupDefaults(template, {
        provisionOneDrive: false,
        enableArchive: false,
      })
    ).toMatchObject({ provisionOneDrive: true, enableArchive: true })
  })

  it('fills empty pickers but keeps a language or time zone already chosen', () => {
    expect(
      getTemplateSetupDefaults(template, { locale: null, timeZone: '' })
    ).toMatchObject({
      locale: { value: 'da-DK' },
      timeZone: { value: 'Romance Standard Time' },
    })
    const setup = {
      provisionOneDrive: true,
      enableArchive: true,
      locale: { label: 'en-GB', value: 'en-GB' },
      timeZone: { label: 'UTC', value: 'UTC' },
    }
    expect(getTemplateSetupDefaults(template, setup)).toEqual({})
  })
})
