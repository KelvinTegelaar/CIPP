import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Box, ToggleButton, ToggleButtonGroup, Tooltip } from '@mui/material'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import { CippIcons } from '../../../../utils/icon-registry'
import { useSettings } from '../../../../hooks/use-settings'
import { usePermissions } from '../../../../hooks/use-permissions'
import tabOptions from './tabOptions.json'

// A licence a group gives or takes away comes straight back, so those rows cannot be undone here
const GROUP_LICENSING = 'Microsoft Azure AD Group-Based Licensing'

const Page = () => {
  const currentTenant = useSettings().currentTenant
  const [totals, setTotals] = useState(false)
  const queryClient = useQueryClient()
  const canWriteUser = usePermissions().checkPermissions(['Identity.User.ReadWrite'])
  const reportDB = useCippReportDB({
    apiUrl: '/api/ListLicenseChanges',
    queryKey: totals ? 'ListLicenseChanges-Totals' : 'ListLicenseChanges',
    cacheName: 'LicenseChanges',
    syncTitle: 'Sync Licence Changes',
    allowToggle: true,
    defaultCached: false,
    // A sync refreshes the view on screen; the other view has its own query and must not keep the old rows
    onSyncComplete: () =>
      queryClient.invalidateQueries({
        predicate: (query) => String(query.queryKey[0]).startsWith('ListLicenseChanges'),
      }),
  })

  const simpleColumns = [
    ...reportDB.cacheColumns.filter((c) => c === 'Tenant'),
    ...(totals
      ? ['license', 'added', 'removed', 'netChange', 'addedUsers', 'removedUsers']
      : [
          'activityDateTime',
          'userPrincipalName',
          'change',
          'license',
          'initiatedBy',
          'initiatedByType',
        ]),
    ...reportDB.cacheColumns.filter((c) => c !== 'Tenant'),
  ]

  const actions = [
    {
      label: 'View User',
      link: '/identity/administration/users/user?userId=[userId]',
      icon: <CippIcons.EyeIcon />,
      condition: (row) => !!row.userId,
    },
    {
      label: 'Undo Change',
      type: 'POST',
      url: '/api/ExecBulkLicense',
      icon: <CippIcons.Undo />,
      multiPost: false,
      hideBulk: true,
      // An older change of the same licence on the same user has been superseded and is not offered
      condition: (row) =>
        canWriteUser &&
        row.latestChange === true &&
        !!row.userId &&
        row.initiatedBy !== GROUP_LICENSING,
      confirmText: (row) =>
        row?.change === 'Added'
          ? 'Remove [license] from [userPrincipalName]? If the user also gets this licence from a group, they keep it.'
          : 'Assign [license] to [userPrincipalName] again? This needs a free licence, and every service in it is switched on.',
      customDataformatter: (row) => ({
        tenantFilter: row.Tenant ?? currentTenant,
        LicenseOperation: row.change === 'Added' ? 'Remove' : 'Add',
        [row.change === 'Added' ? 'LicensesToRemove' : 'Licenses']: [
          { label: row.license, value: row.skuId },
        ],
        userIds: [row.userId],
      }),
      relatedQueryKeys: ['ListLicenseChanges*'],
    },
  ]

  return (
    <>
      <CippTablePage
        title="Licence Changes"
        apiUrl={reportDB.resolvedApiUrl}
        apiData={totals ? { Totals: true } : undefined}
        queryKey={reportDB.resolvedQueryKey}
        simpleColumns={simpleColumns}
        actions={totals ? [] : actions}
        offCanvas={{ extendedInfoFields: [...simpleColumns, 'skuPartNumber', 'skuId'] }}
        dataSourceControls={reportDB.controls}
        cardButton={
          <Box sx={{ display: 'inline-flex', alignItems: 'center', mr: 1, mt: '4px' }}>
            <ToggleButtonGroup
              value={totals ? 'totals' : 'changes'}
              exclusive
              size="small"
              onChange={(event, view) => {
                if (view !== null) setTotals(view === 'totals')
              }}
              sx={{ '& .MuiToggleButton-root': { py: 0.25, px: 1, fontSize: '0.75rem' } }}
            >
              <ToggleButton value="changes" aria-label="changes view">
                <Tooltip title="Every licence change" placement="top">
                  <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
                    <CippIcons.ListBulletIcon style={{ width: 16, height: 16, marginRight: 6 }} />
                    Changes
                  </Box>
                </Tooltip>
              </ToggleButton>
              <ToggleButton value="totals" aria-label="totals view">
                <Tooltip title="Added and removed per licence" placement="top">
                  <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
                    <CippIcons.ChartBarIcon style={{ width: 16, height: 16, marginRight: 6 }} />
                    Totals
                  </Box>
                </Tooltip>
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        }
      />
      {reportDB.syncDialog}
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page
