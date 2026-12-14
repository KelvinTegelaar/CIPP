import { CippIcons } from '../../../../../utils/icon-registry'
import { Layout as DashboardLayout } from '../../../../../layouts/index'
import { TabbedLayout } from '../../../../../layouts/TabbedLayout'
import tabOptions from '../tabOptions'
import { CippTablePage } from '../../../../../components/CippComponents/CippTablePage.jsx'
import { CippIntegratedAppTemplateDrawer } from '../../../../../components/CippComponents/CippIntegratedAppTemplateDrawer'
import { usePermissions } from '../../../../../hooks/use-permissions.js'

const Page = () => {
  const { checkPermissions } = usePermissions()
  const canWrite = checkPermissions(['Tenant.IntegratedApps.ReadWrite'])

  const actions = canWrite
    ? [
        {
          label: 'Edit Template',
          pinned: true,
          icon: <CippIcons.Edit />,
          customComponent: (row, { drawerVisible, setDrawerVisible }) => (
            <CippIntegratedAppTemplateDrawer
              row={row}
              visible={drawerVisible}
              onClose={() => setDrawerVisible(false)}
            />
          ),
        },
        {
          label: 'Deploy Template',
          type: 'POST',
          url: '/api/ExecDeployIntegratedAppTemplate',
          icon: <CippIcons.RocketLaunch />,
          color: 'info',
          fields: [
            {
              type: 'autoComplete',
              name: 'selectedTenants',
              label: 'Select Tenants',
              multiple: true,
              creatable: false,
              api: {
                url: '/api/ListTenants?AllTenantSelector=true',
                queryKey: 'ListTenants-IntegratedAppTemplateDeploy',
                labelField: (tenant) =>
                  `${tenant.displayName} (${tenant.defaultDomainName})`,
                valueField: 'defaultDomainName',
              },
              validators: { required: 'Please select at least one tenant' },
            },
          ],
          customDataformatter: (row, action, formData) => ({
            templateId: row.GUID,
            selectedTenants: (formData?.selectedTenants || []).map((t) => ({
              value: t.value,
              label: t.label,
            })),
          }),
          confirmText: 'Deploy "[displayName]" to the selected tenants?',
        },
        {
          label: 'Delete Template',
          type: 'POST',
          url: '/api/RemoveIntegratedAppTemplate',
          data: { ID: 'GUID' },
          confirmText:
            'Delete the template "[displayName]"? Apps already deployed from it stay deployed.',
          icon: <CippIcons.Delete />,
          color: 'danger',
        },
      ]
    : []

  return (
    <CippTablePage
      title="Integrated App Templates"
      tenantInTitle={false}
      apiUrl="/api/ListIntegratedAppTemplates"
      queryKey="ListIntegratedAppTemplates"
      actions={actions}
      offCanvas={{
        extendedInfoFields: [
          'displayName',
          'description',
          'appKind',
          'appTitle',
          'version',
          'assignmentType',
          'assignmentGroups',
          'GUID',
        ],
        actions,
      }}
      simpleColumns={[
        'displayName',
        'appKind',
        'appTitle',
        'version',
        'assignmentType',
        'assignmentGroups',
      ]}
      cardButton={canWrite && <CippIntegratedAppTemplateDrawer />}
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page
