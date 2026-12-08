import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { useCippIntegratedAppActions } from '../../../../components/CippComponents/CippIntegratedAppActions'
import { CippIntegratedAppDrawer } from '../../../../components/CippComponents/CippIntegratedAppDrawer'
import { useSettings } from '../../../../hooks/use-settings'
import tabOptions from './tabOptions'

const Page = () => {
  const tenant = useSettings().currentTenant
  const actions = useCippIntegratedAppActions('blocked')

  return (
    <CippTablePage
      title="Blocked Apps"
      apiUrl="/api/ListIntegratedApps"
      apiData={{ type: 'blocked' }}
      queryKey={`ListIntegratedApps-blocked-${tenant}`}
      actions={actions}
      cardButton={<CippIntegratedAppDrawer action="Block" />}
      offCanvas={{
        extendedInfoFields: [
          'title',
          'shortDescription',
          'developerName',
          'appType',
          'hostProducts',
          'currentVersion',
          'titleId',
        ],
        actions,
      }}
      simpleColumns={[
        'title',
        'hostProducts',
        'appType',
        'appBlockStatus',
        'developerName',
      ]}
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page
