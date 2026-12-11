import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Stack,
  SvgIcon,
  Switch,
  Typography,
} from '@mui/material'
import { CippIcons } from '../../../../utils/icon-registry'
import Link from 'next/link'
import { useState } from 'react'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import tabOptions from '../tabOptions.json'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { CippFormTemplateTenantSelector } from '../../../../components/CippComponents/CippFormTemplateTenantSelector'
import { CippOffCanvas } from '../../../../components/CippComponents/CippOffCanvas'
import { CippTemplateCatalog } from '../../../../components/CippComponents/CippTemplateCatalog'
import { describeStageConditions } from '../../../../components/CippBaselines/CippBaselineWhatIfReport'
import { parseCippDate } from '../../../../utils/parse-cipp-date'
import { ApiGetCall, ApiPostCall } from '../../../../api/ApiCall'
import { CippApiResults } from '../../../../components/CippComponents/CippApiResults'
import { CippManagedBaselineSyncPreview } from '../../../../components/CippBaselines/CippManagedBaselineSyncPreview'
import { CippManagedBaselineGuideTabs } from '../../../../components/CippBaselines/CippManagedBaselineGuide'

// The API serializes single-element arrays as a bare object; the selector needs a real array.
const asOptionArray = (value) =>
  (Array.isArray(value) ? value : value ? [value] : []).filter(
    (entry) => entry && typeof entry === 'object' && entry.value
  )

