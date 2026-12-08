import { useState } from 'react'
import { Box, Chip, Stack, Tooltip } from '@mui/material'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippDataTable } from '../../../../components/CippTable/CippDataTable'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'
import { useCippRoleAssignmentActions } from '../../../../components/CippComponents/CippRoleAssignmentActions'
import { CippIcons } from '../../../../utils/icon-registry'
import { useSettings } from '../../../../hooks/use-settings'
import { usePermissions } from '../../../../hooks/use-permissions'
import { isMultiTenant } from '../../../../utils/tenant-selection'

const syncNote = 'This report shows the change after the next sync.'
const relatedQueryKeys = ['ListPrivilegeEscalationPaths*']
const rolePaths = ['Administrator role', 'Group management role']
const holderFields = [
  'PrincipalDisplayName',
  'PrincipalUserPrincipalName',
  'PrincipalType',
  'Severity',
]

// The two views return different row shapes, so each gets its own query.
const views = {
  grouped: {
    queryKey: 'ListPrivilegeEscalationPaths-grouped',
    apiData: { GroupByPrincipal: true },
    pathColumn: 'PathTypes',
    columns: ['PathCount', 'PathTypes', 'Through', 'Reaches'],
    infoFields: [...holderFields, 'PathCount'],
    // Each row holds several paths, so they and their remove actions sit in the detail panel.
    pathsInDetail: true,
    label: 'Grouped by user',
    icon: <CippIcons.Person />,
    tooltip:
      'Showing one row per person, app or group. Click to show one row per path.',
  },
  perPath: {
    queryKey: 'ListPrivilegeEscalationPaths',
    pathColumn: 'Path',
    columns: ['Path', 'Through', 'Reaches', 'Explanation'],
    infoFields: [...holderFields, 'Path', 'Through', 'Reaches', 'Explanation'],
    pathsInDetail: false,
    label: 'Per path',
    icon: <CippIcons.Group />,
    tooltip:
      'Showing one row per path. Click to show one row per person, app or group.',
  },
}

// A remove action shows only on the paths it closes, greyed out without the permission.
const onPaths = (paths, allowed) => ({
  condition: (row) => allowed && paths.includes(row?.Path),
  hideCondition: (row) => !paths.includes(row?.Path),
})

