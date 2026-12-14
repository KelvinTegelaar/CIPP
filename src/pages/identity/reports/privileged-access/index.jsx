import { Box } from '@mui/material'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippDataTable } from '../../../../components/CippTable/CippDataTable'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import { CippIcons } from '../../../../utils/icon-registry'
import { useSettings } from '../../../../hooks/use-settings'
import { isMultiTenant } from '../../../../utils/tenant-selection'

const Page = () => {
  const pageTitle = 'Privileged Access Report'
  const currentTenant = useSettings().currentTenant
  const tenantQuery = isMultiTenant(currentTenant) ? '[Tenant]' : currentTenant

  const reportDB = useCippReportDB({
    apiUrl: '/api/ListPrivilegedAccess',
    queryKey: 'ListPrivilegedAccess',
    cacheName: [
      'RolesAndAssignments',
      'Groups',
      'PIMGroupEligibilitySchedules',
    ],
    syncTitle: 'Sync Privileged Access Report',
    syncConfirmText:
      'Refresh the cached roles, role assignments, groups and group eligibility this report is built from? This can take a few minutes for larger tenants.',
    allowToggle: false,
    defaultCached: true,
    serverPagination: true,
  })

  const actions = [
    {
      label: 'View User',
      link: `/identity/administration/users/user?userId=[PrincipalId]&tenantFilter=${tenantQuery}`,
      icon: <CippIcons.EyeIcon />,
      color: 'info',
      condition: (row) => row?.PrincipalType === 'User',
    },
    {
      label: 'View Role Assignments',
      link: `/identity/administration/roles?principalId=[PrincipalId]&tenantFilter=${tenantQuery}`,
      icon: <CippIcons.AdminPanelSettings />,
      color: 'info',
      condition: (row) => row?.HeldThrough?.includes('Direct'),
    },
  ]

  const filters = [
    {
      filterName: 'Users only',
      value: [{ id: 'PrincipalType', value: 'User', filterFn: 'equals' }],
      type: 'column',
    },
    {
      filterName: 'Global Administrators',
      value: [
        { id: 'Roles', value: 'Global Administrator', filterFn: 'contains' },
      ],
      type: 'column',
    },
    {
      filterName: 'Permanent access',
      value: [{ id: 'HasPermanentAccess', value: 'Yes' }],
      type: 'column',
    },
    {
      filterName: 'Access through a group',
      value: [{ id: 'HeldThrough', value: 'Group', filterFn: 'contains' }],
      type: 'column',
    },
    {
      filterName: 'Service principals',
      value: [
        { id: 'PrincipalType', value: 'ServicePrincipal', filterFn: 'equals' },
      ],
      type: 'column',
    },
  ]

  const offCanvas = {
    extendedInfoFields: [
      'DisplayName',
      'UserPrincipalName',
      'PrincipalType',
      'Roles',
      'HeldThrough',
      'Groups',
      'HasPermanentAccess',
    ],
    children: (row) => (
      <Box sx={{ mt: 2 }}>
        <CippDataTable
          title="Roles held"
          data={row?.Assignments ?? []}
          simpleColumns={[
            'Role',
            'Access',
            'Group',
            'AssignmentType',
            'Scope',
            'EndDateTime',
          ]}
        />
      </Box>
    ),
    actions: actions,
  }

  return (
    <>
      <CippTablePage
        title={pageTitle}
        apiUrl={reportDB.resolvedApiUrl}
        apiData={reportDB.resolvedApiData}
        apiDataKey={reportDB.apiDataKey}
        queryKey={reportDB.resolvedQueryKey}
        dataSourceControls={reportDB.controls}
        actions={actions}
        offCanvas={offCanvas}
        filters={filters}
        simpleColumns={[
          ...reportDB.cacheColumns.filter((column) => column === 'Tenant'),
          'DisplayName',
          'UserPrincipalName',
          'PrincipalType',
          'Roles',
          'RoleCount',
          'HeldThrough',
          'Groups',
          'AssignmentTypes',
          'HasPermanentAccess',
          ...reportDB.cacheColumns.filter((column) => column !== 'Tenant'),
        ]}
      />
      {reportDB.syncDialog}
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true} allTenantsSupport={true}>
    {page}
  </DashboardLayout>
)

export default Page
