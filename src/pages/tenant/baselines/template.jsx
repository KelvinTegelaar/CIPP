import {
  Alert,
  Box,
  Button,
  ButtonGroup,
  Card,
  CardContent,
  Chip,
  Divider,
  IconButton,
  InputAdornment,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  SvgIcon,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { CippIcons } from '../../../utils/icon-registry'
import { Grid } from '@mui/system'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useRouter } from 'next/router'
import Link from 'next/link'
import { get } from 'lodash'
import { Layout as DashboardLayout } from '../../../layouts/index'
import { CippHead } from '../../../components/CippComponents/CippHead'
import CippButtonCard from '../../../components/CippCards/CippButtonCard'
import { CippPropertyListCard } from '../../../components/CippCards/CippPropertyListCard'
import CippFormComponent from '../../../components/CippComponents/CippFormComponent'
import { CippApiDialog } from '../../../components/CippComponents/CippApiDialog'
import { buildSyncedTemplateFields } from '../../../components/CippStandards/CippStandardsSideBar'
import { useDialog } from '../../../hooks/use-dialog'
import { CippFormTenantSelector } from '../../../components/CippComponents/CippFormTenantSelector'
import CippBaselineStandardItem, { copyStandardToStage } from '../../../components/CippBaselines/CippBaselineStandardItem'
import CippBaselineStandardDialog from '../../../components/CippBaselines/CippBaselineStandardDialog'
import { variableBindingProblem } from '../../../components/CippBaselines/CippBaselineStandardSettings'
import { useCustomVariableOptions } from '../../../hooks/use-custom-variables'
import { PermissionButton } from '../../../utils/permissions'
import { ApiGetCall, ApiPostCall } from '../../../api/ApiCall'
import { getCippError } from '../../../utils/get-cipp-error'
import { parseCippDate } from '../../../utils/parse-cipp-date'
import { CippApiResults } from '../../../components/CippComponents/CippApiResults'

const conditionTypeOptions = [
  { label: 'Time in previous stage', value: 'time' },
  { label: 'Tenant variable', value: 'variable' },
  { label: 'Is in tenant group', value: 'group' },
  { label: 'All previous stage items applied successfully', value: 'success' },
  { label: 'Manual approval by an operator', value: 'manual' },
]

const operatorOptions = [
  { label: 'Equals', value: 'eq' },
  { label: 'Not equals', value: 'ne' },
  { label: 'Starts with', value: 'startsWith' },
  { label: 'Does not start with', value: 'notStartsWith' },
]

const unitOptions = [
  { label: 'Days', value: 'days' },
  { label: 'Weeks', value: 'weeks' },
]

const MAX_STAGES = 20

const logicOptions = [
  { label: 'All conditions must match (AND)', value: 'and' },
  { label: 'Any condition may match (OR)', value: 'or' },
]

// Convert a stored condition into the option objects the form fields expect. Stored
// variables become their own option so prefill never depends on the variables list load.
const toConditionDefaults = (condition) => ({
  type: conditionTypeOptions.find((option) => option.value === condition.type),
  days: condition.days,
  unit: unitOptions.find(
    (option) => option.value === (condition.unit ?? 'days')
  ),
  variable: condition.variable
    ? { label: condition.variable, value: condition.variable }
    : undefined,
  operator: operatorOptions.find(
    (option) => option.value === condition.operator
  ),
  value: condition.value,
  // The stored groupName keeps the picker readable without waiting for the group list.
  group: condition.group
    ? { label: condition.groupName ?? condition.group, value: condition.group }
    : undefined,
})

// The API serializes single-element arrays as a bare object; normalize before handing
// values to the (multiple) tenant selector. Returns null when there is nothing usable
// so callers can fall back.
const toOptionArray = (value) => {
  const entries = (Array.isArray(value) ? value : value ? [value] : []).filter(
    (entry) => entry && typeof entry === 'object' && entry.value
  )
  return entries.length > 0 ? entries : null
}

const unwrapValue = (value) =>
  value && typeof value === 'object' && 'value' in value ? value.value : value

// Multi-select option arrays keep {label, value} so re-editing shows names without
// an option lookup, but shed everything else (addedFields, rawData) - persisting a
// full template object into the baseline bloats storage and the expected-value views.
const cleanVariableValue = (value) =>
  Array.isArray(value)
    ? value.map((item) =>
        item && typeof item === 'object' && 'value' in item
          ? { label: item.label ?? String(item.value), value: item.value }
          : item
      )
    : unwrapValue(value)

// One standard's saved configuration, built from its live form values. Used by the save and
// by moving a standard between stages, so a moved standard seeds exactly what a save stores.
const toStandardConfig = (instanceKey, formValues, standardConfigs) => {
  const config = formValues ?? {}
  // A standard the operator never expanded never mounts its settings fields,
  // so its variables never enter the form - serialize the SAVED variables for
  // those, or saving a large baseline would silently wipe their configuration.
  // Unwrapped either way: legacy saves stored option objects ({label, value})
  // for some variables, and passing them through verbatim keeps that debt alive.
  const savedVariables = standardConfigs?.[instanceKey]?.variables ?? {}
  return {
    standard: instanceKey.split('#')[0],
    instance: instanceKey,
    variables: Object.fromEntries(
      Object.entries(config.variables ?? savedVariables).map(([key, value]) => [
        key,
        cleanVariableValue(value),
      ])
    ),
    // Report-only unless the operator explicitly enabled remediation - a
    // missing value must never fail open into auto-fixing tenants.
    remediateEnabled: config.remediateEnabled ?? false,
    alertEnabled: config.alertEnabled ?? true,
    alertOnRemediate: config.alertOnRemediate ?? false,
  }
}

// Stable identity for a stage while it is being edited. Panels (and their forms) are
// keyed on it rather than on position, so moving a stage up or down carries its
// configuration along instead of handing it to whichever stage lands in that slot.
const newStageKey = () =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)

// The stage's own conditions are group 1; stored conditionGroups are the OR alternatives after it.
// Condition ids are unique across groups so the form keeps one flat `conditions` branch.
const toEditorConditionGroups = (stage) => {
  let conditionNumber = 0
  const conditionDefaults = {}
  const conditionGroups = [
    { logic: stage.logic, conditions: stage.conditions ?? [] },
    ...(stage.conditionGroups ?? []),
  ].map((group, groupIndex) => ({
    id: `g${groupIndex + 1}`,
    logic: logicOptions.find((option) => option.value === (group.logic ?? 'and')),
    conditionIds: (group.conditions ?? []).map((condition) => {
      conditionNumber += 1
      conditionDefaults[`c${conditionNumber}`] = toConditionDefaults(condition)
      return `c${conditionNumber}`
    }),
  }))
  return { conditionGroups, conditionDefaults }
}

const buildEditorStages = (templateDefinition) =>
  (
    templateDefinition?.stages ?? [
      { name: 'Default', standards: [], conditions: [], logic: 'and' },
    ]
  ).map((stage, index) => ({
    key: newStageKey(),
    // Saved position, so the save can move tenants whose stage was removed or reordered.
    sourceStage: templateDefinition ? index + 1 : null,
    name: stage.name,
    standards: [...stage.standards],
    // Saved per-instance configuration (variables + action posture) keyed by
    // instance key, so the stage form can seed fields with what was saved.
    standardConfigs: Object.fromEntries(
      (stage.standardsConfig ?? []).map((config) => [
        config.instance ?? config.standard,
        config,
      ])
    ),
    ...toEditorConditionGroups(stage),
  }))

