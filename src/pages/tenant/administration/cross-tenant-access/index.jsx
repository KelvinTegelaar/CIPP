import { useEffect, useRef } from 'react'
import { useWatch } from 'react-hook-form'
import {
  Alert,
  Box,
  Button,
  FormLabel,
  SvgIcon,
  Typography,
} from '@mui/material'
import { useQueryClient } from '@tanstack/react-query'
import { ApiGetCall } from '../../../../api/ApiCall'
import { CippPropertyListCard } from '../../../../components/CippCards/CippPropertyListCard'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippApiDialog } from '../../../../components/CippComponents/CippApiDialog'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import { useDialog } from '../../../../hooks/use-dialog'
import { useSettings } from '../../../../hooks/use-settings'
import { getCippError } from '../../../../utils/get-cipp-error'
import { CippIcons } from '../../../../utils/icon-registry'
import { isMultiTenant } from '../../../../utils/tenant-selection'

const DIRECTIONS = [
  [
    'b2bCollaborationInbound',
    'collaborationInbound',
    'B2B collaboration: their users invited here',
  ],
  [
    'b2bCollaborationOutbound',
    'collaborationOutbound',
    'B2B collaboration: our users invited there',
  ],
  [
    'b2bDirectConnectInbound',
    'directConnectInbound',
    'B2B direct connect (Teams shared channels): inbound',
  ],
  [
    'b2bDirectConnectOutbound',
    'directConnectOutbound',
    'B2B direct connect (Teams shared channels): outbound',
  ],
]
const M365_DIRECTIONS = [
  [
    'm365CollaborationInbound',
    'm365Inbound',
    'M365 collaboration: inbound',
    'users',
  ],
  [
    'm365CollaborationOutbound',
    'm365Outbound',
    'M365 collaboration: outbound',
    'usersAndGroups',
  ],
]
const M365_CAPABILITIES = [
  ['crossTenantCalendarAvailabilityBasic', 'Free/busy: time only'],
  [
    'crossTenantCalendarAvailabilityLimitedDetails',
    'Free/busy: time, subject and location',
  ],
  ['crossTenantMailTipsLimited', 'MailTips: limited'],
  ['crossTenantMailTipsAll', 'MailTips: all'],
  ['crossTenantCalendarSharingFreeBusySimple', 'Calendar sharing: time only'],
  [
    'crossTenantCalendarSharingFreeBusyDetail',
    'Calendar sharing: time, subject and location',
  ],
  [
    'crossTenantCalendarSharingFreeBusyReviewer',
    'Calendar sharing: full details',
  ],
]
const ANONYMOUS_CAPABILITIES = [
  ['anonymousCalendarSharingFreeBusySimple', 'Anonymous publishing: time only'],
  [
    'anonymousCalendarSharingFreeBusyDetail',
    'Anonymous publishing: time, subject and location',
  ],
  [
    'anonymousCalendarSharingFreeBusyReviewer',
    'Anonymous publishing: full details',
  ],
]
const TRUST = [
  ['isMfaAccepted', 'trustMfa', 'Trust MFA from the other organisation'],
  [
    'isCompliantDeviceAccepted',
    'trustCompliantDevices',
    'Trust compliant devices',
  ],
  [
    'isHybridAzureADJoinedDeviceAccepted',
    'trustHybridJoinedDevices',
    'Trust hybrid-joined devices',
  ],
]
const ACCESS_LABELS = {
  allowed: 'Allowed',
  blocked: 'Blocked',
  inherit: 'Uses default',
  custom: 'Specific users or apps',
}

