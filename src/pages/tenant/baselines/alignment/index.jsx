import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Container,
  Divider,
  IconButton,
  Link,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  SvgIcon,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material'
import { CippIcons } from '../../../../utils/icon-registry'
import {
  Timeline,
  TimelineConnector,
  TimelineContent,
  TimelineDot,
  TimelineItem,
  TimelineOppositeContent,
  TimelineSeparator,
} from '@mui/lab'
import { Grid } from '@mui/system'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useForm, useWatch } from 'react-hook-form'
import { useRouter } from 'next/router'
import NextLink from 'next/link'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import tabOptions from '../tabOptions.json'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippDataTable } from '../../../../components/CippTable/CippDataTable'
import { CippQueueTracker } from '../../../../components/CippTable/CippQueueTracker'
import { CippHead } from '../../../../components/CippComponents/CippHead'
import { CippInfoBar } from '../../../../components/CippCards/CippInfoBar'
import { CippChartCard } from '../../../../components/CippCards/CippChartCard'
import CippButtonCard from '../../../../components/CippCards/CippButtonCard'
import { CippApiDialog } from '../../../../components/CippComponents/CippApiDialog'
import { CippApiLogsDrawer } from '../../../../components/CippComponents/CippApiLogsDrawer'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippFormTemplateTenantSelector } from '../../../../components/CippComponents/CippFormTemplateTenantSelector'
import CippBaselineWhatIfReport, {
  describeStageConditions,
} from '../../../../components/CippBaselines/CippBaselineWhatIfReport'
import { CippBaselineNextRun } from '../../../../components/CippBaselines/CippBaselineNextRun'
import CippBaselineStandardSettings, {
  variableValuesFromExpected,
} from '../../../../components/CippBaselines/CippBaselineStandardSettings'
import { useDialog } from '../../../../hooks/use-dialog'
import { useSettings } from '../../../../hooks/use-settings'
import { ApiGetCall, ApiGetCallWithPagination } from '../../../../api/ApiCall'
import { parseCippDate } from '../../../../utils/parse-cipp-date'
import { CippOffCanvas } from '../../../../components/CippComponents/CippOffCanvas'
import { CippAutoComplete } from '../../../../components/CippComponents/CippAutocomplete'
import CippJsonView from '../../../../components/CippFormPages/CippJSONView'
import { isMultiTenant } from '../../../../utils/tenant-selection'

// Manual-task instance keys are 'ManualTask#n', so match by prefix. standardName can be
// absent on malformed or partially hydrated rows - the check must never throw.
const isManualTaskRow = (row) => Boolean(row?.standardName?.startsWith('ManualTask'))

const deviationColors = {
  Compliant: 'success',
  Accepted: 'info',
  'Partially Accepted': 'warning',
  Drift: 'error',
  Conflict: 'error',
  // Set when the remediation write itself failed - not tenant drift, so no diff to show.
  Error: 'error',
  'Denied - Remediate Pending': 'warning',
  'Denied - Delete Pending': 'warning',
  'Skipped - No License': 'default',
  'No Data': 'default',
}

// Identity-carrying tiers (CA/Intune templates): the tier configures a full policy
// template, so the card shows a View Policy button that opens the template in the
// same policy viewer the editor's picker preview uses - a raw variables blob means
// nothing to an operator.
const templatePolicySources = {
  intuneTemplate: {
    title: 'Intune Template',
    url: '/api/ListIntuneTemplates',
    queryKey: 'ListIntuneTemplates',
    property: 'RAWJson',
    type: 'intune',
  },
  caTemplate: {
    title: 'Conditional Access Policy',
    url: '/api/ListCATemplates',
    queryKey: 'ListCATemplates',
    type: 'default',
  },
}

// templateIds names a different template store per standard, so these key on the
// standard rather than the variable.
const templateIdsPolicySources = {
  IntuneAppTemplateDeploy: {
    title: 'Application Template',
    noun: 'Template',
    url: '/api/ListAppTemplates',
    queryKey: 'ListAppTemplates',
    type: 'default',
  },
  AppDeploy: {
    title: 'App Approval Template',
    noun: 'Template',
    url: '/api/ListAppApprovalTemplates',
    queryKey: 'ListAppApprovalTemplates',
    idField: 'TemplateId',
    type: 'default',
  },
}

const TierPolicyView = ({ source, templateRef }) => {
  const [visible, setVisible] = useState(false)
  const templatesApi = ApiGetCall({
    url: source.url,
    queryKey: source.queryKey,
    waiting: visible,
  })
  // Multi-template deployers configure an array of refs; the classic template
  // standards configure a single one. Refs are option objects or bare ids.
  const rawRefs = (Array.isArray(templateRef) ? templateRef : [templateRef]).map(
    (ref) => (ref && typeof ref === 'object' ? ref.value : ref)
  )
  const idField = source.idField ?? 'GUID'
  const entries = rawRefs
    .map((ref) =>
      (templatesApi.data ?? []).find((template) => template?.[idField] === ref)
    )
    .filter(Boolean)
  const policies = entries.map((entry) => {
    if (source.property) {
      try {
        return JSON.parse(entry[source.property])
      } catch {
        return entry
      }
    }
    return entry
  })
  const missingCount = rawRefs.length - entries.length
  const noun = source.noun ?? 'Policy'
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        startIcon={<CippIcons.EyeIcon />}
        onClick={() => setVisible(true)}
      >
        View {rawRefs.length > 1 ? `${noun}s (${rawRefs.length})` : noun}
      </Button>
      <CippOffCanvas
        visible={visible}
        onClose={() => setVisible(false)}
        title={source.title}
        size="xl"
      >
        {templatesApi.isFetching ? (
          <CircularProgress size={24} />
        ) : policies.length > 0 ? (
          <Stack spacing={2}>
            {policies.map((policy, index) => (
              <CippJsonView
                key={rawRefs[index] ?? index}
                object={policy}
                defaultOpen={true}
                type={source.type}
              />
            ))}
            {missingCount > 0 && (
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                {missingCount} of the configured {noun.toLowerCase()}s could not
                be found - possibly deleted from the template library.
              </Typography>
            )}
          </Stack>
        ) : (
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            The template could not be found - it may have been deleted from the
            template library.
          </Typography>
        )}
      </CippOffCanvas>
    </>
  );
}

// Detect-drift standards flag LIVE policies that no baseline covers. Their cards get a
// View Policy button that pulls the real policy from the tenant on demand, so an
// operator can read what it actually does before accepting or deleting it.
const detectPolicySources = {
  DetectIntuneDrift: {
    title: 'Intune Policy',
    url: '/api/ListIntunePolicy',
    queryKey: 'ListIntunePolicy',
    type: 'intune',
  },
  DetectConditionalAccessDrift: {
    title: 'Conditional Access Policy',
    url: '/api/ListConditionalAccessPolicies',
    queryKey: 'ListConditionalAccessPolicies',
    dataKey: 'Results',
    type: 'default',
  },
}

const LivePolicyView = ({ standardName, tenantFilter, policyId }) => {
  const [visible, setVisible] = useState(false)
  const source = detectPolicySources[standardName]
  const policiesApi = ApiGetCall({
    url: source.url,
    data: { tenantFilter },
    queryKey: `${source.queryKey}-${tenantFilter}`,
    waiting: visible,
  })
  const policies = source.dataKey
    ? (policiesApi.data?.[source.dataKey] ?? [])
    : (policiesApi.data ?? [])
  const policy = policies.find((entry) => entry?.id === policyId)
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        startIcon={<CippIcons.EyeIcon />}
        onClick={() => setVisible(true)}
      >
        View Policy
      </Button>
      <CippOffCanvas
        visible={visible}
        onClose={() => setVisible(false)}
        title={source.title}
        size="xl"
      >
        {policiesApi.isFetching ? (
          <CircularProgress size={24} />
        ) : policy ? (
          <CippJsonView object={policy} defaultOpen={true} type={source.type} />
        ) : (
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            The policy could not be found - it may already have been removed
            from the tenant.
          </Typography>
        )}
      </CippOffCanvas>
    </>
  );
}

const propertyList = (properties) => (
  <Stack
    spacing={0}
    divider={<Divider />}
    sx={{ borderBottom: '1px solid', borderColor: 'divider' }}
  >
    {properties.map(({ label, value, color }) => (
      <Box
        key={label}
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2,
          py: 1,
        }}
      >
        <Typography
          variant="body2"
          sx={{
            color: "text.secondary",
            minWidth: 90
          }}>
          {label}
        </Typography>
        {color ? (
          <Chip
            variant="outlined"
            label={value ?? 'N/A'}
            size="small"
            color={color}
          />
        ) : (
          <Typography variant="body2" sx={{ textAlign: 'right' }}>
            {value ?? 'N/A'}
          </Typography>
        )}
      </Box>
    ))}
  </Stack>
)

// The API serializes single-element arrays as a bare object; the selector needs a real array.
const asOptionArray = (value) =>
  (Array.isArray(value) ? value : value ? [value] : []).filter(
    (entry) => entry && typeof entry === 'object' && entry.value
  )

const runModeLabels = {
  run: 'Full run',
  compare: 'Compare',
  oneoff: 'One-off remediation',
  triage: 'Operator action',
  stage: 'Stage change',
  delete: 'Deletion',
}

// Timeline dot/chip styling per run outcome, mirroring the manage-tenant history page.
const outcomeTimeline = {
  Compliant: {
    color: 'success',
    chipColor: 'success',
    icon: <CippIcons.CheckCircleOutlined />,
  },
  Remediated: { color: 'info', chipColor: 'info', icon: <CippIcons.BuildOutlined /> },
  Drift: {
    color: 'warning',
    chipColor: 'error',
    icon: <CippIcons.WarningAmberOutlined />,
  },
  Error: { color: 'error', chipColor: 'error', icon: <CippIcons.ErrorOutlineOutlined /> },
  'Skipped-NoCache': {
    color: 'grey',
    chipColor: 'default',
    icon: <CippIcons.InfoOutlined />,
    label: 'Skipped - No Data',
  },
  'Skipped-License': {
    color: 'grey',
    chipColor: 'default',
    icon: <CippIcons.InfoOutlined />,
    label: 'Skipped - No License',
  },
  // Operator/system audit events (triage verdicts, overrides, stage changes,
  // deletions carried out for denied deviations).
  Accepted: { color: 'info', chipColor: 'info', icon: <CippIcons.TaskAlt /> },
  'Property Accepted': { color: 'info', chipColor: 'info', icon: <CippIcons.TaskAlt /> },
  'Denied - Remediation Ordered': {
    color: 'warning',
    chipColor: 'warning',
    icon: <CippIcons.Cancel />,
  },
  'Denied - Delete Ordered': {
    color: 'warning',
    chipColor: 'warning',
    icon: <CippIcons.Cancel />,
  },
  'Property Denied': {
    color: 'warning',
    chipColor: 'warning',
    icon: <CippIcons.Cancel />,
  },
  'Triage Cleared': { color: 'grey', chipColor: 'default', icon: <CippIcons.Edit /> },
  'Property Triage Cleared': {
    color: 'grey',
    chipColor: 'default',
    icon: <CippIcons.Edit />,
  },
  'Task Completed': {
    color: 'success',
    chipColor: 'success',
    icon: <CippIcons.TaskAlt />,
  },
  'Override Created': { color: 'info', chipColor: 'info', icon: <CippIcons.Tune /> },
  'Override Removed': {
    color: 'grey',
    chipColor: 'default',
    icon: <CippIcons.LayersClear />,
  },
  'Stage Advanced': {
    color: 'primary',
    chipColor: 'primary',
    icon: <CippIcons.ArrowForward />,
  },
  'Stage Moved Back': {
    color: 'warning',
    chipColor: 'warning',
    icon: <CippIcons.ArrowBack />,
  },
  Deleted: { color: 'error', chipColor: 'error', icon: <CippIcons.RemoveCircle /> },
  'Delete Failed': {
    color: 'error',
    chipColor: 'error',
    icon: <CippIcons.ErrorOutlineOutlined />,
  },
}

// One readable sentence per run event for the historic timeline. Operator and
// system events carry their own story in `detail`; run events derive one here.
const historyEventMessage = (event) => {
  if (event.detail) {
    return `"${event.standardLabel}" - ${event.detail}`
  }
  switch (event.outcome) {
    case 'Remediated':
      return `Successfully changed "${event.standardLabel}" to the expected configuration`
    case 'Compliant':
      return `Verified "${event.standardLabel}" is compliant with the baseline`
    case 'Drift':
      return `Detected drift on "${event.standardLabel}"`
    case 'Error':
      return `Failed to change "${event.standardLabel}" - see the logs for this run`
    case 'Skipped-License':
      return `Skipped "${event.standardLabel}" - the tenant is not licensed for it`
    case 'Skipped-NoCache':
      return `Skipped "${event.standardLabel}" - no data collected yet`
    default:
      return `"${event.standardLabel}" - ${event.outcome}`
  }
}

// Loaded per opened row: one history partition read instead of one per row of the tenant list.
const StandardRunHistory = ({ tenantFilter, standardName, children }) => {
  const runs = ApiGetCall({
    url: '/api/ListBaselineAlignment',
    data: {
      tenantFilter,
      history: true,
      standard: standardName,
      pageSize: 5,
      InvalidateCIPPCache: true,
    },
    queryKey: `ListBaselineAlignment-${tenantFilter}-history-${standardName}`,
    waiting: !!tenantFilter && !!standardName,
  })
  return children(runs.data?.events ?? [], runs)
}

// Statuses with nothing left to decide sort below the ones that still need an operator.
const settledStatuses = ['Compliant', 'Accepted', 'Skipped - No License', 'No Data']

