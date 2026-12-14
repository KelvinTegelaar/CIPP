// Maps the onboarding wizard's selections to the Fixes array /api/ExecOnboardUser expects.
import languageList from '../data/languageList.json'
import timezoneList from '../data/timezoneList.json'

export const languageOptions = languageList.map((entry) => ({
  label: `${entry.language} (${entry['Geographic area']}) - ${entry.tag}`,
  value: entry.tag,
}))
export const timezoneOptions = timezoneList.map((tz) => ({
  label: `${tz.standardTime} - ${tz.timezone}`,
  value: tz.standardTime,
}))

export const workDayOptions = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
].map((day) => ({ label: day, value: day }))
// Every half hour, 00:00 to 23:30.
export const workTimeOptions = Array.from({ length: 48 }, (_, slot) => {
  const time = `${String(Math.floor(slot / 2)).padStart(2, '0')}:${slot % 2 ? '30' : '00'}`
  return { label: time, value: time }
})

// Tick state for the scan findings: keeps what the technician already chose and falls back to
// each fix's default. RestoreUser is never a job step, the wizard restores before the job runs.
export const getScanSelection = (findings = [], previous = {}) =>
  Object.fromEntries(
    findings
      .filter((finding) => finding.Fix && finding.Fix.Key !== 'RestoreUser')
      .map((finding) => [
        finding.Id,
        previous[finding.Id] ?? finding.Fix.Default === true,
      ])
  )

// Snapshot defaults: everything that can be restored, except licences with no seats left.
export const getSnapshotDefaults = (snapshot) => ({
  snapshotLicenses: (snapshot?.Licenses ?? [])
    .filter((licence) => licence.available > 0)
    .map((licence) => licence.skuId),
  snapshotManager: Boolean(snapshot?.Manager?.id),
  snapshotGroups: (snapshot?.Groups ?? [])
    .filter((group) => group.restorable)
    .map((group) => group.id),
})

// A user template stores groups either as picker options or as raw Graph groups.
export const templateGroupsToOptions = (template) =>
  [template?.addToGroups || template?.groupMemberships || []]
    .flat()
    .map((group) => {
      if (group.label && group.value) return group
      const unified = group.groupTypes?.includes('Unified')
      const groupType = unified
        ? 'Microsoft 365'
        : group.mailEnabled
          ? group.securityEnabled
            ? 'Mail-Enabled Security'
            : 'Distribution list'
          : 'Security'
      return {
        label: group.mail
          ? `${group.displayName} - ${group.mail}`
          : group.displayName,
        value: group.id,
        addedFields: { groupType },
      }
    })

// Setup values a user template pre-fills. A switch that is off or an empty picker counts as unset.
export const getTemplateSetupDefaults = (template, setup) => {
  const option = (options, value) =>
    value
      ? (options.find((o) => o.value === value) ?? { label: value, value })
      : undefined
  const defaults = {
    provisionOneDrive: template?.provisionOneDrive === true || undefined,
    enableArchive: template?.enableArchive === true || undefined,
    locale: option(languageOptions, template?.mailboxLocale),
    timeZone: option(timezoneOptions, template?.mailboxTimeZone),
    workDays: [template?.workDays ?? []]
      .flat()
      .map((day) => option(workDayOptions, day?.value ?? day))
      .filter(Boolean),
    workStart: option(workTimeOptions, template?.workHoursStart),
    workEnd: option(workTimeOptions, template?.workHoursEnd),
  }
  return Object.fromEntries(
    Object.entries(defaults).filter(
      ([field, value]) =>
        value !== undefined &&
        [value].flat().length > 0 &&
        (!setup?.[field] || [setup[field]].flat().length === 0)
    )
  )
}

const pickValues = (list) =>
  [list ?? []]
    .flat()
    .map((option) => option?.value ?? option)
    .filter(Boolean)

// Working hours are only set with days, a start and an end.
export const isWorkingHoursIncomplete = (setup) => {
  const parts = [
    pickValues(setup?.workDays).length > 0,
    pickValues(setup?.workStart).length > 0,
    pickValues(setup?.workEnd).length > 0,
  ]
  return parts.includes(true) && parts.includes(false)
}

// getSetupFixes only grants calendar access with a level, so people picked without one would be dropped.
export const isCalendarLevelMissing = (setup) =>
  pickValues(setup?.calendarUsers).length > 0 &&
  pickValues(setup?.calendarLevel).length === 0

