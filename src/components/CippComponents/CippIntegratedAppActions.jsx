import { CippIcons } from '../../utils/icon-registry'
import { useSettings } from '../../hooks/use-settings.js'
import { usePermissions } from '../../hooks/use-permissions.js'

// Row fields ExecIntegratedApp needs to identify a store or custom app.
const appData = {
  titleId: 'titleId',
  title: 'title',
  assetId: 'assetId',
  activeDirectoryAppId: 'activeDirectoryAppId',
  currentVersion: 'currentVersion',
  appType: 'appType',
}

const graphPicker = (tenant, name, label, endpoint, helperText) => ({
  type: 'autoComplete',
  name,
  label,
  multiple: true,
  creatable: false,
  helperText,
  api: {
    url: '/api/ListGraphRequest',
    dataKey: 'Results',
    queryKey: `ListIntegratedAppAssign-${endpoint}-${tenant}`,
    labelField: (item) =>
      endpoint === 'users'
        ? `${item.displayName} (${item.userPrincipalName})`
        : item.displayName,
    valueField: 'id',
    data: {
      Endpoint: endpoint,
      manualPagination: true,
      $select:
        endpoint === 'users'
          ? 'id,displayName,userPrincipalName'
          : 'id,displayName',
      $orderby: 'displayName',
      $top: 999,
      $count: true,
    },
  },
  condition: { field: 'assignTo', compareType: 'is', compareValue: 'Specific' },
})

// Shared with CippIntegratedAppDrawer.
export const integratedAppAssignmentFields = (tenant, label) => [
  {
    type: 'radio',
    name: 'assignTo',
    label,
    options: [
      { label: 'Everyone', value: 'Everyone' },
      { label: 'Specific users or groups', value: 'Specific' },
    ],
    defaultValue: 'Everyone',
    validators: { required: 'Choose who this applies to' },
  },
  graphPicker(tenant, 'users', 'Users', 'users'),
  graphPicker(tenant, 'groups', 'Groups', 'groups'),
]

// Outlook add-ins installed through Exchange (Set-App -UserList) take user mailboxes only: no groups or shared mailboxes.
export const outlookAddInAssignmentFields = (tenant, label) => [
  {
    type: 'radio',
    name: 'assignTo',
    label,
    options: [
      { label: 'Everyone', value: 'Everyone' },
      { label: 'Specific mailboxes', value: 'Specific' },
    ],
    defaultValue: 'Everyone',
    validators: { required: 'Choose who this applies to' },
  },
  {
    type: 'autoComplete',
    name: 'users',
    label: 'Mailboxes',
    multiple: true,
    creatable: false,
    helperText:
      'Outlook add-ins can only go to user mailboxes, not groups or shared mailboxes.',
    api: {
      url: '/api/ListMailboxes',
      // ponytail: UserMailbox only; the filter takes one type, so linked mailboxes (resource forests) are not listed.
      data: { RecipientTypeDetails: 'UserMailbox', Minimal: true },
      queryKey: `ListMailboxes-IntegratedAppAddIn-${tenant}`,
      labelField: (option) => `${option.displayName} (${option.UPN})`,
      valueField: 'UPN',
    },
    condition: {
      field: 'assignTo',
      compareType: 'is',
      compareValue: 'Specific',
    },
  },
]

const toTemplate = (row) => ({
  displayName: row.title,
  description: row.shortDescription,
  appKind: 'Store',
  store: {
    titleId: row.titleId,
    assetId: row.assetId,
    activeDirectoryAppId: row.activeDirectoryAppId,
    appType: row.appType,
    title: row.title,
  },
  assignment: { type: 'Everyone', groups: [] },
})

// tab: 'deployed' | 'blocked'
export const useCippIntegratedAppActions = (tab) => {
  const tenant = useSettings().currentTenant
  const { checkPermissions } = usePermissions()
  if (!checkPermissions(['Tenant.IntegratedApps.ReadWrite'])) return []

  const relatedQueryKeys = [`ListIntegratedApps-*`]

  const deploy = {
    label: 'Change who has the app',
    type: 'POST',
    url: '/api/ExecIntegratedApp',
    icon: <CippIcons.RocketLaunch />,
    color: 'info',
    data: { ...appData, Action: '!Deploy' },
    // Outlook add-ins installed through Exchange (exo:) take mailboxes only, so they get their own fields.
    fields: (row) =>
      [row].flat().every((r) => String(r?.titleId).startsWith('exo:'))
        ? outlookAddInAssignmentFields(tenant, 'Install the add-in for')
        : integratedAppAssignmentFields(tenant, 'Install the app for'),
    confirmText:
      'Change who has "[title]"? It is installed for the people you choose in Teams, Outlook and the Microsoft 365 app.',
    // Outlook add-ins uploaded in the admin center (wxpo:) can only be removed through partner access.
    condition: (row) =>
      !String(row.titleId).startsWith('wxpo:') && !row.preAcquiredByLicense,
    relatedQueryKeys,
  }
  const unblock = {
    label: 'Unblock',
    type: 'POST',
    url: '/api/ExecIntegratedApp',
    icon: <CippIcons.LockOpen />,
    data: { ...appData, Action: '!Unblock' },
    confirmText:
      'Unblock "[title]"? Users who could install it before it was blocked can install it again.',
    relatedQueryKeys,
  }
  const remove = {
    label: 'Remove',
    type: 'POST',
    url: '/api/ExecIntegratedApp',
    icon: <CippIcons.Delete />,
    color: 'danger',
    data: { ...appData, Action: '!Undeploy' },
    confirmText:
      'Remove "[title]" from everyone it was deployed to? Its data and the consents granted to it are removed and cannot be recovered.',
    // Apps that come with the licence (Planner, Bookings) can't be changed, in the admin center either.
    condition: (row) => !row.preAcquiredByLicense,
    relatedQueryKeys,
  }
  const saveTemplate = {
    label: 'Save as template',
    type: 'POST',
    url: '/api/AddIntegratedAppTemplate',
    icon: <CippIcons.Save />,
    customDataformatter: (row) =>
      Array.isArray(row) ? row.map(toTemplate) : toTemplate(row),
    confirmText:
      'Save "[title]" as an integrated app template? The template deploys it to everyone; you can change that on the template.',
    condition: (row) =>
      row.appType !== 'LOB' &&
      row.appType !== 'OutlookAddIn' &&
      !row.preAcquiredByLicense,
    relatedQueryKeys: ['ListIntegratedAppTemplates*'],
  }

  if (tab === 'deployed') return [deploy, saveTemplate, remove]
  return [unblock]
}