// One standard's per-tenant states: compact rows with a per-row menu and a bulk menu, both
// dispatching the same actions (conditions, bulk eligibility, dialogs) as the tenant table.
const TenantStateList = ({ rows, actions, details }) => {
  const [statusFilter, setStatusFilter] = useState('All')
  const [detailTenant, setDetailTenant] = useState(null)
  // Looked up by tenant so the stacked drawer follows refreshed rows after an action.
  const detailRow = rows.find((row) => row.tenantFilter === detailTenant)
  const [selected, setSelected] = useState(() => new Set())
  const [menu, setMenu] = useState(null)
  const [pending, setPending] = useState(null)
  const actionDialog = useDialog()

  const counts = {}
  for (const row of rows) counts[row.status] = (counts[row.status] ?? 0) + 1
  const visibleRows = rows
    .filter((row) => statusFilter === 'All' || row.status === statusFilter)
    .sort(
      (a, b) =>
        Number(settledStatuses.includes(a.status)) -
          Number(settledStatuses.includes(b.status)) ||
        `${a.tenantName}`.localeCompare(`${b.tenantName}`)
    )
  const selectedRows = visibleRows.filter((row) =>
    selected.has(row.tenantFilter)
  )
  const toggleRow = (tenantFilter) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(tenantFilter)) next.delete(tenantFilter)
      else next.add(tenantFilter)
      return next
    })
  const qualifies = (action, row) => !action.condition || action.condition(row)
  const appliesTo = (action, row) =>
    !action.hideCondition?.(row) && qualifies(action, row)
  const bulkActions = actions.filter(
    (action) =>
      !action.hideBulk &&
      !action.link &&
      !selectedRows.every((row) => action.hideCondition?.(row))
  )
  // A bulk action runs only when it applies to every selected row.
  const bulkDisabled = (action) =>
    !selectedRows.every((row) => appliesTo(action, row))
  const run = (action, target) => {
    setMenu(null)
    setPending({ action, row: target })
    actionDialog.handleOpen()
  }

  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {['All', ...Object.keys(counts)].map((status) => (
          <Chip
            key={status}
            size="small"
            label={`${status} ${status === 'All' ? rows.length : counts[status]}`}
            color={
              status === statusFilter
                ? (deviationColors[status] ?? 'primary')
                : 'default'
            }
            variant={status === statusFilter ? 'filled' : 'outlined'}
            onClick={() => setStatusFilter(status)}
          />
        ))}
      </Stack>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <Checkbox
          size="small"
          checked={
            visibleRows.length > 0 && selectedRows.length === visibleRows.length
          }
          indeterminate={
            selectedRows.length > 0 && selectedRows.length < visibleRows.length
          }
          onChange={(event) =>
            setSelected(
              new Set(
                event.target.checked
                  ? visibleRows.map((row) => row.tenantFilter)
                  : []
              )
            )
          }
          slotProps={{ input: { 'aria-label': 'Select all shown tenants' } }}
        />
        <Typography variant="body2" sx={{ flex: 1, color: 'text.secondary' }}>
          {selectedRows.length
            ? `${selectedRows.length} selected`
            : `${visibleRows.length} tenants`}
        </Typography>
        <Button
          size="small"
          variant="outlined"
          disabled={selectedRows.length === 0}
          endIcon={<CippIcons.ChevronDownIcon />}
          onClick={(event) => setMenu({ anchor: event.currentTarget })}
        >
          Bulk actions
        </Button>
      </Stack>
      <Divider />
      <Stack divider={<Divider />}>
        {visibleRows.map((row) => (
          <Stack
            key={row.tenantFilter}
            direction="row"
            spacing={1}
            onClick={() => setDetailTenant(row.tenantFilter)}
            sx={{
              alignItems: 'center',
              py: 0.5,
              cursor: 'pointer',
              '&:hover': { bgcolor: 'action.hover' },
            }}
          >
            <Checkbox
              size="small"
              checked={selected.has(row.tenantFilter)}
              onClick={(event) => event.stopPropagation()}
              onChange={() => toggleRow(row.tenantFilter)}
              slotProps={{ input: { 'aria-label': `Select ${row.tenantName}` } }}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                {row.tenantName}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'text.secondary', display: 'block' }}
                noWrap
              >
                {row.tenantFilter}
                {row.deviationReason ? ` - ${row.deviationReason}` : ''}
              </Typography>
            </Box>
            <Chip
              size="small"
              variant="outlined"
              label={row.status}
              color={deviationColors[row.status] ?? 'default'}
            />
            <IconButton
              size="small"
              aria-label={`Actions for ${row.tenantName}`}
              onClick={(event) => {
                event.stopPropagation()
                setMenu({ anchor: event.currentTarget, row })
              }}
            >
              <CippIcons.MoreVert fontSize="small" />
            </IconButton>
          </Stack>
        ))}
      </Stack>
      <Menu
        anchorEl={menu?.anchor}
        open={Boolean(menu)}
        onClose={() => setMenu(null)}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
      >
        {menu?.row && (
          <MenuItem
            onClick={() => {
              setDetailTenant(menu.row.tenantFilter)
              setMenu(null)
            }}
          >
            <SvgIcon fontSize="small" sx={{ minWidth: '30px' }}>
              <CippIcons.EyeIcon />
            </SvgIcon>
            <ListItemText>View Deviation</ListItemText>
          </MenuItem>
        )}
        {(menu?.row
          ? actions.filter((action) => !action.hideCondition?.(menu.row))
          : bulkActions
        ).map((action) => (
          <MenuItem
            key={action.label}
            disabled={
              menu?.row ? !qualifies(action, menu.row) : bulkDisabled(action)
            }
            onClick={() =>
              run(action, menu?.row ?? selectedRows)
            }
          >
            <SvgIcon fontSize="small" sx={{ minWidth: '30px' }}>
              {action.icon}
            </SvgIcon>
            <ListItemText>{action.label}</ListItemText>
          </MenuItem>
        ))}
      </Menu>
      <CippOffCanvas
        {...details}
        visible={Boolean(detailRow)}
        onClose={() => setDetailTenant(null)}
        extendedData={detailRow ?? {}}
        title={detailRow ? `${detailRow.tenantName} - ${details.title}` : details.title}
      />
      {pending && (
        <CippApiDialog
          key={pending.action.label}
          {...pending.action}
          createDialog={actionDialog}
          api={pending.action}
          row={pending.row}
          title={pending.action.title ?? 'Confirmation'}
          relatedQueryKeys={pending.action.relatedQueryKeys}
          slotProps={{ transition: { onExited: () => setPending(null) } }}
        />
      )}
    </Stack>
  )
}

// A run's diff can be long - hide it behind a toggle so the history list stays readable.
const RunDetails = ({ diff }) => {
  const [open, setOpen] = useState(false)
  if (!diff) return null
  const entries = Array.isArray(diff) ? diff : [diff]
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        sx={{ mt: 1 }}
        onClick={() => setOpen((prev) => !prev)}
      >
        {open ? 'Hide run details' : 'View details of this run'}
      </Button>
      {open &&
        entries.map((entry, index) => (
          <Typography
            key={entry?.Property ?? index}
            variant="caption"
            sx={{
              fontFamily: 'monospace',
              display: 'block',
              mt: 0.5,
              wordBreak: 'break-word',
            }}
          >
            {entry?.Property}: expected {JSON.stringify(entry?.ExpectedValue)},
            found {JSON.stringify(entry?.ReceivedValue)}
          </Typography>
        ))}
    </>
  )
}

const jsonBox = (value, isCompliant) => (
  <Box
    sx={{
      p: 1.5,
      bgcolor: isCompliant ? 'success.lighter' : 'error.lighter',
      borderRadius: '12px',
      border: '2px solid',
      borderColor: isCompliant ? 'success.main' : 'error.main',
    }}
  >
    <Typography
      variant="body2"
      sx={{
        fontFamily: 'monospace',
        fontSize: '0.8125rem',
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        color: isCompliant ? 'success.dark' : 'error.dark',
      }}
    >
      {JSON.stringify(value, null, 2)}
    </Typography>
  </Box>
)

const VIEW_MODES = ['tenant', 'standard', 'template', 'history']

// The baseline run the tracker follows. Kept outside the component because a tenant switch
// remounts the page; released when the run ends.
let trackedRun = null
const trackedRunListeners = new Set()
const setTrackedRun = (queueId) => {
  trackedRun = queueId
  trackedRunListeners.forEach((listener) => listener())
}
const subscribeTrackedRun = (listener) => {
  trackedRunListeners.add(listener)
  return () => trackedRunListeners.delete(listener)
}