// allowed / blocked only when the setting covers all users and all applications.
const accessOf = (setting) => {
  if (!setting) return 'inherit'
  const users = setting.usersAndGroups
  const apps = setting.applications
  const allUsers =
    users?.targets?.length === 1 && users.targets[0].target === 'AllUsers'
  const allApps =
    apps?.targets?.length === 1 && apps.targets[0].target === 'AllApplications'
  return allUsers && allApps && users.accessType === apps.accessType
    ? users.accessType
    : 'custom'
}
const editableAccess = (setting) => {
  const access = accessOf(setting)
  return access === 'custom' ? 'unchanged' : access
}
const m365AccessOf = (row, key, targetProperty) => {
  if (!Object.hasOwn(row, key)) return 'unknown'
  const setting = row[key]
  if (!setting) return row.isDefault ? 'unknown' : 'inherit'
  const users = setting[targetProperty]
  return users?.targets?.length === 1 &&
    users.targets[0].target === 'AllUsers' &&
    users.targets[0].targetType === 'user' &&
    ['allowed', 'blocked'].includes(users.accessType)
    ? users.accessType
    : 'custom'
}
const editableM365Access = (row, key, targetProperty) => {
  const access = m365AccessOf(row, key, targetProperty)
  return ['custom', 'unknown'].includes(access) ? 'unchanged' : access
}
const yesNo = (value) => (value === true ? 'Yes' : 'No')

const withDefault = (current) =>
  current ? `${ACCESS_LABELS.inherit} (${current})` : ACCESS_LABELS.inherit

const toRows = (rows) => {
  const defaults = {}
  rows.forEach((row) => {
    if (row.isDefault) defaults[row.Tenant ?? ''] = row
  })
  return rows.map((row) => {
    const def = row.isDefault ? null : defaults[row.Tenant ?? '']
    const display = {
      organisation: row.isDefault
        ? 'Default (all other organisations)'
        : row.partnerName || 'Unknown organisation',
      autoRedeemInbound: yesNo(
        row.automaticUserConsentSettings?.inboundAllowed
      ),
      autoRedeemOutbound: yesNo(
        row.automaticUserConsentSettings?.outboundAllowed
      ),
    }
    DIRECTIONS.forEach(([key, column]) => {
      const access = accessOf(row[key])
      display[column] =
        access === 'inherit' && def?.[key]
          ? withDefault(ACCESS_LABELS[accessOf(def[key])])
          : ACCESS_LABELS[access]
    })
    M365_DIRECTIONS.forEach(([key, column, , targetProperty]) => {
      const access = m365AccessOf(row, key, targetProperty)
      const defaultAccess = def && m365AccessOf(def, key, targetProperty)
      display[column] =
        access === 'inherit'
          ? withDefault(ACCESS_LABELS[defaultAccess])
          : (ACCESS_LABELS[access] ?? 'Not returned')
    })
    TRUST.forEach(([key, column]) => {
      display[column] = row.inboundTrust
        ? yesNo(row.inboundTrust[key])
        : withDefault(def?.inboundTrust && yesNo(def.inboundTrust[key]))
    })
    return { ...row, ...display }
  })
}

const accessFields = (isPartner) =>
  DIRECTIONS.map(([name, , label]) => ({
    type: 'select',
    name,
    label,
    component: CurrentStateField,
    currentLabel: (row) =>
      row.isDefault && !row[name]
        ? 'Not returned by Microsoft'
        : accessOf(row[name]) === 'custom'
          ? 'Specific users or apps'
          : null,
    creatable: false,
    disableClearable: true,
    options: [
      ...(isPartner
        ? [{ label: 'Use the default settings', value: 'inherit' }]
        : []),
      { label: 'Allow all', value: 'allowed' },
      { label: 'Block all', value: 'blocked' },
      { label: 'Leave unchanged', value: 'unchanged' },
    ],
  }))
const trustFields = (condition) =>
  TRUST.map(([name, , label]) => ({ type: 'switch', name, label, condition }))

const m365TrustFields = (isPartner) =>
  M365_DIRECTIONS.map(([name, , label, targetProperty]) => ({
    type: 'select',
    name,
    label,
    component: CurrentStateField,
    currentLabel: (row) =>
      ({
        custom: 'Specific users or groups',
        unknown: 'Not returned by Microsoft',
      })[m365AccessOf(row, name, targetProperty)] ?? null,
    creatable: false,
    disableClearable: true,
    options: [
      ...(isPartner
        ? [{ label: 'Use the default settings', value: 'inherit' }]
        : []),
      { label: 'Allow all users', value: 'allowed' },
      { label: 'Block all users', value: 'blocked' },
      { label: 'Leave unchanged', value: 'unchanged' },
    ],
  }))

