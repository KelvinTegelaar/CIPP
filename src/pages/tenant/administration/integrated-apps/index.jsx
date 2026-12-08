import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippPropertyListCard } from '../../../../components/CippCards/CippPropertyListCard'
import { useCippIntegratedAppActions } from '../../../../components/CippComponents/CippIntegratedAppActions'
import { CippIntegratedAppDrawer } from '../../../../components/CippComponents/CippIntegratedAppDrawer'
import { ApiGetCall } from '../../../../api/ApiCall'
import { useSettings } from '../../../../hooks/use-settings'
import tabOptions from './tabOptions'

const yesNo = (value) =>
  value === undefined || value === null ? '' : value ? 'Yes' : 'No'

const Page = () => {
  const tenant = useSettings().currentTenant
  const actions = useCippIntegratedAppActions('deployed')
  const settings = ApiGetCall({
    url: '/api/ListIntegratedAppSettings',
    data: { tenantFilter: tenant },
    queryKey: `ListIntegratedAppSettings-${tenant}`,
    waiting: !!tenant,
  })
  const s = settings.data ?? {}

  return (
    <CippTablePage
      title="Deployed Apps"
      apiUrl="/api/ListIntegratedApps"
      apiData={{ type: 'deployed' }}
      queryKey={`ListIntegratedApps-deployed-${tenant}`}
      actions={actions}
      cardButton={<CippIntegratedAppDrawer action="Deploy" />}
      offCanvas={{
        extendedInfoFields: [
          'title',
          'shortDescription',
          'developerName',
          'appType',
          'hostProducts',
          'currentVersion',
          'deploymentStatus',
          'userAssignmentCategory',
          'assignedUsersAndGroups',
          'lastModified',
          'titleId',
          'manifestId',
        ],
        actions,
      }}
      simpleColumns={[
        'title',
        'hostProducts',
        'appType',
        'deploymentStatus',
        'userAssignmentCategory',
        'currentVersion',
        'developerName',
      ]}
      tableFilter={
        <CippPropertyListCard
          title="Organisation app settings"
          isFetching={settings.isFetching}
          layout="double"
          showDivider={false}
          propertyItems={[
            {
              label: 'Users can install Microsoft apps',
              value: yesNo(s.areFirstPartyAppsAllowed),
            },
            {
              label: 'Users can install third-party apps',
              value: yesNo(s.areThirdPartyAppsAllowed),
            },
            {
              label: 'Third-party apps limited to Microsoft certified',
              value: yesNo(s.areMicrosoftCertified3PAppsAllowed),
            },
            {
              label: 'Users can install custom apps',
              value: yesNo(s.areLOBAppsAllowed),
            },
            ...(s.partnerConnection
              ? [
                  {
                    label: 'Outlook add-ins uploaded in the admin center',
                    value:
                      'Microsoft hides these from partner (GDAP) connections. The Outlook add-ins listed here are the ones installed through Exchange; install new ones with Add app or an integrated app template.',
                  },
                ]
              : []),
          ]}
        />
      }
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page
