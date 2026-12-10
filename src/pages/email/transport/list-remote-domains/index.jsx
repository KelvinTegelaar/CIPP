import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import tabOptions from './tabOptions.json'
import { CippIcons } from '../../../../utils/icon-registry'
import { PermissionButton } from '../../../../utils/permissions'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippRemoteDomainDrawer } from '../../../../components/CippComponents/CippRemoteDomainDrawer'
import { useCippReportDB } from '../../../../components/CippComponents/CippReportDBControls'

const Page = () => {
  const cardButtonPermissions = ['Exchange.RemoteDomain.ReadWrite']

  const reportDB = useCippReportDB({
    apiUrl: '/api/ListRemoteDomains',
    queryKey: 'Remote Domains',
    cacheName: 'ExoRemoteDomain',
    syncTitle: 'Sync Remote Domains',
    allowToggle: true,
    defaultCached: false,
    serverPagination: true,
    cacheColumns: [],
  })

  const actions = [
    {
      label: 'Edit Remote Domain',
      icon: <CippIcons.Edit />,
      multiPost: false,
      hideBulk: true,
      customComponent: (row, { drawerVisible, setDrawerVisible }) => (
        <CippRemoteDomainDrawer
          rowAction
          row={row}
          drawerVisible={drawerVisible}
          setDrawerVisible={setDrawerVisible}
        />
      ),
    },
    {
      label: 'Create template based on remote domain',
      type: 'POST',
      url: '/api/AddRemoteDomainTemplate',
      icon: <CippIcons.Book />,
      postEntireRow: true,
      // The bulk menu nests each row under a numeric key, which loses the row's properties.
      hideBulk: true,
      relatedQueryKeys: [
        'Remote Domain Templates*',
        'ListRemoteDomainTemplates*',
      ],
      confirmText:
        'Are you sure you want to create a template based on [Name]?',
      color: 'info',
    },
    {
      label: 'Delete Remote Domain',
      type: 'POST',
      url: '/api/RemoveRemoteDomain',
      icon: <CippIcons.Delete />,
      data: {
        Identity: 'Guid',
        DomainName: 'DomainName',
      },
      condition: (row) => row.DomainName !== '*',
      relatedQueryKeys: ['Remote Domains*'],
      confirmText: 'Are you sure you want to delete the remote domain [Name]?',
      color: 'danger',
    },
  ]

  const simpleColumns = [
    'Name',
    'DomainName',
    'AllowedOOFType',
    'AutoReplyEnabled',
    'AutoForwardEnabled',
    'DeliveryReportEnabled',
    'NDREnabled',
    'TNEFEnabled',
    ...reportDB.cacheColumns,
  ]

  const filters = [
    {
      filterName: 'Automatic forwarding allowed',
      value: [{ id: 'AutoForwardEnabled', value: 'Yes' }],
      type: 'column',
    },
    {
      filterName: 'Automatic replies allowed',
      value: [{ id: 'AutoReplyEnabled', value: 'Yes' }],
      type: 'column',
    },
  ]

  const offCanvas = {
    extendedInfoFields: [
      ...simpleColumns,
      'MeetingForwardNotificationEnabled',
      'CharacterSet',
      'NonMimeCharacterSet',
      'WhenChanged',
    ],
    actions: actions,
  }

  return (
    <>
      <CippTablePage
        title="Remote Domains"
        apiUrl={reportDB.resolvedApiUrl}
        apiData={reportDB.resolvedApiData}
        apiDataKey={reportDB.apiDataKey}
        queryKey={reportDB.resolvedQueryKey}
        actions={actions}
        offCanvas={offCanvas}
        simpleColumns={simpleColumns}
        filters={filters}
        cardButton={
          <CippRemoteDomainDrawer
            requiredPermissions={cardButtonPermissions}
            PermissionButton={PermissionButton}
          />
        }
        dataSourceControls={reportDB.controls}
      />
      {reportDB.syncDialog}
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true} allTenantsSupport={true}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)
export default Page