// One panel per stage with its own form, so the same standard configured in two stages never
// collides. Panels stay mounted (hidden) so switching tabs keeps configuration.
const StagePanel = ({
  stageIndex,
  stage,
  hidden,
  onStageNameChange,
  onRemoveStage,
  onMoveStage,
  onOpenDialog,
  onRemoveStandard,
  onAddStandardInstance,
  onMoveStandard,
  onCopyStandard,
  moveTargets,
  otherBaseline,
  canRemoveStage,
  canMoveUp,
  canMoveDown,
  tenantsInStage,
  catalogByName,
  registerSerializer,
  onConditionCountChange,
  variableOptions,
  groupOptions,
}) => {
  const formControl = useForm({
    mode: 'onBlur',
    defaultValues: {
      groupLogic: Object.fromEntries(
        stage.conditionGroups.map((group) => [
          group.id,
          group.logic ?? logicOptions[0],
        ])
      ),
      conditions: stage.conditionDefaults,
    },
  })
  // Watch ONLY the conditions branch. A whole-form watch re-renders this panel - and
  // every standard item in it - on each keystroke in any of the standards' fields,
  // which makes the editor crawl once a few hundred standards are loaded.
  const watchConditions = useWatch({
    control: formControl.control,
    name: 'conditions',
  })
  const [expandedStandard, setExpandedStandard] = useState(null)
  const [stageMoveAnchor, setStageMoveAnchor] = useState(null)
  const [conditionGroups, setConditionGroups] = useState(
    stage.conditionGroups
  )
  const nextId = useRef(
    Object.keys(stage.conditionDefaults).length +
      stage.conditionGroups.length +
      1
  )
  const newId = (prefix) => `${prefix}${nextId.current++}`
  useEffect(() => {
    onConditionCountChange(
      stage.key,
      conditionGroups.reduce(
        (count, group) => count + group.conditionIds.length,
        0
      )
    )
  }, [conditionGroups, onConditionCountChange, stage.key])
  const updateGroup = (groupId, update) =>
    setConditionGroups((prev) =>
      prev.map((group) => (group.id === groupId ? update(group) : group))
    )

  const handleAddCondition = (groupId) => {
    const conditionId = newId('c')
    updateGroup(groupId, (group) => ({
      ...group,
      conditionIds: [...group.conditionIds, conditionId],
    }))
  }

  const handleRemoveCondition = (groupId, conditionId) => {
    updateGroup(groupId, (group) => ({
      ...group,
      conditionIds: group.conditionIds.filter((id) => id !== conditionId),
    }))
    formControl.unregister(`conditions.${conditionId}`)
  }

  const handleAddGroup = () => {
    const group = { id: newId('g'), conditionIds: [newId('c')] }
    formControl.setValue(`groupLogic.${group.id}`, logicOptions[0])
    setConditionGroups((prev) => [...prev, group])
  }

  const handleRemoveGroup = (groupId) => {
    conditionGroups
      .find((group) => group.id === groupId)
      ?.conditionIds.forEach((id) => formControl.unregister(`conditions.${id}`))
    formControl.unregister(`groupLogic.${groupId}`)
    setConditionGroups((prev) => prev.filter((group) => group.id !== groupId))
  }

  const handleRemoveStandard = (standardName) => {
    formControl.unregister(standardName)
    onRemoveStandard(stageIndex, standardName)
  }

  // The live (possibly unsaved) values travel with the standard; the target stage seeds from them.
  const handleMoveStandard = (instanceKey, targetIndex) => {
    const config = toStandardConfig(
      instanceKey,
      formControl.getValues(instanceKey),
      stage.standardConfigs
    )
    formControl.unregister(instanceKey)
    onMoveStandard(stageIndex, targetIndex, instanceKey, config)
  }

  const handleCopyStandard = (instanceKey, targetIndex) => {
    const config = toStandardConfig(
      instanceKey,
      formControl.getValues(instanceKey),
      stage.standardConfigs
    )
    onCopyStandard(
      targetIndex,
      instanceKey,
      config,
      catalogByName[instanceKey.split('#')[0]]?.multiple === true
    )
  }

  // Quick add for multi-instance standards: the new instance opens immediately so the
  // operator lands in its settings instead of hunting for it in the list.
  const handleAddStandardInstance = (standardName) => {
    const instanceKey = onAddStandardInstance(stageIndex, standardName)
    if (instanceKey) setExpandedStandard(instanceKey)
  }

  // Bulk posture: apply one action setting to every standard in this stage.
  const [bulkAnchor, setBulkAnchor] = useState(null)
  const bulkPostureOptions = [
    {
      label: 'Report only (no auto-remediation)',
      field: 'remediateEnabled',
      value: false,
    },
    {
      label: 'Automatically fix when settings drift',
      field: 'remediateEnabled',
      value: true,
    },
    { label: 'Alert on new deviation', field: 'alertEnabled', value: true },
    { label: 'No alert on new deviation', field: 'alertEnabled', value: false },
    { label: 'Alert when remediated', field: 'alertOnRemediate', value: true },
    { label: 'No alert when remediated', field: 'alertOnRemediate', value: false },
  ]
  const applyPostureToAll = (field, value) => {
    // Force the value onto every standard: dirty + touched so the form registers
    // the change even on fields the operator never interacted with.
    stage.standards.forEach((instanceKey) => {
      formControl.setValue(`${instanceKey}.${field}`, value, {
        shouldDirty: true,
        shouldTouch: true,
      })
    })
  }

  // Instance keys ('Name' or 'Name#n' for multi-instance standards) resolve to their base
  // catalog definition.
  const stageStandards = stage.standards
    .map((instanceKey) => ({
      instanceKey,
      standard: catalogByName[instanceKey.split('#')[0]],
    }))
    .filter((entry) => Boolean(entry.standard))

  // Search and posture filter. Watch only the remediate flags: a whole-form watch re-renders
  // every standard item on each keystroke.
  const [searchQuery, setSearchQuery] = useState('')
  const [postureFilter, setPostureFilter] = useState('all')
  const remediateNames = stageStandards.map(
    ({ instanceKey }) => `${instanceKey}.remediateEnabled`
  )
  const remediateValues = useWatch({
    control: formControl.control,
    name: remediateNames,
    disabled: remediateNames.length === 0,
  })
  const searchLower = searchQuery.trim().toLowerCase()
  const visibleStandards = stageStandards.map(({ instanceKey, standard }, index) => {
    const remediate = Boolean(remediateValues?.[index])
    const matchesSearch =
      !searchLower ||
      [standard.label, standard.helpText, standard.cat, ...(standard.tag ?? []), ...(standard.appliesToTest ?? [])]
        .some((text) => typeof text === 'string' && text.toLowerCase().includes(searchLower))
    const matchesPosture =
      postureFilter === 'all' || (postureFilter === 'remediate') === remediate
    return { instanceKey, remediate, visible: instanceKey === expandedStandard || (matchesSearch && matchesPosture) }
  })
  const remediateCount = visibleStandards.filter((entry) => entry.remediate).length
  const postureButtons = [
    { value: 'all', label: `All (${stageStandards.length})` },
    { value: 'remediate', label: `Auto-remediate (${remediateCount})` },
    { value: 'report', label: `Report only (${stageStandards.length - remediateCount})` },
  ]

  // Registered every render so the save handler always serializes the latest form values.
  useEffect(() => {
    registerSerializer(stage.key, () => {
      const values = formControl.getValues()
      const [primaryGroup, ...extraGroups] = conditionGroups.map((group) => ({
        logic: unwrapValue(values.groupLogic?.[group.id]) ?? 'and',
        conditions: group.conditionIds.map((conditionId) => {
          const condition = values.conditions?.[conditionId] ?? {}
          return {
            type: unwrapValue(condition.type),
            days: condition.days,
            unit: unwrapValue(condition.unit),
            variable: unwrapValue(condition.variable),
            operator: unwrapValue(condition.operator),
            value: condition.value,
            group: unwrapValue(condition.group),
            groupName: condition.group?.label ?? unwrapValue(condition.group),
          }
        }),
      }))
      return {
        name: stage.name,
        sourceStage: stage.sourceStage ?? null,
        logic: primaryGroup.logic,
        conditions: primaryGroup.conditions,
        conditionGroups: extraGroups,
        standards: stage.standards.map((instanceKey) =>
          toStandardConfig(instanceKey, values[instanceKey], stage.standardConfigs)
        ),
      }
    })
    return () => registerSerializer(stage.key, null)
  })

  return (
    <Box hidden={hidden}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={2} sx={{
          alignItems: "center"
        }}>
          <TextField
            label="Stage Name"
            size="small"
            value={stage.name}
            onChange={(event) =>
              onStageNameChange(stageIndex, event.target.value)
            }
            sx={{ maxWidth: 320 }}
          />
          {tenantsInStage && (
            <Tooltip
              title={
                tenantsInStage.length > 0
                  ? tenantsInStage.join(', ')
                  : 'No tenants are currently in this stage'
              }
            >
              <Chip
                variant="outlined"
                size="small"
                color={tenantsInStage.length > 0 ? 'info' : 'default'}
                label={`${tenantsInStage.length} tenant${tenantsInStage.length === 1 ? '' : 's'} in this stage`}
              />
            </Tooltip>
          )}
          <Box sx={{ flexGrow: 1 }} />
          {otherBaseline && (
            <>
              <Tooltip title={otherBaseline.blockedReason ?? 'Move or copy this stage to another baseline'}>
                <span>
                  <IconButton
                    aria-label="Move or copy this stage to another baseline"
                    disabled={Boolean(otherBaseline.blockedReason)}
                    onClick={(event) => setStageMoveAnchor(event.currentTarget)}
                  >
                    <CippIcons.SwapHoriz />
                  </IconButton>
                </span>
              </Tooltip>
              <Menu
                anchorEl={stageMoveAnchor}
                open={Boolean(stageMoveAnchor)}
                onClose={() => setStageMoveAnchor(null)}
              >
                {[
                  { mode: 'move', label: 'Move stage to another baseline...' },
                  { mode: 'copy', label: 'Copy stage to another baseline...' },
                ].map(({ mode, label }) => (
                  <MenuItem
                    key={mode}
                    onClick={() => {
                      setStageMoveAnchor(null)
                      otherBaseline.onOpen({ mode, stageIndex })
                    }}
                  >
                    {label}
                  </MenuItem>
                ))}
              </Menu>
            </>
          )}
          {stageIndex > 0 && (
            <>
              <Tooltip title="Move this stage up">
                <span>
                  <IconButton
                    onClick={() => onMoveStage(stageIndex, -1)}
                    disabled={!canMoveUp}
                  >
                    <CippIcons.ArrowUpward />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title="Move this stage down">
                <span>
                  <IconButton
                    onClick={() => onMoveStage(stageIndex, 1)}
                    disabled={!canMoveDown}
                  >
                    <CippIcons.ArrowDownward />
                  </IconButton>
                </span>
              </Tooltip>
            </>
          )}
          {canRemoveStage && (
            <Tooltip title="Remove this stage">
              <IconButton
                onClick={() => onRemoveStage(stageIndex)}
                color="error"
              >
                <CippIcons.Delete />
              </IconButton>
            </Tooltip>
          )}
        </Stack>

        {stageIndex === 0 ? (
          <Alert severity="info">
            Stage 1 always applies to the assigned tenants. Graduation
            conditions configure when tenants advance into the following stages.
          </Alert>
        ) : (
          <Stack spacing={2}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              Graduation conditions
            </Typography>
            <Typography variant="body2" sx={{
              color: "text.secondary"
            }}>
              A tenant advances from Stage {stageIndex} into this stage once
              the conditions below are met. Earlier stages keep applying; if
              the same standard is configured in both, this stage's settings
              win.
              {conditionGroups.length > 1 &&
                ' Meeting any one condition group is enough.'}
            </Typography>
            {conditionGroups.every((group) => group.conditionIds.length === 0) && (
              <Alert severity="error">
                Add at least one graduation condition. Use &quot;Manual approval
                by an operator&quot; to move tenants into this stage by hand.
              </Alert>
            )}
            {conditionGroups.map((conditionGroup, groupIndex) => (
              <Fragment key={conditionGroup.id}>
                {groupIndex > 0 && (
                  <Divider>
                    <Chip size="small" label="OR" />
                  </Divider>
                )}
                <Stack
                  spacing={2}
                  sx={
                    conditionGroups.length > 1
                      ? {
                          p: 2,
                          border: '1px dashed',
                          borderColor: 'divider',
                          borderRadius: 1,
                        }
                      : undefined
                  }
                >
                  {conditionGroups.length > 1 && (
                    <Stack direction="row" sx={{ alignItems: 'center' }}>
                      <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                        Condition group {groupIndex + 1}
                      </Typography>
                      {groupIndex > 0 && (
                        <Tooltip title="Remove this condition group">
                          <IconButton
                            size="small"
                            onClick={() => handleRemoveGroup(conditionGroup.id)}
                          >
                            <CippIcons.Delete fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </Stack>
                  )}
                  {conditionGroup.conditionIds.length > 1 && (
                    <Box sx={{ maxWidth: 380 }}>
                      <CippFormComponent
                        type="autoComplete"
                        name={`groupLogic.${conditionGroup.id}`}
                        label="Condition Logic"
                        formControl={formControl}
                        options={logicOptions}
                        multiple={false}
                        creatable={false}
                      />
                    </Box>
                  )}
                  {conditionGroup.conditionIds.map((conditionId) => {
                    const conditionType = get(
                      watchConditions,
                      `${conditionId}.type`
                    )?.value
                    return (
                      <Card key={conditionId} variant="outlined">
                        <CardContent>
                          <Stack spacing={2}>
                            <Stack
                              direction="row"
                              spacing={2}
                              sx={{
                                alignItems: "flex-start"
                              }}
                            >
                              <Box sx={{ flexGrow: 1 }}>
                                <CippFormComponent
                                  type="autoComplete"
                                  name={`conditions.${conditionId}.type`}
                                  label="Condition"
                                  formControl={formControl}
                                  options={conditionTypeOptions}
                                  multiple={false}
                                  creatable={false}
                                />
                              </Box>
                              <Tooltip title="Remove this condition">
                                <IconButton
                                  size="small"
                                  onClick={() =>
                                    handleRemoveCondition(conditionGroup.id, conditionId)
                                  }
                                >
                                  <CippIcons.Delete fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                            {conditionType === 'time' && (
                              <Stack
                                direction={{ xs: 'column', md: 'row' }}
                                spacing={2}
                              >
                                <Box sx={{ flex: 1 }}>
                                  <CippFormComponent
                                    type="number"
                                    name={`conditions.${conditionId}.days`}
                                    label="Duration in the previous stage"
                                    formControl={formControl}
                                  />
                                </Box>
                                <Box sx={{ flex: 1 }}>
                                  <CippFormComponent
                                    type="autoComplete"
                                    name={`conditions.${conditionId}.unit`}
                                    label="Unit"
                                    formControl={formControl}
                                    options={unitOptions}
                                    multiple={false}
                                    creatable={false}
                                  />
                                </Box>
                              </Stack>
                            )}
                            {conditionType === 'variable' && (
                              <Stack
                                direction={{ xs: 'column', md: 'row' }}
                                spacing={2}
                              >
                                <Box sx={{ flex: 1 }}>
                                  <CippFormComponent
                                    type="autoComplete"
                                    name={`conditions.${conditionId}.variable`}
                                    label="Variable"
                                    formControl={formControl}
                                    options={variableOptions}
                                    multiple={false}
                                    creatable={true}
                                  />
                                </Box>
                                <Box sx={{ flex: 1 }}>
                                  <CippFormComponent
                                    type="autoComplete"
                                    name={`conditions.${conditionId}.operator`}
                                    label="Operator"
                                    formControl={formControl}
                                    options={operatorOptions}
                                    multiple={false}
                                    creatable={false}
                                  />
                                </Box>
                                <Box sx={{ flex: 1 }}>
                                  <CippFormComponent
                                    type="textField"
                                    name={`conditions.${conditionId}.value`}
                                    label="Value"
                                    formControl={formControl}
                                  />
                                </Box>
                              </Stack>
                            )}
                            {conditionType === 'group' && (
                              <Box sx={{ maxWidth: 380 }}>
                                <CippFormComponent
                                  type="autoComplete"
                                  name={`conditions.${conditionId}.group`}
                                  label="Tenant group"
                                  formControl={formControl}
                                  options={groupOptions}
                                  multiple={false}
                                  creatable={false}
                                />
                              </Box>
                            )}
                            {conditionType === 'success' && (
                              <Typography variant="body2" sx={{
                                color: "text.secondary"
                              }}>
                                Advances when every standard from the previous stages
                                reports Compliant for the tenant.
                              </Typography>
                            )}
                            {conditionType === 'manual' && (
                              <Typography variant="body2" sx={{
                                color: "text.secondary"
                              }}>
                                An operator advances the tenant from the Alignment
                                page.
                              </Typography>
                            )}
                          </Stack>
                        </CardContent>
                      </Card>
                    );
                  })}
                  <Box>
                    <Button
                      variant="outlined"
                      size="small"
                      startIcon={<CippIcons.Add />}
                      onClick={() => handleAddCondition(conditionGroup.id)}
                    >
                      Add Condition
                    </Button>
                  </Box>
                </Stack>
              </Fragment>
            ))}
            <Box>
              <Button
                variant="outlined"
                size="small"
                startIcon={<CippIcons.Add />}
                onClick={handleAddGroup}
              >
                Add OR Condition Group
              </Button>
            </Box>
          </Stack>
        )}

        <Divider />
        <Stack direction="row" spacing={2} sx={{
          alignItems: "center"
        }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, flexGrow: 1 }}>
            Standards in this stage ({stageStandards.length})
          </Typography>
          <Button
            variant="outlined"
            endIcon={<CippIcons.ExpandMore />}
            disabled={stageStandards.length === 0}
            onClick={(event) => setBulkAnchor(event.currentTarget)}
          >
            Set all standards to
          </Button>
          <Menu
            anchorEl={bulkAnchor}
            open={Boolean(bulkAnchor)}
            onClose={() => setBulkAnchor(null)}
          >
            {bulkPostureOptions.map((option) => (
              <MenuItem
                key={option.label}
                onClick={() => {
                  applyPostureToAll(option.field, option.value)
                  setBulkAnchor(null)
                }}
              >
                {option.label}
              </MenuItem>
            ))}
          </Menu>
          <Button
            variant="outlined"
            startIcon={<CippIcons.Add />}
            onClick={() => onOpenDialog(stageIndex)}
          >
            Add Standards
          </Button>
        </Stack>
        {stageStandards.length === 0 && (
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            No standards in this stage yet. Use Add Standards to browse the
            catalog.
          </Typography>
        )}
        {stageStandards.length > 0 && (
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={2}
            useFlexGap
            sx={{ alignItems: { xs: 'stretch', sm: 'center' } }}
          >
            <TextField
              size="small"
              variant="filled"
              sx={{ width: { xs: '100%', sm: 350 } }}
              placeholder="Search..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start" sx={{ margin: '0 !important' }}>
                      <CippIcons.Search />
                    </InputAdornment>
                  ),
                  endAdornment: searchQuery && (
                    <InputAdornment position="end">
                      <Tooltip title="Clear search">
                        <IconButton
                          size="small"
                          onClick={() => setSearchQuery('')}
                          aria-label="Clear search"
                        >
                          <CippIcons.Close />
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                },
              }}
            />
            <ButtonGroup variant="outlined" color="primary" size="small" sx={{ ml: { sm: 'auto' } }}>
              <Button disabled color="primary">
                <SvgIcon fontSize="small">
                  <CippIcons.FilterAlt />
                </SvgIcon>
              </Button>
              {postureButtons.map((option) => (
                <Button
                  key={option.value}
                  variant={postureFilter === option.value ? 'contained' : 'outlined'}
                  onClick={() => setPostureFilter(option.value)}
                >
                  {option.label}
                </Button>
              ))}
            </ButtonGroup>
          </Stack>
        )}
        {stageStandards.length > 0 && !visibleStandards.some((entry) => entry.visible) && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            No standards in this stage match the search or filter.
          </Typography>
        )}
        <Stack spacing={1.5}>
          {stageStandards.map(({ instanceKey, standard }, index) => (
            // Hidden rather than unmounted, so filtered-out standards keep their unsaved settings.
            <Box key={instanceKey} hidden={!visibleStandards[index].visible}>
              <CippBaselineStandardItem
                standard={standard}
                instanceId={instanceKey}
                savedConfig={stage.standardConfigs?.[instanceKey]}
                formControl={formControl}
                expanded={expandedStandard === instanceKey}
                onToggle={() =>
                  setExpandedStandard((prev) =>
                    prev === instanceKey ? null : instanceKey
                  )
                }
                onRemove={handleRemoveStandard}
                onAddInstance={handleAddStandardInstance}
                moveTargets={moveTargets(instanceKey)}
                onMove={handleMoveStandard}
                onCopy={handleCopyStandard}
                otherBaseline={
                  otherBaseline && {
                    blockedReason: otherBaseline.blockedReason,
                    onOpen: (standard, mode) =>
                      otherBaseline.onOpen({ mode, stageIndex, standard }),
                  }
                }
              />
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}

// Moves or copies one standard, or a whole stage, into another saved baseline. The server reads and
// writes both saved baselines, which is why the editor only offers it with no unsaved changes.
const NEW_STAGE_AT_END = { label: 'New stage at the end', value: 'new:end' }

const MoveToBaselineDialog = ({ createDialog, request, source, baselines, onMoved }) => {
  const formHook = useForm({ mode: 'onChange' })
  const targetId = useWatch({ control: formHook.control, name: 'targetBaseline' })?.value
  const placement = useWatch({ control: formHook.control, name: 'placement' })?.value
  const isStage = !request?.standard
  useEffect(() => {
    // A whole stage always becomes a new stage, so it starts at the end.
    formHook.setValue('placement', isStage ? NEW_STAGE_AT_END : null)
  }, [targetId, isStage, formHook])
  const target = baselines.find((baseline) => baseline.GUID === targetId)
  const mode = request?.mode ?? 'move'
  const stageIndex = request?.stageIndex ?? 0
  const targetStages = target?.stages ?? []
  const sourceStage = source?.stages?.[stageIndex]
  // A single standard's new stage, or a copy of a stage without conditions (such as Stage 1), starts with none.
  const newStageHasConditions =
    isStage &&
    [...(sourceStage?.conditions ?? []), ...(sourceStage?.conditionGroups ?? []).flatMap((group) => group.conditions ?? [])]
      .length > 0
  const placementOptions = [
    ...(isStage
      ? []
      : targetStages.map((stage, index) => ({
          label: `Stage ${index + 1}: ${stage.name}`,
          value: `existing:${index}`,
        }))),
    NEW_STAGE_AT_END,
    // A stage with no conditions mid-baseline would stop every tenant from moving past it, so it only goes at the end.
    ...(newStageHasConditions ? targetStages : []).map((stage, index) => ({
      label: `New stage after Stage ${index + 1}: ${stage.name}`,
      value: `new:${index}`,
    })),
  ]
  const [kind] = (placement ?? '').split(':')
  const targetName = target?.templateName ?? 'the baseline you pick'
  const impact = [
    `Tenants assigned to ${targetName} will get these settings.`,
    mode === 'move' ? `Tenants assigned to ${source?.templateName} stop getting them on the next run.` : null,
    kind === 'new' && !newStageHasConditions
      ? `The new stage has no graduation conditions yet, so no tenant moves into it until you add one. ${targetName} cannot be saved again in the editor until the stage has a condition.`
      : null,
  ]
    .filter(Boolean)
    .join(' ')
  if (!request) return null
  return (
    <CippApiDialog
      createDialog={createDialog}
      title={`${mode === 'move' ? 'Move' : 'Copy'} ${request.label ?? ''} to another baseline`}
      formHook={formHook}
      row={{}}
      relatedQueryKeys={['ListBaseline*']}
      api={{
        url: '/api/ExecMoveBaselineStandards',
        type: 'POST',
        confirmText: impact,
        customDataformatter: (row, action, formData) => {
          const [chosenKind, chosenPosition] = (formData.placement?.value ?? 'new:end').split(':')
          return {
            sourceId: source?.GUID,
            targetId: formData.targetBaseline?.value,
            mode,
            ...(isStage
              ? { stage: stageIndex }
              : { standard: request.standard, sourceStage: stageIndex }),
            ...(chosenKind === 'existing'
              ? { targetStage: Number(chosenPosition) }
              : { newStage: chosenPosition === 'end' ? 'end' : Number(chosenPosition) }),
          }
        },
        onSuccess: () => mode === 'move' && onMoved(),
      }}
      fields={[
        {
          type: 'autoComplete',
          name: 'targetBaseline',
          label: 'Baseline',
          options: baselines
            .filter((baseline) => baseline.GUID !== source?.GUID)
            .map((baseline) => ({ label: baseline.templateName, value: baseline.GUID })),
          multiple: false,
          creatable: false,
          validators: { required: 'Pick a baseline' },
        },
        {
          type: 'autoComplete',
          name: 'placement',
          label: isStage ? 'Place the new stage' : 'Stage',
          options: placementOptions,
          multiple: false,
          creatable: false,
          disabled: !target,
          validators: { required: 'Pick where it goes' },
        },
      ]}
    />
  )
}

const Page = () => {
  const router = useRouter()
  const [activeStage, setActiveStage] = useState(0)
  const [loadedTemplateId, setLoadedTemplateId] = useState(null)
  // The GUID the next save updates. Null means the save CREATES a baseline (new
  // editor, or a clone before its first save); the save response's id is adopted
  // so saving twice never creates twice.
  const [saveTargetId, setSaveTargetId] = useState(null)
  // Bumped only when a different template is loaded into the editor. Keying the stage
  // panels on it (not on the template id) keeps their forms mounted across a save:
  // per-standard actions live in those forms, so a remount would reset them.
  const [editorGeneration, setEditorGeneration] = useState(0)
  const [stages, setStages] = useState(() => buildEditorStages(undefined))
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogStageIndex, setDialogStageIndex] = useState(0)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [addStageAnchor, setAddStageAnchor] = useState(null)
  const stageSerializers = useRef({})
  // Set by a reload after a move, so the editor stays on the stage it was showing.
  const [keepActiveStage, setKeepActiveStage] = useState(false)

  const definitionsApi = ApiGetCall({
    url: '/api/ListBaselineStandards',
    queryKey: 'ListBaselineStandards',
  })
  const baselinesApi = ApiGetCall({
    url: '/api/ListBaselines',
    queryKey: 'ListBaselines',
  })
  // The baseline CyberDrain delivered for a custom managed baseline request loads like a
  // clone: its content, with no save target, so the first save creates it.
  const managedRequestId = router.query.managedRequest
  const deliveredApi = ApiGetCall({
    url: '/api/ListManagedBaselineRequests',
    data: { requestId: managedRequestId, includeBaseline: true },
    queryKey: `ManagedBaselineDelivery-${managedRequestId}`,
    waiting: !!managedRequestId,
  })
  // The baseline Generate prepared from a tenant's recommendations loads the same way.
  const recommendationTenant = router.query.recommendation
  const recommendationApi = ApiGetCall({
    url: '/api/ListManagedBaselineRecommendations',
    data: { tenantFilter: recommendationTenant, draft: true },
    queryKey: `ManagedBaselineRecommendationDraft-${recommendationTenant}`,
    waiting: !!recommendationTenant,
  })
  const draftKey = managedRequestId ?? recommendationTenant
  const draftApi = managedRequestId ? deliveredApi : recommendationApi
  // Saving a baseline invalidates every baseline-related query: the baselines list (direct
  // and table), all alignment views for every tenant, and the standards catalog.
  // The save runs inside a confirm dialog so its result (including the GitHub push
  // outcome) shows there; lastSavedId drives the post-save prompt once it is closed.
  const saveDialog = useDialog()
  const [lastSavedId, setLastSavedId] = useState(null)
  const [saveProblems, setSaveProblems] = useState([])
  const allCustomVariables = useCustomVariableOptions()
  const onBaselineSaved = (result) => {
    const savedId = result?.Metadata?.id
    if (!savedId) return
    // Adopt the saved baseline: the next save updates it instead of creating a
    // duplicate, and the URL reflects it so a refresh keeps editing the same one.
    // Matching loadedTemplateId also stops the render-phase loader from
    // re-resetting the form when the refetched list arrives.
    setSaveTargetId(savedId)
    setLoadedTemplateId(savedId)
    setLastSavedId(savedId)
    setStages((prev) =>
      prev.map((stage, index) => ({ ...stage, sourceStage: index + 1 }))
    )
    setHasUnsavedChanges(false)
    // Re-baseline the form so isDirty clears after the save.
    formControl.reset(formControl.getValues())
    if (
      router.query.id !== savedId ||
      router.query.clone ||
      router.query.recommendation
    ) {
      router.replace(
        { pathname: router.pathname, query: { id: savedId } },
        undefined,
        { shallow: true }
      )
    }
  }
  // After a save, the natural next step is seeing where the tenants stand - offer a
  // no-changes check right away instead of ending the setup flow in silence.
  const runAfterSave = ApiPostCall({
    relatedQueryKeys: ['ListBaseline*'],
  })
  const customVariablesApi = ApiGetCall({
    url: '/api/ListCustomVariables',
    queryKey: 'ListCustomVariables',
  })
  // Same query key as the Edit Tenant group picker so both share one cached list.
  const tenantGroupsApi = ApiGetCall({
    url: '/api/ListTenantGroups',
    queryKey: 'AllTenantGroups',
  })
  const groupOptions = (tenantGroupsApi.data?.Results ?? []).map((group) => ({
    label: group.Name,
    value: group.Id,
  }))
  // Graduation conditions compare against CIPP custom variables; reserved tenant tokens
  // are not useful graduation signals. Creatable, so any variable name can be typed.
  const variableOptions = (customVariablesApi.data?.Results ?? [])
    .filter((variable) => variable.Type !== 'reserved')
    .map((variable) => ({ label: variable.Variable, value: variable.Variable }))

  const catalog = definitionsApi.data ?? []
  const catalogByName = Object.fromEntries(
    catalog.map((standard) => [standard.name, standard])
  )
  // Once the delivery is saved the editor follows the saved baseline, even before the
  // address has caught up with its id.
  const template =
    draftKey && !saveTargetId
      ? draftApi.data?.Results
      : (baselinesApi.data ?? []).find(
          (entry) => entry.GUID === (draftKey ? saveTargetId : router.query.id)
        )
  const isDelivery = !!template && template === draftApi.data?.Results
  // A clone isn't pushed to the source repo yet, so it drops the synced badge/option.
  const templateSource = !router.query.clone && template?.source ? template.source : null
  const templateSourceUrl = !router.query.clone ? template?.sourceUrl : null
  const templateHasLocalChanges = !router.query.clone ? template?.hasLocalChanges ?? null : null
  // Repos the user can push to; shares its queryKey with the templates list's own
  // "Save to GitHub" action so both read the same cached result.
  const writableReposApi = ApiGetCall({
    url: '/api/ListCommunityRepos',
    data: { WriteAccess: true },
    queryKey: 'CommunityRepos-Write',
  })
  const canSaveToGitHub =
    !!templateSource &&
    (writableReposApi.data?.Results ?? []).some((repo) => repo.FullName === templateSource)
  const formControl = useForm({
    mode: 'onBlur',
    defaultValues: {
      templateName: '',
      description: '',
      alertEmails: '',
      alertWebhookUrl: '',
      disableAlerts: false,
      disableScheduledRuns: false,
    },
  })
  const watchForm = useWatch({ control: formControl.control })

  // Load the selected template's content into the editor once the route is ready.
  // Render-phase reset (not an effect) so the switch happens before anything paints.
  if (template && template.GUID !== loadedTemplateId) {
    setLoadedTemplateId(template.GUID)
    setSaveTargetId(router.query.clone || isDelivery ? null : template.GUID)
    setEditorGeneration((generation) => generation + 1)
    setStages(buildEditorStages(template))
    setActiveStage(keepActiveStage ? Math.min(activeStage, Math.max((template.stages?.length ?? 1) - 1, 0)) : 0)
    setKeepActiveStage(false)
    setHasUnsavedChanges(false)
    formControl.reset({
      templateName: router.query.clone
        ? `${template.templateName} (Clone)`
        : template.templateName,
      description: template.description,
      alertEmails: template.alertEmails ?? '',
      alertWebhookUrl: template.alertWebhookUrl ?? '',
      disableAlerts: template.disableAlerts === true,
      disableScheduledRuns: template.disableScheduledRuns === true,
      // The tenant selector's own option objects round-trip verbatim through the API
      // (assignments/exclusions); older saves fall back to name-based options.
      tenantFilter:
        toOptionArray(template.assignments) ??
        (template.assignedTenants ?? []).map((value) => ({
          label: value,
          value,
        })),
      excludedTenants:
        toOptionArray(template.exclusions) ??
        (template.excludedTenants ?? []).map((value) => ({
          label: value,
          value,
        })),
    })
  }

  // Structural changes set the flag explicitly; field edits are tracked by the form itself.
  const unsavedChanges = hasUnsavedChanges || formControl.formState.isDirty

  // Moving to another baseline works on the saved copies, so it needs a saved baseline with no pending edits.
  const moveDialog = useDialog()
  const [moveRequest, setMoveRequest] = useState(null)
  const savedBaseline = saveTargetId
    ? (baselinesApi.data ?? []).find((entry) => entry.GUID === saveTargetId)
    : null
  const otherBaseline =
    savedBaseline && (baselinesApi.data ?? []).some((entry) => entry.GUID !== saveTargetId)
      ? {
          blockedReason: unsavedChanges ? 'Save this baseline first' : null,
          onOpen: (request) => {
            setMoveRequest({
              ...request,
              label: request.standard
                ? (catalogByName[request.standard.split('#')[0]]?.label ?? request.standard)
                : `Stage ${request.stageIndex + 1} (${stages[request.stageIndex]?.name})`,
            })
            moveDialog.handleOpen()
          },
        }
      : null
  // After a move the source changed on the server: reload it into the editor, the same way a different
  // baseline is loaded, so no stale stage or form state survives.
  const reloadSavedBaseline = () =>
    Promise.resolve(baselinesApi.refetch()).then(() => {
      setKeepActiveStage(true)
      setLoadedTemplateId(null)
    })

  // Warn before navigating away with unsaved changes (browser close + in-app navigation).
  const handleRouteChange = useCallback(
    (url, { shallow } = {}) => {
      // A shallow replace (adopting a saved baseline's id) keeps the page and its state.
      if (shallow) return
      if (unsavedChanges) {
        const confirmLeave = window.confirm(
          'You have unsaved changes. Are you sure you want to leave this page?'
        )
        if (!confirmLeave) {
          router.events.emit('routeChangeError')
          throw 'Route change was aborted'
        }
      }
    },
    [unsavedChanges, router]
  )

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (unsavedChanges) {
        event.preventDefault()
        event.returnValue =
          'You have unsaved changes. Are you sure you want to leave this page?'
        return event.returnValue
      }
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    router.events.on('routeChangeStart', handleRouteChange)
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload)
      router.events.off('routeChangeStart', handleRouteChange)
    }
  }, [unsavedChanges, handleRouteChange, router.events])

  const markDirty = () => {
    setHasUnsavedChanges(true)
  }

  const mutateStages = (mutator) => {
    setStages(mutator)
    markDirty()
  }

  const handleStageNameChange = (stageIndex, name) =>
    mutateStages((prev) =>
      prev.map((stage, index) =>
        index === stageIndex ? { ...stage, name } : stage
      )
    )

  const handleAddStage = () => {
    if (stages.length >= MAX_STAGES) return
    mutateStages((prev) => [
      ...prev,
      {
        key: newStageKey(),
        name: `Stage ${prev.length + 1}`,
        standards: [],
        standardConfigs: {},
        ...toEditorConditionGroups({ conditions: [{ type: 'time', days: 7 }] }),
      },
    ])
    setActiveStage(stages.length)
  }

  const handleRemoveStage = (stageIndex) => {
    mutateStages((prev) => prev.filter((_, index) => index !== stageIndex))
    setActiveStage((prev) => Math.max(0, prev - 1))
  }

  // Swap a stage with its neighbour. Stage 1 is the default stage and never moves:
  // nothing moves into its slot and it is never moved out of it.
  const handleMoveStage = (stageIndex, direction) => {
    const target = stageIndex + direction
    if (stageIndex < 1 || target < 1 || target >= stages.length) return
    mutateStages((prev) => {
      const next = [...prev]
      ;[next[stageIndex], next[target]] = [next[target], next[stageIndex]]
      return next
    })
    setActiveStage(target)
  }

  // Duplicate a stage (standards + graduation condition structure) as a new stage at the end.
  const handleCopyStage = (stageIndex) => {
    if (stages.length >= MAX_STAGES) return
    mutateStages((prev) => {
      const source = prev[stageIndex]
      return [
        ...prev,
        {
          key: newStageKey(),
          name: `${source.name} (Copy)`,
          standards: [...source.standards],
          standardConfigs: { ...source.standardConfigs },
          conditionGroups: source.conditionGroups.map((group) => ({
            ...group,
            conditionIds: [...group.conditionIds],
          })),
          conditionDefaults: { ...source.conditionDefaults },
        },
      ]
    })
    setActiveStage(stages.length)
  }

  const handleRemoveStandard = (stageIndex, standardName) =>
    mutateStages((prev) =>
      prev.map((stage, index) =>
        index === stageIndex
          ? {
              ...stage,
              standards: stage.standards.filter(
                (name) => name !== standardName
              ),
            }
          : stage
      )
    )

  const handleMoveStandard = (fromIndex, toIndex, instanceKey, config) =>
    mutateStages((prev) =>
      prev.map((stage, index) => {
        if (index === fromIndex) {
          return {
            ...stage,
            standards: stage.standards.filter((name) => name !== instanceKey),
          }
        }
        if (index === toIndex) {
          return {
            ...stage,
            standards: [...stage.standards, instanceKey],
            standardConfigs: { ...stage.standardConfigs, [instanceKey]: config },
          }
        }
        return stage
      })
    )

  const handleCopyStandard = (targetIndex, instanceKey, config, multiple) =>
    mutateStages((prev) =>
      copyStandardToStage(prev, targetIndex, instanceKey, config, multiple)
    )

  // Other stages a standard can move to. A stage already holding the same single-instance
  // standard is disabled so a move never overwrites its configuration.
  const moveTargetsFor = (stageIndex) => (instanceKey) => {
    if (stages.length < 2) return []
    const baseName = instanceKey.split('#')[0]
    const isMultiple = catalogByName[baseName]?.multiple === true
    return stages.flatMap((stage, index) =>
      index === stageIndex
        ? []
        : [
            {
              index,
              label: `Stage ${index + 1}: ${stage.name}`,
              disabled: stage.standards.some(
                (key) =>
                  key === instanceKey ||
                  (!isMultiple && key.split('#')[0] === baseName)
              ),
            },
          ]
    )
  }

  // Quick add from a staged row: appends one more instance of a multi-instance standard
  // to the given stage and returns its key so the panel can expand it straight away.
  const handleAddStandardInstance = (stageIndex, standardName) => {
    if (catalogByName[standardName]?.multiple !== true) return null
    const instanceId =
      globalThis.crypto?.randomUUID?.().slice(0, 8) ??
      Math.random().toString(36).slice(2, 10)
    const instanceKey = `${standardName}#${instanceId}`
    mutateStages((prev) =>
      prev.map((stage, index) =>
        index === stageIndex
          ? { ...stage, standards: [...stage.standards, instanceKey] }
          : stage
      )
    )
    return instanceKey
  }

  const handleToggleStandard = (standardName) =>
    mutateStages((prev) =>
      prev.map((stage, index) => {
        if (index !== dialogStageIndex) return stage
        const isMultiple = catalogByName[standardName]?.multiple === true
        if (isMultiple) {
          // Multi-instance standards: every instance gets a unique id ('Name#<id>') so
          // instances from different baselines never collide by accident - conflict
          // detection compares real identities, not positional counters.
          const instanceId =
            globalThis.crypto?.randomUUID?.().slice(0, 8) ??
            Math.random().toString(36).slice(2, 10)
          return {
            ...stage,
            standards: [...stage.standards, `${standardName}#${instanceId}`],
          }
        }
        return stage.standards.includes(standardName)
          ? {
              ...stage,
              standards: stage.standards.filter(
                (name) => name !== standardName
              ),
            }
          : { ...stage, standards: [...stage.standards, standardName] }
      })
    )

  const handleOpenDialog = (stageIndex) => {
    setDialogStageIndex(stageIndex)
    setDialogOpen(true)
  }

  const stageOccupancy = template?.occupancy ?? []

  const [conditionCounts, setConditionCounts] = useState({})
  const handleConditionCountChange = useCallback(
    (stageKey, count) =>
      setConditionCounts((prev) =>
        prev[stageKey] === count ? prev : { ...prev, [stageKey]: count }
      ),
    []
  )

  const registerSerializer = useCallback((stageKey, serialize) => {
    if (serialize) {
      stageSerializers.current[stageKey] = serialize
    } else {
      delete stageSerializers.current[stageKey]
    }
  }, [])

  const uniqueStandards = [
    ...new Set(stages.flatMap((stage) => stage.standards)),
  ]
  // Secure Score counts once per standard type, regardless of instances.
  const secureScorePotential = [
    ...new Set(uniqueStandards.map((key) => key.split('#')[0])),
  ].reduce(
    (acc, name) => acc + (catalogByName[name]?.secureScoreImpact ?? 0),
    0
  )

  // Read through to getValues: useWatch can miss the render-phase reset when the
  // baseline was already cached, which left the save button disabled until an edit.
  const steps = [
    {
      label: 'Set a baseline name',
      done: !!(
        watchForm?.templateName || formControl.getValues('templateName')
      ),
    },
    {
      label: 'Assign tenants or groups',
      done:
        (watchForm?.tenantFilter ?? formControl.getValues('tenantFilter') ?? [])
          .length > 0,
    },
    {
      label: 'Add standards to at least one stage',
      done: uniqueStandards.length > 0,
    },
    {
      label: 'Give every stage after Stage 1 a graduation condition',
      done: stages.slice(1).every((stage) => conditionCounts[stage.key] !== 0),
    },
  ]
  const isSaveDisabled = steps.some((step) => !step.done)

  const buildBaselinePayload = (dialogValues = {}) => {
    const values = formControl.getValues()
    return {
        GUID: saveTargetId ?? undefined,
        templateName: values.templateName,
        description: values.description,
        // Send the selector's option objects as-is (label/value/type) so they can be
        // stored and restored verbatim; the API reads the value for scope resolution.
        assignedTenants: (values.tenantFilter ?? []).map((entry) =>
          entry && typeof entry === 'object'
            ? { label: entry.label, value: entry.value, type: entry.type }
            : entry
        ),
        excludedTenants: (values.excludedTenants ?? []).map((entry) =>
          entry && typeof entry === 'object'
            ? { label: entry.label, value: entry.value, type: entry.type }
            : entry
        ),
        alertEmails: values.alertEmails,
        alertWebhookUrl: values.alertWebhookUrl,
        disableAlerts: values.disableAlerts === true,
        disableScheduledRuns: values.disableScheduledRuns === true,
        stages: stages.map(
          (stage) =>
            stageSerializers.current[stage.key]?.() ?? {
              name: stage.name,
              sourceStage: stage.sourceStage ?? null,
              logic: 'and',
              conditions: [],
              standards: [],
            }
        ),
        ...(dialogValues.saveToGitHub && templateSource
          ? { GitHub: { FullName: templateSource, Message: dialogValues.GitHubMessage } }
          : {}),
        // The first save of a delivery says which request it came from and which version was reviewed.
        ...(isDelivery
          ? {
              managedRequestId: template.managedRequestId,
              managedVersion: template.managedVersion,
            }
          : {}),
    }
  }
  // Save reads the stage forms without validating them, and collapsed standards never mount their
  // fields, so a field bound to a missing or wrongly typed variable is caught here instead.
  const handleSave = () => {
    const problems =
      allCustomVariables.isLoading || allCustomVariables.isError
        ? []
        : buildBaselinePayload().stages.flatMap((stage, stageIndex) =>
            stage.standards.flatMap((entry) => {
              const definition = catalogByName[entry.standard]
              return Object.entries(entry.variables).flatMap(([key, value]) => {
                const variable = definition?.variables?.[key]
                if (!['switch', 'number'].includes(variable?.type) || variable.locked) return []
                const problem = variableBindingProblem(
                  value,
                  allCustomVariables.options,
                  variable.type
                )
                return problem
                  ? [`Stage ${stageIndex + 1}, ${definition.label ?? entry.standard}, ${variable.label}: ${problem}`]
                  : []
              })
            })
          )
    setSaveProblems(problems)
    if (problems.length === 0) saveDialog.handleOpen()
  }

  const pageTitle = isDelivery
    ? managedRequestId
      ? 'Review Managed Baseline'
      : 'Review Recommended Baseline'
    : template
      ? 'Edit Baseline'
      : 'Add Baseline'

  return (
    <Box sx={{ flexGrow: 1, px: 3, maxWidth: '1900px' }}>
      <CippHead title={pageTitle} />
      <Stack spacing={2}>
        {draftKey && draftApi.isError && (
          <Alert severity="error">{getCippError(draftApi.error)}</Alert>
        )}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={{ xs: 2, sm: 4 }}
          sx={{
            justifyContent: "space-between",
            alignItems: { xs: 'stretch', sm: 'center' },
            mb: 1
          }}>
          <Stack spacing={1} sx={{ alignItems: 'flex-start' }}>
            {/* A fixed link, not router.back(): the editor is often opened from Alignment,
                and "back" should land on the Baselines list either way. */}
            <Button
              component={Link}
              href="/tenant/baselines/templates"
              color="inherit"
              size="small"
              startIcon={<CippIcons.ArrowBack fontSize="small" />}
            >
              Back to Baselines
            </Button>
            <Typography variant="h4">{pageTitle}</Typography>
          </Stack>
          <Stack
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ flexWrap: 'wrap', alignItems: 'center' }}
          >
            <PermissionButton
              requiredPermissions={['Tenant.Standards.ReadWrite']}
              variant="contained"
              color="primary"
              startIcon={<CippIcons.SaveRounded />}
              disabled={isSaveDisabled}
              onClick={handleSave}
            >
              Save Baseline
            </PermissionButton>
            <Button
              variant="outlined"
              color="primary"
              startIcon={<CippIcons.Add />}
              endIcon={<CippIcons.ExpandMore />}
              disabled={stages.length >= MAX_STAGES}
              onClick={(event) => setAddStageAnchor(event.currentTarget)}
            >
              {stages.length >= MAX_STAGES
                ? `Maximum of ${MAX_STAGES} stages reached`
                : 'Add Stage'}
            </Button>
            <Menu
              anchorEl={addStageAnchor}
              open={Boolean(addStageAnchor)}
              onClose={() => setAddStageAnchor(null)}
            >
              <MenuItem
                onClick={() => {
                  handleAddStage()
                  setAddStageAnchor(null)
                }}
              >
                <ListItemIcon>
                  <CippIcons.Add fontSize="small" />
                </ListItemIcon>
                <ListItemText>Add empty stage</ListItemText>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  handleCopyStage(activeStage)
                  setAddStageAnchor(null)
                }}
              >
                <ListItemIcon>
                  <CippIcons.ContentCopy fontSize="small" />
                </ListItemIcon>
                <ListItemText>
                  Copy currently selected stage ({stages[activeStage]?.name})
                </ListItemText>
              </MenuItem>
            </Menu>
          </Stack>
        </Stack>
        {templateSource && (
          <Box sx={{ mb: 2 }}>
            <Chip
              size="small"
              variant="outlined"
              icon={CippIcons.GitHub ? <CippIcons.GitHub /> : undefined}
              color={templateHasLocalChanges ? 'warning' : 'default'}
              label={
                templateHasLocalChanges
                  ? `Modified since last push to ${templateSource}`
                  : `Synced from ${templateSource}`
              }
              {...(templateSourceUrl
                ? {
                    component: 'a',
                    href: templateSourceUrl,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    clickable: true,
                  }
                : {})}
            />
          </Box>
        )}

        {saveProblems.length > 0 && (
          <Alert severity="error" onClose={() => setSaveProblems([])}>
            Fix these settings before saving:
            <ul style={{ margin: 0 }}>
              {saveProblems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Alert>
        )}
        {lastSavedId && !saveDialog.open && !runAfterSave.isSuccess && (
          <Alert
            severity="success"
            action={
              <Button
                color="inherit"
                size="small"
                startIcon={<CippIcons.PlayArrow />}
                disabled={runAfterSave.isPending}
                onClick={() =>
                  runAfterSave.mutate({
                    url: '/api/ExecBaselineRun',
                    data: {
                      mode: 'compare',
                      templateId: lastSavedId,
                    },
                  })
                }
              >
                Check tenants now
              </Button>
            }
          >
            Baseline saved. Want to see where the assigned tenants stand? A
            check makes no changes - results appear on the Alignment page.
            Otherwise the schedule picks it up within 12 hours.
          </Alert>
        )}
        <CippApiResults apiObject={runAfterSave} />

        <Grid container spacing={3}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={2}>
              <CippButtonCard title="Baseline Details">
                <Stack spacing={2}>
                  <CippFormComponent
                    type="textField"
                    name="templateName"
                    label="Baseline Name"
                    formControl={formControl}
                    required
                  />
                  <CippFormComponent
                    type="textField"
                    name="description"
                    label="Description"
                    formControl={formControl}
                  />
                  <CippFormTenantSelector
                    formControl={formControl}
                    name="tenantFilter"
                    label="Assigned Tenants"
                    allTenants={true}
                    includeGroups={true}
                    required={false}
                  />
                  <CippFormTenantSelector
                    formControl={formControl}
                    name="excludedTenants"
                    label="Excluded Tenants"
                    includeGroups={true}
                    required={false}
                    disableClearable={false}
                  />
                  <CippFormComponent
                    type="switch"
                    name="disableScheduledRuns"
                    label="Disable Scheduled Runs"
                    formControl={formControl}
                  />
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    With scheduled runs disabled, this baseline only executes
                    when you run it yourself - drift is not detected or
                    remediated in between.
                  </Typography>
                </Stack>
              </CippButtonCard>
              <CippButtonCard title="Alerting">
                <Stack spacing={2}>
                  <CippFormComponent
                    type="textField"
                    name="alertEmails"
                    label="Custom alert email addresses (comma separated)"
                    formControl={formControl}
                  />
                  <CippFormComponent
                    type="textField"
                    name="alertWebhookUrl"
                    label="Custom webhook URL"
                    formControl={formControl}
                  />
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    Alerts follow each standard's alert settings. Leave these
                    empty to deliver through the global CIPP notification
                    settings (email, webhook, and PSA).
                  </Typography>
                  <CippFormComponent
                    type="switch"
                    name="disableAlerts"
                    label="Disable Alerts for this baseline"
                    formControl={formControl}
                  />
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    With alerts disabled, no email, webhook, or PSA
                    notifications are sent for this baseline - deviations are
                    still detected and shown on the alignment page.
                  </Typography>
                </Stack>
              </CippButtonCard>
              <CippButtonCard title="Setup Progress">
                <Stack spacing={1}>
                  {steps.map((step) => (
                    <Stack
                      key={step.label}
                      direction="row"
                      spacing={1}
                      sx={{
                        alignItems: "center"
                      }}
                    >
                      {step.done ? (
                        <CippIcons.CheckCircle fontSize="small" color="success" />
                      ) : (
                        <CippIcons.RadioButtonUnchecked
                          fontSize="small"
                          color="disabled"
                        />
                      )}
                      <Typography
                        variant="body2"
                        color={step.done ? 'text.primary' : 'text.secondary'}
                      >
                        {step.label}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </CippButtonCard>
              <CippPropertyListCard
                title="Baseline Summary"
                align="vertical"
                showDivider={false}
                propertyItems={[
                  { label: 'Stages', value: `${stages.length}` },
                  {
                    label: 'Standards across all stages',
                    value: `${uniqueStandards.length}`,
                  },
                  {
                    label: 'Potential Secure Score gain',
                    value: `+${secureScorePotential} points`,
                  },
                  {
                    label: 'Last updated',
                    value: template
                      ? `${parseCippDate(template.updatedAt).toLocaleString()} by ${template.updatedBy}`
                      : 'Not saved yet',
                  },
                ]}
              />
            </Stack>
          </Grid>

          <Grid size={{ xs: 12, lg: 8 }}>
            <Card>
              <Tabs
                value={activeStage}
                onChange={(event, value) => setActiveStage(value)}
                variant="scrollable"
              >
                {stages.map((stage, index) => (
                  <Tab
                    key={stage.key}
                    label={`Stage ${index + 1}: ${stage.name}`}
                    value={index}
                  />
                ))}
              </Tabs>
              <Divider />
              <CardContent>
                {stages.map((stage, index) => (
                  <StagePanel
                    key={`${editorGeneration}-${stage.key}`}
                    stageIndex={index}
                    stage={stage}
                    hidden={activeStage !== index}
                    onStageNameChange={handleStageNameChange}
                    onRemoveStage={handleRemoveStage}
                    onMoveStage={handleMoveStage}
                    onOpenDialog={handleOpenDialog}
                    onRemoveStandard={handleRemoveStandard}
                    onAddStandardInstance={handleAddStandardInstance}
                    onMoveStandard={handleMoveStandard}
                    onCopyStandard={handleCopyStandard}
                    moveTargets={moveTargetsFor(index)}
                    otherBaseline={otherBaseline}
                    canRemoveStage={index > 0}
                    canMoveUp={index > 1}
                    canMoveDown={index > 0 && index < stages.length - 1}
                    tenantsInStage={stageOccupancy[index]?.tenants ?? null}
                    catalogByName={catalogByName}
                    registerSerializer={registerSerializer}
                    onConditionCountChange={handleConditionCountChange}
                    variableOptions={variableOptions}
                    groupOptions={groupOptions}
                  />
                ))}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Stack>

      <CippBaselineStandardDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        catalog={catalog}
        selectedStandards={stages[dialogStageIndex]?.standards ?? []}
        onToggle={handleToggleStandard}
      />
      <CippApiDialog
        createDialog={saveDialog}
        title="Save Baseline"
        api={{
          url: '/api/AddBaseline',
          type: 'POST',
          confirmText: 'Save this baseline? Assigned tenants are checked on the schedule unless scheduled runs are disabled.',
          customDataformatter: (row, action, formData) => buildBaselinePayload(formData),
          onSuccess: onBaselineSaved,
        }}
        fields={buildSyncedTemplateFields({
          source: templateSource,
          canSaveToGitHub,
          kind: 'baseline',
          hasLocalChanges: templateHasLocalChanges,
        })}
        row={{}}
        relatedQueryKeys={['ListBaseline*']}
      />
      <MoveToBaselineDialog
        createDialog={moveDialog}
        request={moveRequest}
        source={savedBaseline}
        baselines={baselinesApi.data ?? []}
        onMoved={reloadSavedBaseline}
      />
    </Box>
  );
}

Page.getLayout = (page) => <DashboardLayout usesTenant={false}>{page}</DashboardLayout>

export default Page
