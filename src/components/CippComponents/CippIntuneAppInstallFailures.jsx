import PropTypes from 'prop-types'
import { Link, ToggleButton, ToggleButtonGroup } from '@mui/material'
import { Stack } from '@mui/system'
import { CippPropertyListCard } from '../CippCards/CippPropertyListCard'
import { CippIcons } from '../../utils/icon-registry'
import { getIntuneDeviceActions } from './CippIntuneDeviceActions'
import installErrors from '../../data/intuneAppInstallErrors.json'

const ERROR_REFERENCE =
  'https://learn.microsoft.com/troubleshoot/mem/intune/app-management/app-install-error-codes'

const DEVICE_ACTIONS = [
  'View Device',
  'View in Intune',
  'Sync Device',
  'Reboot Device',
]

export const lookupInstallError = (code) =>
  installErrors[`${code ?? ''}`.trim().toLowerCase()]

// Rows carry the device as id + deviceName, the names the Intune device actions read.
export const getAppInstallFailureActions = ({
  includeApp = true,
  devices = true,
} = {}) => [
  ...(includeApp
    ? [
        {
          label: 'View App Install Failures',
          link: '/endpoint/applications/list/app/install-failures?appId=[appId]&tenantFilter=[Tenant]',
          icon: <CippIcons.Apps />,
          color: 'info',
          multiPost: false,
        },
      ]
    : []),
  ...(devices
    ? getIntuneDeviceActions({ tenantFilter: '[Tenant]' })
        .filter((action) => DEVICE_ACTIONS.includes(action.label))
        .map((action) => ({
          ...action,
          condition: (row) =>
            Boolean(row.id) && (action.condition?.(row) ?? true),
        }))
    : []),
]

// The error code seen most often, counted without regard to casing: { code, count } or undefined.
export const mostCommonErrorCode = (codes) => {
  const counts = new Map()
  for (const code of codes) {
    if (!code) continue
    const key = `${code}`.trim().toLowerCase()
    counts.set(key, { code, count: (counts.get(key)?.count ?? 0) + 1 })
  }
  return [...counts.values()].sort((a, b) => b.count - a.count)[0]
}

const grouped = (rows, keyOf, build) => {
  const groups = new Map()
  for (const row of rows ?? []) {
    const key = keyOf(row)
    if (key === null) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()].map(build)
}

const distinct = (installs, keyOf) => new Set(installs.map(keyOf)).size

// CippDataTable dataTransform per view, over one row per failed install (app + device).
const VIEW_TRANSFORMS = {
  app: (rows) =>
    grouped(
      rows,
      (row) => `${row.Tenant}|${row.appId}`,
      (installs) => ({
        Tenant: installs[0].Tenant,
        appId: installs[0].appId,
        appName: installs[0].appName,
        appVersion: installs[0].appVersion,
        platform: installs[0].platform,
        failedDevices: installs[0].appFailedDevices,
        failedPercentage: installs[0].appFailedPercentage,
        mostCommonError:
          mostCommonErrorCode(installs.map((row) => row.errorCode))?.code ?? '',
      })
    ).sort((a, b) => b.failedDevices - a.failedDevices),
  error: (rows) =>
    grouped(
      rows,
      (row) => (row.id ? `${row.errorCode ?? ''}`.trim().toLowerCase() : null),
      (installs) => ({
        Tenant:
          distinct(installs, (row) => row.Tenant) > 1
            ? `${distinct(installs, (row) => row.Tenant)} tenants`
            : installs[0].Tenant,
        errorCode: installs[0].errorCode || 'No error code',
        whatItMeans:
          lookupInstallError(installs[0].errorCode)?.meaning ??
          installs[0].errorText,
        devices: distinct(installs, (row) => `${row.Tenant}|${row.id}`),
        apps: distinct(installs, (row) => `${row.Tenant}|${row.appId}`),
        installs,
      })
    ).sort((a, b) => b.devices - a.devices),
  device: (rows) =>
    grouped(
      rows,
      (row) => (row.id ? `${row.Tenant}|${row.id}` : null),
      (installs) => ({
        Tenant: installs[0].Tenant,
        id: installs[0].id,
        deviceName: installs[0].deviceName,
        userPrincipalName:
          installs.find((row) => row.userPrincipalName)?.userPrincipalName ??
          '',
        platform: installs[0].platform,
        failingApps: distinct(installs, (row) => row.appId),
        installs,
      })
    ).sort((a, b) => b.failingApps - a.failingApps),
}

