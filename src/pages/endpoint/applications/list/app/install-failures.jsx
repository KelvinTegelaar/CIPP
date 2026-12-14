import { useMemo, useState } from 'react'
import { Alert } from '@mui/material'
import { Box } from '@mui/system'
import { Layout as DashboardLayout } from '../../../../../layouts/index'
import { HeaderedTabbedLayout } from '../../../../../layouts/HeaderedTabbedLayout'
import { ApiGetCall } from '../../../../../api/ApiCall'
import { CippHead } from '../../../../../components/CippComponents/CippHead'
import { CippDataTable } from '../../../../../components/CippTable/CippDataTable'
import { getCippError } from '../../../../../utils/get-cipp-error'
import {
  CippAppInstallFailureHelp,
  CippInstallFailureGroupHelp,
  CippInstallFailureViewToggle,
  getAppInstallFailureActions,
  installFailureView,
} from '../../../../../components/CippComponents/CippIntuneAppInstallFailures.jsx'
import { useCippIntuneAppHeader } from '../../../../../components/CippComponents/CippIntuneAppHeader.jsx'
import tabOptions from './tabOptions'

// One row per failed device from the app's live device install status.
// Intune can report a device twice (system context and its user); the row naming the user wins.
export const failedInstallRows = (devices, tenant, appId) => {
  const byDevice = new Map()
  for (const device of devices ?? []) {
    if (!/fail/i.test(`${device.Status}`)) continue
    if (byDevice.has(device.DeviceId) && !device.UserPrincipalName) continue
    const detail = `${device.StatusDetail ?? ''}`
    const errorCode = detail.match(/0x[0-9a-f]{8}/i)?.[0] ?? ''
    byDevice.set(device.DeviceId, {
      Tenant: tenant,
      appId,
      id: device.DeviceId,
      deviceName: device.DeviceName,
      userPrincipalName: device.UserPrincipalName,
      errorCode,
      errorText: detail.replace(errorCode, '').trim(),
      platform: device.Platform,
      lastReported: device.LastReported,
    })
  }
  return [...byDevice.values()]
}

const DEVICE_ACTIONS = getAppInstallFailureActions({ includeApp: false })
const VIEWS = {
  error: { columns: ['errorCode', 'whatItMeans', 'devices'], actions: [] },
  device: {
    columns: [
      'deviceName',
      'userPrincipalName',
      'errorCode',
      'errorText',
      'platform',
      'lastReported',
    ],
    actions: DEVICE_ACTIONS,
  },
}

const Page = () => {
  const [view, setView] = useState('error')
  const { appId, tenantFilter, appRequest, title, layoutProps } =
    useCippIntuneAppHeader()

  const status = ApiGetCall({
    url: '/api/ListAppDeploymentStatus',
    data: { tenantFilter, ID: appId, Type: 'mobileApps' },
    queryKey: `IntuneDeploymentStatus-mobileApps-${tenantFilter}-${appId}`,
    waiting: Boolean(appId && tenantFilter),
    retry: 1,
    refetchOnWindowFocus: false,
    toast: false,
  })

  const rows = useMemo(() => {
    const devices = failedInstallRows(
      status.data?.Results?.Devices,
      tenantFilter,
      appId
    )
    return view === 'error' ? installFailureView('error')(devices) : devices
  }, [status.data, tenantFilter, appId, view])

  const { columns, actions } = VIEWS[view]

  return (
    <HeaderedTabbedLayout tabOptions={tabOptions} {...layoutProps}>
      <CippHead title={`${title} - Install Failures`} />
      {!appId && (
        <Alert severity="info" sx={{ m: 2 }}>
          No application selected. Open this page from the Applications list.
        </Alert>
      )}
      {appRequest.isError && (
        <Alert severity="error" sx={{ m: 2 }}>
          Could not load this application. It may have been deleted, or CIPP may
          not have access to Intune in this tenant.
        </Alert>
      )}
      {status.isError && (
        <Alert severity="error" sx={{ m: 2 }}>
          {getCippError(status.error) ||
            'Could not load the install status for this application.'}
        </Alert>
      )}
      {appId && !status.isError && (
        <Box sx={{ flexGrow: 1, py: 4 }}>
          <CippDataTable
            key={view}
            cardButton={
              <CippInstallFailureViewToggle
                views={Object.keys(VIEWS)}
                value={view}
                onChange={setView}
              />
            }
            title="Failed Installs"
            data={rows}
            simpleColumns={columns}
            actions={actions}
            offCanvas={{
              extendedInfoFields: columns.filter(
                (c) => !['errorCode', 'errorText', 'whatItMeans'].includes(c)
              ),
              actions: actions,
              children: (row) =>
                view === 'error' ? (
                  <CippInstallFailureGroupHelp row={row} view={view} />
                ) : (
                  <CippAppInstallFailureHelp row={row} />
                ),
              size: 'lg',
            }}
            offCanvasOnRowClick={true}
            isFetching={status.isFetching}
            refreshFunction={() => status.refetch()}
          />
        </Box>
      )}
    </HeaderedTabbedLayout>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>{page}</DashboardLayout>
)

export default Page