const DETAIL_LEVELS = [
  { label: 'Time only', value: 'simple' },
  { label: 'Time, subject and location', value: 'detail' },
  { label: 'Full details', value: 'reviewer' },
]
const CAPABILITY_FAMILIES = [
  {
    name: 'freeBusy',
    label: 'Free/Busy',
    prefix: 'crossTenantCalendarAvailability',
    levels: [
      { label: 'Time only', value: 'basic' },
      { label: 'Time, subject and location', value: 'limitedDetails' },
    ],
  },
  {
    name: 'mailTips',
    label: 'MailTips',
    prefix: 'crossTenantMailTips',
    levels: [
      { label: 'Limited', value: 'limited' },
      { label: 'All', value: 'all' },
    ],
  },
  {
    name: 'calendarSharing',
    label: 'Calendar sharing',
    prefix: 'crossTenantCalendarSharingFreeBusy',
    levels: DETAIL_LEVELS,
  },
  {
    name: 'anonymousCalendarSharing',
    label: 'Anonymous calendar publishing',
    prefix: 'anonymousCalendarSharingFreeBusy',
    levels: DETAIL_LEVELS,
    defaultOnly: true,
  },
]

const SectionLabel = ({ label }) => <FormLabel>{label}</FormLabel>

// The highest level allowed for everyone is what the family grants: a level value, blocked, inherit or custom.
const familyValueOf = (family, capabilitiesByType) => {
  const configured = family.levels
    .map((level) => ({
      level,
      capability:
        capabilitiesByType[
          family.prefix + level.value[0].toUpperCase() + level.value.slice(1)
        ],
    }))
    .filter(({ capability }) => capability)
  if (!configured.length) return 'inherit'
  const coversAll = ({ capability }) => {
    const scopes = capability.inboundAccess?.resourceScopes
    return (
      scopes?.included?.length === 1 &&
      scopes.included[0].resourceId === 'All' &&
      !scopes.excluded?.length
    )
  }
  if (!configured.every(coversAll)) return 'custom'
  const allowed = configured.filter(
    ({ capability }) => capability.inboundAccess?.isAllowed === true
  )
  return allowed.length ? allowed[allowed.length - 1].level.value : 'blocked'
}
const familyLabelOf = (family, value) =>
  family.levels.find((level) => level.value === value)?.label ??
  {
    inherit: 'Not configured',
    custom: 'Specific users or groups',
    blocked: 'Block',
  }[value]

const capabilitiesByTypeOf = (capabilities) =>
  Object.fromEntries(
    capabilities.map((capability) => [
      capability['@odata.type']?.replace('#microsoft.graph.', ''),
      capability,
    ])
  )

// One live read of a policy and its capabilities: the default when partnerTenantId is empty.
const usePolicyDetails = (row, partnerTenantId) => {
  const selectedTenant = useSettings().currentTenant
  const tenant = isMultiTenant(selectedTenant) ? row?.Tenant : selectedTenant
  const ready = Boolean(
    tenant && !isMultiTenant(tenant) && partnerTenantId !== undefined
  )
  const details = ApiGetCall({
    url: '/api/ListCrossTenantAccessDetails',
    queryKey: `ListCrossTenantAccessDetails-${tenant}-${partnerTenantId || 'default'}`,
    data: {
      tenantFilter: tenant,
      partnerTenantId: partnerTenantId ?? '',
      InvalidateCIPPCache: true,
    },
    waiting: ready,
    staleTime: 60000,
  })
  const result = details.data?.[0]
  return {
    result: ready && result?.policy ? result : null,
    loading: ready && details.isLoading,
  }
}

// The sharing level each family currently has on the policy being edited:
// undefined while loading, null when unknown (and in the Add dialog).
const useCurrentSharing = (row) => {
  const partnerTenantId = row?.isDefault ? '' : row?.tenantId
  const { result, loading } = usePolicyDetails(row, partnerTenantId)
  if (loading) return undefined
  if (!result || !Array.isArray(result.capabilities)) return null
  const capabilitiesByType = capabilitiesByTypeOf(result.capabilities)
  return Object.fromEntries(
    CAPABILITY_FAMILIES.map((family) => [
      family.name,
      familyValueOf(family, capabilitiesByType),
    ])
  )
}