const VIEW_LABELS = {
  app: 'By app',
  error: 'By error code',
  device: 'By device',
}

export const installFailureView = (view) => VIEW_TRANSFORMS[view]

export const CippInstallFailureViewToggle = ({ views, value, onChange }) => (
  <Stack direction="row" sx={{ justifyContent: 'flex-end' }}>
    <ToggleButtonGroup
      color="primary"
      exclusive
      size="small"
      value={value}
      onChange={(event, next) => next && onChange(next)}
    >
      {views.map((view) => (
        <ToggleButton key={view} value={view}>
          {VIEW_LABELS[view]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  </Stack>
)

CippInstallFailureViewToggle.propTypes = {
  views: PropTypes.arrayOf(PropTypes.string).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
}

const external = (href, text) => (
  <Link href={href} target="_blank" rel="noopener noreferrer">
    {text}
  </Link>
)

// What a failed install's error code means and what to try, for the row drawer.
export const CippAppInstallFailureHelp = ({ row }) => {
  const known = lookupInstallError(row?.errorCode)
  const propertyItems = [
    {
      label: 'Error code',
      value: row?.errorCode || 'No error reported by Intune',
    },
    { label: 'Intune message', value: row?.errorText },
    { label: 'What it means', value: known?.meaning },
    {
      label: 'What to try',
      value: row?.errorCode
        ? (known?.nextStep ??
          "CIPP has no advice for this code yet. Look it up in Microsoft's error reference below.")
        : 'Intune gave no error code for this install. Sync the device, then check the install status in Intune. Web links and store apps often fail without a code.',
    },
    {
      label: 'Microsoft reference',
      value: external(
        ERROR_REFERENCE,
        'Intune app installation error reference'
      ),
    },
    {
      label: 'App in Intune',
      value:
        row?.appId &&
        row?.Tenant &&
        external(
          `https://intune.microsoft.com/${row.Tenant}/#view/Microsoft_Intune_Apps/SettingsMenu/~/0/appId/${row.appId}`,
          'Open the app in Intune'
        ),
    },
  ].filter((item) => item.value)

  return (
    <CippPropertyListCard
      title="Troubleshooting"
      propertyItems={propertyItems}
      layout="single"
    />
  )
}

CippAppInstallFailureHelp.propTypes = {
  row: PropTypes.object,
}

// Drawer body for a grouped row: the advice for an error code, or the failing apps on a device.
export const CippInstallFailureGroupHelp = ({ row, view }) => {
  const installs = row?.installs ?? []
  if (view === 'device')
    return (
      <CippPropertyListCard
        title="Failing apps"
        layout="single"
        propertyItems={installs.map((install) => ({
          label: install.appName,
          value:
            [
              install.errorCode,
              lookupInstallError(install.errorCode)?.nextStep ??
                install.errorText,
            ]
              .filter(Boolean)
              .join(': ') || 'No error reported by Intune',
        }))}
      />
    )
  return (
    <Stack spacing={2}>
      <CippAppInstallFailureHelp
        row={{
          errorCode: installs[0]?.errorCode,
          errorText: installs[0]?.errorText,
        }}
      />
      <CippPropertyListCard
        title="Affected devices"
        layout="single"
        propertyItems={installs.map((install) => ({
          label: install.deviceName,
          value: [
            install.appName,
            install.userPrincipalName,
            `${row.Tenant}`.endsWith(' tenants') && install.Tenant,
          ]
            .filter(Boolean)
            .join(', '),
        }))}
      />
    </Stack>
  )
}

CippInstallFailureGroupHelp.propTypes = {
  row: PropTypes.object,
  view: PropTypes.string,
}