const Page = () => {
  const pageTitle = 'Privilege Escalation Paths'
  const currentTenant = useSettings().currentTenant
  const tenantQuery = isMultiTenant(currentTenant) ? '[Tenant]' : currentTenant
  const { checkPermissions } = usePermissions()
  const canWriteGroup = checkPermissions(['Identity.Group.ReadWrite'])
  const canWriteApplication = checkPermissions(['Tenant.Application.ReadWrite'])
  const [groupByUser, setGroupByUser] = useState(true)
  const view = groupByUser ? views.grouped : views.perPath

  const reportDB = useCippReportDB({
    apiUrl: '/api/ListPrivilegeEscalationPaths',
    queryKey: view.queryKey,
    cacheName: [
      'RolesAndAssignments',
      'Groups',
      'Apps',
      'AppRoleAssignments',
      'PIMGroupEligibilitySchedules',
      'GDAPAccessAssignments',
    ],
    syncTitle: 'Sync Privilege Escalation Paths',
    syncConfirmText:
      'Refresh the cached roles, role assignments, groups, app registrations, app permissions and GDAP relationships this report is built from? This can take a few minutes for larger tenants.',
    allowToggle: false,
    defaultCached: true,
    serverPagination: true,
    apiData: view.apiData,
  })

  const viewUserAction = {
    label: 'View User',
    link: `/identity/administration/users/user?userId=[PrincipalId]&tenantFilter=${tenantQuery}`,
    icon: <CippIcons.EyeIcon />,
    color: 'info',
    condition: (row) => row?.PrincipalType === 'User',
  }

  const removeRoleActions = useCippRoleAssignmentActions({
    relatedQueryKeys: [...relatedQueryKeys, 'ListPIMRoles*'],
    removalOnly: true,
  }).map((action) => ({
    ...action,
    label: 'Remove role',
    confirmText: `${action.confirmText} ${syncNote}`,
    hideBulk: true,
    condition: (row) => rolePaths.includes(row?.Path) && action.condition(row),
    hideCondition: (row) =>
      !rolePaths.includes(row?.Path) || action.hideCondition(row),
  }))

  const removeActions = [
    ...removeRoleActions,
    {
      label: 'Remove application owner',
      type: 'POST',
      icon: <CippIcons.PersonRemove />,
      url: '/api/ExecApplication',
      customDataformatter: (row) => ({
        tenantFilter: row.Tenant,
        Id: row.ThroughId,
        Type: 'applications',
        Action: 'UpdateOwners',
        DisplayName: row.Through,
        RemoveOwnerIds: [
          {
            value: row.PrincipalId,
            label:
              row.PrincipalUserPrincipalName ||
              row.PrincipalDisplayName ||
              row.PrincipalId,
          },
        ],
      }),
      confirmText: `Remove [PrincipalDisplayName] as an owner of the app registration '[Through]'? They will no longer be able to add a secret or certificate to it. ${syncNote}`,
      relatedQueryKeys,
      hideBulk: true,
      ...onPaths(['App owner'], canWriteApplication),
    },
    {
      label: 'Remove group owner',
      type: 'POST',
      icon: <CippIcons.PersonRemove />,
      url: '/api/ExecGroupMembers',
      data: {
        action: '!removeOwner',
        groupId: 'ThroughId',
        users: 'PrincipalId',
      },
      confirmText: `Remove [PrincipalDisplayName] as an owner of the group '[Through]'? They will no longer be able to add members to it. ${syncNote}`,
      relatedQueryKeys,
      hideBulk: true,
      ...onPaths(['Group owner', 'GDAP group owner'], canWriteGroup),
    },
    {
      label: 'Remove group member',
      type: 'POST',
      icon: <CippIcons.PersonRemove />,
      url: '/api/ExecGroupMembers',
      data: {
        action: '!removeMember',
        groupId: 'ThroughId',
        users: 'PrincipalId',
      },
      confirmText: `Remove [PrincipalDisplayName] from the GDAP group '[Through]'? They will lose the roles it gives them in customer tenants. ${syncNote}`,
      relatedQueryKeys,
      hideBulk: true,
      ...onPaths(['GDAP group member'], canWriteGroup),
    },
  ]

  const actions = view.pathsInDetail
    ? [viewUserAction]
    : [viewUserAction, ...removeActions]

  const pathFilter = (filterName, value) => ({
    filterName,
    value: [{ id: view.pathColumn, value, filterFn: 'contains' }],
    type: 'column',
  })
  const filters = [
    {
      filterName: 'Critical paths',
      value: [{ id: 'Severity', value: 'Critical', filterFn: 'equals' }],
      type: 'column',
    },
    pathFilter('Partner and other organisations', 'GDAP'),
    pathFilter('Group and app owners', 'owner'),
    pathFilter('Unprotected groups', 'Unprotected'),
    pathFilter('Administrator roles', ' role'),
  ]

  const offCanvas = {
    extendedInfoFields: view.infoFields,
    ...(view.pathsInDetail && {
      children: (row) => (
        <Box sx={{ mt: 2 }}>
          <CippDataTable
            title="Paths"
            data={row?.Paths ?? []}
            actions={removeActions}
            simpleColumns={[
              'Severity',
              'Path',
              'Through',
              'Reaches',
              'Explanation',
            ]}
          />
        </Box>
      ),
    }),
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
        dataSourceControls={
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Tooltip title={view.tooltip}>
              <Chip
                icon={view.icon}
                label={view.label}
                color="primary"
                size="small"
                variant="outlined"
                clickable
                onClick={() => setGroupByUser((previous) => !previous)}
              />
            </Tooltip>
            {reportDB.controls}
          </Stack>
        }
        actions={actions}
        offCanvas={offCanvas}
        filters={filters}
        simpleColumns={[
          ...reportDB.cacheColumns.filter((column) => column === 'Tenant'),
          ...holderFields,
          ...view.columns,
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
