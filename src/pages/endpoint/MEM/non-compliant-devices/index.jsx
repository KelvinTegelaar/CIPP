import { useMemo, useState } from 'react'
import { Alert, Chip, Container, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material'
import { Grid } from '@mui/system'
import { useRouter } from 'next/router'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippChartCard } from '../../../../components/CippCards/CippChartCard'
import { CippDataTable } from '../../../../components/CippTable/CippDataTable'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import { getIntuneDeviceActions } from '../../../../components/CippComponents/CippIntuneDeviceActions.jsx'
import { ApiGetCall } from '../../../../api/ApiCall'
import { useSettings } from '../../../../hooks/use-settings'
import { getCippError } from '../../../../utils/get-cipp-error'
import { tenantScope } from '../../../../utils/tenant-selection'

// Intune's built-in policy that fails devices for "Has a compliance policy assigned", "Is active"
// and "Enrolled user exists"; the export carries no policy id, so the name is the only marker
const BUILT_IN_POLICY = 'Default Device Compliance Policy'
const DEVICE_ACTION_LABELS = ['View Device', 'Sync Device']
const VIEWS = { setting: 'By setting', device: 'By device', rows: 'All rows' }

// Intune reports error codes as signed 32-bit decimals (-2016281112); admins look them up as hex (0x87D1FDE8)
const formatErrorCode = (code) => {
  const value = Number(code)
  if (!Number.isInteger(value) || value === 0) return code
  return `0x${(value >>> 0).toString(16).toUpperCase().padStart(8, '0')} (${value})`
}

// Keeps the cache's own id, a device-policy-setting key that stays unique where a device repeats
const formatRow = (row) => ({
  ...row,
  errorCode: formatErrorCode(row.errorCode),
  builtInPolicy: row.policyName === BUILT_IN_POLICY,
})

// The shared device actions read the managed device id from `id`. Flat rows carry it as `deviceId`,
// and a device selected once per failing setting must not be synced once per setting
const toFlatRowAction = (action) => ({
  ...action,
  hideBulk: true,
  link: action.link?.replace('[id]', '[deviceId]'),
  data: action.data && { ...action.data, GUID: 'deviceId' },
  customComponent:
    action.customComponent &&
    ((row, context) => action.customComponent({ ...row, id: row.deviceId }, context)),
})

// One row per device, carrying the settings it fails
const groupByDevice = (rows) => {
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.Tenant ?? ''}|${row.deviceId}`
    if (!groups.has(key)) {
      const { policyName, settingName, settingStatus, errorCode, ...device } = row
      groups.set(key, { ...device, id: row.deviceId, settings: [] })
    }
    groups.get(key).settings.push(formatRow(row))
  }
  return [...groups.values()]
    .map((device) => ({
      ...device,
      settingCount: device.settings.length,
      policyCount: new Set(device.settings.map((setting) => setting.policyName)).size,
    }))
    .sort((a, b) => b.settingCount - a.settingCount)
}

// One row per failing setting from the device x setting rows the export caches
const groupBySetting = (rows) => {
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.policyName}|${row.settingName}`
    if (!groups.has(key)) {
      groups.set(key, {
        settingName: row.settingName,
        policyName: row.policyName,
        builtInPolicy: row.policyName === BUILT_IN_POLICY,
        devices: [],
        deviceIds: new Set(),
        errorCount: 0,
      })
    }
    const group = groups.get(key)
    group.devices.push({ ...formatRow(row), id: row.deviceId })
    group.deviceIds.add(`${row.Tenant ?? ''}|${row.deviceId}`)
    if (/error/i.test(String(row.settingStatus ?? ''))) group.errorCount += 1
  }
  return [...groups.values()]
    .map(({ deviceIds, ...group }) => ({ ...group, deviceCount: deviceIds.size }))
    .sort((a, b) => b.deviceCount - a.deviceCount)
}

