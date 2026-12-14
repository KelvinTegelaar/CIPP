import { useMemo, useState } from 'react'
import { Alert, Button, Chip } from '@mui/material'
import { Grid } from '@mui/system'
import { useForm, useWatch } from 'react-hook-form'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import CippButtonCard from '../../../../components/CippCards/CippButtonCard'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippIcons } from '../../../../utils/icon-registry'
import { useSettings } from '../../../../hooks/use-settings'
import { CippAutoComplete } from '../../../../components/CippComponents/CippAutocomplete'
import { usePermissions } from '../../../../hooks/use-permissions.js'
import { ApiGetCall, ApiPostCall } from '../../../../api/ApiCall'
import {
  baselineTemplateIds,
  hasIntuneTemplates,
  isCatalogTemplate,
  splitCheckable,
} from '../../../../utils/intune-conflict-sources'
import { getCippError } from '../../../../utils/get-cipp-error'

const STATUS = {
  Conflict: { color: 'error', count: 'conflicts' },
  Review: { color: 'warning', count: 'to review' },
  Duplicate: { color: 'info', count: 'duplicates' },
}
const STATUSES = Object.keys(STATUS)
const templateName = (template) => template.Displayname || template.displayName
const templateOption = (template) => ({
  label: templateName(template),
  value: template.GUID,
})
const loaded = (call) => call.isSuccess && Array.isArray(call.data)
const list = (call) => (loaded(call) ? call.data : [])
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

  const canReadBaselines = usePermissions().checkPermissions([
    'Tenant.Baselines.Read',
  ])
  const templateCall = ApiGetCall({
    url: '/api/ListIntuneTemplates',
    queryKey: 'ListIntuneTemplates-conflict-check-list',
  })
  const packageCall = ApiGetCall({
    url: '/api/ListIntuneTemplates?mode=Tag',
    queryKey: 'ListIntuneTemplates-conflict-check-tags',
  })
  const baselineCall = ApiGetCall({
    url: '/api/ListBaselines',
    queryKey: 'ListBaselines',
    waiting: canReadBaselines,
  })
  const allTemplates = list(templateCall)
  const packages = list(packageCall)
  const baselines = list(baselineCall).filter(hasIntuneTemplates)
  // A list that failed to load would add only part of a package or baseline
  const canAddPackage = loaded(templateCall) && loaded(packageCall)
  const canAddBaseline = canAddPackage && loaded(baselineCall)
  const failedLists = [
    [templateCall, 'templates'],
    [packageCall, 'packages'],
    [baselineCall, 'baselines'],
  ]
    .filter(([call]) => call.isError || (call.isSuccess && !loaded(call)))
    .map(([, name]) => name)

  // The pickers are uncontrolled: `run` remounts them to show the added templates
  const [added, setAdded] = useState({ run: 0 })
  const addTemplates = (source, ids) => {
    const { checkable, skipped, missing } = splitCheckable(ids, allTemplates)
    const current = formControl.getValues('templates') ?? []
    const fresh = checkable.filter(
      (template) => !current.some((item) => item.value === template.GUID)
    )
    formControl.setValue('templates', [
      ...current,
      ...fresh.map(templateOption),
    ])
    setAdded((previous) => ({
      run: previous.run + 1,
      source,
      count: fresh.length,
      skipped: skipped.map(templateName),
      missing,
    }))
  }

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
              key={added.run}
              options={allTemplates
                .filter(isCatalogTemplate)
                .map(templateOption)}
              isFetching={templateCall.isFetching}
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
          <Grid size={{ xs: 12, md: 4 }}>
            <CippAutoComplete
              key={added.run}
              label="Add all templates from a package"
              disabled={!canAddPackage}
              multiple={false}
              creatable={false}
              options={packages.map((item) => ({
                label: item.label,
                value: item.value,
              }))}
              isFetching={packageCall.isFetching || templateCall.isFetching}
              onChange={(picked) => {
                const match = packages.find(
                  (item) => item.value === picked?.value
                )
                if (!match) return
                addTemplates(
                  `the package ${match.value}`,
                  (match.templates ?? []).map((template) => template.GUID)
                )
              }}
            />
          </Grid>
          {canReadBaselines && (
            <Grid size={{ xs: 12, md: 4 }}>
              <CippAutoComplete
                key={added.run}
                label="Add all templates from a baseline"
                disabled={!canAddBaseline}
                multiple={false}
                creatable={false}
                options={baselines.map((item) => ({
                  label: item.baselineName || item.templateName,
                  value: item.GUID,
                }))}
                isFetching={
                  baselineCall.isFetching ||
                  packageCall.isFetching ||
                  templateCall.isFetching
                }
                onChange={(picked) => {
                  const match = baselines.find(
                    (item) => item.GUID === picked?.value
                  )
                  if (!match) return
                  addTemplates(
                    `the baseline ${match.baselineName || match.templateName}`,
                    baselineTemplateIds(match, packages)
                  )
                }}
              />
            </Grid>
          )}
        </Grid>
      </CippButtonCard>
      {failedLists.length > 0 && (
        <Alert severity="error">
          Could not load the list of {failedLists.join(' and ')}. Reload the
          page to try again.
        </Alert>
      )}
      {added.source && (
        <Alert severity="info">
          {added.count
            ? `Added ${added.count} ${added.count === 1 ? 'template' : 'templates'} from ${added.source}.`
            : `No new templates to add from ${added.source}.`}
          {added.skipped.length > 0 &&
            ` Skipped ${added.skipped.length} that cannot be checked, because only settings catalog and endpoint security templates can: ${added.skipped.join(', ')}.`}
          {added.missing > 0 &&
            ` ${added.missing} ${added.missing === 1 ? 'template it refers to was' : 'templates it refers to were'} not found in CIPP and could not be added.`}
        </Alert>
      )}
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
