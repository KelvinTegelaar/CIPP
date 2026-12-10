import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import tabOptions from '../list-remote-domains/tabOptions.json'
import { CippIcons } from '../../../../utils/icon-registry'
import { PermissionButton } from '../../../../utils/permissions'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippRemoteDomainDrawer } from '../../../../components/CippComponents/CippRemoteDomainDrawer'

const Page = () => {
  const cardButtonPermissions = ['Exchange.RemoteDomain.ReadWrite']

  const drawerAction = (label, mode, icon) => ({
    label,
    icon,
    multiPost: false,
    hideBulk: true,
    customComponent: (row, { drawerVisible, setDrawerVisible }) => (
      <CippRemoteDomainDrawer
        rowAction
        mode={mode}
        row={row}
        drawerVisible={drawerVisible}
        setDrawerVisible={setDrawerVisible}
      />
    ),
  })

  const actions = [
    drawerAction('Deploy Template', 'deploy', <CippIcons.RocketLaunch />),
    drawerAction('Edit Template', 'template', <CippIcons.Edit />),
    {
      label: 'Delete Template',
      type: 'POST',
      url: '/api/RemoveRemoteDomainTemplate',
      data: {
        ID: 'GUID',
      },
      relatedQueryKeys: [
        'Remote Domain Templates*',
        'ListRemoteDomainTemplates*',
      ],
      confirmText: 'Do you want to delete the template [Name]?',
      icon: <CippIcons.Delete />,
      color: 'danger',
    },
  ]

  const simpleColumns = [
    'Name',
    'DomainName',
    'AllowedOOFType',
    'AutoReplyEnabled',
    'AutoForwardEnabled',
    'TNEFEnabled',
  ]

  return (
    <CippTablePage
      title="Remote Domain Templates"
      apiUrl="/api/ListRemoteDomainTemplates"
      actions={actions}
      offCanvas={{
        extendedInfoFields: [
          ...simpleColumns,
          'DeliveryReportEnabled',
          'NDREnabled',
          'MeetingForwardNotificationEnabled',
          'CharacterSet',
          'NonMimeCharacterSet',
          'GUID',
        ],
        actions: actions,
      }}
      simpleColumns={simpleColumns}
      cardButton={
        <CippRemoteDomainDrawer
          mode="template"
          buttonText="New Template"
          requiredPermissions={cardButtonPermissions}
          PermissionButton={PermissionButton}
        />
      }
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)
export default Page
