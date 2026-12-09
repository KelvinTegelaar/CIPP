import { useMemo } from 'react'
import { Alert, Button, Chip } from '@mui/material'
import { Grid } from '@mui/system'
import { useForm, useWatch } from 'react-hook-form'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import CippButtonCard from '../../../../components/CippCards/CippButtonCard'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippIcons } from '../../../../utils/icon-registry'
import { useSettings } from '../../../../hooks/use-settings'
import { ApiPostCall } from '../../../../api/ApiCall'
import { getCippError } from '../../../../utils/get-cipp-error'

const STATUS = {
  Conflict: { color: 'error', count: 'conflicts' },
  Review: { color: 'warning', count: 'to review' },
  Duplicate: { color: 'info', count: 'duplicates' },
}
const STATUSES = Object.keys(STATUS)
const COLUMNS = [
  'Status',
  'SettingName',
  'Category',
  'Template',
  'TemplateValue',
  'OtherPolicy',
  'OtherPolicyType',
  'OtherValue',
  'OtherAssignment',
  'OtherExclude',
  'WillBeOverwritten',
]
const cellRenderers = {
  Status: (row) => (
    <Chip
      size="small"
      variant="outlined"
      label={row.Status}
      color={STATUS[row.Status]?.color ?? 'default'}
    />
  ),
}

const Page = () => {
  const tenant = useSettings().currentTenant

  const formControl = useForm({
    mode: 'onChange',
    defaultValues: { templates: [] },
  })
  const templates = useWatch({
    control: formControl.control,
    name: 'templates',
  })

  const checkCall = ApiPostCall({ relatedQueryKeys: [] })
  // A result or error only describes the tenant and templates it was run for
  const selected = (templates ?? []).map((template) => template.value)
  const sent = checkCall.variables?.data
  const current =
    !!sent &&
    sent.tenantFilter === tenant &&
    sent.templates.length === selected.length &&
    sent.templates.every((id) => selected.includes(id))
  const checked = checkCall.isSuccess && current
  const results = useMemo(() => {
    const rows = checked ? checkCall.data?.data?.Results : null
    return Array.isArray(rows) ? rows : []
  }, [checked, checkCall.data])
  const metadata = checked ? checkCall.data?.data?.Metadata : null

  const canCheck = selected.length > 0 && !!tenant

  const handleCheck = () => {
    if (!canCheck) return
    checkCall.mutate({
      url: '/api/ExecIntuneConflictCheck',
      data: {
        tenantFilter: tenant,
        templates: selected,
      },
    })
  }

  const counts = STATUSES.map(
    (status) =>
      `${results.filter((row) => row.Status === status).length} ${STATUS[status].count}`
  ).join(', ')
  const overwritten = (metadata?.OverwriteTargets ?? []).map(
    (target) => target.Policy
  )

  const tableFilter = (
    <>
      <CippButtonCard title="Check Templates Before Deploying">
        <Grid container spacing={2} sx={{ alignItems: 'flex-end' }}>
          <Grid size={{ xs: 12, md: 8 }}>
            <CippFormComponent
              formControl={formControl}
              name="templates"
              type="autoComplete"
              label="Templates to check"
              multiple={true}
              creatable={false}
              api={{
                url: '/api/ListIntuneTemplates',
                queryKey: 'ListIntuneTemplates-conflict-check',
                labelField: (item) => item.Displayname || item.displayName,
                valueField: 'GUID',
                dataFilter: (options) =>
                  options.filter(
                    // Older templates have no Type: keep those holding catalog settings
                    (option) =>
                      option.rawData?.Type
                        ? option.rawData.Type === 'Catalog'
                        : `${option.rawData?.RAWJson}`.includes(
                            'settingInstance'
                          )
                  ),
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Button
              fullWidth
              variant="contained"
              startIcon={<CippIcons.MagnifyingGlassIcon />}
              onClick={handleCheck}
              disabled={!canCheck || checkCall.isPending}
            >
              {checkCall.isPending ? 'Checking...' : 'Check for conflicts'}
            </Button>
          </Grid>
        </Grid>
      </CippButtonCard>
      {checkCall.isError && current && (
        <Alert severity="error">{getCippError(checkCall.error)}</Alert>
      )}
      {checked && (
        <Alert severity={results.length ? 'info' : 'success'}>
          {results.length
            ? `Found ${counts} across ${metadata?.PoliciesChecked ?? 0} policies in this tenant.`
            : `No settings overlap with the ${metadata?.PoliciesChecked ?? 0} policies in this tenant.`}{' '}
          Assignments are not evaluated: two policies only clash on devices or
          users that receive both.
        </Alert>
      )}
      {overwritten.length > 0 && (
        <Alert severity="warning">
          Deploying will overwrite the existing{' '}
          {overwritten.length === 1 ? 'policy' : 'policies'}:{' '}
          {overwritten.join(', ')}.
        </Alert>
      )}
    </>
  )

  return (
    <CippTablePage
      title="Policy Conflict Check"
      tableFilter={tableFilter}
      data={results}
      isFetching={checkCall.isPending && current}
      cellRenderers={cellRenderers}
      refreshFunction={{
        refetch: handleCheck,
        isFetching: checkCall.isPending,
      }}
      simpleColumns={COLUMNS}
      filters={STATUSES.map((status) => ({
        filterName: status,
        value: [{ id: 'Status', value: status }],
        type: 'column',
      }))}
      offCanvas={{ extendedInfoFields: [...COLUMNS, 'SettingId'] }}
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={false}>{page}</DashboardLayout>
)

export default Page