const Page = () => {
  const pageTitle = 'Baseline Alignment'
  const router = useRouter()
  const currentTenant = useSettings().currentTenant
  const [viewMode, setViewMode] = useState('tenant')
  // Deep link: ?view= selects the view (query is empty until the router is ready).
  useEffect(() => {
    if (router.isReady && VIEW_MODES.includes(router.query.view)) setViewMode(router.query.view)
  }, [router.isReady, router.query.view])
  // Keeps ?view= in step so a refresh or shared link lands on the same view.
  const changeView = (newViewMode, extraQuery = {}) => {
    setViewMode(newViewMode)
    router.replace(
      { pathname: router.pathname, query: { ...router.query, ...extraQuery, view: newViewMode } },
      undefined,
      { shallow: true }
    )
  }
  const [baselineIdPick, setBaselineIdPick] = useState(undefined)
  const [stagePick, setStagePick] = useState(undefined)
  const [advanceTarget, setAdvanceTarget] = useState(null)
  const advanceDialog = useDialog()
  const [acceptPathTarget, setAcceptPathTarget] = useState(null)
  const acceptPathDialog = useDialog()
  const [denyPathTarget, setDenyPathTarget] = useState(null)
  const denyPathDialog = useDialog()
  const [removeOverrideTarget, setRemoveOverrideTarget] = useState(null)
  const removeOverrideDialog = useDialog()
  const runAllDialog = useDialog()
  // Filtering re-orders the timeline, so expansion state keys on stable event/run
  // identity rather than render index.
  const [expandedEvents, setExpandedEvents] = useState(new Set())
  const toggleEventExpansion = (eventKey) => {
    setExpandedEvents((prev) => {
      const next = new Set(prev)
      if (next.has(eventKey)) {
        next.delete(eventKey)
      } else {
        next.add(eventKey)
      }
      return next
    })
  }
  const [expandedRuns, setExpandedRuns] = useState(new Set())
  const toggleRunExpansion = (runKey) => {
    setExpandedRuns((prev) => {
      const next = new Set(prev)
      if (next.has(runKey)) {
        next.delete(runKey)
      } else {
        next.add(runKey)
      }
      return next
    })
  }
  const [historyFilters, setHistoryFilters] = useState({
    standard: [],
    outcome: [],
    mode: [],
    search: '',
    days: 0,
  })
  const setHistoryFilter = (name, value) => {
    setHistoryFilters((prev) => ({ ...prev, [name]: value }))
  }
  const isTenantView = viewMode === 'tenant'
  const isAllTenants = isMultiTenant(currentTenant)
  const isTemplateView = viewMode === 'template'

  // Refetch everything baseline-related after any triage/run/override action:
  // the wildcard invalidates every ListBaseline* query, including the '-table'
  // keys the table instances register.
  const relatedQueryKeys = ['ListBaseline*']

  // Live run progress: the tracker follows the run this page last started. After a
  // reload it picks up a baseline run of the caller's that is still going (only those are
  // Cancellable), found by the name Start-CIPPBaselineOrchestrator gives its queue entry.
  const queryClient = useQueryClient()
  const trackedQueueId = useSyncExternalStore(
    subscribeTrackedRun,
    () => trackedRun,
    () => null
  )
  const trackRun = (result) => {
    if (result?.Metadata?.QueueId) setTrackedRun(result.Metadata.QueueId)
  }
  const baselineQueues = ApiGetCall({
    url: '/api/ListCippQueue',
    queryKey: 'CippQueue-own',
    staleTime: 0,
  })
  const ownRunningQueueId = [baselineQueues.data]
    .flat()
    .find((queue) => queue?.Cancellable && String(queue.Name).startsWith('Baseline '))?.QueueId
  // Held until the tracker itself sees the run end, so a list refresh cannot withdraw it early.
  useEffect(() => {
    if (ownRunningQueueId && !trackedRun) setTrackedRun(ownRunningQueueId)
  }, [ownRunningQueueId])

  // Deep link support: /tenant/baselines/alignment?status=Drift lands with the
  // table pre-filtered (the Fleet Overview tiles link here).
  const initialStatusFilter = router.query.status
    ? [{ id: 'status', value: router.query.status }]
    : []

  const resolvedApi = ApiGetCall({
    url: '/api/ListBaselineAlignment',
    // Run results are written in the background, so a cached response would show the state before the run.
    data: { tenantFilter: currentTenant, InvalidateCIPPCache: true },
    queryKey: `ListBaselineAlignment-${currentTenant}`,
    waiting:
      (isTenantView || viewMode === 'history') &&
      !!currentTenant &&
      !isAllTenants,
  })
  const expiryPolicy =
    ApiGetCall({ url: '/api/ListBaselineExpiryPolicy', queryKey: 'BaselineExpiryPolicy' }).data ??
    {}
  const expiryDays = expiryPolicy.defaultDays || expiryPolicy.maxDays || 0
  const expiryDefaults = () =>
    expiryDays ? { expires: Math.floor(Date.now() / 1000) + expiryDays * 86400 } : {}
  const expiryField = (formHook) => (
    <CippFormComponent
      type="datePicker"
      name="expires"
      label={
        expiryPolicy.maxDays
          ? `Expires (within ${expiryPolicy.maxDays} days)`
          : 'Expires (optional)'
      }
      dateTimeType="date"
      formControl={formHook}
    />
  )
  // Same filter/queryKey scheme as the Fleet Overview so both pages share cache entries.
  // router.query is empty on the first render, so URL values are the fallback until the user picks.
  const baselineId =
    baselineIdPick !== undefined ? baselineIdPick : router.query.baselineId || null
  const stage =
    stagePick !== undefined ? stagePick : Number(router.query.stage) || null
  const aggregateApi = ApiGetCall({
    url: '/api/ListBaselineAlignment',
    data: {
      byStandard: true,
      ...(baselineId ? { baselineId, ...(stage ? { stage } : {}) } : {}),
    },
    queryKey: baselineId
      ? `ListBaselineAlignment-byStandard-${baselineId}${stage ? `-${stage}` : ''}`
      : 'ListBaselineAlignment-byStandard',
    waiting: viewMode === 'standard' || (isTenantView && isAllTenants),
  })
  // Hour-rounded so the query key is stable between renders; days 0 means no lower bound.
  const historySince = historyFilters.days
    ? Math.floor(Date.now() / 3600000) * 3600 - historyFilters.days * 86400
    : undefined
  const historyApi = ApiGetCallWithPagination({
    url: '/api/ListBaselineAlignment',
    data: {
      tenantFilter: currentTenant,
      history: true,
      InvalidateCIPPCache: true,
      since: historySince,
      pageSize: 500,
      standard: historyFilters.standard.join(','),
      outcome: historyFilters.outcome.join(','),
      mode: historyFilters.mode.join(','),
    },
    queryKey: `ListBaselineAlignment-${currentTenant}-history-${historySince}-${historyFilters.standard.join(',')}-${historyFilters.outcome.join(',')}-${historyFilters.mode.join(',')}`,
    waiting: viewMode === 'history' && !!currentTenant,
  })
  const baselinesApi = ApiGetCall({
    url: '/api/ListBaselines',
    queryKey: 'ListBaselines',
  })
  const definitionsApi = ApiGetCall({
    url: '/api/ListBaselineStandards',
    queryKey: 'ListBaselineStandards',
  })

  const catalog = definitionsApi.data ?? []
  // A per-path deny queues an OBJECT deletion, so it only exists where the
  // definition ships a delete executor (the detect-drift standards, where each
  // path IS a policy). Ordinary standards get accept-only per-property actions -
  // enforcing the baseline is the row-level Deny.
  const findDefinition = (standardName) =>
    catalog.find((entry) => entry.name === `${standardName}`.split('#')[0])
  const supportsPathDeletion = (standardName) =>
    !!findDefinition(standardName)?.delete
  const baselines = baselinesApi.data ?? []
  const baselineList = Array.isArray(baselines) ? baselines : [baselines]
  const baselineOptions = [
    { label: 'All baselines', value: 'all' },
    ...baselineList.map((baseline) => ({
      label: baseline.templateName,
      value: baseline.GUID,
    })),
  ]
  const selectedBaseline = baselineList.find(
    (baseline) => baseline.GUID === baselineId
  )
  // Stages are identified by their 1-based position.
  const selectedStages = selectedBaseline?.stages
  const stageOptions = [
    { label: 'All stages', value: 'all' },
    ...(Array.isArray(selectedStages)
      ? selectedStages
      : selectedStages
        ? [selectedStages]
        : []
    ).map((stageDef, index) => ({
      label: stageDef?.name || `Stage ${index + 1}`,
      value: index + 1,
    })),
  ]
  // A standard row spans tenants that may resolve it from different baselines, so it only
  // names one to edit when the filter picks it or every tenant agrees.
  const standardAggregates = useMemo(
    () =>
      (aggregateApi.data?.standards ?? []).map((row) => {
        const templateIds = [
          ...new Set(
            (row.rows ?? []).map((entry) => entry.templateId).filter(Boolean)
          ),
        ]
        return {
          ...row,
          templateId:
            baselineId || (templateIds.length === 1 ? templateIds[0] : null),
        }
      }),
    [aggregateApi.data, baselineId]
  )
  const tenant = {
    displayName: currentTenant,
    tenantFilter: currentTenant,
    tenantId: currentTenant,
    total: 0,
    applicable: 0,
    licenseMissing: 0,
    compliant: 0,
    accepted: 0,
    drift: 0,
    denied: 0,
    verifiedPercentage: 0,
    alignedPercentage: 0,
    acceptedPercentage: 0,
    ...(resolvedApi.data?.summary ?? {}),
    rows: resolvedApi.data?.rows ?? [],
  }
  const overrideCount = tenant.rows.filter((row) => row.sourceTemplate === 'Tenant Override').length
  const stageStates = resolvedApi.data?.stageStates ?? []

  const triageFormFields = ({ formHook }) => (
    <Stack spacing={2} sx={{ mt: 2 }}>
      <CippFormComponent
        type="textField"
        name="reason"
        label="Reason"
        formControl={formHook}
        required
      />
      {expiryField(formHook)}
      <CippFormComponent
        type="switch"
        name="remediateOnExpire"
        label="Remediate automatically when the acceptance expires"
        formControl={formHook}
      />
    </Stack>
  )

  // Shared by the Create Tenant Override row action and the Add Tenant Override dialog.
  const overrideDefaults = (row) => {
    const effectiveTier = (row?.inheritance ?? []).find((tier) => tier.effective)
    return {
      ...expiryDefaults(),
      remediateEnabled: effectiveTier?.remediateEnabled === true,
      alertEnabled: effectiveTier?.alertEnabled ?? true,
    }
  }
  const overrideFormBody = ({ formHook, row, namePrefix = 'variables' }) => {
    const standard = findDefinition(row.standardName)
    if (!standard) return null
    return (
      <Stack spacing={2} sx={{ mt: 2 }}>
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          {row.uncovered
            ? 'No baseline assigned to this tenant applies this standard yet. Saving creates a tenant-specific override that takes effect on the next run, even if the tenant is excluded from every baseline or has not reached the stage that applies it. Leave automatic fixing off to only report on the setting.'
            : Object.keys(standard.variables ?? {}).length > 0
            ? `The settings below are pre-filled with what ${row.sourceTemplate} currently applies to this tenant. Saving creates a tenant-specific override that replaces them.`
            : `Saving creates a tenant-specific override that decides whether this standard is fixed automatically and alerted on for this tenant, whatever ${row.sourceTemplate} says.`}
        </Typography>
        <CippBaselineStandardSettings
          standard={standard}
          formControl={formHook}
          namePrefix={namePrefix}
          initialValues={variableValuesFromExpected(
            standard,
            row.expectedValue,
            (row.inheritance ?? []).find((tier) => tier.effective)?.value
          )}
        />
        <CippFormComponent
          type="switch"
          name="remediateEnabled"
          label="Automatically fix this when the setting drifts"
          formControl={formHook}
        />
        <CippFormComponent
          type="switch"
          name="alertEnabled"
          label="Alert on new deviation"
          formControl={formHook}
        />
        <CippFormComponent
          type="textField"
          name="reason"
          label="Reason"
          formControl={formHook}
          validators={{ required: 'A reason is required' }}
          required
        />
        {expiryField(formHook)}
      </Stack>
    );
  }

  // Add Tenant Override: the same dialog body, for any standard in the catalog. Standards an
  // assigned baseline configures pre-fill from their row; the rest start blank with fixing off.
  const addOverrideDialog = useDialog()
  const addOverrideForm = useForm({ mode: 'onChange' })
  const pickedStandard = useWatch({ control: addOverrideForm.control, name: 'standardPick' })?.value
  const overrideCandidates = tenant.rows.filter(
    (row) =>
      findDefinition(row.standardName) &&
      row.sourceTemplate !== 'Tenant Override' &&
      !isManualTaskRow(row)
  )
  const coveredStandards = new Set(tenant.rows.map((row) => `${row.standardName}`.split('#')[0]))
  // Multi-instance standards need an instance to target, so they are only offered from a row.
  const uncoveredCandidates = (Array.isArray(catalog) ? catalog : []).filter(
    (entry) => !entry.multiple && !entry.manual && !coveredStandards.has(entry.name)
  )
  const overrideOptions = [
    ...overrideCandidates.map((row) => ({
      label: row.standardLabel ?? row.standardName,
      value: row.standardName,
    })),
    ...uncoveredCandidates.map((entry) => ({
      label: `${entry.label ?? entry.name} (not in an assigned baseline)`,
      value: entry.name,
    })),
  ]
  const pickedOverrideRow =
    tenant.rows.find((row) => row.standardName === pickedStandard) ??
    (uncoveredCandidates.some((entry) => entry.name === pickedStandard)
      ? {
          standardName: pickedStandard,
          standardLabel: findDefinition(pickedStandard)?.label ?? pickedStandard,
          tenantFilter: currentTenant,
          uncovered: true,
        }
      : undefined)
  // Each standard keeps its own settings fields, so switching the pick never carries values over.
  const pickedVariablesKey = (standardName) => `s_${String(standardName).replace(/\W/g, '_')}`
  useEffect(() => {
    if (!pickedOverrideRow) return
    const { expires, ...defaults } = overrideDefaults(pickedOverrideRow)
    const posture = pickedOverrideRow.uncovered
      ? { remediateEnabled: false, alertEnabled: false }
      : defaults
    Object.entries(posture).forEach(([name, value]) => addOverrideForm.setValue(name, value))
    if (expires && !addOverrideForm.getValues('expires')) addOverrideForm.setValue('expires', expires)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedStandard])

  const tenantActions = [
    {
      label: 'Compare Now',
      type: 'POST',
      url: '/api/ExecBaselineRun',
      onSuccess: trackRun,
      icon: <CippIcons.Compare />,
      color: 'info',
      data: {
        mode: '!compare',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      confirmText:
        'Run a compare-only pass of [standardLabel] against [tenantFilter]? No changes will be made.',
      multiPost: false,
      relatedQueryKeys,
      // Compare applies to manual tasks too: it re-evaluates the completion recurrence,
      // flipping a task back to Drift once its reopen window has elapsed. A Conflict
      // cannot even compare - the expected value itself is ambiguous.
      condition: (row) => row.status !== 'Conflict',
    },
    {
      label: 'Remediate Now',
      type: 'POST',
      url: '/api/ExecBaselineRun',
      onSuccess: trackRun,
      icon: <CippIcons.PlayArrow />,
      color: 'success',
      // One request per tenant: the backend refuses a second CA deploy for a tenant while one runs.
      customDataformatter: (rows) =>
        Array.isArray(rows)
          ? [...new Set(rows.map((row) => row.tenantFilter))].map(
              (tenantFilter) => ({
                mode: 'oneoff',
                tenantFilter,
                standard: rows
                  .filter((row) => row.tenantFilter === tenantFilter)
                  .map((row) => row.standardName),
              })
            )
          : {
              mode: 'oneoff',
              tenantFilter: rows.tenantFilter,
              standard: rows.standardName,
            },
      confirmText:
        'Fix [standardLabel] on [tenantFilter] now? CIPP immediately applies the configured expected value.',
      multiPost: false,
      relatedQueryKeys,
      // Triaged rows are held: remediating would overwrite the accepted values.
      condition: (row) =>
        !isManualTaskRow(row) &&
        !['Conflict', 'Accepted', 'Partially Accepted', 'Denied - Delete Pending'].includes(row.status),
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Accept Deviation',
      type: 'POST',
      url: '/api/ExecUpdateBaselineDeviation',
      icon: <CippIcons.CheckCircle />,
      color: 'info',
      data: {
        action: '!Accept',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      children: triageFormFields,
      defaultvalues: expiryDefaults,
      confirmText:
        'Accept the current deviation on [standardLabel]? The tenant counts as aligned, and alerts are silenced until the acceptance expires.',
      multiPost: false,
      relatedQueryKeys,
      // Manual tasks are completed, not triaged.
      condition: (row) =>
        ['Drift', 'Partially Accepted'].includes(row.status) && !isManualTaskRow(row),
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Deny & Fix Deviation',
      type: 'POST',
      url: '/api/ExecUpdateBaselineDeviation',
      icon: <CippIcons.Cancel />,
      color: 'warning',
      data: {
        action: '!Deny',
        method: '!remediate',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      children: ({ formHook }) => (
        <Stack spacing={2} sx={{ mt: 2 }}>
          <CippFormComponent
            type="textField"
            name="reason"
            label="Reason (optional)"
            formControl={formHook}
          />
        </Stack>
      ),
      confirmText:
        'Deny the deviation on [standardLabel]? CIPP fixes it back to the baseline on the next run (within 12 hours), regardless of the configured posture.',
      multiPost: false,
      relatedQueryKeys,
      condition: (row) =>
        ['Drift', 'Partially Accepted'].includes(row.status) && !isManualTaskRow(row),
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Undo Accept/Deny',
      type: 'POST',
      url: '/api/ExecUpdateBaselineDeviation',
      icon: <CippIcons.RemoveCircle />,
      color: 'error',
      data: {
        action: '!Clear',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      confirmText:
        'Clear the Accept/Deny status and any accepted properties on [standardLabel]? The deviation re-surfaces as Drift on the next run.',
      multiPost: false,
      relatedQueryKeys,
      // Also offered when only sub-object/property acceptances exist - clearing is the
      // one way to delete those.
      condition: (row) =>
        (['Accepted', 'Partially Accepted'].includes(row.status) ||
          row.status?.startsWith('Denied') ||
          Object.keys(row.acceptedPaths ?? {}).length > 0) &&
        !isManualTaskRow(row),
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Mark Task Complete',
      type: 'POST',
      url: '/api/ExecUpdateBaselineDeviation',
      icon: <CippIcons.TaskAlt />,
      color: 'success',
      data: {
        action: '!CompleteTask',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      confirmText:
        'Mark the manual task [standardLabel] as completed for [tenantFilter]? A new deviation is raised again on the configured recurrence.',
      multiPost: false,
      relatedQueryKeys,
      condition: (row) => isManualTaskRow(row) && row.status === 'Drift',
      hideCondition: (row) => !isManualTaskRow(row),
    },
    {
      label: 'Create Tenant Override',
      type: 'POST',
      url: '/api/ExecBaselineOverride',
      icon: <CippIcons.Tune />,
      color: 'info',
      // Overrides configure ONE tenant's settings in a dialog - meaningless as a bulk action.
      hideBulk: true,
      defaultvalues: overrideDefaults,
      data: {
        action: '!createOverride',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      children: overrideFormBody,
      confirmText:
        'Create a tenant-specific override of [standardLabel] for [tenantFilter]? When it expires, the next baseline run removes it and the inherited configuration applies again.',
      multiPost: false,
      relatedQueryKeys,
      condition: (row) => {
        const standard = findDefinition(row.standardName)
        // An existing override is removed, not re-created.
        return Boolean(standard) && row.sourceTemplate !== 'Tenant Override'
      },
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Remove Tenant Override',
      type: 'POST',
      url: '/api/ExecBaselineOverride',
      icon: <CippIcons.LayersClear />,
      color: 'error',
      hideBulk: true,
      data: {
        action: '!deleteOverride',
        tenantFilter: 'tenantFilter',
        standard: 'standardName',
      },
      confirmText:
        'Remove the tenant override on [standardLabel] for [tenantFilter]? The tenant falls back to the configuration inherited from the wider baseline on the next run.',
      multiPost: false,
      relatedQueryKeys,
      condition: (row) => row.sourceTemplate === 'Tenant Override',
      hideCondition: (row) => isManualTaskRow(row),
    },
  ]

  const standardActions = [
    {
      label: 'Deploy To All Tenants',
      type: 'POST',
      url: '/api/ExecBaselineRun',
      onSuccess: trackRun,
      icon: <CippIcons.PlayArrow />,
      color: 'success',
      data: {
        mode: '!oneoff',
        tenantFilter: '!AllTenants',
        standard: 'standardName',
      },
      confirmText:
        'Deploy [standardLabel] to every applicable tenant from its configured expected value? Accepted and suppressed deviations are left untouched.',
      multiPost: false,
      relatedQueryKeys,
      // Manual tasks have nothing to deploy - operators complete them instead.
      hideCondition: (row) => isManualTaskRow(row),
    },
    {
      label: 'Mark Task Complete (All Tenants)',
      type: 'POST',
      url: '/api/ExecUpdateBaselineDeviation',
      icon: <CippIcons.TaskAlt />,
      color: 'success',
      data: {
        action: '!CompleteTask',
        tenantFilter: '!AllTenants',
        standard: 'standardName',
      },
      confirmText:
        'Mark the manual task [standardLabel] as completed for every applicable tenant? Each tenant raises it again on the configured recurrence.',
      multiPost: false,
      relatedQueryKeys,
      hideCondition: (row) => !isManualTaskRow(row),
    },
    {
      label: 'Compare All Tenants',
      type: 'POST',
      url: '/api/ExecBaselineRun',
      onSuccess: trackRun,
      icon: <CippIcons.Compare />,
      color: 'info',
      data: {
        mode: '!compare',
        tenantFilter: '!AllTenants',
        standard: 'standardName',
      },
      confirmText:
        'Run a compare-only pass of [standardLabel] on every tenant? No changes will be made.',
      multiPost: false,
      relatedQueryKeys,
    },
    {
      label: 'Edit Baseline',
      link: '/tenant/baselines/template?id=[templateId]',
      pinned: true,
      icon: <CippIcons.Edit />,
      color: 'success',
      target: '_self',
      hideCondition: (row) => !row.templateId,
    },
  ]

  const tenantOffCanvas = {
    size: 'md',
    title: 'Standard Details',
    contentPadding: 0,
    children: (row) => {
      // The offcanvas renders with an empty row until one is selected. Rows without
      // collected data (No Data) have nothing to diff against.
      // Per-property drift comes from the ENGINE's persisted diff - the frontend never
      // re-derives compares, so $anyOf/hard-compare/acceptance semantics live in exactly
      // one place. A diff Property may be a nested dot-path under a card's path.
      const diffEntries = Array.isArray(row.diff)
        ? row.diff
        : row.diff
          ? [row.diff]
          : []
      const hasDiffAt = (path) =>
        diffEntries.some(
          (entry) =>
            entry?.Property === path || entry?.Property?.startsWith(`${path}.`)
        )
      // Display flattening only (never comparison): big policies like CA render each
      // sub-object as its own card (conditions.users, conditions.applications, ...)
      // instead of one unreadable JSON blob. Empty-vs-empty cards are skipped unless
      // the engine flagged drift there.
      // A literal property name wins over dot-path traversal: policy names routinely
      // contain dots ("... - v3.0"), and splitting those would resolve to nothing.
      const getPath = (source, path) => {
        if (
          source &&
          typeof source === 'object' &&
          Object.prototype.hasOwnProperty.call(source, path)
        ) {
          return source[path]
        }
        return path
          .split('.')
          .reduce((acc, key) => (acc == null ? acc : acc[key]), source)
      }
      const isPlainObject = (value) =>
        value && typeof value === 'object' && !Array.isArray(value)
      const isEmptyish = (value) =>
        value == null ||
        (Array.isArray(value) && value.length === 0) ||
        (isPlainObject(value) && Object.keys(value).length === 0)
      // Expand every sub-object down to its leaves (scalars/arrays), so acceptance is
      // exactly one setting: accepting conditions.users.excludeUsers never tolerates a
      // change to includeUsers. Empty-vs-empty leaves are hidden below, keeping the
      // card list compact despite the depth.
      const buildCardPaths = (value, prefix = '') =>
        Object.keys(value ?? {}).flatMap((key) => {
          const child = value[key]
          const path = prefix ? `${prefix}.${key}` : key
          return isPlainObject(child) ? buildCardPaths(child, path) : [path]
        })
      const cardPaths = buildCardPaths(row.expectedValue).filter(
        (path) =>
          hasDiffAt(path) ||
          !(
            isEmptyish(getPath(row.expectedValue, path)) &&
            isEmptyish(getPath(row.currentValue, path))
          )
      )
      const differences = cardPaths.filter(hasDiffAt)
      // Drift first: the whole point of opening the offcanvas is seeing what's wrong -
      // deviating cards render before compliant ones (stable within each group).
      const orderedCardPaths = [...cardPaths].sort(
        (a, b) => Number(hasDiffAt(b)) - Number(hasDiffAt(a))
      )
      // Settings-catalog diffs key on friendly setting LABELS, not object paths - any
      // diff entry that maps to no expected-value path renders as its own card, valued
      // straight from the engine's diff.
      const unmatchedDiffEntries = diffEntries.filter(
        (entry) =>
          entry?.Property &&
          !cardPaths.some(
            (path) =>
              entry.Property === path || entry.Property.startsWith(`${path}.`)
          )
      )
      const properties = [
        { label: 'Standard', value: row.standardLabel },
        {
          label: 'State',
          value: row.status,
          color: deviationColors[row.status],
        },
        { label: 'Impact', value: row.impact },
        { label: 'Stage', value: row.stage },
        { label: 'Configured By', value: row.sourceTemplate },
        {
          label: 'Last Run',
          // The newest run's logs are one click away at the top of the drawer; the
          // per-run buttons further down cover older runs. history is newest-first.
          value: row.lastRun ? (
            <Stack
              component="span"
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center', justifyContent: 'flex-end' }}
            >
              <span>{parseCippDate(row.lastRun).toLocaleString()}</span>
              <StandardRunHistory
                tenantFilter={row.tenantFilter}
                standardName={row.standardName}
              >
                {(runs) =>
                  runs[0]?.runId && (
                    <CippApiLogsDrawer
                      baselineRunFilter={runs[0].runId}
                      tenantFilter={row.tenantFilter}
                      buttonText="View Logs"
                      title={`Run ${String(runs[0].runId).slice(0, 8)} - Logs`}
                      size="small"
                      sx={{
                        fontSize: '0.75rem',
                        p: 0,
                        minWidth: 0,
                        textTransform: 'none',
                      }}
                    />
                  )
                }
              </StandardRunHistory>
            </Stack>
          ) : (
            'N/A'
          ),
        },
      ]
      if (row.deviationReason) {
        properties.push({
          label: 'Deviation Reason',
          value: row.deviationReason,
        })
        properties.push({ label: 'Set By', value: row.deviationBy })
        properties.push({
          label: 'Expires',
          value: row.deviationExpires
            ? parseCippDate(row.deviationExpires).toLocaleDateString()
            : 'Never',
        })
      }
      if (row.sourceTemplate === 'Tenant Override' && row.overrideReason) {
        const overrideExpired =
          row.overrideExpires && Number(row.overrideExpires) * 1000 <= Date.now()
        properties.push({ label: 'Override Reason', value: row.overrideReason })
        properties.push({ label: 'Override Set By', value: row.overrideBy })
        properties.push({
          label: 'Override Expires',
          value: row.overrideExpires
            ? `${parseCippDate(row.overrideExpires).toLocaleDateString()}${
                overrideExpired ? ' (expired - removed on the next run)' : ''
              }`
            : 'Never',
          ...(overrideExpired ? { color: 'warning' } : {}),
        })
      }
      if (row.pendingVerification) {
        properties.push({
          label: 'Verification',
          value: 'Remediated - awaiting next run',
          color: 'info',
        })
      }

      return (
        <Stack spacing={0}>
          {propertyList(properties)}
          <Stack spacing={2} sx={{ p: 2 }}>
            {findDefinition(row.standardName)?.helpText && (
              <Typography variant="body2" color="text.secondary">
                {findDefinition(row.standardName).helpText}
              </Typography>
            )}
            {row.status === 'Conflict' && (
              <Alert severity="error">
                Two baselines configure this standard at the same assignment
                level with different settings, so CIPP cannot know which one is
                intended - nothing is compared or fixed until you edit one of
                the baselines below.
              </Alert>
            )}
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Effective Configuration
            </Typography>
            {(row.inheritance ?? []).map((tier) => (
              <Box
                key={tier.templateName}
                sx={{
                  p: 1.5,
                  borderRadius: '12px',
                  border: '1px solid',
                  borderColor: tier.effective ? 'primary.main' : 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between"
                  }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600 }}
                      noWrap
                    >
                      {tier.templateName}
                    </Typography>
                    <Typography variant="caption" sx={{
                      color: "text.secondary"
                    }}>
                      Assigned to: {tier.assignedTo}
                    </Typography>
                  </Box>
                  {tier.effective && (
                    <Chip size="small" color="primary" label="Effective" />
                  )}
                </Stack>
                {tier.remediateEnabled !== undefined && (
                  <Stack
                    direction="row"
                    spacing={1}
                    useFlexGap
                    sx={{
                      flexWrap: "wrap",
                      mt: 1
                    }}>
                    <Tooltip
                      title={
                        tier.remediateEnabled
                          ? 'Drift is corrected automatically on every run'
                          : 'Drift is only reported, never corrected automatically'
                      }
                    >
                      <Chip
                        variant="outlined"
                        size="small"
                        color={tier.remediateEnabled ? 'success' : 'default'}
                        label={
                          tier.remediateEnabled
                            ? 'Auto-remediate'
                            : 'Report only'
                        }
                      />
                    </Tooltip>
                    <Tooltip
                      title={
                        tier.alertEnabled
                          ? 'An alert fires when a new deviation is detected'
                          : 'No alerts fire for deviations on this standard'
                      }
                    >
                      <Chip
                        variant="outlined"
                        size="small"
                        color={tier.alertEnabled ? 'info' : 'warning'}
                        label={
                          tier.alertEnabled
                            ? 'Alert on deviation'
                            : 'Alerts muted'
                        }
                      />
                    </Tooltip>
                    {tier.alertOnRemediate && (
                      <Tooltip title="An alert fires whenever auto-remediation corrects this standard">
                        <Chip
                          variant="outlined"
                          size="small"
                          color="info"
                          label="Alert on remediation"
                        />
                      </Tooltip>
                    )}
                  </Stack>
                )}
                {tier.value?.intuneTemplate || tier.value?.caTemplate ? (
                  <Box sx={{ mt: 1 }}>
                    <TierPolicyView
                      source={
                        templatePolicySources[
                          tier.value?.intuneTemplate
                            ? 'intuneTemplate'
                            : 'caTemplate'
                        ]
                      }
                      templateRef={
                        tier.value?.intuneTemplate ?? tier.value?.caTemplate
                      }
                    />
                  </Box>
                ) : templateIdsPolicySources[row.standardName] &&
                  Array.isArray(tier.value?.templateIds) &&
                  tier.value.templateIds.length > 0 ? (
                  <Box sx={{ mt: 1 }}>
                    <TierPolicyView
                      source={templateIdsPolicySources[row.standardName]}
                      templateRef={tier.value.templateIds}
                    />
                  </Box>
                ) : (
                  <Typography
                    variant="caption"
                    sx={{
                      fontFamily: 'monospace',
                      display: 'block',
                      mt: 0.5,
                      wordBreak: 'break-word',
                    }}
                  >
                    {JSON.stringify(tier.value)}
                  </Typography>
                )}
                {tier.effective && tier.templateName === 'Tenant Override' && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    startIcon={<CippIcons.LayersClear />}
                    sx={{ mt: 1 }}
                    onClick={() => {
                      setRemoveOverrideTarget(row)
                      removeOverrideDialog.handleOpen()
                    }}
                  >
                    Remove Override
                  </Button>
                )}
              </Box>
            ))}
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              When multiple baselines configure the same standard, the baseline
              with the most specific assignment wins.
            </Typography>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Expected vs Current
            </Typography>
            {row.currentValue ? (
              <>
                {unmatchedDiffEntries.map((entry) => {
                  const acceptedPath = row.acceptedPaths?.[entry.Property]
                  // Detect-drift cards reference a real policy in the tenant: show what
                  // it is in plain language and offer to open it, instead of a blob.
                  const policyRef =
                    detectPolicySources[row.standardName] &&
                    entry.ReceivedValue?.id
                      ? entry.ReceivedValue
                      : null
                  return (
                    <Box
                      key={entry.Property}
                      sx={{
                        p: 1.5,
                        borderRadius: '12px',
                        border: '1px solid',
                        borderColor: acceptedPath ? 'divider' : 'error.main',
                        bgcolor: 'background.paper',
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{
                          alignItems: "center",
                          justifyContent: "space-between"
                        }}>
                        <Typography
                          variant="subtitle2"
                          sx={{ fontWeight: 600, fontFamily: 'monospace' }}
                          noWrap
                        >
                          {entry.Property}
                        </Typography>
                        {acceptedPath ? (
                          <Tooltip
                            title={`${acceptedPath.reason} (${acceptedPath.by})`}
                          >
                            <Chip
                              variant="outlined"
                              size="small"
                              color={
                                acceptedPath.verdict === 'denyDelete'
                                  ? 'warning'
                                  : 'info'
                              }
                              label={
                                acceptedPath.verdict === 'denyDelete'
                                  ? 'Delete Pending'
                                  : 'Accepted'
                              }
                            />
                          </Tooltip>
                        ) : (
                          <Chip
                            variant="outlined"
                            size="small"
                            color="error"
                            label="Drift"
                          />
                        )}
                      </Stack>
                      {policyRef ? (
                        <Typography
                          variant="caption"
                          sx={{
                            display: 'block',
                            mt: 0.5,
                            color: acceptedPath
                              ? 'text.secondary'
                              : 'error.main',
                          }}
                        >
                          {policyRef.status}
                          {policyRef.policyType
                            ? ` - ${policyRef.policyType}`
                            : ''}
                          {policyRef.state ? ` - ${policyRef.state}` : ''}
                        </Typography>
                      ) : (
                        <>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              display: 'block',
                              mt: 0.5,
                              wordBreak: 'break-word',
                            }}
                          >
                            Expected: {JSON.stringify(entry.ExpectedValue)}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              display: 'block',
                              wordBreak: 'break-word',
                              color: acceptedPath
                                ? 'text.secondary'
                                : 'error.main',
                            }}
                          >
                            Current: {JSON.stringify(entry.ReceivedValue)}
                          </Typography>
                        </>
                      )}
                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        sx={{
                          flexWrap: "wrap",
                          mt: 1
                        }}>
                        {policyRef && (
                          <LivePolicyView
                            standardName={row.standardName}
                            tenantFilter={row.tenantFilter}
                            policyId={policyRef.id}
                          />
                        )}
                        {!acceptedPath && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<CippIcons.CheckCircle />}
                            onClick={() => {
                              setAcceptPathTarget({
                                ...row,
                                path: entry.Property,
                              })
                              acceptPathDialog.handleOpen()
                            }}
                          >
                            Accept this property only
                          </Button>
                        )}
                        {!acceptedPath &&
                          supportsPathDeletion(row.standardName) && (
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<CippIcons.RemoveCircle />}
                              onClick={() => {
                                setDenyPathTarget({
                                  ...row,
                                  path: entry.Property,
                                })
                                denyPathDialog.handleOpen()
                              }}
                            >
                              Deny & queue deletion
                            </Button>
                          )}
                      </Stack>
                    </Box>
                  );
                })}
                {orderedCardPaths.map((key) => {
                  const drifted = differences.includes(key)
                  const acceptedPath = row.acceptedPaths?.[key]
                  // Detect-drift cards reference a real policy in the tenant: show what
                  // it is in plain language and offer to open it, instead of a blob.
                  const cardCurrent = getPath(row.currentValue, key)
                  const policyRef =
                    detectPolicySources[row.standardName] && cardCurrent?.id
                      ? cardCurrent
                      : null
                  return (
                    <Box
                      key={key}
                      sx={{
                        p: 1.5,
                        borderRadius: '12px',
                        border: '1px solid',
                        borderColor:
                          drifted && !acceptedPath ? 'error.main' : 'divider',
                        bgcolor: 'background.paper',
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{
                          alignItems: "center",
                          justifyContent: "space-between"
                        }}>
                        <Typography
                          variant="subtitle2"
                          sx={{ fontWeight: 600, fontFamily: 'monospace' }}
                          noWrap
                        >
                          {key}
                        </Typography>
                        {acceptedPath ? (
                          <Tooltip
                            title={`${acceptedPath.reason} (${acceptedPath.by})`}
                          >
                            <Chip
                              variant="outlined"
                              size="small"
                              color={
                                acceptedPath.verdict === 'denyDelete'
                                  ? 'warning'
                                  : 'info'
                              }
                              label={
                                acceptedPath.verdict === 'denyDelete'
                                  ? 'Delete Pending'
                                  : 'Accepted'
                              }
                            />
                          </Tooltip>
                        ) : drifted ? (
                          <Chip
                            variant="outlined"
                            size="small"
                            color="error"
                            label="Drift"
                          />
                        ) : (
                          <Chip
                            variant="outlined"
                            size="small"
                            color="success"
                            label="OK"
                          />
                        )}
                      </Stack>
                      {policyRef ? (
                        <Typography
                          variant="caption"
                          sx={{
                            display: 'block',
                            mt: 0.5,
                            color: drifted ? 'error.main' : 'text.secondary',
                          }}
                        >
                          {policyRef.status}
                          {policyRef.policyType
                            ? ` - ${policyRef.policyType}`
                            : ''}
                          {policyRef.state ? ` - ${policyRef.state}` : ''}
                        </Typography>
                      ) : (
                        <>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              display: 'block',
                              mt: 0.5,
                              wordBreak: 'break-word',
                            }}
                          >
                            Expected:{' '}
                            {JSON.stringify(getPath(row.expectedValue, key))}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{
                              fontFamily: 'monospace',
                              display: 'block',
                              wordBreak: 'break-word',
                              color: drifted ? 'error.main' : 'text.secondary',
                            }}
                          >
                            Current: {JSON.stringify(cardCurrent)}
                          </Typography>
                        </>
                      )}
                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        sx={{
                          flexWrap: "wrap",
                          mt: 1
                        }}>
                        {policyRef && (
                          <LivePolicyView
                            standardName={row.standardName}
                            tenantFilter={row.tenantFilter}
                            policyId={policyRef.id}
                          />
                        )}
                        {drifted && !acceptedPath && (
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<CippIcons.CheckCircle />}
                            onClick={() => {
                              setAcceptPathTarget({ ...row, path: key })
                              acceptPathDialog.handleOpen()
                            }}
                          >
                            Accept this property only
                          </Button>
                        )}
                        {drifted &&
                          !acceptedPath &&
                          supportsPathDeletion(row.standardName) && (
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<CippIcons.RemoveCircle />}
                              onClick={() => {
                                setDenyPathTarget({ ...row, path: key })
                                denyPathDialog.handleOpen()
                              }}
                            >
                              Deny & queue deletion
                            </Button>
                          )}
                      </Stack>
                    </Box>
                  );
                })}
                {(differences.length > 0 ||
                  unmatchedDiffEntries.length > 0) && (
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    Accepting a single property tolerates only that value -
                    drift on any other property still raises a deviation.
                  </Typography>
                )}
              </>
            ) : (
              <>
                {jsonBox(row.expectedValue, true)}
                <Typography variant="caption" sx={{
                  color: "text.secondary"
                }}>
                  No data has been collected for this standard yet - this is the
                  configuration that will apply.
                </Typography>
              </>
            )}
            {(row.manual?.taskName || row.manual?.instructions) && (
              <>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 600,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                  }}
                >
                  Manual Task
                </Typography>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: '12px',
                    border: '1px solid',
                    borderColor: 'divider',
                    bgcolor: 'background.paper',
                  }}
                >
                  {row.manual.taskName && (
                    <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                      {row.manual.taskName}
                    </Typography>
                  )}
                  {row.manual.instructions && (
                    <Typography
                      variant="body2"
                      sx={{
                        color: "text.secondary",
                        mt: 0.5,
                        whiteSpace: 'pre-wrap'
                      }}>
                      {row.manual.instructions}
                    </Typography>
                  )}
                  {row.manual.documentationUrl && (
                    <Link
                      href={row.manual.documentationUrl}
                      target="_blank"
                      rel="noreferrer"
                      variant="caption"
                      sx={{ display: 'inline-block', mt: 1 }}
                    >
                      Open documentation
                    </Link>
                  )}
                  {row.manual.reopen && row.manual.reopen !== 'once' && (
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        display: 'block',
                        mt: 1
                      }}>
                      Reopens {row.manual.reopen} after completion.
                    </Typography>
                  )}
                </Box>
              </>
            )}
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Last Runs
            </Typography>
            <StandardRunHistory
              tenantFilter={row.tenantFilter}
              standardName={row.standardName}
            >
              {(runs, runsApi) =>
                runsApi.isLoading ? (
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Loading runs...
                  </Typography>
                ) : (
                  runs.map((run) => (
                    <Box
                      key={run.runId}
                      sx={{
                        p: 1.5,
                        borderRadius: '12px',
                        border: '1px solid',
                        borderColor: 'divider',
                        bgcolor: 'background.paper',
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1}
                        sx={{
                          alignItems: "center",
                          justifyContent: "space-between"
                        }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                          {parseCippDate(run.timestamp).toLocaleString()}
                        </Typography>
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                          <CippApiLogsDrawer
                            baselineRunFilter={run.runId}
                            tenantFilter={row.tenantFilter}
                            buttonText="View Logs"
                            title={`Run ${String(run.runId).slice(0, 8)} - Logs`}
                            size="small"
                            sx={{
                              fontSize: '0.75rem',
                              p: 0,
                              minWidth: 0,
                              textTransform: 'none',
                            }}
                          />
                          <Chip
                            variant="outlined"
                            size="small"
                            label={outcomeTimeline[run.outcome]?.label ?? run.outcome}
                            color={outcomeTimeline[run.outcome]?.chipColor ?? 'error'}
                          />
                        </Stack>
                      </Stack>
                      <Typography
                        variant="caption"
                        sx={{
                          color: "text.secondary",
                          display: 'block',
                          mt: 0.5
                        }}>
                        {runModeLabels[run.mode] ?? run.mode}, triggered by{' '}
                        {run.triggeredBy}
                        {run.remediated ? ', remediated' : ''}
                        {run.runCount > 1
                          ? `. Same result for ${run.runCount} runs, last ${parseCippDate(run.lastRunAt).toLocaleString()}`
                          : ''}
                      </Typography>
                      {run.detail && (
                        <Typography
                          variant="caption"
                          sx={{ display: 'block', mt: 0.5 }}
                        >
                          {run.detail}
                        </Typography>
                      )}
                      <RunDetails diff={run.diff} />
                    </Box>
                  ))
                )
              }
            </StandardRunHistory>
            <Button
              size="small"
              variant="outlined"
              startIcon={<CippIcons.EyeIcon />}
              sx={{ alignSelf: 'flex-start' }}
              onClick={() => {
                setHistoryFilters({
                  standard: row.standardName ? [row.standardName] : [],
                  outcome: [],
                  mode: [],
                  search: '',
                  days: 0,
                })
                // The tenant selector follows ?tenantFilter=, so switch through the URL.
                changeView(
                  'history',
                  row.tenantFilter !== currentTenant ? { tenantFilter: row.tenantFilter } : {}
                )
              }}
            >
              View full history
            </Button>
          </Stack>
        </Stack>
      );
    },
  }

  const standardOffCanvas = {
    size: 'lg',
    title: 'Standard Tenant Summary',
    contentPadding: 0,
    // The table hands over the row as clicked; read it back from the aggregate so the
    // drawer reflects actions taken from it.
    children: (clickedRow) => {
      const row =
        standardAggregates.find(
          (standard) => standard.standardName === clickedRow.standardName
        ) ?? clickedRow
      return (
      <Stack spacing={0}>
        {propertyList([
          { label: 'Standard', value: row.standardLabel },
          { label: 'Category', value: row.category },
          { label: 'Impact', value: row.impact },
          {
            label: 'Compliant with accepted deviations',
            value: `${row.alignedPercentage}%`,
          },
          {
            label: 'Compliant with baseline',
            value: `${row.verifiedPercentage}%`,
          },
          { label: 'Accepted Deviations', value: row.accepted },
          { label: 'License Missing', value: row.licenseMissing },
          {
            label: 'Secure Score Impact',
            value: row.secureScoreImpact
              ? `+${row.secureScoreImpact} points`
              : 'None',
          },
        ])}
        {/* A single point is just today's live score (already listed above) - the
            chart earns its space once there is an actual line to draw. */}
        {Array.isArray(row.trend) && row.trend.length > 1 && (
          <Box sx={{ px: 2, pt: 2 }}>
            <CippChartCard
              title="Compliance Trend"
              chartType="area"
              xaxisType="datetime"
              chartSeries={[
                {
                  name: 'Compliant with accepted deviations',
                  data: row.trend.map((point) => ({
                    x: new Date(`${point.date}T00:00:00`).getTime(),
                    y: point.aligned,
                  })),
                },
                {
                  name: 'Compliant with baseline',
                  data: row.trend.map((point) => ({
                    x: new Date(`${point.date}T00:00:00`).getTime(),
                    y: point.verified,
                  })),
                },
              ]}
            />
          </Box>
        )}
        <Box sx={{ p: 2 }}>
          <TenantStateList
            key={row.standardName}
            rows={row.rows ?? []}
            actions={tenantActions}
            details={tenantOffCanvas}
          />
        </Box>
      </Stack>
      )
    },
  }

  const templateActions = [
    {
      label: 'Edit Baseline',
      link: '/tenant/baselines/template?id=[GUID]',
      pinned: true,
      icon: <CippIcons.Edit />,
      color: 'success',
      target: '_self',
    },
    {
      label: 'Run Baseline Now',
      type: 'POST',
      url: '/api/ExecBaselineRun',
      onSuccess: trackRun,
      icon: <CippIcons.PlayArrow />,
      color: 'info',
      data: { mode: '!run', templateId: 'GUID' },
      children: ({ formHook, row }) => (
        <Stack spacing={2} sx={{ mt: 2 }}>
          <CippFormTemplateTenantSelector
            formControl={formHook}
            templateTenants={asOptionArray(row.assignments)}
            excludedTenants={asOptionArray(
              row.exclusions ?? row.excludedTenants
            )}
          />
        </Stack>
      ),
      confirmText:
        'Run [templateName] now? Pick a single covered tenant, or All Tenants in Template for the whole assignment. Standards in report-only stages are compared without changes. The configuration in this baseline is applied as-is: settings from other assigned baselines (even more specific ones) and tenant overrides are ignored for this run.',
      multiPost: false,
      relatedQueryKeys,
    },
    {
      label: 'Move Tenants to Next Stage',
      type: 'POST',
      url: '/api/ExecBaselineStage',
      icon: <CippIcons.ArrowForward />,
      hideBulk: true,
      condition: (row) =>
        (row.tenantStates ?? []).some((state) => state.manualAdvance),
      children: ({ formHook, row }) => (
        <Box sx={{ mt: 2 }}>
          <CippFormComponent
            type="autoComplete"
            name="tenants"
            label="Tenants awaiting approval"
            formControl={formHook}
            multiple={true}
            creatable={false}
            options={(row.tenantStates ?? [])
              .filter((state) => state.manualAdvance)
              .map((state) => ({
                label: `${state.tenantName} (stage ${state.currentStage} to ${state.nextStageName})`,
                value: state.tenantFilter,
              }))}
            validators={{ required: 'Select at least one tenant' }}
          />
        </Box>
      ),
      customDataformatter: (row, action, formData) =>
        (formData.tenants ?? []).map((tenant) => ({
          action: 'advanceStage',
          tenantFilter: tenant.value,
          templateId: row.GUID,
        })),
      confirmText:
        'Move the selected tenants of [templateName] into their next stage? Each tenant receives the standards of that stage on the next run.',
      relatedQueryKeys,
    },
  ]

  const templateOffCanvas = {
    size: 'md',
    title: 'Baseline Rollout',
    contentPadding: 0,
    children: (row) => {
      // The offcanvas renders with an empty row until one is selected.
      const tenantStates = row.tenantStates ?? []
      return (
        <Stack spacing={0}>
          {propertyList([
            { label: 'Baseline', value: row.templateName },
            { label: 'Description', value: row.description },
            { label: 'Standards', value: row.standardsCount },
            { label: 'Stages', value: (row.stageNames ?? []).join(' -> ') },
            {
              label: 'Assigned To',
              value: (row.assignedTenants ?? []).join(', '),
            },
            { label: 'Remediation', value: row.remediationPosture },
          ])}
          <Stack spacing={1.5} sx={{ p: 2 }}>
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Tenant Stage Progress
            </Typography>
            {tenantStates.length === 0 && (
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                No tenants are currently tracked in this rollout.
              </Typography>
            )}
            {tenantStates.map((state) => (
              <Box
                key={state.tenantFilter}
                sx={{
                  p: 1.5,
                  borderRadius: '12px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{
                    alignItems: "center",
                    justifyContent: "space-between"
                  }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 600 }}
                      noWrap
                    >
                      {state.tenantName}
                    </Typography>
                    <Typography variant="caption" sx={{
                      color: "text.secondary"
                    }}>
                      {state.enteredStageAt &&
                        `Entered ${parseCippDate(state.enteredStageAt).toLocaleDateString()}`}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} sx={{
                    alignItems: "center"
                  }}>
                    <Chip
                      variant="outlined"
                      size="small"
                      color={state.nextStage ? 'info' : 'success'}
                      label={`Stage ${state.currentStage} of ${state.totalStages}: ${state.stageName}`}
                    />
                    {state.manualAdvance && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CippIcons.ArrowForward />}
                        onClick={() => {
                          setAdvanceTarget({
                            tenantFilter: state.tenantFilter,
                            templateId: row.GUID,
                            templateName: row.templateName,
                            nextStageName: state.nextStageName,
                          })
                          advanceDialog.handleOpen()
                        }}
                      >
                        Move to Next Stage
                      </Button>
                    )}
                    {state.nextStage && !state.manualAdvance && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CippIcons.Refresh />}
                        onClick={() => {
                          setAdvanceTarget({
                            action: 'evaluate',
                            tenantFilter: state.tenantFilter,
                            templateId: row.GUID,
                            templateName: row.templateName,
                            nextStageName: state.nextStageName,
                          })
                          advanceDialog.handleOpen()
                        }}
                      >
                        Re-evaluate Stage
                      </Button>
                    )}
                    {state.currentStage > 1 && (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<CippIcons.ArrowBack />}
                        onClick={() => {
                          setAdvanceTarget({
                            action: 'previous',
                            tenantFilter: state.tenantFilter,
                            templateId: row.GUID,
                            templateName: row.templateName,
                          })
                          advanceDialog.handleOpen()
                        }}
                      >
                        Move Back
                      </Button>
                    )}
                  </Stack>
                </Stack>
                {state.nextStage ? (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: 'block',
                      mt: 1
                    }}>
                    Next: Stage {state.currentStage + 1} ({state.nextStageName})
                    - advances when {describeStageConditions(state.nextStage)}
                    {state.estimatedAdvanceAt
                      ? `, estimated ${parseCippDate(state.estimatedAdvanceAt).toLocaleDateString()}`
                      : ''}
                  </Typography>
                ) : (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: 'block',
                      mt: 1
                    }}>
                    Final stage - the full template is applied.
                  </Typography>
                )}
              </Box>
            ))}
          </Stack>
        </Stack>
      );
    },
  }

  const tenantFilterList = [
    {
      filterName: 'Open Deviations',
      value: [{ id: 'status', value: 'Drift' }],
      type: 'column',
    },
    {
      filterName: 'Accepted',
      value: [{ id: 'status', value: 'Accepted' }],
      type: 'column',
    },
    {
      filterName: 'Denied',
      value: [{ id: 'status', value: 'Denied - Remediate Pending' }],
      type: 'column',
    },
    {
      filterName: 'License Missing',
      value: [{ id: 'status', value: 'Skipped - No License' }],
      type: 'column',
    },
    {
      filterName: 'Tenant Overrides',
      value: [{ id: 'sourceTemplate', value: 'Tenant Override', filterFn: 'equals' }],
      type: 'column',
    },
  ]

  const standardFilterList = [
    {
      filterName: 'Has Open Deviations',
      value: [{ id: 'drift', value: 1 }],
      type: 'column',
    },
    {
      filterName: 'Has Accepted Deviations',
      value: [{ id: 'accepted', value: 1 }],
      type: 'column',
    },
    {
      filterName: 'Has License Missing',
      value: [{ id: 'licenseMissing', value: 1 }],
      type: 'column',
    },
  ]

  // Page-level view selector, shown above the score bar and table.
  const viewToggle = (
    <ToggleButtonGroup
      value={viewMode}
      exclusive
      size="small"
      onChange={(event, newViewMode) => {
        if (newViewMode !== null) changeView(newViewMode)
      }}
      sx={{
        // Four options do not fit a phone viewport on one line, so wrap below md.
        flexWrap: { xs: 'wrap', md: 'nowrap' },
        '& .MuiToggleButton-root': { py: 0.5, px: 1.5, fontSize: '0.8125rem' },
      }}
    >
      <ToggleButton value="tenant" aria-label="tenant view">
        <Tooltip
          title="All standards applicable to the selected tenant"
          placement="top"
        >
          <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
            <CippIcons.BuildingOfficeIcon
              style={{ width: 16, height: 16, marginRight: 6 }}
            />
            Tenant View
          </Box>
        </Tooltip>
      </ToggleButton>
      <ToggleButton value="standard" aria-label="standard view">
        <Tooltip
          title="Every standard aggregated across all tenants"
          placement="top"
        >
          <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
            <CippIcons.Squares2X2Icon style={{ width: 16, height: 16, marginRight: 6 }} />
            Standard View
          </Box>
        </Tooltip>
      </ToggleButton>
      <ToggleButton value="template" aria-label="template view">
        <Tooltip
          title="Baselines with their assigned tenants and stage progress"
          placement="top"
        >
          <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
            <CippIcons.RectangleStackIcon
              style={{ width: 16, height: 16, marginRight: 6 }}
            />
            Baseline View
          </Box>
        </Tooltip>
      </ToggleButton>
      <ToggleButton value="history" aria-label="historic view">
        <Tooltip
          title="Every recorded run event for the selected tenant"
          placement="top"
        >
          <Box sx={{ display: 'inline-flex', alignItems: 'center' }}>
            <CippIcons.ClockIcon style={{ width: 16, height: 16, marginRight: 6 }} />
            Historic View
          </Box>
        </Tooltip>
      </ToggleButton>
    </ToggleButtonGroup>
  )

  const modeToggle = (
    <Stack
      direction="row"
      spacing={2}
      useFlexGap
      // Takes the space the buttons beside it leave, so the countdown wraps before they do.
      sx={{ alignItems: 'center', flexWrap: 'wrap', flex: '1 1 0', minWidth: 0 }}
    >
      {viewToggle}
      <CippQueueTracker
        queueId={trackedQueueId}
        queryKey="BaselineRun"
        title="Baseline Run"
        onQueueComplete={() => {
          if (trackedRun === trackedQueueId) setTrackedRun(null)
          queryClient.invalidateQueries({
            predicate: (query) =>
              ['ListBaseline', 'CippQueue-own'].some((key) =>
                String(query.queryKey?.[0]).startsWith(key)
              ),
          })
        }}
      />
      <CippBaselineNextRun />
    </Stack>
  )

  const rolloutCard = (
    <CippButtonCard title={`Assigned Baselines - ${tenant.displayName}`}>
      {stageStates.length === 0 && (
        <Typography variant="body2" sx={{
          color: "text.secondary"
        }}>
          No baselines are assigned to this tenant.
        </Typography>
      )}
      <Grid container spacing={1.5}>
        {[...stageStates]
          .sort((a, b) =>
            String(a.templateName).localeCompare(String(b.templateName))
          )
          .map((state) => (
            <Grid key={state.templateId} size={{ xs: 12, md: 4 }}>
              <Box
                sx={{
                  p: 1.5,
                  borderRadius: '12px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Link
                    component={NextLink}
                    href={`/tenant/baselines/template?id=${state.templateId}`}
                    variant="subtitle2"
                    color="inherit"
                    underline="hover"
                    sx={{ fontWeight: 600, display: 'block' }}
                    noWrap
                  >
                    {state.templateName}
                  </Link>
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    {state.enteredStageAt &&
                      `Entered ${parseCippDate(state.enteredStageAt).toLocaleDateString()}`}
                  </Typography>
                </Box>
                <Stack
                  direction="row"
                  spacing={1}
                  useFlexGap
                  sx={{
                    alignItems: "center",
                    flexWrap: "wrap",
                    mt: 1
                  }}>
                  {state.alignedPercentage !== null && (
                    <Tooltip title="Alignment against the standards this baseline has rolled out to this tenant so far">
                      <Chip
                        variant="outlined"
                        size="small"
                        color={
                          state.alignedPercentage === 100
                            ? 'success'
                            : 'warning'
                        }
                        label={`${state.alignedPercentage}% aligned`}
                      />
                    </Tooltip>
                  )}
                  <Chip
                    variant="outlined"
                    size="small"
                    color={state.nextStage ? 'info' : 'success'}
                    label={`Stage ${state.currentStage} of ${state.totalStages}: ${state.stageName}`}
                  />
                  {!state.nextStage && (
                    <Chip
                      variant="outlined"
                      size="small"
                      color="success"
                      label="Final stage"
                    />
                  )}
                  {state.manualAdvance && (
                    <Tooltip title="The next stage requires manual approval">
                      <Chip
                        variant="outlined"
                        size="small"
                        color="warning"
                        label="Awaiting approval"
                      />
                    </Tooltip>
                  )}
                </Stack>
                {state.nextStage && (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: 'block',
                      mt: 1
                    }}>
                    Next: Stage {state.currentStage + 1} ({state.nextStageName})
                    - advances when {describeStageConditions(state.nextStage)}
                  </Typography>
                )}
                {(state.nextStage || state.currentStage > 1) && (
                  <>
                    <Box sx={{ flexGrow: 1 }} />
                    <Divider sx={{ my: 1 }} />
                    <Stack direction="row" spacing={1} sx={{
                      justifyContent: "flex-end"
                    }}>
                      {state.currentStage > 1 && (
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<CippIcons.ArrowBack />}
                          onClick={() => {
                            setAdvanceTarget({
                              action: 'previous',
                              tenantFilter: tenant.tenantId,
                              templateId: state.templateId,
                              templateName: state.templateName,
                            })
                            advanceDialog.handleOpen()
                          }}
                        >
                          Move back a stage
                        </Button>
                      )}
                      {state.manualAdvance && (
                        <Button
                          size="small"
                          variant="contained"
                          startIcon={<CippIcons.ArrowForward />}
                          onClick={() => {
                            setAdvanceTarget({
                              tenantFilter: tenant.tenantId,
                              templateId: state.templateId,
                              templateName: state.templateName,
                              nextStageName: state.nextStageName,
                            })
                            advanceDialog.handleOpen()
                          }}
                        >
                          Move to next stage ({state.nextStageName})
                        </Button>
                      )}
                      {state.nextStage && !state.manualAdvance && (
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<CippIcons.Refresh />}
                          onClick={() => {
                            setAdvanceTarget({
                              action: 'evaluate',
                              tenantFilter: tenant.tenantId,
                              templateId: state.templateId,
                              templateName: state.templateName,
                              nextStageName: state.nextStageName,
                            })
                            advanceDialog.handleOpen()
                          }}
                        >
                          Re-evaluate stage conditions
                        </Button>
                      )}
                    </Stack>
                  </>
                )}
              </Box>
            </Grid>
          ))}
      </Grid>
    </CippButtonCard>
  )

  const tenantScoreBar = (
    <CippInfoBar
      data={[
        {
          icon: <CippIcons.CheckBadgeIcon />,
          name: 'Compliant with accepted deviations',
          data: `${tenant.alignedPercentage}%`,
          color: 'success',
          toolTip: `${tenant.acceptedPercentage}% of this score comes from accepted deviations`,
        },
        {
          icon: <CippIcons.ShieldCheckIcon />,
          name: 'Compliant with baseline',
          data: `${tenant.verifiedPercentage}%`,
        },
        {
          icon: <CippIcons.ExclamationTriangleIcon />,
          name: 'Open Deviations',
          data: tenant.drift,
          color: 'error',
        },
        {
          icon: <CippIcons.Tune />,
          name: 'Tenant Overrides',
          data: overrideCount,
          color: 'info',
          toolTip: 'Standards configured by a tenant override instead of a baseline. Review them periodically.',
        },
        {
          icon: <CippIcons.Key />,
          name: 'License Missing',
          data: `${tenant.total ? Math.round((tenant.licenseMissing / tenant.total) * 100) : 0}%`,
          color: 'warning',
          toolTip: `${tenant.licenseMissing} standard${tenant.licenseMissing === 1 ? '' : 's'} excluded from scoring because the tenant lacks the license`,
        },
      ]}
    />
  )

  // The triage/override/advance dialogs are shared between the tenant layout and the
  // table page for the other views.
  const dialogs = (
    <>
      {advanceTarget && (
        <CippApiDialog
          createDialog={advanceDialog}
          title={
            {
              evaluate: 'Re-evaluate Stage',
              previous: 'Move Back a Stage',
            }[advanceTarget.action] ?? 'Move to Next Stage'
          }
          api={{
            url: '/api/ExecBaselineStage',
            type: 'POST',
            data: {
              action: `!${advanceTarget.action ?? 'advanceStage'}`,
              tenantFilter: 'tenantFilter',
              templateId: 'templateId',
            },
            confirmText:
              {
                evaluate:
                  'Check now whether [tenantFilter] meets the conditions for stage [nextStageName] of [templateName]? If they are met it moves there and receives the standards of that stage on the next run.',
                previous:
                  'Move [tenantFilter] back one stage in [templateName]? Standards from its current stage stop applying on the next run, but settings already applied stay in place. If it still meets the conditions of the stage it left, the next scheduled run moves it forward again.',
              }[advanceTarget.action] ??
              'Move [tenantFilter] into stage [nextStageName] of [templateName]? The tenant receives all standards from that stage on the next run.',
            relatedQueryKeys,
          }}
          row={advanceTarget}
        />
      )}
      {acceptPathTarget && (
        <CippApiDialog
          createDialog={acceptPathDialog}
          title="Accept Property Deviation"
          fields={[{ type: 'textField', name: 'reason', label: 'Reason' }]}
          api={{
            url: '/api/ExecUpdateBaselineDeviation',
            type: 'POST',
            data: {
              action: '!AcceptPath',
              tenantFilter: 'tenantFilter',
              standard: 'standardName',
              path: 'path',
            },
            confirmText:
              'Accept the deviation on property [path] of [standardLabel]? Drift on any other property of this standard still raises a deviation.',
            relatedQueryKeys,
          }}
          row={acceptPathTarget}
        />
      )}
      {denyPathTarget && (
        <CippApiDialog
          createDialog={denyPathDialog}
          title="Deny Deviation - Queue Deletion"
          fields={[{ type: 'textField', name: 'reason', label: 'Reason' }]}
          api={{
            url: '/api/ExecUpdateBaselineDeviation',
            type: 'POST',
            data: {
              action: '!DenyPath',
              tenantFilter: 'tenantFilter',
              standard: 'standardName',
              path: 'path',
            },
            confirmText:
              'Deny [path] of [standardLabel]? It shows as Delete Pending and is DELETED from the tenant on the next remediation run. Only this object is deleted - other deviations are untouched. This cannot be undone.',
            relatedQueryKeys,
          }}
          row={denyPathTarget}
        />
      )}
      {removeOverrideTarget && (
        <CippApiDialog
          createDialog={removeOverrideDialog}
          title="Remove Tenant Override"
          api={{
            url: '/api/ExecBaselineOverride',
            type: 'POST',
            data: {
              action: '!deleteOverride',
              tenantFilter: 'tenantFilter',
              standard: 'standardName',
            },
            confirmText:
              'Remove the tenant override on [standardLabel] for [tenantFilter]? The tenant falls back to the configuration inherited from the wider baseline on the next run.',
            relatedQueryKeys,
          }}
          row={removeOverrideTarget}
        />
      )}
    </>
  )

  // Historic view: every recorded baseline event for the tenant on an activity
  // timeline (same pattern as the manage-tenant history page). Engine runs touch
  // many standards under one run GUID, so those group into a collapsible summary
  // entry; operator events (triage, overrides, stage changes, deletions) stand on
  // their own. View Logs opens the Baselines log drawer filtered to one run.
  if (viewMode === 'history') {
    const historyEvents = (historyApi.data?.pages ?? []).flatMap(
      (page) => page?.events ?? []
    )
    const standardLabels = Object.fromEntries(
      (resolvedApi.data?.rows ?? []).map((row) => [
        row.standardName,
        row.standardLabel,
      ])
    )
    const standardOptions = Object.entries(standardLabels)
      .map(([value, label]) => ({ label: label ?? value, value }))
      .sort((a, b) => a.label.localeCompare(b.label))
    const outcomeOptions = Object.keys(outcomeTimeline).map((value) => ({
      label: outcomeTimeline[value]?.label ?? value,
      value,
    }))
    const modeOptions = Object.keys(runModeLabels).map((value) => ({
      label: runModeLabels[value],
      value,
    }))
    const windowOptions = [
      { label: 'All history', value: 0 },
      { label: 'Last 24 hours', value: 1 },
      { label: 'Last 7 days', value: 7 },
      { label: 'Last 30 days', value: 30 },
    ]
    // Standard, outcome, event type and time range are applied by the API, a page at a
    // time; search narrows the pages loaded so far.
    const searchTerm = historyFilters.search.trim().toLowerCase()
    const filteredEvents = historyEvents.filter(
      (event) =>
        !searchTerm ||
        `${event.standardLabel} ${event.outcome} ${event.detail ?? ''} ${event.triggeredBy}`
          .toLowerCase()
          .includes(searchTerm)
    )
    // Group by run GUID (newest-first order preserved); multi-event groups render
    // as one collapsible summary. Flattening to render rows up front lets the
    // timeline connector stop at the true last item.
    const runGroups = []
    const groupIndex = new Map()
    for (const event of filteredEvents) {
      const key = String(event.runId ?? 'unknown')
      if (groupIndex.has(key)) {
        runGroups[groupIndex.get(key)].events.push(event)
      } else {
        groupIndex.set(key, runGroups.length)
        runGroups.push({ runId: key, events: [event] })
      }
    }
    const renderRows = []
    for (const group of runGroups) {
      if (group.events.length === 1) {
        renderRows.push({ type: 'event', event: group.events[0] })
      } else {
        renderRows.push({ type: 'group', group })
        if (expandedRuns.has(group.runId)) {
          for (const event of group.events) {
            renderRows.push({ type: 'event', event })
          }
        }
      }
    }
    return (
      <>
        <CippHead title={pageTitle} />
        <Container maxWidth={false}>
          <Stack spacing={2}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={2}
              sx={{
                alignItems: { xs: 'stretch', md: 'center' },
                justifyContent: "space-between"
              }}>
              {modeToggle}
              <CippApiLogsDrawer
                apiFilter="Baselines"
                buttonText="View Logs"
                title="Baseline Logs"
                tenantFilter={currentTenant}
                variant="outlined"
              />
            </Stack>
            <Typography variant="body1" sx={{
              color: "text.secondary"
            }}>
              This timeline shows every recorded baseline event for{' '}
              {tenant.displayName} - runs, operator decisions, stage changes,
              and deletions.
            </Typography>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 12 }}>
                <TextField
                  fullWidth
                  label="Search Events"
                  value={historyFilters.search}
                  onChange={(event) =>
                    setHistoryFilter('search', event.target.value)
                  }
                  autoComplete="off"
                  placeholder="Search by standard, outcome, or operator..."
                  slotProps={{
                    input: {
                      startAdornment: (
                        <CippIcons.Search sx={{ mr: 1, color: 'text.secondary' }} />
                      ),
                    }
                  }}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 6 }}>
                <CippAutoComplete
                  fullWidth
                  multiple={true}
                  creatable={false}
                  label="Standard"
                  placeholder="All standards"
                  options={standardOptions}
                  value={historyFilters.standard.map((value) => ({
                    label: standardLabels[value] ?? value,
                    value,
                  }))}
                  onChange={(newValue) =>
                    setHistoryFilter(
                      'standard',
                      Array.isArray(newValue)
                        ? newValue.map((option) => option.value)
                        : []
                    )
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                <CippAutoComplete
                  fullWidth
                  multiple={true}
                  creatable={false}
                  label="Outcome"
                  placeholder="All outcomes"
                  options={outcomeOptions}
                  value={historyFilters.outcome.map((value) => ({
                    label: outcomeTimeline[value]?.label ?? value,
                    value,
                  }))}
                  onChange={(newValue) =>
                    setHistoryFilter(
                      'outcome',
                      Array.isArray(newValue)
                        ? newValue.map((option) => option.value)
                        : []
                    )
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                <CippAutoComplete
                  fullWidth
                  multiple={true}
                  creatable={false}
                  label="Event Type"
                  placeholder="All event types"
                  options={modeOptions}
                  value={historyFilters.mode.map((value) => ({
                    label: runModeLabels[value] ?? value,
                    value,
                  }))}
                  onChange={(newValue) =>
                    setHistoryFilter(
                      'mode',
                      Array.isArray(newValue)
                        ? newValue.map((option) => option.value)
                        : []
                    )
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                <CippAutoComplete
                  fullWidth
                  multiple={false}
                  creatable={false}
                  disableClearable={true}
                  label="Time Range"
                  options={windowOptions}
                  value={windowOptions.find(
                    (option) => option.value === historyFilters.days
                  )}
                  onChange={(newValue) =>
                    newValue && setHistoryFilter('days', newValue.value)
                  }
                />
              </Grid>
            </Grid>
            {historyApi.isFetching && !historyApi.isFetchingNextPage && (
              <Box
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  py: 4
                }}>
                <CircularProgress />
              </Box>
            )}
            {!historyApi.isFetching && historyEvents.length === 0 && (
              <Alert severity="info">
                No baseline events match these filters in the selected time
                range.
              </Alert>
            )}
            {!historyApi.isFetching &&
              historyEvents.length > 0 &&
              filteredEvents.length === 0 && (
                <Alert severity="info">
                  No events match the current filters.
                </Alert>
              )}
            {renderRows.length > 0 && (
              <Card sx={{ mr: 2 }}>
                <CardContent>
                  <Timeline
                    sx={{
                      [`& .MuiTimelineOppositeContent-root`]: {
                        flex: 0.2,
                        minWidth: 100,
                      },
                      [`& .MuiTimelineContent-root`]: { flex: 0.8 },
                    }}
                  >
                    {renderRows.map((row, index) => {
                      // Collapsed engine run: one summary entry with per-outcome
                      // counts; expanding reveals the individual standards below.
                      if (row.type === 'group') {
                        const group = row.group
                        const first = group.events[0]
                        const groupDate = parseCippDate(first.timestamp)
                        const outcomeCounts = {}
                        for (const groupEvent of group.events) {
                          outcomeCounts[groupEvent.outcome] =
                            (outcomeCounts[groupEvent.outcome] ?? 0) + 1
                        }
                        const severityRank = {
                          error: 4,
                          warning: 3,
                          info: 2,
                          success: 1,
                        }
                        const dotColor = group.events.reduce(
                          (worst, groupEvent) => {
                            const color =
                              outcomeTimeline[groupEvent.outcome]?.color ??
                              'grey'
                            return (severityRank[color] ?? 0) >
                              (severityRank[worst] ?? 0)
                              ? color
                              : worst
                          },
                          'grey'
                        )
                        const isOpen = expandedRuns.has(group.runId)
                        const alertedCount = group.events.filter(
                          (groupEvent) => groupEvent.alerted
                        ).length
                        return (
                          <TimelineItem key={`group-${group.runId}`}>
                            <TimelineOppositeContent
                              align="right"
                              variant="body2"
                              sx={{
                                color: "text.secondary",
                                m: 'auto 0',
                                minWidth: 100,
                                maxWidth: 100
                              }}>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  fontSize: "0.7rem"
                                }}>
                                {groupDate.toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{
                                  display: "block",
                                  fontWeight: "bold",
                                  fontSize: "0.75rem"
                                }}>
                                {groupDate.toLocaleTimeString('en-US', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  hour12: false,
                                })}
                              </Typography>
                            </TimelineOppositeContent>
                            <TimelineSeparator>
                              <TimelineDot
                                color={dotColor}
                                variant="outlined"
                                size="small"
                              >
                                {first.mode === 'compare' ? (
                                  <CippIcons.Compare />
                                ) : (
                                  <CippIcons.PlayArrow />
                                )}
                              </TimelineDot>
                              {index < renderRows.length - 1 && (
                                <TimelineConnector />
                              )}
                            </TimelineSeparator>
                            <TimelineContent sx={{ py: '8px', px: 2 }}>
                              <Stack spacing={1}>
                                <Box
                                  sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 1,
                                    flexWrap: "wrap"
                                  }}>
                                  <Chip
                                    label={
                                      runModeLabels[first.mode] ?? first.mode
                                    }
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: '0.7rem', height: 20 }}
                                  />
                                  <Tooltip title={group.runId}>
                                    <Chip
                                      label={`Run ${String(group.runId).slice(0, 8)}`}
                                      size="small"
                                      variant="outlined"
                                      sx={{ fontSize: '0.7rem', height: 20 }}
                                    />
                                  </Tooltip>
                                  {Object.entries(outcomeCounts).map(
                                    ([outcome, count]) => (
                                      <Chip
                                        key={outcome}
                                        label={`${count} ${outcomeTimeline[outcome]?.label ?? outcome}`}
                                        color={
                                          outcomeTimeline[outcome]?.chipColor ??
                                          'default'
                                        }
                                        size="small"
                                        variant="outlined"
                                        sx={{ fontSize: '0.7rem', height: 20 }}
                                      />
                                    )
                                  )}
                                  {alertedCount > 0 && (
                                    <Chip
                                      label={`${alertedCount} alert${alertedCount === 1 ? '' : 's'} sent`}
                                      color="warning"
                                      size="small"
                                      variant="outlined"
                                      sx={{ fontSize: '0.7rem', height: 20 }}
                                    />
                                  )}
                                </Box>
                                <Typography
                                  variant="body2"
                                  sx={{
                                    fontWeight: "medium",
                                    fontSize: '0.875rem'
                                  }}>
                                  Processed {group.events.length} standards in
                                  this run
                                </Typography>
                                <Box
                                  sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 2
                                  }}>
                                  <Link
                                    component="button"
                                    variant="caption"
                                    onClick={() =>
                                      toggleRunExpansion(group.runId)
                                    }
                                    sx={{
                                      textAlign: 'left',
                                      fontSize: '0.75rem',
                                    }}
                                  >
                                    {isOpen
                                      ? 'Hide the individual standards'
                                      : `View all ${group.events.length} standards`}
                                  </Link>
                                  <CippApiLogsDrawer
                                    baselineRunFilter={group.runId}
                                    tenantFilter={currentTenant}
                                    buttonText="View Logs"
                                    title={`Run ${String(group.runId).slice(0, 8)} - Logs`}
                                    size="small"
                                    sx={{
                                      fontSize: '0.75rem',
                                      p: 0,
                                      minWidth: 0,
                                      textTransform: 'none',
                                    }}
                                  />
                                </Box>
                                <Typography
                                  variant="caption"
                                  sx={{
                                    color: "text.secondary",
                                    fontSize: '0.7rem'
                                  }}>
                                  Triggered by {first.triggeredBy}
                                </Typography>
                              </Stack>
                            </TimelineContent>
                          </TimelineItem>
                        );
                      }
                      const event = row.event
                      const timelineConfig = outcomeTimeline[event.outcome] ?? {
                        color: 'grey',
                        chipColor: 'default',
                        icon: <CippIcons.InfoOutlined />,
                      }
                      const eventDate = parseCippDate(event.timestamp)
                      const eventKey = `${event.runId}-${event.standardName}-${event.outcome}-${event.timestamp}`
                      const isExpanded = expandedEvents.has(eventKey)
                      const diffEntries = event.diff
                        ? Array.isArray(event.diff)
                          ? event.diff
                          : [event.diff]
                        : []
                      return (
                        <TimelineItem key={`${eventKey}-${index}`}>
                          <TimelineOppositeContent
                            align="right"
                            variant="body2"
                            sx={{
                              color: "text.secondary",
                              m: 'auto 0',
                              minWidth: 100,
                              maxWidth: 100
                            }}>
                            <Typography
                              variant="caption"
                              sx={{
                                display: "block",
                                fontSize: "0.7rem"
                              }}>
                              {eventDate.toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </Typography>
                            <Typography
                              variant="caption"
                              sx={{
                                display: "block",
                                fontWeight: "bold",
                                fontSize: "0.75rem"
                              }}>
                              {eventDate.toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                minute: '2-digit',
                                hour12: false,
                              })}
                            </Typography>
                          </TimelineOppositeContent>
                          <TimelineSeparator>
                            <TimelineDot
                              color={timelineConfig.color}
                              variant="outlined"
                              size="small"
                            >
                              {timelineConfig.icon}
                            </TimelineDot>
                            {index < renderRows.length - 1 && (
                              <TimelineConnector />
                            )}
                          </TimelineSeparator>
                          <TimelineContent sx={{ py: '8px', px: 2 }}>
                            <Stack spacing={1}>
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 1,
                                  flexWrap: "wrap"
                                }}>
                                <Chip
                                  label={timelineConfig.label ?? event.outcome}
                                  color={timelineConfig.chipColor}
                                  size="small"
                                  variant="outlined"
                                  sx={{ fontSize: '0.7rem', height: 20 }}
                                />
                                <Chip
                                  label={
                                    runModeLabels[event.mode] ?? event.mode
                                  }
                                  size="small"
                                  variant="outlined"
                                  sx={{ fontSize: '0.7rem', height: 20 }}
                                />
                                <Tooltip title={event.runId}>
                                  <Chip
                                    label={`Run ${String(event.runId).slice(0, 8)}`}
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: '0.7rem', height: 20 }}
                                  />
                                </Tooltip>
                                {event.runCount > 1 && (
                                  <Tooltip title={`Last run ${event.lastRunId}`}>
                                    <Chip
                                      label={`Same result for ${event.runCount} runs · last ${parseCippDate(event.lastRunAt).toLocaleString()}`}
                                      size="small"
                                      variant="outlined"
                                      sx={{ fontSize: '0.7rem', height: 20 }}
                                    />
                                  </Tooltip>
                                )}
                                {event.alerted && (
                                  <Chip
                                    label="Alert sent"
                                    color="warning"
                                    size="small"
                                    variant="outlined"
                                    sx={{ fontSize: '0.7rem', height: 20 }}
                                  />
                                )}
                              </Box>
                              <Box>
                                <Typography
                                  variant="body2"
                                  sx={{
                                    fontWeight: "medium",
                                    fontSize: '0.875rem'
                                  }}>
                                  {historyEventMessage(event)}
                                </Typography>
                                <Box
                                  sx={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 2,
                                    mt: 0.5
                                  }}>
                                  <Link
                                    component="button"
                                    variant="caption"
                                    onClick={() =>
                                      toggleEventExpansion(eventKey)
                                    }
                                    sx={{
                                      textAlign: 'left',
                                      fontSize: '0.75rem',
                                    }}
                                  >
                                    {isExpanded
                                      ? 'Hide details'
                                      : 'View details'}
                                  </Link>
                                  <CippApiLogsDrawer
                                    baselineRunFilter={event.runId}
                                    tenantFilter={currentTenant}
                                    buttonText="View Logs"
                                    title={`Run ${String(event.runId).slice(0, 8)} - Logs`}
                                    size="small"
                                    sx={{
                                      fontSize: '0.75rem',
                                      p: 0,
                                      minWidth: 0,
                                      textTransform: 'none',
                                    }}
                                  />
                                </Box>
                                {isExpanded && (
                                  <Box sx={{ mt: 0.5 }}>
                                    {diffEntries.map((entry, diffIndex) => (
                                      <Typography
                                        key={entry?.Property ?? diffIndex}
                                        variant="caption"
                                        sx={{
                                          fontFamily: 'monospace',
                                          display: 'block',
                                          wordBreak: 'break-word',
                                        }}
                                      >
                                        {entry?.Property}: expected{' '}
                                        {JSON.stringify(entry?.ExpectedValue)},
                                        found{' '}
                                        {JSON.stringify(entry?.ReceivedValue)}
                                      </Typography>
                                    ))}
                                    <Typography
                                      variant="caption"
                                      sx={{
                                        fontFamily: 'monospace',
                                        display: 'block',
                                        wordBreak: 'break-word',
                                        color: 'text.secondary',
                                      }}
                                    >
                                      Run ID: {event.runId}
                                    </Typography>
                                  </Box>
                                )}
                              </Box>
                              <Typography
                                variant="caption"
                                sx={{
                                  color: "text.secondary",
                                  fontSize: '0.7rem'
                                }}>
                                Triggered by {event.triggeredBy}
                              </Typography>
                            </Stack>
                          </TimelineContent>
                        </TimelineItem>
                      );
                    })}
                  </Timeline>
                </CardContent>
              </Card>
            )}
            {historyApi.hasNextPage && (
              <Button
                variant="outlined"
                sx={{ alignSelf: 'center' }}
                disabled={historyApi.isFetchingNextPage}
                onClick={() => historyApi.fetchNextPage()}
              >
                {historyApi.isFetchingNextPage
                  ? 'Loading...'
                  : `Load more (${historyEvents.length} events loaded)`}
              </Button>
            )}
            {dialogs}
          </Stack>
        </Container>
      </>
    );
  }

  // Tenant view: custom layout so the deviation feed sits directly next to the
  // alignment table.
  if (isTenantView && isAllTenants) {
    return (
      <>
        <CippHead title={pageTitle} />
        <Container maxWidth={false}>
          <Stack spacing={2}>
            {modeToggle}
            <CippDataTable
              queryKey="ListBaselineAlignment-byStandard-tenants-table"
              title="Tenant Alignment"
              data={aggregateApi.data?.tenants ?? []}
              isFetching={aggregateApi.isFetching}
              refreshFunction={aggregateApi}
              actions={[
                {
                  label: 'View Tenant Alignment',
                  link: '/tenant/baselines/alignment?tenantFilter=[tenantFilter]',
                  icon: <CippIcons.EyeIcon />,
                  target: '_self',
                },
              ]}
              simpleColumns={[
                'displayName',
                'alignedPercentage',
                'verifiedPercentage',
                'drift',
                'accepted',
                'denied',
                'conflicts',
                'licenseMissing',
                'tenantFilter',
              ]}
            />
          </Stack>
        </Container>
      </>
    )
  }

  if (isTenantView) {
    return (
      <>
        <CippHead title={pageTitle} />
        <Container maxWidth={false}>
          <Stack spacing={2}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              spacing={2}
              sx={{
                alignItems: { xs: 'stretch', md: 'center' },
                justifyContent: "space-between"
              }}>
              {modeToggle}
              <Stack direction="row" spacing={1} sx={{
                alignItems: "center"
              }}>
                <Button
                  variant="outlined"
                  startIcon={<CippIcons.PlayArrow />}
                  onClick={runAllDialog.handleOpen}
                >
                  Run All Assigned Baselines
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<CippIcons.Tune />}
                  onClick={addOverrideDialog.handleOpen}
                >
                  Add Tenant Override
                </Button>
                <CippBaselineWhatIfReport
                  tenant={tenant}
                  stageStates={stageStates}
                  baselines={baselines}
                />
              </Stack>
            </Stack>
            {tenantScoreBar}
            {rolloutCard}
            <CippDataTable
              queryKey={`ListBaselineAlignment-${currentTenant}-standards-table`}
              title={`Applicable Standards - ${tenant.displayName}`}
              data={tenant.rows}
              isFetching={resolvedApi.isFetching}
              refreshFunction={resolvedApi}
              actions={tenantActions}
              offCanvas={tenantOffCanvas}
              offCanvasOnRowClick={true}
              filters={[...initialStatusFilter, ...tenantFilterList]}
              simpleColumns={[
                'standardLabel',
                'category',
                'stage',
                'status',
                'deviationReason',
                'deviationBy',
                'deviationAt',
                'deviationExpires',
                'sourceTemplate',
                'overrideReason',
                'overrideExpires',
                'lastRun',
              ]}
            />
            {dialogs}
            <CippApiDialog
              createDialog={runAllDialog}
              title="Run All Assigned Baselines"
              api={{
                url: '/api/ExecBaselineRun',
                onSuccess: trackRun,
                type: 'POST',
                data: { mode: '!run', tenantFilter: 'tenantFilter' },
                confirmText:
                  'Run every baseline assigned to [tenantFilter] now? Stages set to report only will report; stages set to remediate will fix drift, the same as the scheduled run.',
                relatedQueryKeys,
              }}
              row={{ tenantFilter: currentTenant }}
            />
            <CippApiDialog
              createDialog={addOverrideDialog}
              title="Add Tenant Override"
              formHook={addOverrideForm}
              api={{
                url: '/api/ExecBaselineOverride',
                type: 'POST',
                confirmText:
                  'Override a standard for [tenantFilter] only. The override replaces whatever the assigned baselines apply to that standard on this tenant, and is in effect from the next run.',
                customDataformatter: (row, action, formData) => ({
                  action: 'createOverride',
                  tenantFilter: currentTenant,
                  standard: row.standardName,
                  variables: formData.pickedVariables?.[pickedVariablesKey(row.standardName)] ?? {},
                  remediateEnabled: formData.remediateEnabled,
                  alertEnabled: formData.alertEnabled,
                  reason: formData.reason,
                  expires: formData.expires,
                }),
                relatedQueryKeys,
              }}
              row={pickedOverrideRow ?? { tenantFilter: currentTenant }}
            >
              {({ formHook, row }) => (
                <>
                  <CippFormComponent
                    type="autoComplete"
                    name="standardPick"
                    label="Standard"
                    multiple={false}
                    creatable={false}
                    options={overrideOptions}
                    formControl={formHook}
                    validators={{ required: 'Pick a standard' }}
                    required
                  />
                  {row.standardName && (
                    <Box key={row.standardName}>
                      {overrideFormBody({
                        formHook,
                        row,
                        namePrefix: `pickedVariables.${pickedVariablesKey(row.standardName)}`,
                      })}
                    </Box>
                  )}
                </>
              )}
            </CippApiDialog>
          </Stack>
        </Container>
      </>
    );
  }

  return (
    <CippTablePage
      key={viewMode}
      title={pageTitle}
      data={isTemplateView ? baselines : standardAggregates}
      isFetching={
        isTemplateView ? baselinesApi.isFetching : aggregateApi.isFetching
      }
      refreshFunction={isTemplateView ? baselinesApi : aggregateApi}
      tenantInTitle={false}
      tableFilter={
        <Stack spacing={2}>
          <Stack
            direction="row"
            sx={{
              alignItems: "center",
              justifyContent: "space-between"
            }}>
            {modeToggle}
          </Stack>
          {viewMode === 'standard' && (
            <>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <CippAutoComplete
                    fullWidth
                    multiple={false}
                    creatable={false}
                    label="Baseline"
                    options={baselineOptions}
                    value={
                      baselineOptions.find(
                        (option) => option.value === baselineId
                      ) ?? baselineOptions[0]
                    }
                    onChange={(newValue) => {
                      setBaselineIdPick(
                        newValue?.value && newValue.value !== 'all'
                          ? newValue.value
                          : null
                      )
                      setStagePick(null)
                    }}
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <CippAutoComplete
                    fullWidth
                    multiple={false}
                    creatable={false}
                    label="Stage"
                    disabled={!baselineId}
                    options={stageOptions}
                    value={
                      stageOptions.find((option) => option.value === stage) ??
                      stageOptions[0]
                    }
                    onChange={(newValue) =>
                      setStagePick(
                        newValue?.value && newValue.value !== 'all'
                          ? newValue.value
                          : null
                      )
                    }
                  />
                </Grid>
              </Grid>
              {baselineId && (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  Standards shared with another baseline are scored once per
                  tenant, so they count toward every baseline that includes
                  them.
                </Typography>
              )}
            </>
          )}
          {dialogs}
        </Stack>
      }
      actions={isTemplateView ? templateActions : standardActions}
      filters={isTemplateView ? undefined : standardFilterList}
      offCanvas={isTemplateView ? templateOffCanvas : standardOffCanvas}
      offCanvasOnRowClick={true}
      simpleColumns={
        isTemplateView
          ? [
              'baselineName',
              'standardsCount',
              'stageNames',
              'assignedTenants',
              'remediationPosture',
              'updatedAt',
            ]
          : [
              'standardLabel',
              'category',
              'impact',
              'alignedPercentage',
              'verifiedPercentage',
              'accepted',
              'drift',
              'licenseMissing',
              'totalTenants',
            ]
      }
      queryKey={`ListBaselineAlignment-${viewMode}-table`}
    />
  );
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page