const DEFAULT_ACCESS_LABELS = {
  allowed: 'Allow all',
  blocked: 'Block all',
  custom: 'Specific users or apps',
}
const TRUST_SHORT = ['MFA', 'compliant devices', 'hybrid-joined devices']

// The default policy's current values, keyed by the partner form field they apply to.
const useDefaultSettings = (row) => {
  const { result } = usePolicyDetails(row, '')
  if (!result) return null
  const policy = { ...result.policy, isDefault: true }
  const trusted = TRUST.flatMap(([key], i) =>
    policy.inboundTrust?.[key] ? [TRUST_SHORT[i]] : []
  )
  const inboundAccess = m365AccessOf(
    policy,
    'm365CollaborationInbound',
    'users'
  )
  const values = {
    m365InboundAccess: inboundAccess === 'unknown' ? null : inboundAccess,
    inboundTrust: policy.inboundTrust
      ? trusted.length
        ? `trusts ${trusted.join(', ')}`
        : 'trusts nothing'
      : null,
  }
  DIRECTIONS.forEach(([key]) => {
    values[key] = policy[key]
      ? DEFAULT_ACCESS_LABELS[accessOf(policy[key])]
      : null
  })
  M365_DIRECTIONS.forEach(([key, , , targetProperty]) => {
    const access = m365AccessOf(policy, key, targetProperty)
    values[key] =
      access === 'unknown'
        ? null
        : `${DEFAULT_ACCESS_LABELS[access]}${access === 'custom' ? '' : ' users'}`
  })
  if (Array.isArray(result.capabilities)) {
    const capabilitiesByType = capabilitiesByTypeOf(result.capabilities)
    CAPABILITY_FAMILIES.forEach((family) => {
      values[family.name] = familyLabelOf(
        family,
        familyValueOf(family, capabilitiesByType)
      )
    })
  }
  return values
}

// Shows the default's current value next to "Use the default settings".
const DefaultAwareField = (props) => {
  const current = useDefaultSettings(props.row)?.[props.name]
  const options = current
    ? props.options.map((option) =>
        option.value === 'inherit'
          ? { ...option, label: `${option.label} (${current})` }
          : option
      )
    : props.options
  // The select reads its options once, so remount it when the default's value arrives
  return (
    <CippFormComponent
      key={current ?? 'pending'}
      {...props}
      options={options}
    />
  )
}

// Starts on the setting the policy has now. The 'unchanged' option, which sends nothing,
// only appears for a setup no other option describes, and is labelled with that setup.
const CurrentStateField = ({ family, currentLabel, ...props }) => {
  const { row, name } = props
  const defaultLabel = useDefaultSettings(row)?.[name]
  const sharing = useCurrentSharing(row)
  const editing = Boolean(row?.isDefault || row?.tenantId)
  let options = props.options.map((option) =>
    option.value === 'inherit' && defaultLabel && !row?.isDefault
      ? { ...option, label: `${option.label} (${defaultLabel})` }
      : option
  )
  let unchangedLabel = editing && !family ? currentLabel?.(row) : null
  if (editing && family) {
    const current = sharing?.[name]
    const same = options.find(
      (option) => option.value === current && current !== 'unchanged'
    )
    unchangedLabel =
      sharing === undefined
        ? 'Checking the current setting...'
        : (same?.label ??
          (current ? familyLabelOf(family, current) : 'Leave unchanged'))
    if (same) options = options.filter((option) => option !== same)
  }
  options = unchangedLabel
    ? options.map((option) =>
        option.value === 'unchanged'
          ? { ...option, label: unchangedLabel }
          : option
      )
    : options.filter((option) => option.value !== 'unchanged')
  return (
    <CippFormComponent
      key={`${defaultLabel ?? 'pending'}-${unchangedLabel ?? 'none'}`}
      {...props}
      options={options}
    />
  )
}

