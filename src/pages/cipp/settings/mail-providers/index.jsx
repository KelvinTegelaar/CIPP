import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import {
  Alert,
  Box,
  Button,
  Container,
  Stack,
  SvgIcon,
  Typography,
} from '@mui/material'
import { useForm } from 'react-hook-form'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippHead } from '../../../../components/CippComponents/CippHead'
import { CippDataTable } from '../../../../components/CippTable/CippDataTable'
import { CippApiResults } from '../../../../components/CippComponents/CippApiResults'
import { CippOffCanvas } from '../../../../components/CippComponents/CippOffCanvas'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { ApiPostCall } from '../../../../api/ApiCall'
import { CippIcons } from '../../../../utils/icon-registry'

const providerFields = [
  {
    type: 'textField',
    name: 'Name',
    label: 'Provider name',
    disableVariables: true,
    helperText:
      'Shown as the detected mail provider in the Domain Analyser. Using the name of a built-in provider replaces how that provider is detected.',
    validators: { required: 'Enter a provider name' },
  },
  {
    type: 'textField',
    name: 'MxMatch',
    label: 'MX pattern',
    disableVariables: true,
    helperText:
      'A regular expression matched against each MX host name of a domain, for example mx\\.example\\.com. Custom providers are checked before built-in ones, and the first match wins.',
    validators: { required: 'Enter an MX pattern' },
  },
  {
    type: 'textField',
    name: 'SpfInclude',
    label: 'Expected SPF include',
    disableVariables: true,
    helperText:
      'The domain customers add to their SPF record, for example spf.example.com. Put {0} where the SPF replace values should go.',
  },
  {
    type: 'textField',
    name: 'SpfMatch',
    label: 'SPF match pattern (optional)',
    disableVariables: true,
    helperText:
      'A regular expression for providers whose SPF include is different for every customer. An include matching it counts as correct.',
  },
  {
    type: 'textField',
    name: 'SpfReplace',
    label: 'SPF replace values (optional)',
    disableVariables: true,
    helperText:
      'Comma separated names of groups in the MX pattern, such as Region for (?<Region>[a-z]{2}), that fill {0} in the SPF include. DomainNameDashNotation fills in the domain with dashes instead of dots.',
  },
  {
    type: 'textField',
    name: 'Selectors',
    label: 'DKIM selectors',
    disableVariables: true,
    helperText:
      'Comma separated DKIM selectors this provider signs with, for example selector1, selector2.',
  },
  {
    type: 'number',
    name: 'MinimumSelectorPass',
    label: 'Selectors that must pass',
    helperText:
      'How many of the DKIM selectors must be valid for DKIM to pass. Leave empty for 1.',
  },
  {
    type: 'textField',
    name: 'MxComment',
    label: 'MX setup guide (URL)',
    disableVariables: true,
    helperText: 'Linked from the MX result in the Domain Analyser.',
  },
  {
    type: 'textField',
    name: 'SpfComment',
    label: 'SPF setup guide (URL)',
    disableVariables: true,
    helperText: 'Linked from the SPF result in the Domain Analyser.',
  },
  {
    type: 'textField',
    name: 'DkimComment',
    label: 'DKIM setup guide (URL)',
    disableVariables: true,
    helperText: 'Linked from the DKIM result in the Domain Analyser.',
  },
]

const providerDefaults = (row) => ({
  Name: row?.Name ?? '',
  MxMatch: row?.MxMatch ?? '',
  SpfInclude: row?.SpfInclude ?? '',
  SpfMatch: row?.SpfMatch ?? '',
  SpfReplace: (row?.SpfReplace ?? []).join(', '),
  Selectors: (row?.Selectors ?? []).join(', '),
  MinimumSelectorPass: row?.MinimumSelectorPass ?? 1,
  MxComment: row?.MxComment ?? '',
  SpfComment: row?.SpfComment ?? '',
  DkimComment: row?.DkimComment ?? '',
})

const relatedQueryKeys = ['ListMailProviders*']

const drawerText = {
  add: { title: 'Add Mail Provider', save: 'Add provider' },
  edit: { title: 'Edit Mail Provider', save: 'Save changes' },
  override: { title: 'Override Built-in Provider', save: 'Save custom copy' },
}

