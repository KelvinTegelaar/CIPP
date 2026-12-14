import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippIcons } from '../../../../utils/icon-registry'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { useSettings } from '../../../../hooks/use-settings'

const Page = () => {
  const pageTitle = 'Sensitivity Label Policies'
  const apiUrl = '/api/ListSensitivityLabelPolicy'
  const tenantFilter = useSettings().currentTenant

  const actions = [
    {
      label: 'Retry distribution',
      type: 'POST',
      icon: <CippIcons.Sync />,
      url: '/api/ExecSensitivityLabelPolicyRetry',
      data: {
        Guid: 'Guid',
      },
      confirmText:
        'Ask Microsoft to distribute the label policy [Name] to users again? Only do this when distribution failed.',
      condition: (row) =>
        Boolean(row.DistributionSyncStatus) &&
        !['Success', 'Pending', 'Unknown'].includes(row.DistributionSyncStatus),
      hideBulk: true,
    },
    {
      label: 'Delete Policy',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/RemoveSensitivityLabelPolicy',
      data: {
        Guid: 'Guid',
      },
      confirmText:
        'Delete the label policy [Name]? Users lose these labels in their apps within 24 hours; labels already on content stay.',
      relatedQueryKeys: ['ListSensitivityLabel*'],
      color: 'danger',
    },
  ]

  const offCanvas = {
    extendedInfoFields: [
      'Name',
      'Comment',
      'Status',
      'Priority',
      'Labels',
      'LabelCount',
      'Scope',
      'ExchangeLocation',
      'ExchangeLocationException',
      'ModernGroupLocation',
      'UsersMustLabelDocumentsAndEmails',
      'EmailsExemptFromMandatoryLabelling',
      'DefaultLabelForDocuments',
      'DefaultLabelForEmails',
      'UsersGiveReasonToRemoveOrLowerLabel',
      'UsersMustLabelMeetings',
      'DefaultLabelForMeetings',
      'PowerBILabelRequired',
      'PowerBIDefaultLabel',
      'EmailsTakeLabelOfAttachments',
      'SendLabelActivityToAuditing',
      'ShowTrackAndRevokeButton',
      'HideHighlightedSensitiveContent',
      'HideLabelNameOnSensitivityBar',
      'OtherSettings',
      'WhenChangedUTC',
      'Guid',
    ],
    actions: actions,
  }

  const simpleColumns = [
    'Name',
    'Labels',
    'Scope',
    'UsersMustLabelDocumentsAndEmails',
    'DefaultLabelForDocuments',
    'Status',
  ]

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl={apiUrl}
      queryKey={`ListSensitivityLabelPolicy-${tenantFilter}`}
      actions={actions}
      offCanvas={offCanvas}
      simpleColumns={simpleColumns}
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={false}>{page}</DashboardLayout>
)
export default Page