const SHARING_CHECKED = ['freeBusy', 'mailTips', 'calendarSharing']
const SharingInboundWarning = ({ formControl, row }) => {
  const defaultInbound = useDefaultSettings(row)?.m365InboundAccess
  const sharing = useCurrentSharing(row)
  const [inbound, ...levels] = useWatch({
    control: formControl.control,
    name: ['m365CollaborationInbound', ...SHARING_CHECKED],
  })
    .map((value) => value?.value ?? value)
    .map((value, i) =>
      i > 0 && value === 'unchanged' ? sharing?.[SHARING_CHECKED[i - 1]] : value
    )
  const grantsSharing = levels.some(
    (level) =>
      level && !['unchanged', 'inherit', 'blocked', 'custom'].includes(level)
  )
  const effectiveInbound = inbound === 'inherit' ? defaultInbound : inbound
  if (
    !grantsSharing ||
    effectiveInbound === 'allowed' ||
    effectiveInbound === 'unchanged'
  )
    return null
  return (
    <Alert severity="warning">
      Free/Busy, MailTips and calendar sharing only work when M365
      collaboration: inbound allows the other organisation. Set it to Allow all
      users
      {inbound === 'inherit'
        ? defaultInbound
          ? ' or change the default settings, which do not allow it'
          : ', or check that the default settings allow it'
        : ''}
      .
    </Alert>
  )
}

const capabilityFields = (isPartner) => [
  {
    name: 'm365SharingHeading',
    label: 'M365 collaboration sharing',
    component: SectionLabel,
  },
  ...CAPABILITY_FAMILIES.filter(
    (family) => !(isPartner && family.defaultOnly)
  ).map((family) => ({
    type: 'select',
    name: family.name,
    label: family.label,
    component: CurrentStateField,
    family,
    creatable: false,
    disableClearable: true,
    options: [
      { label: 'Leave unchanged', value: 'unchanged' },
      ...family.levels,
      { label: 'Block', value: 'blocked' },
      {
        label: isPartner ? 'Use the default settings' : 'Not configured',
        value: 'inherit',
      },
    ],
  })),
  { name: 'm365SharingWarning', component: SharingInboundWarning },
]
const capabilityDefaults = Object.fromEntries(
  CAPABILITY_FAMILIES.map((family) => [family.name, 'unchanged'])
)

const partnerFields = (withSharing) => [
  ...accessFields(true),
  ...m365TrustFields(true),
  ...(withSharing ? capabilityFields(true) : []),
  {
    type: 'radio',
    name: 'inboundTrust',
    label: 'Inbound trust (Conditional Access)',
    component: DefaultAwareField,
    options: [
      { label: 'Use the default settings', value: 'inherit' },
      { label: 'Set for this organisation', value: 'set' },
    ],
  },
  ...trustFields({
    field: 'inboundTrust',
    compareType: 'is',
    compareValue: 'set',
  }),
  {
    type: 'switch',
    name: 'inboundAllowed',
    label: 'Automatically redeem invitations: inbound',
  },
  {
    type: 'switch',
    name: 'outboundAllowed',
    label: 'Automatically redeem invitations: outbound',
  },
]

const partnerDefaults = (row) => ({
  ...Object.fromEntries(
    DIRECTIONS.map(([key]) => [key, editableAccess(row[key])])
  ),
  ...Object.fromEntries(
    M365_DIRECTIONS.map(([key, , , targetProperty]) => [
      key,
      editableM365Access(row, key, targetProperty),
    ])
  ),
  inboundTrust: row.inboundTrust ? 'set' : 'inherit',
  ...Object.fromEntries(
    TRUST.map(([key]) => [key, row.inboundTrust?.[key] === true])
  ),
  inboundAllowed: row.automaticUserConsentSettings?.inboundAllowed === true,
  outboundAllowed: row.automaticUserConsentSettings?.outboundAllowed === true,
})

const defaultPolicyDefaults = (row) => ({
  ...Object.fromEntries(
    DIRECTIONS.map(([key]) => [
      key,
      row[key] ? editableAccess(row[key]) : 'unchanged',
    ])
  ),
  ...Object.fromEntries(
    M365_DIRECTIONS.map(([key, , , targetProperty]) => [
      key,
      editableM365Access(row, key, targetProperty),
    ])
  ),
  ...Object.fromEntries(
    TRUST.map(([key]) => [key, row.inboundTrust?.[key] === true])
  ),
})
// A new partner has nothing to leave unchanged, so it starts on the default settings
const addDefaults = {
  ...partnerDefaults({}),
  ...Object.fromEntries(M365_DIRECTIONS.map(([key]) => [key, 'inherit'])),
  ...Object.fromEntries(
    CAPABILITY_FAMILIES.filter((family) => !family.defaultOnly).map(
      (family) => [family.name, 'inherit']
    )
  ),
}
const liveReadData = { InvalidateCIPPCache: true }

