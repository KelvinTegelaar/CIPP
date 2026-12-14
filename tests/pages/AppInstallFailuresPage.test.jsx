import { render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import Page, {
  summariseInstallFailures,
} from '../../src/pages/endpoint/applications/install-failures'
import { failedInstallRows } from '../../src/pages/endpoint/applications/list/app/install-failures'
import { CippTablePage } from '../../src/components/CippComponents/CippTablePage.jsx'
import { CippInfoBar } from '../../src/components/CippCards/CippInfoBar'
import { installFailureView } from '../../src/components/CippComponents/CippIntuneAppInstallFailures.jsx'

const rows = [
  {
    Tenant: 'a.com',
    appId: 'app-1',
    appName: 'Reader',
    id: 'd1',
    errorCode: '0x80070643',
    appFailedDevices: 2,
    appFailedPercentage: 20,
  },
  {
    Tenant: 'a.com',
    appId: 'app-1',
    appName: 'Reader',
    id: 'd2',
    errorCode: '0x80070643',
    appFailedDevices: 2,
    appFailedPercentage: 20,
  },
  {
    Tenant: 'a.com',
    appId: 'app-2',
    appName: 'Zip',
    id: 'd1',
    errorCode: '0x87D1041C',
    appFailedDevices: 60,
    appFailedPercentage: 75,
  },
  // Same app and device ids in another tenant are a different app and device
  {
    Tenant: 'b.com',
    appId: 'app-1',
    appName: 'Reader',
    id: 'd1',
    errorCode: '',
    appFailedDevices: 1,
    appFailedPercentage: 5,
  },
]

vi.mock('../../src/layouts/index', () => ({ Layout: vi.fn() }))
vi.mock('../../src/layouts/HeaderedTabbedLayout', () => ({
  HeaderedTabbedLayout: vi.fn(),
}))
vi.mock('../../src/api/ApiCall', () => ({
  ApiGetCall: vi.fn(() => ({
    data: rows,
    isFetching: false,
    refetch: vi.fn(),
  })),
}))
vi.mock('../../src/components/CippComponents/CippReportDBControls', () => ({
  useCippReportDB: () => ({
    cacheColumns: ['Tenant'],
    resolvedApiUrl: '/api/ListAppInstallFailures?UseReportDB=true',
    resolvedQueryKey: 'ListAppInstallFailures-AllTenants-true',
  }),
}))
vi.mock('../../src/components/CippComponents/CippTablePage.jsx', () => ({
  CippTablePage: vi.fn(({ tableFilter }) => tableFilter),
}))
vi.mock('../../src/components/CippCards/CippInfoBar', () => ({
  CippInfoBar: vi.fn(() => null),
}))

it('counts apps and devices per tenant and picks the app by its total failures, not its cached rows', () => {
  const summary = summariseInstallFailures(rows)

  expect(summary.apps).toBe(3)
  expect(summary.devices).toBe(3)
  expect(summary.topCode).toEqual({ code: '0x80070643', count: 2 })
  expect(summary.worstApp.appName).toBe('Zip')
  expect(summary.cappedApps).toBe(1)
})

it('summarises an empty list without a top error or app', () => {
  expect(summariseInstallFailures([])).toEqual({
    apps: 0,
    devices: 0,
    cappedApps: 0,
    worstApp: undefined,
    topCode: undefined,
  })
})

it('opens by app with only the app link, and the error card no longer filters the list', () => {
  render(<Page />)

  const cards = CippInfoBar.mock.calls[0][0].data
  expect(cards.map((card) => card.data)).toEqual([
    3,
    3,
    '0x80070643 (2)',
    'Zip (60)',
  ])
  expect(cards[2].link).toBeUndefined()
  expect(cards[3].link).toBe(
    '/endpoint/applications/list/app/install-failures?appId=app-2&tenantFilter=a.com'
  )

  const table = CippTablePage.mock.calls[0][0]
  expect(table.actions.map((action) => action.label)).toEqual([
    'View App Install Failures',
  ])
  // The table shows the same rows the cards were counted from
  expect(table.data.map((row) => row.appName)).toEqual([
    'Zip',
    'Reader',
    'Reader',
  ])
  expect(table.apiUrl).toBeUndefined()
})

it('groups the installs by app, by error code and by device, skipping rows without a device', () => {
  const withPlaceholder = [
    ...rows,
    { Tenant: 'a.com', appId: 'app-3', appName: 'Old', appFailedDevices: 4 },
  ]

  expect(
    installFailureView('app')(withPlaceholder).map((row) => [
      row.appName,
      row.Tenant,
      row.failedDevices,
      row.mostCommonError,
    ])
  ).toEqual([
    ['Zip', 'a.com', 60, '0x87D1041C'],
    ['Old', 'a.com', 4, ''],
    ['Reader', 'a.com', 2, '0x80070643'],
    ['Reader', 'b.com', 1, ''],
  ])

  const byError = installFailureView('error')(withPlaceholder)
  expect(byError.map((row) => [row.errorCode, row.devices, row.apps])).toEqual([
    ['0x80070643', 2, 1],
    ['0x87D1041C', 1, 1],
    ['No error code', 1, 1],
  ])
  expect(byError[0].whatItMeans).toMatch(/1603/)

  // The same code in another casing is one error, in the groups and in the ranking
  const mixed = [
    ...rows,
    { ...rows[0], id: 'd9', errorCode: '0x87d1041c' },
    { ...rows[0], id: 'd8', errorCode: '0x87d1041c' },
  ]
  expect(summariseInstallFailures(mixed).topCode.count).toBe(3)
  expect(installFailureView('error')(mixed)[0].devices).toBe(3)

  expect(
    installFailureView('device')(withPlaceholder).map((row) => [
      row.Tenant,
      row.id,
      row.failingApps,
    ])
  ).toEqual([
    ['a.com', 'd1', 2],
    ['a.com', 'd2', 1],
    ['b.com', 'd1', 1],
  ])
})

it('keeps only failed installs on the app tab, one row per device, preferring the row that names the user', () => {
  const result = failedInstallRows(
    [
      {
        DeviceId: 'd1',
        DeviceName: 'PC-01',
        UserPrincipalName: '',
        Status: 'Failed',
        StatusDetail: 'Fatal error during installation 0x80070643',
      },
      {
        DeviceId: 'd1',
        DeviceName: 'PC-01',
        UserPrincipalName: 'user1@a.com',
        Status: 'Failed',
        StatusDetail: 'Fatal error during installation 0x80070643',
      },
      {
        DeviceId: 'd2',
        DeviceName: 'PC-02',
        UserPrincipalName: 'user2@a.com',
        Status: 'Installed',
        StatusDetail: '',
      },
      {
        DeviceId: 'd3',
        DeviceName: 'PC-03',
        UserPrincipalName: 'user3@a.com',
        Status: 'Failed',
        StatusDetail: '',
      },
    ],
    'a.com',
    'app-1'
  )

  expect(result).toHaveLength(2)
  expect(result[0]).toMatchObject({
    Tenant: 'a.com',
    appId: 'app-1',
    id: 'd1',
    deviceName: 'PC-01',
    userPrincipalName: 'user1@a.com',
    errorCode: '0x80070643',
    errorText: 'Fatal error during installation',
  })
  expect(result[1]).toMatchObject({ id: 'd3', errorCode: '', errorText: '' })
  expect(failedInstallRows(undefined, 'a.com', 'app-1')).toEqual([])
})
