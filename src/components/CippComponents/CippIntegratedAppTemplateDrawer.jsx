import { useEffect, useState } from 'react'
import { Alert, Button, Stack } from '@mui/material'
import { useForm, useFormState } from 'react-hook-form'
import { CippIcons } from '../../utils/icon-registry'
import { CippOffCanvas } from './CippOffCanvas'
import { CippApiResults } from './CippApiResults'
import CippFormComponent from './CippFormComponent'
import { CippFormCondition } from './CippFormCondition'
import { ApiGetCall, ApiPostCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { isMultiTenant } from '../../utils/tenant-selection'

const defaults = { appKind: 'Store', assignmentType: 'Everyone' }

const toPayload = (values) => ({
  GUID: values.GUID,
  displayName: values.displayName,
  description: values.description,
  appKind: values.appKind,
  ...(values.appKind === 'Store' && {
    store: {
      titleId: values.storeApp?.value,
      title: values.storeApp?.label,
      assetId: values.storeApp?.addedFields?.assetId,
      activeDirectoryAppId: values.storeApp?.addedFields?.activeDirectoryAppId,
      appType: values.storeApp?.addedFields?.appType,
    },
  }),
  // Only sent when a new file was chosen; editing without one keeps the stored package.
  ...(values.appKind === 'Custom' &&
    values.package && { package: values.package, fileName: values.fileName }),
  assignment: {
    type: values.assignmentType,
    groups:
      values.assignmentType === 'Groups'
        ? (values.assignmentGroups || [])
            .map((g) => g?.value ?? g)
            .filter(Boolean)
        : [],
  },
})

const toForm = (template) => ({
  GUID: template.GUID,
  displayName: template.displayName,
  description: template.description,
  appKind: template.appKind,
  storeApp: template.store?.titleId
    ? {
        label: template.store.title,
        value: template.store.titleId,
        addedFields: {
          assetId: template.store.assetId,
          activeDirectoryAppId: template.store.activeDirectoryAppId,
          appType: template.store.appType,
        },
      }
    : null,
  assignmentType: template.assignment?.type ?? 'Everyone',
  assignmentGroups: (template.assignment?.groups || []).map((g) => ({
    label: g,
    value: g,
  })),
})

// Without row: an "Add Template" button that opens the drawer. With row: the Edit Template row action.
export const CippIntegratedAppTemplateDrawer = ({ row, visible, onClose }) => {
  const isEdit = !!row?.GUID
  const [ownOpen, setOwnOpen] = useState(false)
  const open = isEdit ? visible : ownOpen
  const tenant = useSettings().currentTenant
  // The catalog is read live from a tenant, so searching needs one tenant selected.
  const canBrowse = !!tenant && !isMultiTenant(tenant)
  const formControl = useForm({ mode: 'onChange', defaultValues: defaults })
  const { isValid } = useFormState({ control: formControl.control })
  const save = ApiPostCall({
    relatedQueryKeys: ['ListIntegratedAppTemplates*'],
  })

  const template = ApiGetCall({
    url: `/api/ListIntegratedAppTemplates?ID=${row?.GUID}`,
    queryKey: `ListIntegratedAppTemplates-${row?.GUID}`,
    waiting: isEdit && open,
  })
  const existing = Array.isArray(template.data) ? template.data[0] : undefined

  useEffect(() => {
    if (open && existing) formControl.reset(toForm(existing))
  }, [open, existing, formControl])

  const close = () => {
    if (isEdit) onClose?.()
    else setOwnOpen(false)
    formControl.reset(defaults)
    save.reset()
  }

  const readPackage = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      formControl.setValue('package', reader.result)
      formControl.setValue('fileName', file.name)
    }
    reader.readAsDataURL(file)
  }

  return (
    <>
      {!isEdit && (
        <Button
          startIcon={<CippIcons.AddBox />}
          onClick={() => setOwnOpen(true)}
        >
          Add Template
        </Button>
      )}
      <CippOffCanvas
        title={
          isEdit
            ? 'Edit Integrated App Template'
            : 'Add Integrated App Template'
        }
        visible={open}
        onClose={close}
        size="md"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={save} />
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                onClick={formControl.handleSubmit((values) =>
                  save.mutate({
                    url: '/api/AddIntegratedAppTemplate',
                    data: toPayload(values),
                  })
                )}
                disabled={save.isPending || !isValid || template.isFetching}
              >
                {save.isPending ? 'Saving...' : 'Save template'}
              </Button>
              <Button variant="outlined" onClick={close}>
                Close
              </Button>
            </Stack>
          </Stack>
        }
      >
        <Stack spacing={2}>
          <CippFormComponent
            type="textField"
            name="displayName"
            label="Template name"
            formControl={formControl}
            validators={{ required: 'Give the template a name' }}
          />
          <CippFormComponent
            type="textField"
            name="description"
            label="Description"
            formControl={formControl}
          />
          <CippFormComponent
            type="radio"
            name="appKind"
            label="App"
            formControl={formControl}
            options={[
              {
                label: 'An app from the Microsoft 365 app catalog',
                value: 'Store',
              },
              {
                label:
                  'A custom app package (.zip) or Outlook add-in manifest (.xml)',
                value: 'Custom',
              },
            ]}
          />
          <CippFormCondition
            field="appKind"
            compareType="is"
            compareValue="Store"
            formControl={formControl}
          >
            {!canBrowse && (
              <Alert severity="info">
                Select a single tenant at the top of CIPP to search the
                Microsoft 365 app catalog. The template itself can be deployed
                to any tenant.
              </Alert>
            )}
            <CippFormComponent
              type="autoComplete"
              name="storeApp"
              label="Catalog app"
              placeholder="Type at least two letters of the app name"
              helperText={
                canBrowse ? `Searches the app catalog of ${tenant}` : undefined
              }
              disabled={!canBrowse}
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
                },
              }}
            />
          </CippFormCondition>
          <CippFormCondition
            field="appKind"
            compareType="is"
            compareValue="Custom"
            formControl={formControl}
          >
            <CippFormComponent
              type="file"
              name="packageFile"
              label="App package"
              accept=".zip,.xml"
              formControl={formControl}
              onChange={readPackage}
              validators={{
                validate: () =>
                  !!formControl.getValues('package') ||
                  !!existing?.custom?.packageId ||
                  'Upload the app package',
              }}
              helperText={`A Teams / Microsoft 365 app package (a .zip holding manifest.json and the two icons), or an Outlook add-in manifest (.xml). Add-in manifests are installed through Exchange Online and cannot use single sign-on; for groups they go to the members who have their own mailbox. Upload a file with a higher version later to update the app in every tenant it is deployed to.${
                existing?.custom?.fileName
                  ? ` Current package: ${existing.custom.fileName} (version ${existing.custom.version}).`
                  : ''
              }`}
            />
          </CippFormCondition>
          <CippFormComponent
            type="radio"
            name="assignmentType"
            label="Deploy the app to"
            formControl={formControl}
            options={[
              { label: 'Everyone', value: 'Everyone' },
              { label: 'Specific groups (matched by name)', value: 'Groups' },
              {
                label: 'No one: only make it available to install',
                value: 'None',
              },
            ]}
          />
          <CippFormCondition
            field="assignmentType"
            compareType="is"
            compareValue="Groups"
            formControl={formControl}
          >
            <CippFormComponent
              type="autoComplete"
              name="assignmentGroups"
              label="Group names"
              multiple={true}
              creatable={true}
              options={[]}
              formControl={formControl}
              validators={{ required: 'Add at least one group name' }}
              helperText="Groups are matched by name in each tenant; tenants without the group report an error."
            />
          </CippFormCondition>
        </Stack>
      </CippOffCanvas>
    </>
  )
}