const detailValue = (value) => {
  if (value === null || value === undefined) return 'Not set'
  if (typeof value !== 'object') return String(value)
  return (
    <Box
      component="pre"
      sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', m: 0 }}
    >
      {JSON.stringify(value, null, 2)}
    </Box>
  )
}

const CrossTenantDetails = ({ row }) => {
  const selectedTenant = useSettings().currentTenant
  const tenant = isMultiTenant(selectedTenant) ? row?.Tenant : selectedTenant
  const partner = row?.isDefault ? '' : row?.tenantId
  const ready = Boolean(
    row && tenant && !isMultiTenant(tenant) && (row.isDefault || partner)
  )
  const details = ApiGetCall({
    url: '/api/ListCrossTenantAccessDetails',
    queryKey: `ListCrossTenantAccessDetails-${tenant}-${partner || 'default'}`,
    data: {
      tenantFilter: tenant,
      partnerTenantId: partner,
      InvalidateCIPPCache: true,
    },
    waiting: ready,
    staleTime: 0,
  })

  if (!ready)
    return (
      <Alert severity="error">Select a tenant to view these settings.</Alert>
    )
  if (details.isError) {
    return (
      <Alert severity="error">
        Could not load settings: {getCippError(details.error)}
      </Alert>
    )
  }
  if (details.isLoading || details.isFetching)
    return <Typography>Loading settings...</Typography>

  const result = details.data?.[0]
  if (!result?.policy || !Array.isArray(result.capabilities)) {
    return (
      <Alert severity="error">
        The settings response is incomplete. Refresh and try again.
      </Alert>
    )
  }
  const policyProperties = Object.entries(result.policy)
    .filter(([key]) => !key.startsWith('@odata'))
    .map(([key, value]) => ({ label: key, value: detailValue(value) }))
  const capabilityLabels = Object.fromEntries([
    ...M365_CAPABILITIES,
    ...ANONYMOUS_CAPABILITIES,
  ])
  const capabilityProperties = result.capabilities.map((capability) => ({
    label:
      capabilityLabels[
        capability['@odata.type']?.replace('#microsoft.graph.', '')
      ] ??
      capabilityLabels[capability.name] ??
      capability.name ??
      capability['@odata.type'],
    value: detailValue(capability),
  }))
  return (
    <>
      <Typography variant="body2">
        Showing live settings for {tenant}.
      </Typography>
      <CippPropertyListCard
        title="Cross-tenant settings"
        cardSx={{ width: '100%' }}
        propertyItems={policyProperties}
      />
      <CippPropertyListCard
        title="M365 sharing capabilities"
        cardSx={{ width: '100%' }}
        propertyItems={
          capabilityProperties.length
            ? capabilityProperties
            : [
                {
                  label: 'Capabilities',
                  value: row.isDefault
                    ? 'No explicit M365 capabilities returned for the default policy.'
                    : 'No explicit M365 capabilities returned for this partner. Check the default policy for settings that may apply.',
                },
              ]
        }
      />
    </>
  )
}