const Page = () => {
  const currentTenant = useSettings().currentTenant
  const [filter, setFilter] = useState(null)
  const router = useRouter()
  // The query is empty on the first render of the static export, so the URL is read every render
  const [selectedView, setSelectedView] = useState(null)
  const view = selectedView ?? (VIEWS[router.query.view] ? router.query.view : 'setting')
  const changeView = (_event, next) => {
    if (!next) return
    setSelectedView(next)
    router.replace({ pathname: router.pathname, query: { ...router.query, view: next } }, undefined, {
      shallow: true,
    })
  }

  const reportDB = useCippReportDB({
    apiUrl: '/api/ListDeviceNonCompliance',
    queryKey: 'ListDeviceNonCompliance',
    cacheName: 'IntuneNonCompliantSettings',
    syncTitle: 'Sync Non-Compliant Settings',
    syncConfirmText: `Sync the non-compliant devices report for ${currentTenant}? Intune takes a few minutes to prepare it, and the table reloads when it is done.`,
    allowToggle: false,
    defaultCached: true,
  })

  const report = ApiGetCall({
    url: reportDB.resolvedApiUrl,
    // Craft would otherwise answer the reload after a sync with the response it cached before it
    data: { ...tenantScope(currentTenant), InvalidateCIPPCache: true },
    queryKey: reportDB.resolvedQueryKey,
    waiting: !!currentTenant,
  })

  const rows = useMemo(() => (Array.isArray(report.data) ? report.data : []), [report.data])
  const settings = useMemo(() => groupBySetting(rows), [rows])
  const tableData = useMemo(() => {
    const filtered = filter ? rows.filter(filter.match) : rows
    if (view === 'device') return groupByDevice(filtered)
    if (view === 'rows') return filtered.map(formatRow)
    return groupBySetting(filtered)
  }, [rows, filter, view])

  const topSettings = settings.slice(0, 10)
  // The same setting can fail under several policies; name the policy only where bar labels would collide
  const topSettingLabels = topSettings.map((setting) =>
    topSettings.filter((other) => other.settingName === setting.settingName).length > 1
      ? `${setting.settingName} (${setting.policyName})`
      : setting.settingName
  )
  const devicesByOs = useMemo(() => {
    const seen = new Map()
    for (const row of rows) seen.set(`${row.Tenant ?? ''}|${row.deviceId}`, row.os || 'Unknown')
    const counts = {}
    for (const os of seen.values()) counts[os] = (counts[os] ?? 0) + 1
    return Object.entries(counts).sort((a, b) => b[1] - a[1])
  }, [rows])
  const deviceTotal = devicesByOs.reduce((total, [, count]) => total + count, 0)

  const deviceActions = getIntuneDeviceActions({ tenantFilter: currentTenant }).filter((action) =>
    DEVICE_ACTION_LABELS.includes(action.label)
  )

  const tables = {
    setting: {
      title: 'Failing Compliance Settings',
      simpleColumns: ['settingName', 'policyName', 'builtInPolicy', 'deviceCount', 'errorCount'],
    },
    device: {
      title: 'Non-Compliant Devices',
      actions: deviceActions,
      simpleColumns: [
        'deviceName',
        'userPrincipalName',
        'os',
        'osVersion',
        'complianceState',
        'settingCount',
        'policyCount',
        'settings',
        ...reportDB.cacheColumns,
      ],
    },
    rows: {
      title: 'Failing Settings per Device',
      actions: deviceActions.map(toFlatRowAction),
      simpleColumns: [
        'deviceName',
        'policyName',
        'settingName',
        'settingStatus',
        'errorCode',
        'builtInPolicy',
        'userPrincipalName',
        'complianceState',
        'os',
        'osVersion',
        ...reportDB.cacheColumns,
      ],
    },
  }

  // Lives in the table's own header: it changes the table, not the charts or the sync
  const viewToggle = (
    <ToggleButtonGroup size="small" exclusive value={view} onChange={changeView}>
      {Object.entries(VIEWS).map(([value, label]) => (
        <ToggleButton key={value} value={value}>
          {label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )

  const deviceOffCanvas = {
    size: 'lg',
    children: (row) => (
      <CippDataTable
        noCard
        title={`Settings failing on ${row.deviceName}`}
        data={row.settings}
        simpleColumns={['policyName', 'settingName', 'settingStatus', 'errorCode', 'builtInPolicy']}
      />
    ),
  }

  const settingOffCanvas = {
    size: 'lg',
    children: (row) => (
      <CippDataTable
        noCard
        title={`Devices failing "${row.settingName}"`}
        data={row.devices}
        actions={deviceActions}
        // The failure reason leads: the drawer shows ~4 columns before the table scrolls sideways
        simpleColumns={[
          'deviceName',
          'settingStatus',
          'errorCode',
          'userPrincipalName',
          'complianceState',
          'os',
          'osVersion',
          ...reportDB.cacheColumns,
        ]}
      />
    ),
  }

  return (
    <Container maxWidth={false} sx={{ flexGrow: 1, py: 2 }}>
      <Grid container spacing={2}>
        <Grid size={{ md: 12, xs: 12 }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'flex-end' }}>
            {filter && (
              <Chip
                size="small"
                label={`Filtered: ${filter.label}`}
                onDelete={() => setFilter(null)}
              />
            )}
            {reportDB.controls}
          </Stack>
          {report.isError && (
            <Alert severity="error" sx={{ mt: 1 }}>
              Could not load the non-compliant devices report: {getCippError(report.error)}
            </Alert>
          )}
          {!report.isFetching && report.isSuccess && rows.length === 0 && (
            <Alert severity="info" sx={{ mt: 1 }}>
              No failing compliance settings are cached for this tenant. Either every device is
              compliant, or the report has not been collected yet: a sync takes a few minutes while
              Intune prepares the report, and the table reloads when it is done.
            </Alert>
          )}
        </Grid>

        <Grid size={{ md: 8, xs: 12 }}>
          <CippChartCard
            title="Top Failing Settings"
            isFetching={report.isFetching}
            chartType="bar"
            labels={topSettingLabels}
            chartSeries={topSettings.map((setting) => setting.deviceCount)}
            // A device failing several settings counts once per bar, so the total is distinct devices
            customTotal={deviceTotal}
            totalLabel="Non-Compliant Devices"
            onSegmentClick={(label, index) => {
              const { policyName, settingName } = topSettings[index]
              setFilter({
                label,
                match: (row) => row.policyName === policyName && row.settingName === settingName,
              })
            }}
          />
        </Grid>
        <Grid size={{ md: 4, xs: 12 }}>
          <CippChartCard
            title="Non-Compliant Devices by OS"
            isFetching={report.isFetching}
            chartType="donut"
            labels={devicesByOs.map(([os]) => os)}
            chartSeries={devicesByOs.map(([, count]) => count)}
            totalLabel="Devices"
            onSegmentClick={(label) =>
              setFilter({ label, match: (row) => (row.os || 'Unknown') === label })
            }
          />
        </Grid>

        <Grid size={{ md: 12, xs: 12 }}>
          <CippDataTable
            // Each view has its own columns and row shape, so the table starts fresh on a switch
            key={view}
            {...tables[view]}
            cardButton={viewToggle}
            isFetching={report.isFetching}
            // The table only shows rows it is handed, so its refresh button needs the query to re-run
            refreshFunction={report}
            data={tableData}
            offCanvas={{ setting: settingOffCanvas, device: deviceOffCanvas }[view]}
            offCanvasOnRowClick={view !== 'rows'}
          />
        </Grid>
      </Grid>
      {reportDB.syncDialog}
    </Container>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true} allTenantsSupport={true}>{page}</DashboardLayout>
)

export default Page