const Page = () => {
  const pageTitle = 'Baselines'
  const [catalogVisible, setCatalogVisible] = useState(false)
  const [migrateVisible, setMigrateVisible] = useState(false)
  const [migrateSelected, setMigrateSelected] = useState([])
  const [migrateReportOnly, setMigrateReportOnly] = useState(true)
  const [migrateAddDetect, setMigrateAddDetect] = useState(false)
  const integrations = ApiGetCall({
    url: '/api/ListExtensionsConfig',
    queryKey: 'Integrations',
  })
  const managedEnabled =
    integrations.isSuccess &&
    integrations?.data?.CyberDrainManagedBaselines?.Enabled === true
  const migratePreview = ApiPostCall({
    onResult: (result) => {
      // Pre-select everything migratable; skipped/up-to-date rows stay untouched.
      setMigrateSelected(
        (result?.Metadata?.templates ?? [])
          .filter((template) =>
            ['Ready', 'WillUpdate'].includes(template.status)
          )
          .map((template) => template.v2Guid)
      )
    },
  })
  const migrateCommit = ApiPostCall({
    relatedQueryKeys: ['ListBaseline*'],
  })
  const openMigrate = () => {
    setMigrateVisible(true)
    migratePreview.mutate({
      url: '/api/ExecBaselineMigrate',
      data: { action: 'preview' },
    })
  }
  // A finished commit replaces the preview as the list's source, so each row shows
  // what actually happened to it.
  const migrationReport =
    migrateCommit.data?.data?.Metadata ?? migratePreview.data?.data?.Metadata
  const migrationTemplates = Array.isArray(migrationReport?.templates)
    ? migrationReport.templates
    : []
  const migrateStatusChip = {
    Ready: { color: 'info', label: 'Ready' },
    WillUpdate: { color: 'info', label: 'Will update' },
    Migrated: { color: 'success', label: 'Migrated' },
    Updated: { color: 'success', label: 'Updated' },
    UpToDate: { color: 'default', label: 'Up to date' },
    Skipped: { color: 'default', label: 'Skipped' },
    Failed: { color: 'error', label: 'Failed' },
  }

  const actions = [
    {
      label: 'Edit Baseline',
      link: '/tenant/baselines/template?id=[GUID]',
      pinned: true,
      icon: <CippIcons.Edit />,
      color: 'success',
      target: '_self',
    },
    {
      label: 'Clone & Edit Baseline',
      link: '/tenant/baselines/template?id=[GUID]&clone=true',
      icon: <CippIcons.CopyAll />,
      color: 'success',
      target: '_self',
    },
    {
      label: 'Run Baseline Now',
      type: 'POST',
      url: '/api/ExecBaselineRun',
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
      relatedQueryKeys: ['ListBaseline*'],
    },
    {
      label: 'Save to GitHub',
      type: 'POST',
      url: '/api/ExecCommunityRepo',
      icon: <CippIcons.GitHub />,
      data: { Action: 'UploadBaseline', GUID: 'GUID' },
      fields: [
        {
          label: 'Repository',
          name: 'FullName',
          type: 'select',
          api: {
            url: '/api/ListCommunityRepos',
            data: { WriteAccess: true },
            queryKey: 'CommunityRepos-Write',
            dataKey: 'Results',
            valueField: 'FullName',
            labelField: 'FullName',
          },
          multiple: false,
          creatable: false,
          required: true,
        },
        {
          label: 'Commit Message',
          name: 'Message',
          type: 'textField',
          multiline: true,
          required: true,
          rows: 4,
        },
      ],
      confirmText:
        'Save [templateName] to the selected repository? This uploads the baseline AND every CA/Intune template it references as separate files. Template packages are expanded to their current members, and tenant assignments are replaced with a placeholder.',
      condition: (row) =>
        integrations.isSuccess &&
        integrations?.data?.GitHub?.Enabled &&
        !row?.isManaged,
    },
    {
      label: 'Align with CyberDrain baseline',
      type: 'POST',
      url: '/api/ExecManagedBaseline',
      icon: <CippIcons.Sync />,
      color: 'info',
      data: { Action: '!Align', GUID: 'GUID' },
      children: ({ formHook, row }) => (
        <CippManagedBaselineSyncPreview
          formHook={formHook}
          row={row}
          action="Align"
        />
      ),
      confirmText:
        "Align [templateName] with CyberDrain's baseline? Every standard and the stage layout are replaced with CyberDrain's, and standards only you have are removed. The name, tenants, exclusions and alerting stay as they are.",
      multiPost: false,
      hideBulk: true,
      relatedQueryKeys: ['ListBaseline*', 'ListManagedBaseline*'],
      condition: (row) => managedEnabled && row?.isManaged === true,
    },
    {
      label: 'Merge with CyberDrain baseline',
      type: 'POST',
      url: '/api/ExecManagedBaseline',
      icon: <CippIcons.CompareArrows />,
      color: 'info',
      data: { Action: '!Merge', GUID: 'GUID' },
      children: ({ formHook, row }) => (
        <CippManagedBaselineSyncPreview
          formHook={formHook}
          row={row}
          action="Merge"
        />
      ),
      confirmText:
        "Merge CyberDrain's baseline into [templateName]? Standards you both have are overwritten with CyberDrain's settings and keep your remediation and alert switches. Standards only you have stay as they are.",
      multiPost: false,
      hideBulk: true,
      relatedQueryKeys: ['ListBaseline*', 'ListManagedBaseline*'],
      condition: (row) => managedEnabled && row?.isManaged === true,
    },
    {
      label: 'Delete Baseline',
      type: 'POST',
      url: '/api/RemoveBaseline',
      icon: <CippIcons.Delete />,
      color: 'error',
      data: { ID: 'GUID' },
      confirmText:
        'Delete [templateName]? Its standards stop being resolved for the assigned tenants on the next run.',
      multiPost: false,
      relatedQueryKeys: ['ListBaseline*'],
    },
  ]

  const offCanvas = {
    size: 'md',
    title: 'Baseline Details',
    contentPadding: 0,
    children: (row) => {
      const occupancy = row.occupancy ?? []
      const totalTenantsInRollout = occupancy.reduce(
        (acc, stage) => acc + stage.tenants.length,
        0
      )
      const details = (
        <Stack spacing={0}>
          <Stack
            spacing={0}
            divider={<Divider />}
            sx={{ borderBottom: '1px solid', borderColor: 'divider' }}
          >
            {[
              { label: 'Baseline', value: row.templateName },
              { label: 'Description', value: row.description },
              { label: 'Standards', value: row.standardsCount },
              { label: 'Remediation', value: row.remediationPosture },
              {
                label: 'Scheduled Runs',
                value: row.disableScheduledRuns ? 'Disabled' : 'Enabled',
              },
              {
                label: 'Last Updated',
                value: row.updatedAt
                  ? parseCippDate(row.updatedAt).toLocaleString()
                  : 'N/A',
              },
              { label: 'Updated By', value: row.updatedBy },
              ...(row.isManaged
                ? [
                    { label: 'Managed By', value: 'CyberDrain' },
                    { label: 'CyberDrain Version', value: row.managedVersion },
                  ]
                : []),
            ].map(({ label, value }) => (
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
                <Typography variant="body2" sx={{ textAlign: 'right' }}>
                  {value ?? 'N/A'}
                </Typography>
              </Box>
            ))}
          </Stack>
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
              Stage Progress
            </Typography>
            {/* The offcanvas renders with an empty row until one is selected. */}
            {occupancy.map((stage) => (
              <Box
                key={stage.stage}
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
                  <Chip
                    variant="outlined"
                    size="small"
                    color={
                      stage.stage === occupancy.length ? 'success' : 'info'
                    }
                    label={`Stage ${stage.stage}: ${stage.name}`}
                  />
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    {stage.tenants.length} tenant
                    {stage.tenants.length === 1 ? '' : 's'} -{' '}
                    {stage.standardsCount} standard
                    {stage.standardsCount === 1 ? '' : 's'}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={
                    totalTenantsInRollout
                      ? (stage.tenants.length / totalTenantsInRollout) * 100
                      : 0
                  }
                  sx={{ my: 1, borderRadius: 1 }}
                />
                {stage.tenants.length > 0 && (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: 'block'
                    }}>
                    {stage.tenants.join(', ')}
                  </Typography>
                )}
                {stage.nextAdvanceAt && (
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: 'block'
                    }}>
                    Next time-based advance out of this stage:{' '}
                    {parseCippDate(stage.nextAdvanceAt).toLocaleDateString()}
                  </Typography>
                )}
                {/* Why tenants in this stage have not advanced: the NEXT stage's
                    graduation conditions. */}
                {stage.stage < occupancy.length &&
                  (row.stages ?? [])[stage.stage] && (
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        display: 'block'
                      }}>
                      Tenants advance when{' '}
                      {describeStageConditions(row.stages[stage.stage])}.
                    </Typography>
                  )}
              </Box>
            ))}
            <Typography
              variant="caption"
              sx={{
                fontWeight: 600,
                color: 'text.secondary',
                textTransform: 'uppercase',
                letterSpacing: 0.5,
              }}
            >
              Assigned Tenants
            </Typography>
            <Stack direction="row" spacing={1} useFlexGap sx={{
              flexWrap: "wrap"
            }}>
              {(row.assignedTenants ?? []).map((assigned) => (
                <Chip
                  key={assigned}
                  variant="outlined"
                  size="small"
                  label={assigned}
                />
              ))}
            </Stack>
          </Stack>
        </Stack>
      );
      return row.isManaged && managedEnabled ? (
        <CippManagedBaselineGuideTabs key={row.GUID} guid={row.GUID}>
          {details}
        </CippManagedBaselineGuideTabs>
      ) : (
        details
      )
    },
  }

  const filterList = [
    {
      filterName: 'Synced from repository',
      value: [{ id: 'isSynced', value: 'Yes' }],
      type: 'column',
    },
    {
      filterName: 'Local changes not pushed',
      value: [{ id: 'hasLocalChanges', value: 'Yes' }],
      type: 'column',
    },
    {
      filterName: 'Not synced',
      value: [{ id: 'isSynced', value: 'No' }],
      type: 'column',
    },
    {
      filterName: 'Managed by CyberDrain',
      value: [{ id: 'isManaged', value: 'Yes' }],
      type: 'column',
    },
  ]

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl="/api/ListBaselines"
      tenantInTitle={false}
      actions={actions}
      offCanvas={offCanvas}
      offCanvasOnRowClick={true}
      cardButton={
        <>
          <Button
            component={Link}
            href="/tenant/baselines/template"
            startIcon={
              <SvgIcon fontSize="small">
                <CippIcons.AddBox />
              </SvgIcon>
            }
          >
            Add Baseline
          </Button>
          <Button
            onClick={() => setCatalogVisible(true)}
            startIcon={
              <SvgIcon fontSize="small">
                <CippIcons.CloudDownload />
              </SvgIcon>
            }
          >
            Browse Catalog
          </Button>
          <Button
            onClick={openMigrate}
            startIcon={
              <SvgIcon fontSize="small">
                <CippIcons.Upgrade />
              </SvgIcon>
            }
          >
            Migrate from Standards
          </Button>
          <CippOffCanvas
            title="Migrate from Standards"
            visible={migrateVisible}
            onClose={() => setMigrateVisible(false)}
            size="lg"
            footer={
              <Stack direction="row" spacing={2} sx={{
                justifyContent: "flex-start"
              }}>
                <Button
                  variant="contained"
                  disabled={
                    migrateSelected.length === 0 || migrateCommit.isPending
                  }
                  onClick={() =>
                    migrateCommit.mutate({
                      url: '/api/ExecBaselineMigrate',
                      data: {
                        action: 'commit',
                        templateIds: migrateSelected,
                        reportOnly: migrateReportOnly,
                        addDetectStandards: migrateAddDetect,
                      },
                    })
                  }
                >
                  Migrate {migrateSelected.length} template
                  {migrateSelected.length === 1 ? '' : 's'}
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => setMigrateVisible(false)}
                >
                  Close
                </Button>
              </Stack>
            }
          >
            <Stack spacing={2}>
              <Typography variant="body2" sx={{
                color: "text.secondary"
              }}>
                Converts your classic Standards templates (including drift
                templates) into baselines. The originals are never modified,
                but while the Baselines feature is enabled the classic
                Standards and Drift pages and their scheduled runs are turned
                off - only one engine manages your tenants at a time.
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    checked={migrateReportOnly}
                    onChange={(event) =>
                      setMigrateReportOnly(event.target.checked)
                    }
                  />
                }
                label="Import everything as report-only (recommended) - re-enable auto-remediation per standard once you have reviewed the results"
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={migrateAddDetect}
                    onChange={(event) =>
                      setMigrateAddDetect(event.target.checked)
                    }
                  />
                }
                label="Migrated drift templates should also alert on Intune and Conditional Access policies that were not created from a template"
              />
              <CippApiResults apiObject={migrateCommit} />
              {migratePreview.isPending && (
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "center",
                    py: 4
                  }}>
                  <CircularProgress />
                </Box>
              )}
              {!migratePreview.isPending && migrationTemplates.length === 0 && (
                <Alert severity="info">
                  No classic Standards templates were found to migrate.
                </Alert>
              )}
              <List sx={{ pt: 0 }}>
                {migrationTemplates.map((template) => {
                  const selectable = ['Ready', 'WillUpdate'].includes(
                    template.status
                  )
                  const chip =
                    migrateStatusChip[template.status] ??
                    migrateStatusChip.Ready
                  return (
                    <ListItem
                      key={template.v2Guid}
                      sx={{
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 1,
                        mb: 1,
                        alignItems: 'flex-start',
                      }}
                    >
                      <Checkbox
                        checked={migrateSelected.includes(template.v2Guid)}
                        disabled={!selectable}
                        onChange={() =>
                          setMigrateSelected((prev) =>
                            prev.includes(template.v2Guid)
                              ? prev.filter((id) => id !== template.v2Guid)
                              : [...prev, template.v2Guid]
                          )
                        }
                        sx={{ mt: 0.5 }}
                      />
                      <ListItemText
                        disableTypography
                        primary={
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 1,
                              flexWrap: 'wrap',
                            }}
                          >
                            <Typography
                              variant="subtitle2"
                              sx={{ fontWeight: 600 }}
                            >
                              {template.templateName || '(unnamed template)'}
                            </Typography>
                            {template.type === 'drift' && (
                              <Chip
                                label="Drift"
                                size="small"
                                color="warning"
                                variant="outlined"
                              />
                            )}
                            <Chip
                              label={chip.label}
                              size="small"
                              color={chip.color}
                              variant="outlined"
                            />
                            <Typography
                              variant="caption"
                              sx={{
                                color: "text.secondary"
                              }}
                            >
                              {template.standardsCount} standard
                              {template.standardsCount === 1 ? '' : 's'}
                            </Typography>
                          </Box>
                        }
                        secondary={
                          <Box>
                            {(template.tenants ?? []).length > 0 && (
                              <Typography
                                variant="caption"
                                sx={{
                                  color: "text.secondary",
                                  display: 'block'
                                }}>
                                Tenants: {(template.tenants ?? []).join(', ')}
                              </Typography>
                            )}
                            {template.detail && (
                              <Typography
                                variant="caption"
                                sx={{
                                  color: "text.secondary",
                                  display: 'block'
                                }}>
                                {template.detail}
                              </Typography>
                            )}
                            {(template.warnings ?? []).map((warning) => (
                              <Typography
                                key={warning}
                                variant="caption"
                                sx={{
                                  color: "warning.main",
                                  display: 'block'
                                }}>
                                {warning}
                              </Typography>
                            ))}
                          </Box>
                        }
                      />
                    </ListItem>
                  );
                })}
              </List>
            </Stack>
          </CippOffCanvas>
          <CippOffCanvas
            title="Browse Baseline Catalog"
            visible={catalogVisible}
            onClose={() => setCatalogVisible(false)}
            size="xl"
            footer={
              <Stack direction="row" spacing={2} sx={{
                justifyContent: "flex-start"
              }}>
                <Button
                  variant="outlined"
                  onClick={() => setCatalogVisible(false)}
                >
                  Close
                </Button>
              </Stack>
            }
          >
            <Box
              sx={{
                height: '100%',
                display: 'flex',
                flexDirection: 'column',
                flexGrow: 1,
              }}
            >
              <CippTemplateCatalog
                variant="drawer"
                typeFilter={['BaselineTemplate']}
                relatedQueryKeys={['ListBaseline*']}
              />
            </Box>
          </CippOffCanvas>
        </>
      }
      simpleColumns={[
        'baselineName',
        'source',
        'description',
        'standardsCount',
        'stageNames',
        'assignedTenants',
        'remediationPosture',
        'updatedAt',
        'updatedBy',
      ]}
      queryKey="ListBaselines-table"
      defaultSorting={[{ id: 'baselineName', desc: false }]}
      filters={filterList}
    />
  );
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page