// Add, edit and override share one form; override starts from the built-in's values and saves a new custom row
const MailProviderDrawer = ({ mode, row, drawerVisible, setDrawerVisible }) => {
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: providerDefaults(row),
  })
  const saveProvider = ApiPostCall({ relatedQueryKeys })

  useEffect(() => {
    if (drawerVisible) {
      formControl.reset(providerDefaults(row))
      saveProvider.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawerVisible, row])

  // A saved new provider clears the form so the next one starts empty
  useEffect(() => {
    if (mode === 'add' && saveProvider.isSuccess) {
      formControl.reset(providerDefaults())
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, saveProvider.isSuccess])

  const handleSave = formControl.handleSubmit((formData) =>
    saveProvider.mutate({
      url: '/api/ExecDnsConfig',
      data: {
        ...formData,
        Action: 'AddMailProvider',
        ...(mode === 'edit' ? { RowKey: row.RowKey } : {}),
      },
    })
  )

  return (
    <CippOffCanvas
      title={drawerText[mode].title}
      visible={drawerVisible}
      onClose={() => setDrawerVisible(false)}
      size="lg"
      footer={
        <Stack spacing={2}>
          <CippApiResults apiObject={saveProvider} />
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={saveProvider.isPending}
            >
              {drawerText[mode].save}
            </Button>
            <Button variant="outlined" onClick={() => setDrawerVisible(false)}>
              Close
            </Button>
          </Stack>
        </Stack>
      }
    >
      <Stack spacing={2}>
        {mode === 'override' && (
          <Alert severity="info">
            Keep the name to replace how {row?.Name} is detected. Deleting the
            custom copy brings the built-in detection back.
          </Alert>
        )}
        {providerFields.map((field) => (
          <CippFormComponent
            key={field.name}
            {...field}
            formControl={formControl}
          />
        ))}
      </Stack>
    </CippOffCanvas>
  )
}

const providerActions = [
  {
    label: 'Edit',
    icon: <CippIcons.Edit />,
    multiPost: false,
    condition: (row) => row.Source === 'Custom' && !!row.RowKey,
    customComponent: (row, { drawerVisible, setDrawerVisible }) => (
      <MailProviderDrawer
        mode="edit"
        row={row}
        drawerVisible={drawerVisible}
        setDrawerVisible={setDrawerVisible}
      />
    ),
  },
  {
    label: 'Override',
    icon: <CippIcons.Edit />,
    multiPost: false,
    condition: (row) => row.Source === 'BuiltIn' && !!row.MxMatch,
    customComponent: (row, { drawerVisible, setDrawerVisible }) => (
      <MailProviderDrawer
        mode="override"
        row={row}
        drawerVisible={drawerVisible}
        setDrawerVisible={setDrawerVisible}
      />
    ),
  },
  {
    label: 'Delete',
    type: 'POST',
    url: '/api/ExecDnsConfig',
    icon: <CippIcons.TrashIcon />,
    color: 'danger',
    data: { Action: '!RemoveMailProvider', RowKey: 'RowKey' },
    relatedQueryKeys,
    confirmText: 'Delete the custom mail provider [Name]?',
    multiPost: false,
    condition: (row) => row.Source === 'Custom' && !!row.RowKey,
  },
]

const testMxHostAction = {
  label: 'Test MX host',
  type: 'POST',
  url: '/api/ExecDnsConfig',
  icon: <CippIcons.ManageSearch />,
  confirmText:
    'Enter an MX host name to see which mail provider it is detected as, and the SPF include the Domain Analyser expects for it.',
  fields: [
    {
      type: 'textField',
      name: 'Hostname',
      label: 'MX host name',
      placeholder: 'contoso-com.mail.protection.outlook.com',
      disableVariables: true,
      validators: { required: 'Enter an MX host name' },
    },
  ],
  customDataformatter: (row, action, formData) => ({
    Action: 'TestMailProvider',
    Hostname: formData.Hostname,
  }),
  allowResubmit: true,
}

const Page = () => {
  const router = useRouter()
  const [addVisible, setAddVisible] = useState(false)
  return (
    <>
      <CippHead title="Mail Providers" noTenant />
      <Box sx={{ flexGrow: 1 }}>
        <Container maxWidth="xl">
          <Stack spacing={2}>
            <Stack
              direction="row"
              spacing={2}
              useFlexGap
              sx={{
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Typography variant="h4">Mail Providers</Typography>
              <Button
                size="small"
                startIcon={
                  <SvgIcon fontSize="small">
                    <CippIcons.ArrowLeftIcon />
                  </SvgIcon>
                }
                onClick={() => router.push('/cipp/settings')}
              >
                Settings
              </Button>
            </Stack>
            <CippDataTable
              title="Mail Providers"
              queryKey="ListMailProviders-settings"
              api={{ url: '/api/ListMailProviders' }}
              simpleColumns={['Name', 'Source', 'MxMatch', 'SpfInclude']}
              actions={providerActions}
              offCanvas={{
                extendedInfoFields: [
                  'Name',
                  'Source',
                  'OverridesBuiltIn',
                  'MxMatch',
                  'SpfInclude',
                  'SpfMatch',
                  'SpfReplace',
                  'Selectors',
                  'MinimumSelectorPass',
                  'MxComment',
                  'SpfComment',
                  'DkimComment',
                ],
                actions: providerActions,
              }}
              cardButton={[
                testMxHostAction,
                <Button
                  key="add-provider"
                  variant="contained"
                  size="small"
                  startIcon={<CippIcons.Add />}
                  onClick={() => setAddVisible(true)}
                >
                  Add provider
                </Button>,
              ]}
            />
            <MailProviderDrawer
              mode="add"
              drawerVisible={addVisible}
              setDrawerVisible={setAddVisible}
            />
            <Alert severity="info">
              Changes to mail providers apply to stored Domain Analyser results
              at its next run.
            </Alert>
          </Stack>
        </Container>
      </Box>
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>{page}</DashboardLayout>
)

export default Page