const Page = () => {
  const addDialog = useDialog()
  const reportDB = useCippReportDB({
    apiUrl: '/api/ListCrossTenantAccess',
    queryKey: 'ListCrossTenantAccess',
    cacheName: ['CrossTenantAccessPolicy', 'CrossTenantPartners'],
    syncTitle: 'Sync cross-tenant access',
    defaultCached: false,
    allowAllTenantSync: true,
    serverPagination: true,
    // Edits here are read straight back, so skip the response cache that would replay the pre-edit answer.
    apiData: liveReadData,
  })
  const relatedQueryKeys = ['ListCrossTenantAccess*']

  // Graph takes a few seconds to show a change, so read the list again once it has caught up.
  const queryClient = useQueryClient()
  const refreshTimers = useRef([])
  const refreshLater = () => {
    refreshTimers.current.forEach(clearTimeout)
    refreshTimers.current = [8000, 20000].map((ms) =>
      setTimeout(
        () =>
          queryClient.invalidateQueries({
            predicate: (query) =>
              String(query.queryKey?.[0] ?? '').startsWith(
                'ListCrossTenantAccess'
              ),
          }),
        ms
      )
    )
  }
  useEffect(() => () => refreshTimers.current.forEach(clearTimeout), [])

  const actions = [
    {
      label: 'Edit default settings',
      type: 'POST',
      url: '/api/EditCrossTenantAccess',
      icon: <CippIcons.Edit />,
      data: {},
      fields: [
        ...accessFields(false),
        ...m365TrustFields(false),
        ...capabilityFields(false),
        ...trustFields(),
      ],
      defaultvalues: (row) => ({
        ...defaultPolicyDefaults(row),
        ...capabilityDefaults,
      }),
      confirmText:
        'Change the default settings for every organisation without its own settings.',
      condition: (row) => row.isDefault,
      relatedQueryKeys,
      onSuccess: refreshLater,
      hideBulk: true,
    },
    {
      label: 'Edit partner',
      type: 'POST',
      url: '/api/EditCrossTenantAccess',
      icon: <CippIcons.Edit />,
      data: { partnerTenantId: 'tenantId' },
      fields: partnerFields(true),
      defaultvalues: (row) => ({
        ...partnerDefaults(row),
        ...capabilityDefaults,
      }),
      confirmText:
        'Change the cross-tenant access settings for [organisation].',
      condition: (row) => !row.isDefault,
      relatedQueryKeys,
      onSuccess: refreshLater,
      hideBulk: true,
    },
    {
      label: 'Remove partner',
      type: 'POST',
      url: '/api/RemoveCrossTenantPartner',
      icon: <CippIcons.Delete />,
      data: { partnerTenantId: 'tenantId' },
      confirmText:
        'Remove [organisation] as a partner organisation? The default settings will apply to it again.',
      condition: (row) => !row.isDefault,
      relatedQueryKeys,
      onSuccess: refreshLater,
      color: 'danger',
    },
  ]

  const simpleColumns = [
    ...reportDB.cacheColumns.filter((c) => c === 'Tenant'),
    'organisation',
    'partnerDomain',
    'tenantId',
    ...DIRECTIONS.map(([, column]) => column),
    ...M365_DIRECTIONS.map(([, column]) => column),
    ...TRUST.map(([, column]) => column),
    'autoRedeemInbound',
    'autoRedeemOutbound',
    ...reportDB.cacheColumns.filter((c) => c !== 'Tenant'),
  ]

  return (
    <>
      <CippTablePage
        title="Cross-Tenant Access"
        apiUrl={reportDB.resolvedApiUrl}
        apiData={reportDB.resolvedApiData}
        apiDataKey={reportDB.apiDataKey}
        queryKey={reportDB.resolvedQueryKey}
        actions={actions}
        simpleColumns={simpleColumns}
        dataTransform={toRows}
        offCanvas={{
          title: 'Cross-Tenant Access',
          children: (row) => <CrossTenantDetails row={row} />,
        }}
        cardButton={
          reportDB.isAllTenants ? undefined : (
            <Button
              variant="contained"
              size="small"
              onClick={addDialog.handleOpen}
            >
              <SvgIcon fontSize="small" style={{ marginRight: 4 }}>
                <CippIcons.Add />
              </SvgIcon>
              Add partner organisation
            </Button>
          )
        }
        dataSourceControls={reportDB.controls}
      />
      {reportDB.syncDialog}
      <CippApiDialog
        title="Add partner organisation"
        createDialog={addDialog}
        row={{}}
        fields={[
          {
            type: 'textField',
            name: 'partnerTenantId',
            label: 'Partner domain or tenant ID',
            validators: { required: 'Enter a domain or tenant ID' },
          },
          ...partnerFields(true),
        ]}
        defaultvalues={addDefaults}
        api={{
          url: '/api/EditCrossTenantAccess',
          type: 'POST',
          data: {},
          confirmText:
            'Add a partner organisation with its own cross-tenant access settings. Settings left on "Use the default settings" follow the default.',
          relatedQueryKeys,
          onSuccess: refreshLater,
        }}
      />
    </>
  )
}

Page.getLayout = (page) => <DashboardLayout>{page}</DashboardLayout>

export default Page
