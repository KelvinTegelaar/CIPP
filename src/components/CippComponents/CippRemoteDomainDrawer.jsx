import { useEffect, useState } from 'react'
import { Alert, Button, Divider, Stack, Typography } from '@mui/material'
import { Grid } from '@mui/system'
import { useForm } from 'react-hook-form'
import { CippIcons } from '../../utils/icon-registry'
import { CippOffCanvas } from './CippOffCanvas'
import CippFormComponent from './CippFormComponent'
import { CippFormTenantSelector } from './CippFormTenantSelector'
import { CippApiResults } from './CippApiResults'
import { ApiPostCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { isMultiTenant } from '../../utils/tenant-selection'

const OOF_TYPES = [
  { value: 'External', label: 'External automatic replies only' },
  {
    value: 'ExternalLegacy',
    label:
      'External automatic replies, including ones from older Outlook versions',
  },
  {
    value: 'InternalLegacy',
    label: 'Internal automatic replies (treat the domain as internal)',
  },
  { value: 'None', label: 'No automatic replies' },
]
const TNEF_MODES = [
  { value: 'user', label: 'Follow the sender’s Outlook settings' },
  { value: 'always', label: 'Always' },
  { value: 'never', label: 'Never' },
]
const SWITCHES = [
  'AutoReplyEnabled',
  'AutoForwardEnabled',
  'DeliveryReportEnabled',
  'NDREnabled',
  'MeetingForwardNotificationEnabled',
]
// What Exchange Online gives a new remote domain.
const NEW_DOMAIN = {
  AllowedOOFType: 'External',
  AutoReplyEnabled: true,
  AutoForwardEnabled: true,
  DeliveryReportEnabled: true,
  NDREnabled: true,
  MeetingForwardNotificationEnabled: false,
  TNEFEnabled: null,
}

export const toFormValues = (row) => {
  const source = { ...NEW_DOMAIN, ...row }
  return {
    selectedTenants: [],
    Name: source.Name ?? '',
    DomainName: source.DomainName ?? '',
    AllowedOOFType: source.AllowedOOFType,
    ...Object.fromEntries(
      SWITCHES.map((name) => [name, Boolean(source[name])])
    ),
    TNEFEnabled:
      source.TNEFEnabled === true
        ? 'always'
        : source.TNEFEnabled === false
          ? 'never'
          : 'user',
    CharacterSet: source.CharacterSet ?? '',
    NonMimeCharacterSet: source.NonMimeCharacterSet ?? '',
  }
}

// Only settings the technician changed, or the template carries, are sent: the rest of the form may
// show a stale cached row or defaults the template never set. A new one sends the whole form, except
// blank character sets so Exchange keeps its default.
export const toRemoteDomainParams = (
  values,
  row,
  { mode = 'domain', dirtyFields = {} } = {}
) => {
  const settings = {
    AllowedOOFType: values.AllowedOOFType,
    ...Object.fromEntries(
      SWITCHES.map((name) => [name, Boolean(values[name])])
    ),
    TNEFEnabled:
      values.TNEFEnabled === 'always'
        ? true
        : values.TNEFEnabled === 'never'
          ? false
          : null,
    CharacterSet: (values.CharacterSet ?? '').trim(),
    NonMimeCharacterSet: (values.NonMimeCharacterSet ?? '').trim(),
  }
  const params = {
    Name: values.Name.trim(),
    DomainName: values.DomainName.trim(),
  }
  Object.entries(settings).forEach(([name, value]) => {
    const send = row
      ? dirtyFields[name] || (mode !== 'domain' && name in row)
      : value !== ''
    if (send) params[name] = value
  })
  return params
}

// mode: 'domain' saves to the selected tenant, 'template' saves a template, 'deploy' writes a
// template's settings to the tenants picked in the drawer.
export const CippRemoteDomainDrawer = ({
  mode = 'domain',
  buttonText = 'New Remote Domain',
  row = null,
  requiredPermissions = [],
  PermissionButton = Button,
  drawerVisible: controlledDrawerVisible,
  setDrawerVisible: controlledSetDrawerVisible,
  rowAction = false,
}) => {
  const currentTenant = useSettings().currentTenant
  const isTemplate = mode === 'template'
  const isDeploy = mode === 'deploy'
  const isEditMode = Boolean(isTemplate ? row?.GUID : row?.Guid)
  // The Default remote domain covers every domain without its own entry; Exchange fixes its name.
  const isDefault = !isTemplate && !isDeploy && row?.DomainName === '*'
  const [internalVisible, setInternalVisible] = useState(false)
  const drawerVisible = controlledDrawerVisible ?? internalVisible
  const setDrawerVisible = controlledSetDrawerVisible ?? setInternalVisible

  // Compared by content, so a re-rendered row does not wipe what was typed.
  const initialValues = JSON.stringify(toFormValues(row))
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: toFormValues(row),
  })

  const submit = ApiPostCall({
    relatedQueryKeys: isTemplate
      ? ['Remote Domain Templates*', 'ListRemoteDomainTemplates*']
      : ['Remote Domains*'],
  })

  useEffect(() => {
    if (drawerVisible) formControl.reset(JSON.parse(initialValues))
  }, [drawerVisible, initialValues, formControl])

  const handleClose = () => {
    setDrawerVisible(false)
    submit.reset()
  }

  const { dirtyFields } = formControl.formState
  const handleSubmit = formControl.handleSubmit((values) => {
    const params = toRemoteDomainParams(values, row, { mode, dirtyFields })
    if (isTemplate) {
      submit.mutate({
        url: '/api/AddRemoteDomainTemplate',
        data: { ...(isEditMode && { TemplateGUID: row.GUID }), ...params },
      })
    } else {
      submit.mutate({
        url:
          isEditMode && !isDeploy
            ? '/api/EditRemoteDomain'
            : '/api/AddRemoteDomain',
        data: isDeploy
          ? { selectedTenants: values.selectedTenants, ...params }
          : { tenantFilter: row?.Tenant ?? currentTenant, ...params },
      })
    }
  })

  const field = ({ half, ...props }) => (
    <Grid size={{ xs: 12, md: half ? 6 : 12 }} key={props.name}>
      <CippFormComponent formControl={formControl} {...props} />
    </Grid>
  )
  const switchField = (name, label, helperText) =>
    field({ type: 'switch', name, label, helperText })
  const heading = (text) => (
    <Grid size={12} key={text}>
      <Divider sx={{ my: 1 }} />
      <Typography variant="h6">{text}</Typography>
    </Grid>
  )

  const subject = isTemplate ? 'Template' : 'Remote Domain'
  const title = isDeploy
    ? `Deploy Remote Domain: ${row?.Name ?? ''}`
    : isEditMode
      ? `Edit ${subject}: ${row?.Name ?? ''}`
      : isTemplate
        ? 'New Remote Domain Template'
        : 'New Remote Domain'
  const submitLabel = isDeploy
    ? 'Deploy'
    : isEditMode
      ? `Update ${subject}`
      : `Create ${subject}`

  return (
    <>
      {!rowAction && (
        <PermissionButton
          {...(PermissionButton !== Button ? { requiredPermissions } : {})}
          onClick={() => setDrawerVisible(true)}
          // A remote domain is created in one tenant; templates are not tied to the selection.
          disabled={!isTemplate && isMultiTenant(currentTenant)}
          startIcon={<CippIcons.Add />}
        >
          {buttonText}
        </PermissionButton>
      )}
      <CippOffCanvas
        title={title}
        visible={drawerVisible}
        onClose={handleClose}
        size="lg"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={submit} />
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={submit.isPending}
              >
                {submit.isPending ? 'Saving...' : submitLabel}
              </Button>
              <Button variant="outlined" onClick={handleClose}>
                Close
              </Button>
            </Stack>
          </Stack>
        }
      >
        <Grid container spacing={2}>
          {isDeploy && (
            <>
              <Grid size={12}>
                <CippFormTenantSelector
                  label="Select Tenants"
                  formControl={formControl}
                  name="selectedTenants"
                  type="multiple"
                  allTenants={false}
                  validators={{
                    required: 'At least one tenant must be selected',
                  }}
                />
              </Grid>
              <Grid size={12}>
                <Alert severity="info">
                  A tenant that already has a remote domain for this domain name
                  gets these settings written to it. Otherwise the remote domain
                  is created.
                </Alert>
              </Grid>
            </>
          )}
          {field({
            type: 'textField',
            name: 'Name',
            label: 'Name',
            half: true,
            disabled: isDefault,
            validators: { required: 'A name is required' },
          })}
          {field({
            type: 'textField',
            name: 'DomainName',
            label: 'Domain name',
            half: true,
            // Exchange cannot change the domain of an existing remote domain.
            disabled: !isTemplate && !isDeploy && isEditMode,
            helperText: isTemplate
              ? 'For example contoso.com or *.contoso.com. Use * to manage the Default remote domain.'
              : 'For example contoso.com, or *.contoso.com to include subdomains.',
            validators: { required: 'A domain name is required' },
          })}

          {heading('Automatic replies and forwarding')}
          {field({
            type: 'radio',
            name: 'AllowedOOFType',
            label: 'Out of office replies sent to this domain',
            options: OOF_TYPES,
          })}
          {switchField(
            'AutoReplyEnabled',
            'Allow automatic replies',
            'Replies sent by inbox rules, not out of office messages.'
          )}
          {switchField(
            'AutoForwardEnabled',
            'Allow automatic forwarding',
            'Lets users and inbox rules forward mail to this domain automatically.'
          )}

          {heading('Message reporting')}
          {switchField('DeliveryReportEnabled', 'Allow delivery reports')}
          {switchField('NDREnabled', 'Allow non-delivery reports')}
          {switchField(
            'MeetingForwardNotificationEnabled',
            'Allow meeting forward notifications'
          )}

          {heading('Message format')}
          {field({
            type: 'radio',
            name: 'TNEFEnabled',
            label: 'Use rich text format (TNEF, winmail.dat)',
            options: TNEF_MODES,
          })}
          {field({
            type: 'textField',
            name: 'CharacterSet',
            label: 'MIME character set',
            half: true,
            placeholder: 'For example iso-8859-1',
          })}
          {field({
            type: 'textField',
            name: 'NonMimeCharacterSet',
            label: 'Non-MIME character set',
            half: true,
            placeholder: 'For example iso-8859-1',
          })}
        </Grid>
      </CippOffCanvas>
    </>
  )
}
