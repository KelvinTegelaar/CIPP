import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippIcons } from '../../../../utils/icon-registry'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippDeployCompliancePolicyDrawer } from '../../../../components/CippComponents/CippDeployCompliancePolicyDrawer.jsx'
import { PermissionButton } from '../../../../utils/permissions'
import { useSettings } from '../../../../hooks/use-settings'

const Page = () => {
  const pageTitle = 'DLP Compliance Policies'
  const apiUrl = '/api/ListDlpCompliancePolicy'
  const tenantFilter = useSettings().currentTenant
  const cardButtonPermissions = ['Security.DlpCompliancePolicy.ReadWrite']

  const actions = [
    {
      label: 'Create template based on policy',
      type: 'POST',
      icon: <CippIcons.Book />,
      url: '/api/AddDlpCompliancePolicyTemplate',
      dataFunction: (data) => {
        return { ...data }
      },
      confirmText: 'Are you sure you want to create a template based on this DLP policy?',
      hideBulk: true,
    },
    {
      label: 'Set Policy Mode',
      type: 'POST',
      icon: <CippIcons.Tune />,
      url: '/api/EditDlpCompliancePolicy',
      data: {
        Identity: 'Name',
      },
      fields: [
        {
          type: 'radio',
          name: 'Mode',
          label: 'Mode',
          options: [
            { label: 'Enable: enforce the policy', value: 'Enable' },
            {
              label:
                'Test with notifications: enforce nothing, show users policy tips',
              value: 'TestWithNotifications',
            },
            {
              label:
                'Test without notifications: enforce nothing, record matches only',
              value: 'TestWithoutNotifications',
            },
            { label: 'Disable: turn the policy off', value: 'Disable' },
          ],
          validators: { required: 'Please choose a mode' },
        },
      ],
      confirmText:
        'Choose the mode for this DLP policy. Only Enable enforces its rules.',
    },
    {
      label: 'Delete Policy',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/RemoveDlpCompliancePolicy',
      data: {
        Identity: 'Name',
      },
      confirmText: 'Are you sure you want to delete this DLP policy?',
      color: 'danger',
    },
  ]

  const offCanvas = {
    extendedInfoFields: [
      'Name',
      'Comment',
      'Mode',
      'Enabled',
      'ScopedLocations',
      'ExchangeLocation',
      'SharePointLocation',
      'OneDriveLocation',
      'TeamsLocation',
      'EndpointDlpLocation',
      'RuleCount',
      'CreatedBy',
      'WhenCreatedUTC',
      'WhenChangedUTC',
    ],
    actions: actions,
  }

  const simpleColumns = [
    'Name',
    'Mode',
    'Enabled',
    'ScopedLocations',
    'RuleCount',
    'CreatedBy',
    'WhenCreatedUTC',
    'WhenChangedUTC',
  ]

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl={apiUrl}
      queryKey={`ListDlpCompliancePolicy-${tenantFilter}`}
      actions={actions}
      offCanvas={offCanvas}
      simpleColumns={simpleColumns}
      cardButton={
        <CippDeployCompliancePolicyDrawer
          mode="DlpCompliancePolicy"
          requiredPermissions={cardButtonPermissions}
          PermissionButton={PermissionButton}
        />
      }
    />
  )
}

Page.getLayout = (page) => <DashboardLayout allTenantsSupport={false}>{page}</DashboardLayout>
export default Page
