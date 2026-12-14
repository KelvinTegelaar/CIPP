import { useMemo, useState } from 'react'
import { Alert } from '@mui/material'
import { Stack } from '@mui/system'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippInfoBar } from '../../../../components/CippCards/CippInfoBar'
import { CippIcons } from '../../../../utils/icon-registry'
import { ApiGetCall } from '../../../../api/ApiCall'
import { getCippError } from '../../../../utils/get-cipp-error'
import { useSettings } from '../../../../hooks/use-settings.js'
import { isMultiTenant, tenantScope } from '../../../../utils/tenant-selection'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import {
  CippInstallFailureGroupHelp,
  CippInstallFailureViewToggle,
  getAppInstallFailureActions,
  installFailureView,
  lookupInstallError,
  mostCommonErrorCode,
} from '../../../../components/CippComponents/CippIntuneAppInstallFailures.jsx'

const VIEWS = {
  app: {
    columns: [
      'appName',
      'appVersion',
      'platform',
      'failedDevices',
      'failedPercentage',
      'mostCommonError',
    ],
    actions: getAppInstallFailureActions({ devices: false }),
  },
  error: {
    columns: ['errorCode', 'whatItMeans', 'devices', 'apps'],
    actions: [],
  },
  device: {
    columns: ['deviceName', 'userPrincipalName', 'platform', 'failingApps'],
    actions: getAppInstallFailureActions({ includeApp: false }),
  },
}

// One entry per failing app, per affected device and per error code, from the app + device rows.
export const summariseInstallFailures = (rows) => {
  const apps = new Map()
  const devices = new Set()
  const collected = new Map()
  for (const row of rows) {
    const app = `${row.Tenant}|${row.appId}`
    apps.set(app, row)
    if (row.id) {
      devices.add(`${row.Tenant}|${row.id}`)
      collected.set(app, (collected.get(app) ?? 0) + 1)
    }
  }
  const worstApp = [...apps.values()].sort(
    (a, b) => b.appFailedDevices - a.appFailedDevices
  )[0]
  return {
    apps: apps.size,
    devices: devices.size,
    // Apps where Intune reports more failed devices than CIPP collected rows for.
    cappedApps: [...apps.entries()].filter(
      ([app, row]) => row.appFailedDevices > (collected.get(app) ?? 0)
    ).length,
    worstApp,
    topCode: mostCommonErrorCode(rows.map((row) => row.errorCode)),
  }
}

const Page = () => {
  const tenant = useSettings().currentTenant
  const [view, setView] = useState('app')

  const reportDB = useCippReportDB({
    apiUrl: '/api/ListAppInstallFailures',
    queryKey: 'ListAppInstallFailures',
    cacheName: 'IntuneAppInstallStatus',
    syncTitle: 'Sync App Install Status',
    allowToggle: false,
    cacheColumns: [],
  })

  // One request feeds the cards and the table, so they cannot disagree.
  const failures = ApiGetCall({
    url: reportDB.resolvedApiUrl,
    data: tenantScope(tenant),
    queryKey: reportDB.resolvedQueryKey,
    waiting: Boolean(tenant),
    toast: false,
  })

  const installs = useMemo(
    () => (Array.isArray(failures.data) ? failures.data : []),
    [failures.data]
  )
  const summary = useMemo(() => summariseInstallFailures(installs), [installs])
  const rows = useMemo(
    () => installFailureView(view)(installs),
    [installs, view]
  )
  const { worstApp, topCode } = summary

  const cards = [
    {
      name: 'Failing apps',
      data: summary.apps,
      icon: <CippIcons.Apps />,
    },
    {
      name: 'Affected devices',
      data: summary.devices,
      icon: <CippIcons.Devices />,
      toolTip:
        'Counts the devices listed below. The list holds up to 50 failed devices per app.',
    },
    {
      name: 'Most common error',
      data: topCode ? `${topCode.code} (${topCode.count})` : 'None',
      icon: <CippIcons.BugReport />,
      toolTip: topCode
        ? (lookupInstallError(topCode.code)?.meaning ??
          'Error code reported by Intune.')
        : undefined,
    },
    {
      name: 'App with most failures',
      data: worstApp
        ? `${worstApp.appName} (${worstApp.appFailedDevices})`
        : 'None',
      icon: <CippIcons.Warning />,
      toolTip: worstApp
        ? `Failed on ${worstApp.appFailedDevices} device(s), ${worstApp.appFailedPercentage}% of installs. Click to open the app.`
        : undefined,
      link: worstApp
        ? `/endpoint/applications/list/app/install-failures?appId=${worstApp.appId}&tenantFilter=${worstApp.Tenant}`
        : undefined,
    },
  ]

  const { columns, actions } = VIEWS[view]

  return (
    <>
      <CippTablePage
        title="App Install Failures"
        data={rows}
        queryKey={`${reportDB.resolvedQueryKey}-${view}-rows`}
        isFetching={failures.isFetching}
        refreshFunction={() => failures.refetch()}
        key={view}
        tableFilter={
          <Stack spacing={2}>
            {failures.isError ? (
              <Alert severity="error">
                {getCippError(failures.error) ||
                  'Could not load the app install failures.'}
              </Alert>
            ) : (
              <CippInfoBar data={cards} isFetching={failures.isFetching} />
            )}
            {summary.cappedApps > 0 && (
              <Alert severity="info">
                The device list is incomplete for {summary.cappedApps} app(s).
                CIPP keeps up to 50 failed devices per app. Open the app to see
                every device.
              </Alert>
            )}
          </Stack>
        }
        cardButton={
          <CippInstallFailureViewToggle
            views={Object.keys(VIEWS)}
            value={view}
            onChange={setView}
          />
        }
        actions={actions}
        offCanvas={{
          extendedInfoFields: columns.filter(
            (c) => !['errorCode', 'whatItMeans'].includes(c)
          ),
          actions: actions,
          children:
            view === 'app'
              ? undefined
              : (row) => <CippInstallFailureGroupHelp row={row} view={view} />,
          size: 'lg',
        }}
        offCanvasOnRowClick={true}
        simpleColumns={[
          ...(isMultiTenant(tenant) ? ['Tenant'] : []),
          ...columns,
        ]}
        dataSourceControls={reportDB.controls}
      />
      {reportDB.syncDialog}
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={true}>{page}</DashboardLayout>
)
export default Page