// Mailbox and OneDrive setup options (HIDDEN_setup) as job fixes; only what was chosen is sent.
export const getSetupFixes = (setup) => {
  const fixes = []
  const shortcuts = pickValues(setup?.shortcuts).map((URL) => ({ URL }))
  // A shortcut needs the OneDrive to exist, so choosing one always pre-provisions it.
  if (setup?.provisionOneDrive || shortcuts.length > 0)
    fixes.push({ Key: 'ProvisionOneDrive', Params: {} })
  if (shortcuts.length > 0)
    fixes.push({ Key: 'AddOneDriveShortcuts', Params: { Items: shortcuts } })
  const [Locale] = pickValues(setup?.locale)
  const [TimeZone] = pickValues(setup?.timeZone)
  if (Locale)
    fixes.push({
      Key: 'SetMailboxLocale',
      Params: TimeZone ? { Locale, TimeZone } : { Locale },
    })
  const Days = pickValues(setup?.workDays)
  const [StartTime] = pickValues(setup?.workStart)
  const [EndTime] = pickValues(setup?.workEnd)
  if (Days.length > 0 && StartTime && EndTime)
    fixes.push({
      Key: 'SetWorkingHours',
      Params: TimeZone
        ? { Days, StartTime, EndTime, TimeZone }
        : { Days, StartTime, EndTime },
    })
  if (setup?.enableArchive) fixes.push({ Key: 'EnableArchive', Params: {} })

  // One entry per person, carrying every right picked for them; automap wins if both were picked.
  const access = new Map()
  const grant = (list, right, autoMap) =>
    pickValues(list).forEach((User) => {
      const entry = access.get(User) ?? {
        User,
        AccessRights: [],
        AutoMap: false,
      }
      if (!entry.AccessRights.includes(right)) entry.AccessRights.push(right)
      entry.AutoMap = entry.AutoMap || autoMap
      access.set(User, entry)
    })
  grant(setup?.accessNoAutomap, 'FullAccess', false)
  grant(setup?.accessAutomap, 'FullAccess', true)
  grant(setup?.accessSendAs, 'SendAs', false)
  grant(setup?.accessSendOnBehalf, 'SendOnBehalf', false)
  if (access.size > 0)
    fixes.push({
      Key: 'GrantMailboxAccess',
      Params: { Items: [...access.values()] },
    })

  const [Permissions] = pickValues(setup?.calendarLevel)
  const calendarUsers = pickValues(setup?.calendarUsers)
  if (Permissions && calendarUsers.length > 0)
    fixes.push({
      Key: 'GrantCalendarAccess',
      Params: {
        Items: calendarUsers.map((User) => ({
          User,
          Permissions,
          CanViewPrivateItems:
            Permissions === 'Editor' && setup?.calendarPrivateItems === true,
        })),
      },
    })
  return fixes
}

// The request that creates a new user as an onboarding job: the Add User form's values travel in a
// CreateUser fix, followed by the setup fixes. Empty fields are left out, as the Add User drawer does.
// The job is stored, so the pickers' lookup data and the form-only selections stay behind.
export const getNewUserRequest = (tenant, values, setup) => {
  const { Scheduled, userTemplate, userProperties, ...User } = JSON.parse(
    JSON.stringify(values ?? {}, (key, value) =>
      key === 'rawData' || value === '' || value === null ? undefined : value
    )
  )
  const domain = User.Domain ?? User.primDomain?.value
  return {
    tenantFilter: tenant,
    user: `${User.username}@${domain}`,
    Fixes: [{ Key: 'CreateUser', Params: { User } }, ...getSetupFixes(setup)],
    ...(Scheduled?.enabled ? { Scheduled } : {}),
  }
}

export const getOnboardingFixes = ({
  findings = [],
  ticked = {},
  reentitle = {},
  snapshot,
  setup,
}) => {
  const fixes = findings
    .filter(
      (finding) =>
        finding.Fix && finding.Fix.Key !== 'RestoreUser' && ticked[finding.Id]
    )
    .map((finding) => ({
      Key: finding.Fix.Key,
      Params: finding.Fix.Params ?? {},
    }))

  let licences = []
  let groups = []
  if (reentitle.mode === 'snapshot' && snapshot) {
    licences = (snapshot.Licenses ?? [])
      .filter((licence) => reentitle.snapshotLicenses?.includes(licence.skuId))
      .map((licence) => licence.skuId)
    groups = (snapshot.Groups ?? [])
      .filter(
        (group) =>
          group.restorable && reentitle.snapshotGroups?.includes(group.id)
      )
      .map(({ id, displayName, groupType }) => ({ id, displayName, groupType }))
    if (reentitle.snapshotManager && snapshot.Manager?.id) {
      fixes.push({
        Key: 'SetManager',
        // The address reads better than an object id in the job's result.
        Params: {
          ManagerId: snapshot.Manager.userPrincipalName ?? snapshot.Manager.id,
        },
      })
    }
  } else if (reentitle.mode === 'template') {
    licences = (reentitle.licenses ?? []).map(
      (licence) => licence.value ?? licence
    )
    groups = (reentitle.AddToGroups ?? []).map((group) => ({
      id: group.value,
      displayName: group.addedFields?.displayName ?? group.label,
      groupType: group.addedFields?.groupType,
    }))
    if (reentitle.copyFrom?.value) {
      fixes.push({
        Key: 'CopyGroupsFrom',
        Params: { UserId: reentitle.copyFrom.value },
      })
    }
  }
  if (reentitle.perUserMfa)
    fixes.push({ Key: 'EnforcePerUserMfa', Params: {} })
  if (licences.length > 0)
    fixes.push({ Key: 'AssignLicenses', Params: { Licenses: licences } })
  if (groups.length > 0)
    fixes.push({ Key: 'AddGroups', Params: { Items: groups } })
  fixes.push(...getSetupFixes(setup))
  return fixes
}
