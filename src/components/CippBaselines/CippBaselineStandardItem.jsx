import { useEffect, useState } from 'react'
import { CippIcons } from '../../utils/icon-registry'
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material'
import { Grid } from '@mui/system'
import { useWatch } from 'react-hook-form'
import CippFormComponent from '../CippComponents/CippFormComponent'
import CippBaselineStandardSettings from './CippBaselineStandardSettings'
import { useM365Licenses } from '../../utils/m365-licenses-data'
import { getServicePlanFriendlyName } from '../../utils/get-cipp-service-plan-name'

const impactColors = {
  'Low Impact': 'info',
  'Medium Impact': 'warning',
  'High Impact': 'error',
}

// Unwrap autoComplete option objects ({label, value}) to their raw value.
const unwrap = (value) =>
  value && typeof value === 'object' && 'value' in value ? value.value : value

const resolveToken = (token, values) => unwrap(values?.[token])

// Render a §5 `expected` template from the configured variable values. Type-preserving for
// exact `%token%` strings, string-replacing for embedded tokens — mirrors the engine's
// render step.
export const renderExpectedValue = (template, values) => {
  if (typeof template === 'string') {
    const exact = template.match(/^%(\w+)%$/)
    if (exact) {
      const value = resolveToken(exact[1], values)
      return value === undefined ? template : value
    }
    return template.replace(/%(\w+)%/g, (match, token) => {
      const value = resolveToken(token, values)
      return value === undefined ? match : value
    });
  }
  if (Array.isArray(template)) {
    return template.map((item) => renderExpectedValue(item, values))
  }
  if (template && typeof template === 'object') {
    return Object.fromEntries(
      Object.entries(template).map(([key, value]) => [
        key,
        renderExpectedValue(value, values),
      ])
    )
  }
  return template
}

// Adds a copy of one standard to another stage; the source stays. A multi-instance
// standard gets a fresh instance id, a single-instance one keeps its name (a later stage
// reconfigures it, as the engine expects).
export const copyStandardToStage = (stages, targetIndex, instanceKey, config, multiple) => {
  const baseName = instanceKey.split('#')[0]
  const copyKey = multiple
    ? `${baseName}#${globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10)}`
    : instanceKey
  return stages.map((stage, index) =>
    index === targetIndex
      ? {
          ...stage,
          standards: [...stage.standards, copyKey],
          standardConfigs: {
            ...stage.standardConfigs,
            [copyKey]: { ...config, instance: copyKey },
          },
        }
      : stage
  )
}

