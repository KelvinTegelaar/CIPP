import { useState } from 'react'
import { Alert, Button, Stack } from '@mui/material'
import { useForm, useFormState, useWatch } from 'react-hook-form'
import { CippIcons } from '../../utils/icon-registry'
import { CippOffCanvas } from './CippOffCanvas'
import { CippApiResults } from './CippApiResults'
import CippFormComponent from './CippFormComponent'
import { CippFormCondition } from './CippFormCondition'
import {
  integratedAppAssignmentFields,
  outlookAddInAssignmentFields,
} from './CippIntegratedAppActions'
import { ApiPostCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { usePermissions } from '../../hooks/use-permissions'

const copy = {
  Deploy: {
    button: 'Add app',
    intro:
      'Install an app in this tenant from the Microsoft 365 app catalog, from an integrated app template, or from a custom app package you upload. To keep an app deployed with a baseline, or deploy it to many tenants, save it as an integrated app template.',
    submit: 'Save',
    icon: <CippIcons.AddCircleOutlined />,
  },
  Block: {
    button: 'Block app',
    intro:
      'Search the Microsoft 365 app catalog of this tenant and block an app, so no one in the organisation can install or use it. Any deployment of it stops working.',
    submit: 'Block app',
    icon: <CippIcons.Block />,
  },
}

const defaults = { source: 'Catalog', assignTo: 'Everyone', mode: 'Deploy' }

// action: 'Deploy' (Deployed Apps) | 'Block' (Blocked Apps)
export const CippIntegratedAppDrawer = ({ action = 'Deploy' }) => {
  const tenant = useSettings().currentTenant
  const { checkPermissions } = usePermissions()
  const [open, setOpen] = useState(false)
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: defaults,
  })
  const { isValid } = useFormState({ control: formControl.control })
  const [source, mode, fileName] = useWatch({
    control: formControl.control,
    name: ['source', 'mode', 'fileName'],
  })
  // An uploaded .xml is an Outlook add-in, installed through Exchange for mailboxes only.
  const isAddIn = source === 'Upload' && /\.xml$/i.test(fileName ?? '')
  const isDeploy = action === 'Deploy'
  const post = ApiPostCall({ relatedQueryKeys: ['ListIntegratedApps-*'] })
  const text = copy[action]

  if (!checkPermissions(['Tenant.IntegratedApps.ReadWrite'])) return null

  const close = () => {
    setOpen(false)
    formControl.reset(defaults)
    post.reset()
  }

  const readPackage = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      formControl.setValue('package', reader.result)
      formControl.setValue('fileName', file.name)
      formControl.setValue('users', [])
      formControl.setValue('groups', [])
    }
    reader.readAsDataURL(file)
  }

  const submit = (values) => {
    const { app, assignTo, users, groups } = values
    if (isDeploy && source === 'Template') {
      return post.mutate({
        url: '/api/ExecDeployIntegratedAppTemplate',
        data: { templateId: values.template.value, selectedTenants: [tenant] },
      })
    }
    if (isDeploy && source === 'Upload') {
      return post.mutate({
        url: '/api/ExecDeployIntegratedAppTemplate',
        data: {
          selectedTenants: [tenant],
          package: values.package,
          fileName: values.fileName,
          assignTo,
          users,
          groups: isAddIn ? [] : groups,
        },
      })
    }
    post.mutate({
      url: '/api/ExecIntegratedApp',
      data: {
        tenantFilter: tenant,
        Action: isDeploy ? mode : action,
        titleId: app.value,
        title: app.label,
        ...app.addedFields,
        ...(isDeploy && { assignTo, users, groups }),
      },
    })
  }

  return (
    <>
      <Button startIcon={text.icon} onClick={() => setOpen(true)}>
        {text.button}
      </Button>
      <CippOffCanvas
        title={text.button}
        visible={open}
        onClose={close}
        size="md"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={post} />
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                onClick={formControl.handleSubmit(submit)}
                disabled={post.isPending || !isValid}
              >
                {post.isPending ? 'Working...' : text.submit}
              </Button>
              <Button variant="outlined" onClick={close}>
                Close
              </Button>
            </Stack>
          </Stack>
        }
      >
        <Stack spacing={2}>
          <Alert severity="info">{text.intro}</Alert>
          {isDeploy && (
            <CippFormComponent
              type="radio"
              name="source"
              label="App"
              formControl={formControl}
              options={[
                {
                  label: 'An app from the Microsoft 365 app catalog',
                  value: 'Catalog',
                },
                { label: 'An integrated app template', value: 'Template' },
                {
                  label:
                    'A custom app package (.zip) or Outlook add-in manifest (.xml)',
                  value: 'Upload',
                },
              ]}
            />
          )}
          {source === 'Template' && (
            <CippFormComponent
              type="autoComplete"
              name="template"
              label="Template"
              multiple={false}
              creatable={false}
              formControl={formControl}
              validators={{ required: 'Choose a template' }}
              helperText="The app goes to the people the template names."
              api={{
                url: '/api/ListIntegratedAppTemplates',
                queryKey: 'ListIntegratedAppTemplates-picker',
                labelField: 'displayName',
                valueField: 'GUID',
              }}
            />
          )}
          {source === 'Upload' && (
            <CippFormComponent
              type="file"
              name="packageFile"
              label="App package"
              accept=".zip,.xml"
              formControl={formControl}
              onChange={readPackage}
              validators={{ required: 'Upload the app package' }}
              helperText="A Teams / Microsoft 365 app package (a .zip holding manifest.json and the two icons), or an Outlook add-in manifest (.xml). Outlook add-ins are installed through Exchange Online and cannot use single sign-on; for groups they go to the members who have their own mailbox."
            />
          )}
          {source === 'Catalog' && (
            <CippFormComponent
              type="autoComplete"
              name="app"
              label="App"
              placeholder="Type at least two letters of the app name"
              multiple={false}
              creatable={false}
              formControl={formControl}
              validators={{ required: 'Choose an app from the catalog' }}
              api={{
                url: '/api/ListIntegratedApps',
                data: { type: 'available' },
                dataKey: 'Results',
                queryKey: `ListIntegratedApps-catalog-${tenant}`,
                manualSearch: true,
                searchParam: 'query',
                labelField: 'title',
                valueField: 'titleId',
                addedField: {
                  assetId: 'assetId',
                  activeDirectoryAppId: 'activeDirectoryAppId',
                  appType: 'appType',
                  currentVersion: 'currentVersion',
                  preAcquiredByLicense: 'preAcquiredByLicense',
                },
              }}
            />
          )}
          {isDeploy && source === 'Catalog' && (
            <CippFormComponent
              type="radio"
              name="mode"
              label="What to do"
              formControl={formControl}
              options={[
                { label: 'Install it for people', value: 'Deploy' },
                {
                  label: 'Let people install it themselves',
                  value: 'Allow',
                },
              ]}
            />
          )}
          {isDeploy &&
            source !== 'Template' &&
            (isAddIn
              ? outlookAddInAssignmentFields
              : integratedAppAssignmentFields)(
              tenant,
              source === 'Catalog' && mode === 'Allow'
                ? 'Who can install it (admins always can)'
                : 'Install the app for'
            ).map(({ condition, ...field }) =>
              condition ? (
                <CippFormCondition
                  key={field.name}
                  field={condition.field}
                  compareType={condition.compareType}
                  compareValue={condition.compareValue}
                  formControl={formControl}
                >
                  <CippFormComponent {...field} formControl={formControl} />
                </CippFormCondition>
              ) : (
                <CippFormComponent
                  key={field.name}
                  {...field}
                  formControl={formControl}
                />
              )
            )}
        </Stack>
      </CippOffCanvas>
    </>
  )
}