// One standard inside a stage: summary row with state chips, details with the standard's
// configurable variables (from the V3 definition), the per-delta action posture, and a live
// preview of the expected value the engine will enforce.
export const CippBaselineStandardItem = ({
  standard,
  formControl,
  expanded,
  onToggle,
  onRemove,
  onAddInstance,
  onMove,
  onCopy,
  moveTargets = [],
  // { onOpen(instanceKey, mode), blockedReason } when the standard can go to another saved baseline.
  otherBaseline,
  instanceId,
  savedConfig,
}) => {
  const [moveAnchor, setMoveAnchor] = useState(null)
  // Multi-instance standards use 'Name#<id>' keys so each instance keeps its own config.
  // Legacy keys were positional counters; new ones are opaque ids - only number the
  // legacy ones, the id itself means nothing to a user.
  const fieldBase = instanceId ?? standard.name
  const instanceSuffix = fieldBase.includes('#')
    ? fieldBase.split('#')[1]
    : null
  const instanceNumber = /^\d+$/.test(instanceSuffix ?? '')
    ? Number(instanceSuffix) + 1
    : null
  const watched = useWatch({ control: formControl.control, name: fieldBase })
  // Identity-carrying standards (CA/Intune templates via instanceIdentity, manual tasks
  // via taskName) title as '<label> - <selected name>' so ten instances stay tellable.
  // Saved-but-never-expanded instances have no form values yet (details mount lazily),
  // so the saved configuration supplies the identity for the title.
  const identityValueRaw = standard.instanceIdentity
    ? (watched?.variables?.[standard.instanceIdentity] ??
      savedConfig?.variables?.[standard.instanceIdentity])
    : (watched?.variables?.taskName ?? savedConfig?.variables?.taskName)
  const identityLabel =
    identityValueRaw && typeof identityValueRaw === 'object'
      ? (identityValueRaw.label ?? identityValueRaw.value)
      : identityValueRaw
  const variableEntries = Object.entries(standard.variables ?? {})
  // The license catalog loads as an async chunk; this re-renders once it lands so
  // the required-license chip shows friendly names instead of service plan codes.
  useM365Licenses()
  // Nested requiredCapabilities are AND-ed groups of any-of plans.
  const requiredCapabilities = standard.requiredCapabilities ?? []
  const requiredLicenseGroups = (
    requiredCapabilities.some(Array.isArray)
      ? requiredCapabilities
      : [requiredCapabilities]
  )
    .map((group) =>
      [...new Set(group.map(getServicePlanFriendlyName))].join(' or ')
    )
    .filter(Boolean)

  // Seed the action posture: saved configuration (editing an existing baseline) wins,
  // then the defaults for a freshly added standard - report only, never auto-remediate,
  // until the operator explicitly enables it. The settings fields seed themselves
  // (saved value > recommended) inside CippBaselineStandardSettings. savedConfig is a
  // dependency so a form reset (reloading a template into a mounted editor) re-seeds
  // the wiped fields; the undefined guard keeps live edits untouched.
  useEffect(() => {
    const postureDefaults = {
      remediateEnabled: false,
      alertEnabled: true,
      alertOnRemediate: false,
    }
    Object.entries(postureDefaults).forEach(([field, fallback]) => {
      if (formControl.getValues(`${fieldBase}.${field}`) === undefined) {
        formControl.setValue(
          `${fieldBase}.${field}`,
          savedConfig?.[field] ?? fallback
        )
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldBase, savedConfig])

  const remediateEnabled = watched?.remediateEnabled ?? false
  const alertEnabled = watched?.alertEnabled ?? true
  const alertOnRemediate = watched?.alertOnRemediate ?? false
  const renderedExpected = renderExpectedValue(
    standard.expected,
    watched?.variables
  )

  const recommendedEntries = variableEntries.filter(
    ([, definition]) =>
      definition.recommended !== undefined && !definition.locked
  )

  const applyRecommended = () => {
    recommendedEntries.forEach(([key, definition]) => {
      const value =
        definition.type === 'autoComplete'
          ? (definition.options?.find(
              (option) => option.value === definition.recommended
            ) ?? definition.recommended)
          : definition.recommended
      formControl.setValue(`${fieldBase}.variables.${key}`, value)
    })
  }

  return (
    <Accordion
      variant="outlined"
      expanded={expanded}
      onChange={onToggle}
      disableGutters
      sx={{ '&:before': { display: 'none' }, borderRadius: '12px' }}
      slotProps={{
        transition: { unmountOnExit: true }
      }}
    >
      <AccordionSummary expandIcon={<CippIcons.ExpandMore />}>
        <Stack
          direction="row"
          spacing={2}
          sx={{
            alignItems: "center",
            justifyContent: "space-between",
            width: '100%',
            pr: 1,
            minWidth: 0
          }}>
          <Box sx={{ minWidth: 0, flexGrow: 1, flexBasis: '30%' }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
              {identityLabel
                ? `${standard.label} - ${identityLabel}`
                : standard.label}
              {instanceNumber ? ` (instance ${instanceNumber})` : ''}
            </Typography>
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              {standard.cat}
            </Typography>
          </Box>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{
              alignItems: "center",
              flexWrap: "wrap",
              justifyContent: "flex-end",
              minWidth: 0
            }}>
            <Tooltip
              title={
                remediateEnabled
                  ? 'Drift is corrected automatically on every run'
                  : 'Drift is only reported, never corrected automatically'
              }
            >
              <Chip
                variant="outlined"
                size="small"
                color={remediateEnabled ? 'success' : 'default'}
                label={remediateEnabled ? 'Auto-remediate' : 'Report only'}
              />
            </Tooltip>
            <Tooltip
              title={
                alertEnabled
                  ? 'An alert fires when a new deviation is detected'
                  : 'No alerts fire for deviations on this standard'
              }
            >
              <Chip
                variant="outlined"
                size="small"
                color={alertEnabled ? 'info' : 'warning'}
                label={alertEnabled ? 'Alert on deviation' : 'Alerts muted'}
              />
            </Tooltip>
            {alertOnRemediate && (
              <Tooltip title="An alert fires whenever auto-remediation corrects this standard">
                <Chip
                  variant="outlined"
                  size="small"
                  color="info"
                  label="Alert on remediation"
                />
              </Tooltip>
            )}
            <Chip
              variant="outlined"
              size="small"
              color={impactColors[standard.impact] ?? 'default'}
              label={standard.impact}
            />
            {standard.secureScoreImpact > 0 && (
              <Tooltip title="Potential Secure Score increase when compliant">
                <Chip
                  variant="outlined"
                  size="small"
                  label={`+${standard.secureScoreImpact} pts`}
                />
              </Tooltip>
            )}
            {standard.multiple === true && onAddInstance && (
              <Tooltip title={`Add another ${standard.label} to this stage`}>
                <IconButton
                  size="small"
                  aria-label={`Add another ${standard.label}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    onAddInstance(standard.name)
                  }}
                >
                  <CippIcons.Add fontSize="small" />
                </IconButton>
              </Tooltip>
            )}
            {(((onMove || onCopy) && moveTargets.length > 0) || otherBaseline) && (
              <>
                <Tooltip title="Move or copy...">
                  <IconButton
                    size="small"
                    aria-label="Move or copy"
                    onClick={(event) => {
                      event.stopPropagation()
                      setMoveAnchor(event.currentTarget)
                    }}
                  >
                    <CippIcons.SwapHoriz fontSize="small" />
                  </IconButton>
                </Tooltip>
                {/* The menu portals out but still bubbles through the summary, which would toggle the accordion. */}
                <Menu
                  anchorEl={moveAnchor}
                  open={Boolean(moveAnchor)}
                  onClose={() => setMoveAnchor(null)}
                  onClick={(event) => event.stopPropagation()}
                >
                  {(onMove ? moveTargets : []).map((target) => (
                    <MenuItem
                      key={target.index}
                      disabled={target.disabled}
                      onClick={() => {
                        setMoveAnchor(null)
                        onMove(fieldBase, target.index)
                      }}
                    >
                      {target.disabled
                        ? `${target.label} (already in this stage)`
                        : target.label}
                    </MenuItem>
                  ))}
                  {onCopy &&
                    moveTargets.map((target) => (
                      <MenuItem
                        key={`copy-${target.index}`}
                        disabled={target.disabled && standard.multiple !== true}
                        onClick={() => {
                          setMoveAnchor(null)
                          onCopy(fieldBase, target.index)
                        }}
                      >
                        {target.disabled && standard.multiple !== true
                          ? `Copy to ${target.label} (already in this stage)`
                          : `Copy to ${target.label}`}
                      </MenuItem>
                    ))}
                  {otherBaseline && (onMove || onCopy) && moveTargets.length > 0 && <Divider />}
                  {otherBaseline &&
                    [
                      { mode: 'move', label: 'Move to another baseline...' },
                      { mode: 'copy', label: 'Copy to another baseline...' },
                    ].map(({ mode, label }) => (
                      // A disabled item ignores the pointer, so the span carries the tooltip.
                      <Tooltip key={mode} title={otherBaseline.blockedReason ?? ''}>
                        <span>
                          <MenuItem
                            disabled={Boolean(otherBaseline.blockedReason)}
                            onClick={() => {
                              setMoveAnchor(null)
                              otherBaseline.onOpen(fieldBase, mode)
                            }}
                          >
                            {label}
                          </MenuItem>
                        </span>
                      </Tooltip>
                    ))}
                </Menu>
              </>
            )}
            <Tooltip title="Remove from this stage">
              <IconButton
                size="small"
                onClick={(event) => {
                  event.stopPropagation()
                  onRemove(fieldBase)
                }}
              >
                <CippIcons.Delete fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={2}>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            {standard.helpText}
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap sx={{
            flexWrap: "wrap"
          }}>
            {(standard.recommendedBy ?? []).map((source) => (
              <Chip
                key={source}
                variant="outlined"
                size="small"
                color="info"
                label={`Recommended by ${source}`}
              />
            ))}
            {(standard.tag ?? []).map((tag) => (
              <Chip key={tag} variant="outlined" size="small" label={tag} />
            ))}
            {requiredLicenseGroups.length > 0 && (
              <Tooltip
                title={`Tenants without these licenses are excluded from scoring for this standard (${requiredCapabilities.flat().join(', ')})`}
              >
                <Chip
                  variant="outlined"
                  size="small"
                  color="warning"
                  label={`Requires: ${requiredLicenseGroups.join(' and ')}`}
                />
              </Tooltip>
            )}
          </Stack>
          <Divider />

          {variableEntries.length > 0 ? (
            <>
              <Stack
                direction="row"
                spacing={2}
                sx={{
                  alignItems: "center",
                  justifyContent: "space-between"
                }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                  Settings
                </Typography>
                {recommendedEntries.length > 0 && (
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<CippIcons.AutoFixHigh />}
                    onClick={applyRecommended}
                  >
                    Use recommended values
                  </Button>
                )}
              </Stack>
              <CippBaselineStandardSettings
                standard={standard}
                formControl={formControl}
                namePrefix={`${fieldBase}.variables`}
                initialValues={savedConfig?.variables}
              />
            </>
          ) : (
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              This standard has no configurable settings - it enforces a fixed
              value.
            </Typography>
          )}

          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
            Action
          </Typography>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <CippFormComponent
                type="switch"
                name={`${fieldBase}.remediateEnabled`}
                label="Automatically fix this when the setting drifts"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <CippFormComponent
                type="switch"
                name={`${fieldBase}.alertEnabled`}
                label="Alert on new deviation"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <CippFormComponent
                type="switch"
                name={`${fieldBase}.alertOnRemediate`}
                label="Alert when remediated"
                formControl={formControl}
              />
            </Grid>
          </Grid>

          {standard.prepare || standard.package ? (
            // Template-backed standards (CA/Intune): the real expected value is the FULL
            // selected template (or every template in the package), resolved by the
            // engine at run time - a rendered preview here would mislead.
            <Typography variant="caption" sx={{
              color: "text.secondary"
            }}>
              {standard.package
                ? 'This deploys and drift-checks every template tagged with the selected package. Membership is resolved fresh on every run: tagging a template with this package adds it to the baseline automatically, untagging removes it. All templates in the package share the options configured above.'
                : 'The expected configuration is the full selected template - use the preview button on the template picker to inspect it. The engine compares every setting in it against the tenant on each run.'}
            </Typography>
          ) : (
            <>
              <Stack direction="row" spacing={1} sx={{
                alignItems: "center"
              }}>
                <Typography
                  variant="caption"
                  sx={{
                    fontWeight: 600,
                    color: 'text.secondary',
                    textTransform: 'uppercase',
                    letterSpacing: 0.5,
                  }}
                >
                  Expected value (rendered from the settings above)
                </Typography>
                <Chip
                  variant="outlined"
                  size="small"
                  label={`Compare: ${standard.compare ?? 'subset'}`}
                />
              </Stack>
              <Box
                sx={{
                  p: 1.5,
                  bgcolor: 'success.lighter',
                  borderRadius: '12px',
                  border: '2px solid',
                  borderColor: 'success.main',
                }}
              >
                <Typography
                  variant="body2"
                  sx={{
                    fontFamily: 'monospace',
                    fontSize: '0.8125rem',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                    color: 'success.dark',
                  }}
                >
                  {JSON.stringify(renderedExpected, null, 2)}
                </Typography>
              </Box>
            </>
          )}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

export default CippBaselineStandardItem
