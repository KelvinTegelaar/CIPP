import { useState, useEffect, useRef } from 'react'
import { CippIcons } from '../../../../utils/icon-registry'
import {
  Box,
  Button,
  Container,
  Divider,
  Stack,
  Typography,
  Card,
  CardActionArea,
  CardContent,
  SvgIcon,
  IconButton,
  Skeleton,
  Tooltip,
} from '@mui/material'
import { Grid } from '@mui/system'
import { useRouter } from 'next/router'
import { useFieldArray, useForm, useFormState, useWatch } from 'react-hook-form'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippFormTenantSelector } from '../../../../components/CippComponents/CippFormTenantSelector'
import CippButtonCard from '../../../../components/CippCards/CippButtonCard'
import alertList from '../../../../data/alerts.json'
import auditLogTemplates from '../../../../data/AuditLogTemplates'
import alertActions from '../../../../data/alertActions.json'
import auditLogSchema from '../../../../data/AuditLogSchema.json'
import { Layout as DashboardLayout } from '../../../../layouts/index' // Dashboard layout
import { CippApiResults } from '../../../../components/CippComponents/CippApiResults'
import { ApiGetCall, ApiPostCall } from '../../../../api/ApiCall'
import { CippFormCondition } from '../../../../components/CippComponents/CippFormCondition'
import { CippHead } from '../../../../components/CippComponents/CippHead'
import { useSettings } from '../../../../hooks/use-settings'
import { pushEnrolmentHint, usePushDevices } from '../../../../hooks/use-push-subscription'

// Recurrences are 30m, 4h, 1d and so on; a bare number is a day count, as the scheduler reads it.
const recurrenceSeconds = (value) => {
  const match = /^(\d+)([mhd])?$/.exec(value ?? '')
  return match
    ? Number(match[1]) * { m: 60, h: 3600, d: 86400 }[match[2] ?? 'd']
    : 0
}

const AlertWizard = () => {
  const apiRequest = ApiPostCall({
    relatedQueryKeys: ['ListAlertsQueue', 'ListCurrentAlerts'],
  })
  const router = useRouter()
  const tenantFilter = useSettings().currentTenant
  const [editAlert, setAlertEdit] = useState(false)
  useEffect(() => {
    if (router.query.id) {
      setAlertEdit(true)
    }
  }, [router])

  const existingAlert = ApiGetCall({
    url: '/api/ListAlertsQueue',
    relatedQueryKeys: 'ListAlertsQueue',
    queryKey: 'ListCurrentAlerts',
    data: { tenantFilter },
    waiting: !!tenantFilter,
  })

  // Fetch the HaloPSA integration config so the PSA Ticket Strategy dropdown can show which
  // option is the current integration default.
  const integrationsConfig = ApiGetCall({
    url: '/api/ListExtensionsConfig',
    queryKey: 'Integrations',
    refetchOnMount: false,
    refetchOnReconnect: false,
  })
  const haloDefaultStrategy = integrationsConfig?.data?.HaloPSA
    ?.LinkTicketsToUsers
    ? 'split'
    : 'consolidated'
  const psaStrategyDropdownOptions = [
    {
      value: 'split',
      label:
        haloDefaultStrategy === 'split'
          ? 'One ticket per affected user (HaloPSA integration default)'
          : 'One ticket per affected user',
    },
    {
      value: 'consolidated',
      label:
        haloDefaultStrategy === 'consolidated'
          ? 'One consolidated ticket per tenant (HaloPSA integration default)'
          : 'One consolidated ticket per tenant',
    },
  ]

  // The PSA Ticket Priority dropdown is API-backed, so hide it entirely when HaloPSA is off -
  // ExecExtensionMapping needs the Extension role that an alert editor may not have, and calling
  // it with the integration disabled just returns an error row. PsaTicketStrategy above has static
  // options and degrades harmlessly, which is why it is not gated the same way.
  const haloEnabled = integrationsConfig?.data?.HaloPSA?.Enabled === true
  // Syncro has four fixed priorities, so its list is static and needs no API call. When both PSAs
  // are enabled the dropdown stays Halo's: the stored value is then a Halo priority id, which the
  // Syncro side recognises as not one of its own and falls back to its integration default.
  const syncroEnabled = integrationsConfig?.data?.Syncro?.Enabled === true
  const syncroPriorityOptions = ['0 Urgent', '1 High', '2 Normal', '3 Low'].map((priority) => ({
    value: priority,
    label: priority,
  }))
  const psaPriorityEnabled = haloEnabled || syncroEnabled
  // Priorities are fetched here rather than by the autocomplete itself for two reasons: the field
  // has to react to what Halo returns (a Ticket Type with no SLA has no priorities to offer, and
  // the field is shown disabled with the reason instead of an empty dropdown), and loading at page
  // level means the list is ready before the field is revealed rather than on first render of it.
  // No TicketType param - Get-HaloPriority falls back to the integration's saved ticket type, which
  // is the one these tickets will use anyway.
  // Default refetch-on-mount is kept (unlike the integrations config above): nothing invalidates
  // this query key when the integration's Ticket Type changes, so remounting the page is the only
  // moment stale priorities can catch up with the integration settings.
  const haloPriorityRequest = ApiGetCall({
    url: '/api/ExecExtensionMapping',
    data: { List: 'HaloPSAFields' },
    queryKey: 'HaloPriorities-AlertConfig',
    waiting: haloEnabled,
  })
  // Get-HaloPriority answers with explanatory rows instead of priorities when it has nothing real
  // to offer - a hint row carries priorityid -1, the error row carries no priorityid at all. Those
  // are messages, not choices, so they never become options.
  // Normalise before use: PowerShell unrolls a single-element array, so an endpoint returning one
  // priority (or one hint row) serialises it as a bare object rather than a list.
  const haloPriorityRows = [].concat(
    haloPriorityRequest?.data?.Priorities ?? []
  )
  const psaPriorityOptions = haloEnabled
    ? haloPriorityRows
        .filter((priority) => Number(priority?.priorityid) > 0)
        .map((priority) => ({
          value: Number(priority.priorityid),
          label: priority.name,
        }))
    : syncroPriorityOptions
  // Settled with nothing pickable, whether that is Halo's own explanatory row (which comes back
  // 200 OK) or the request failing outright. Either way there is no choice to offer, so disable
  // rather than leave an empty dropdown that looks broken. Syncro's list is static, so it is
  // never unavailable.
  const psaPriorityUnavailable =
    haloEnabled &&
    (haloPriorityRequest.isSuccess || haloPriorityRequest.isError) &&
    !haloPriorityRequest.isFetching &&
    psaPriorityOptions.length === 0
  // Prefer Halo's own explanation ("no SLA attached", "select a Ticket Type first") over a generic
  // one - it names the thing an admin has to go and fix, and already states what happens to the
  // tickets. The generic fallback only shows when the request itself failed and no rows came back.
  const psaPriorityHelperText = psaPriorityUnavailable
    ? (haloPriorityRows.find((priority) => priority?.name)?.name ??
      'Could not load HaloPSA priorities, so none can be chosen here. Tickets from this alert will be created without a per-alert priority.')
    : haloEnabled
      ? "Optional. Overrides the HaloPSA Default Priority for tickets raised by this alert. Restricted to the priorities on the integration Ticket Type's SLA. Leave blank to use the integration default."
      : 'Optional. Overrides the Syncro Default Priority for tickets raised by this alert. Leave blank to use the integration default.'
  // Stored as a bare id string on the alert row. Seed the form with {value: <number>} so
  // CippAutoComplete's resolvedDefaultValue can swap in the real priority name once the options
  // load - it matches on === against a number, so the string form would never resolve. Non-positive
  // ids are hint rows saved before they were filtered out; treat them as unset.
  const severityOptions = [
    'Informational',
    'Low',
    'Medium',
    'High',
    'Critical',
  ].map((severity) => ({ label: severity, value: severity }))
  const severityOption = (stored) =>
    severityOptions.find((option) => option.value === stored) ?? null
  // Stored escalation ({ WindowHours, Steps }) to and from the flat form fields.
  const fromEscalation = (stored) => {
    let escalation = {}
    try {
      escalation = (typeof stored === 'string' ? JSON.parse(stored || '{}') : stored) ?? {}
    } catch {
      escalation = {}
    }
    return {
      EscalationEnabled: (escalation.Steps ?? []).length > 0,
      EscalationWindow: escalation.WindowHours ?? '',
      EscalationSteps: (escalation.Steps ?? []).map((step) => ({
        Count: step.Count,
        Severity: severityOption(step.Severity),
        PsaTicketPriority: toPsaPriorityValue(step.PsaTicketPriority),
      })),
    }
  }
  const toEscalation = (values) => {
    if (!values.EscalationEnabled) return null
    const Steps = (values.EscalationSteps ?? [])
      .map((step) => ({
        Count: Number(step?.Count),
        Severity: step?.Severity?.value,
        PsaTicketPriority: step?.PsaTicketPriority?.value ?? '',
      }))
      .filter((step) => step.Count >= 2 && step.Severity)
    return Steps.length ? { WindowHours: Number(values.EscalationWindow) || 24, Steps } : null
  }
  const toPsaPriorityValue = (stored) => {
    if (stored === undefined || stored === null || stored === '') return null
    // Syncro priorities are stored as their own strings ('1 High'), so they resolve directly
    // against the static options rather than through the numeric Halo path below.
    if (!haloEnabled) {
      return syncroPriorityOptions.find((option) => option.value === String(stored)) ?? null
    }
    const numeric = Number(stored)
    if (!Number.isFinite(numeric) || numeric <= 0) return null
    return { value: numeric, label: String(stored) }
  }
  const [recurrenceOptions, setRecurrenceOptions] = useState([
    { value: '30m', label: 'Every 30 minutes' },
    { value: '1h', label: 'Every hour' },
    { value: '4h', label: 'Every 4 hours' },
    { value: '6h', label: 'Every 6 hours' },
    { value: '1d', label: 'Every 1 day' },
    { value: '7d', label: 'Every 7 days' },
    { value: '14d', label: 'Every 14 days' },
    { value: '21d', label: 'Every 21 days' },
    { value: '30d', label: 'Every 30 days' },
    { value: '365d', label: 'Every 365 days' },
  ])

  const pushDevices = usePushDevices()
  const postExecutionOptions = [
    { label: 'Webhook', value: 'Webhook' },
    { label: 'Email', value: 'Email' },
    { label: 'PSA', value: 'PSA' },
    ...(pushDevices.devices.length > 0 ? [{ label: 'Push (notify me)', value: 'Push' }] : []),
  ]
  const logbookOptions = [
    { value: 'Audit.AzureActiveDirectory', label: 'Azure AD' },
    { value: 'Audit.Exchange', label: 'Exchange' },
  ]

  // Existing alert load effect moved below state declarations for guard usage

  const [alertType, setAlertType] = useState('none')
  // Track condition row indices; start empty to avoid off-by-one when loading presets
  const [addedEvent, setAddedEvent] = useState([])
  const [isLoadingPreset, setIsLoadingPreset] = useState(false) // Guard against clearing during preset load
  const [isLoadingExistingAlert, setIsLoadingExistingAlert] = useState(false) // Guard during existing alert load
  const [hasLoadedExistingAlert, setHasLoadedExistingAlert] = useState(false) // Prevent double-load
  const prevOperatorValuesRef = useRef([]) // Track previous operator values
  const originalMembershipInputsRef = useRef({}) // Preserve original in/notIn arrays for rehydration

  const formControl = useForm({ mode: 'onChange' })
  const escalationSteps = useFieldArray({ control: formControl.control, name: 'EscalationSteps' })
  const escalationEnabled = useWatch({ control: formControl.control, name: 'EscalationEnabled' })
  useEffect(() => {
    // Turning escalation on starts with one empty step to fill in.
    if (escalationEnabled && !formControl.getValues('EscalationSteps')?.length) {
      escalationSteps.append({ Count: '', Severity: null })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escalationEnabled])
  const severityFields = (
    <>
      <Grid size={12}>
        <CippFormComponent
          type="autoComplete"
          name="Severity"
          label="Severity (optional)"
          formControl={formControl}
          multiple={false}
          creatable={false}
          options={severityOptions}
          helperText="Shown in the alert email, PSA ticket and webhook so you can sort alerts by how serious they are. Leave blank for no severity."
        />
      </Grid>
      <CippFormCondition formControl={formControl} field="Severity" compareType="hasValue">
        <Grid size={12}>
          <CippFormComponent
            type="switch"
            name="EscalationEnabled"
            label="Raise the severity when this alert keeps recurring"
            formControl={formControl}
          />
        </Grid>
        <CippFormCondition
          formControl={formControl}
          field="EscalationEnabled"
          compareType="is"
          compareValue={true}
        >
        <Grid size={12}>
          <CippFormComponent
            type="number"
            name="EscalationWindow"
            label="Escalation window in hours"
            formControl={formControl}
            helperText="Raises the severity when this alert keeps coming back for the same tenant within this many hours. At least 1 hour and never shorter than the alert's own run interval; at most 720 (30 days). Defaults to 24."
          />
        </Grid>
        <Grid size={12}>
          <Stack spacing={2} divider={<Divider />}>
            {escalationSteps.fields.map((field, index) => (
              <Stack key={field.id} spacing={1.5}>
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                    Step {index + 1}
                  </Typography>
                  <IconButton
                    size="small"
                    aria-label="Remove step"
                    title="Remove step"
                    onClick={() => escalationSteps.remove(index)}
                  >
                    <CippIcons.Delete fontSize="small" />
                  </IconButton>
                </Stack>
                <Grid container spacing={2}>
                  <Grid size={{ xs: 12, md: psaPriorityEnabled ? 4 : 6 }}>
                    <CippFormComponent
                      type="number"
                      name={`EscalationSteps.${index}.Count`}
                      label="After this many occurrences"
                      formControl={formControl}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, md: psaPriorityEnabled ? 4 : 6 }}>
                    <CippFormComponent
                      type="autoComplete"
                      name={`EscalationSteps.${index}.Severity`}
                      label="Raise severity to"
                      formControl={formControl}
                      multiple={false}
                      creatable={false}
                      options={severityOptions}
                    />
                  </Grid>
                  {psaPriorityEnabled && (
                    <Grid size={{ xs: 12, md: 4 }}>
                      <CippFormComponent
                        type="autoComplete"
                        name={`EscalationSteps.${index}.PsaTicketPriority`}
                        label="PSA ticket priority (optional)"
                        formControl={formControl}
                        multiple={false}
                        creatable={false}
                        options={psaPriorityOptions}
                        disabled={psaPriorityUnavailable}
                        isFetching={haloPriorityRequest.isFetching}
                      />
                    </Grid>
                  )}
                </Grid>
              </Stack>
            ))}
            <Box>
              <Button
                size="small"
                startIcon={<CippIcons.Add fontSize="small" />}
                onClick={() => escalationSteps.append({ Count: '', Severity: null, PsaTicketPriority: null })}
              >
                Add Step
              </Button>
            </Box>
          </Stack>
        </Grid>
        </CippFormCondition>
      </CippFormCondition>
    </>
  )
  const selectedPreset = useWatch({
    control: formControl.control,
    name: 'preset',
  }) // Watch the preset
  const commandValue = useWatch({
    control: formControl.control,
    name: 'command',
  })
  const logbookWatcher = useWatch({
    control: formControl.control,
    name: 'logbook',
  })
  const propertyWatcher = useWatch({
    control: formControl.control,
    name: 'conditions',
  })

  useEffect(() => {
    if (router.query.id || !router.query.preset) return
    const template = auditLogTemplates.find((entry) => entry.value === router.query.preset)
    if (!template) return
    setAlertType('audit')
    formControl.setValue('preset', { value: template.value, label: template.name })
  }, [router.query.preset, router.query.id])

  // Clear input value only on actual operator transitions, skip while preset loading
  useEffect(() => {
    if (!propertyWatcher || isLoadingPreset || isLoadingExistingAlert) return
    propertyWatcher.forEach((condition, index) => {
      const currentOp = condition?.Operator?.value?.toLowerCase()
      if (!currentOp) return
      const prevOp = prevOperatorValuesRef.current[index]
      if (currentOp !== prevOp) {
        const isInOrNotIn = currentOp === 'in' || currentOp === 'notin'
        const isStringProperty = condition?.Property?.value === 'String'
        if (isInOrNotIn) {
          formControl.setValue(`conditions.${index}.Input`, [], {
            shouldValidate: false,
          })
        } else {
          if (isStringProperty) {
            formControl.setValue(
              `conditions.${index}.Input`,
              { value: '' },
              { shouldValidate: false }
            )
          } else {
            formControl.setValue(`conditions.${index}.Input`, '', {
              shouldValidate: false,
            })
          }
        }
        prevOperatorValuesRef.current[index] = currentOp
      }
    })
  }, [propertyWatcher, isLoadingPreset, isLoadingExistingAlert])
  // Load existing alert (edit mode) with guarded batching similar to preset loading
  useEffect(() => {
    if (existingAlert.isSuccess && editAlert && !hasLoadedExistingAlert) {
      const alert = existingAlert?.data?.find(
        (a) => a.RowKey === router.query.id
      )
      if (!alert) return
      setHasLoadedExistingAlert(true) // Mark as loaded to prevent re-execution
      // Scripted alert path (no conditions operator clearing needed)
      if (alert?.LogType === 'Scripted') {
        setAlertType('script')
        const excludedTenantsFormatted = Array.isArray(alert.excludedTenants)
          ? alert.excludedTenants.map((tenant) =>
              typeof tenant === 'object' && tenant !== null
                ? tenant
                : { value: tenant, label: tenant }
            )
          : []
        const usedCommand = alertList?.find(
          (cmd) =>
            cmd.name === alert.RawAlert.Command.replace('Get-CIPPAlert', '')
        )
        const recurrenceOption = recurrenceOptions?.find(
          (opt) => opt.value === alert.RawAlert.Recurrence
        )
        const postExecutionValue = postExecutionOptions.filter((opt) =>
          alert.RawAlert.PostExecution.split(',').includes(opt.value)
        )
        let tenantFilterForForm
        if (alert.RawAlert.Tenants) {
          // Multi tenant alert - parse stored JSON
          try {
            const parsedTenants =
              typeof alert.RawAlert.Tenants === 'string'
                ? JSON.parse(alert.RawAlert.Tenants)
                : alert.RawAlert.Tenants
            tenantFilterForForm = Array.isArray(parsedTenants)
              ? parsedTenants
              : [parsedTenants]
          } catch (error) {
            console.error('Error parsing Tenants:', error)
            tenantFilterForForm = [
              {
                value: alert.RawAlert.Tenant,
                label: alert.RawAlert.Tenant,
                type: 'Tenant',
              },
            ]
          }
        } else if (alert.RawAlert.TenantGroup) {
          try {
            const tenantGroupObject = JSON.parse(alert.RawAlert.TenantGroup)
            tenantFilterForForm = [
              {
                value: tenantGroupObject.value,
                label: tenantGroupObject.label,
                type: 'Group',
                addedFields: tenantGroupObject,
              },
            ]
          } catch (error) {
            console.error('Error parsing tenant group:', error)
            tenantFilterForForm = [
              {
                value: alert.RawAlert.Tenant,
                label: alert.RawAlert.Tenant,
                type: 'Tenant',
              },
            ]
          }
        } else {
          // Single tenant
          tenantFilterForForm = [
            {
              value: alert.RawAlert.Tenant,
              label: alert.RawAlert.Tenant,
              type: 'Tenant',
            },
          ]
        }
        let startDateTimeForForm = null
        if (
          alert.RawAlert.DesiredStartTime &&
          alert.RawAlert.DesiredStartTime !== '0'
        ) {
          const desiredStartEpoch = parseInt(alert.RawAlert.DesiredStartTime)
          startDateTimeForForm = desiredStartEpoch
        }
        // Resolve the stored strategy ('split' / 'consolidated' / '' for legacy/inherit) to the
        // matching dynamic option. When empty, fall back to the current integration default so
        // the dropdown always shows a meaningful selection.
        const storedStrategy =
          alert.RawAlert.PsaTicketStrategy || haloDefaultStrategy
        const psaStrategyValue =
          psaStrategyDropdownOptions.find(
            (opt) => opt.value === storedStrategy
          ) || psaStrategyDropdownOptions[0]
        const resetObject = {
          tenantFilter: tenantFilterForForm,
          excludedTenants: excludedTenantsFormatted,
          command: { value: usedCommand, label: usedCommand.label },
          recurrence: recurrenceOption,
          postExecution: postExecutionValue,
          startDateTime: startDateTimeForForm,
          CustomSubject: alert.RawAlert.CustomSubject || '',
          AlertComment: alert.RawAlert.AlertComment || '',
          PsaTicketStrategy: psaStrategyValue,
          PsaTicketPriority: toPsaPriorityValue(
            alert.RawAlert.PsaTicketPriority
          ),
          AlertReNotify: alert.RawAlert.AlertReNotify === true,
          Severity: severityOption(alert.RawAlert.Severity),
          ...fromEscalation(alert.RawAlert.SeverityEscalation),
        }
        if (usedCommand?.requiresInput && alert.RawAlert.Parameters) {
          try {
            const params =
              typeof alert.RawAlert.Parameters === 'string'
                ? JSON.parse(alert.RawAlert.Parameters)
                : alert.RawAlert.Parameters
            if (params.InputValue) {
              if (usedCommand.multipleInput) {
                // Load multiple input values from InputValue object
                usedCommand.inputs.forEach((input) => {
                  if (params.InputValue[input.inputName] !== undefined) {
                    resetObject[input.inputName] =
                      params.InputValue[input.inputName]
                  }
                })
              } else {
                // Backward compatibility: single input value
                resetObject[usedCommand.inputName] = params.InputValue
              }
            }
          } catch (error) {
            console.error('Error parsing parameters:', error)
          }
        }
        formControl.reset(resetObject, { keepDirty: false })
      }
      // Audit alert path
      if (alert?.PartitionKey === 'Webhookv2') {
        setAlertType('audit')
        setIsLoadingExistingAlert(true)
        const foundLogbook = logbookOptions?.find(
          (logbook) => logbook.value === alert.RawAlert.type
        )
        const rawConditions = alert.RawAlert.Conditions || []
        const formattedConditions = rawConditions.map((cond) => {
          const opVal = cond?.Operator?.value || ''
          const lower = opVal.toLowerCase()
          const mappedOp = lower === 'notin' ? 'notIn' : lower // keep UI canonical value
          const normalizedOperator = { ...cond.Operator, value: mappedOp }
          const isString = cond?.Property?.value === 'String'
          const isList = cond?.Property?.value?.startsWith('List:')
          const isInSet = mappedOp === 'in' || mappedOp === 'notIn'
          let Input
          // For in/notIn operators, always treat Input as array regardless of Property type
          if (isInSet) {
            Input = Array.isArray(cond.Input) ? cond.Input : []
            // Normalize items to {value, label} consistently and store original
            Input = Input.map((item) => {
              if (typeof item === 'string') return { value: item, label: item }
              if (item && typeof item === 'object') {
                return {
                  value: item.value ?? item.label ?? '',
                  label: item.label ?? item.value ?? '',
                }
              }
              return { value: '', label: '' }
            })
          } else if (isString) {
            Input = { value: cond.Input?.value ?? '' }
          } else {
            Input = cond.Input ?? (isList ? [] : '')
          }
          return {
            Property: cond.Property,
            Operator: normalizedOperator,
            Input,
          }
        })
        const resetData = {
          RowKey: router.query.clone
            ? undefined
            : router.query.id
              ? router.query.id
              : undefined,
          tenantFilter: alert.RawAlert.Tenants,
          excludedTenants:
            alert.excludedTenants?.filter((t) => t !== null) || [],
          Actions: alert.RawAlert.Actions,
          BecActions: alert.RawAlert.BecActions || [],
          logbook: foundLogbook,
          AlertComment: alert.RawAlert.AlertComment || '',
          CustomSubject: alert.RawAlert.CustomSubject || '',
          PsaTicketPriority: toPsaPriorityValue(
            alert.RawAlert.PsaTicketPriority
          ),
          Severity: severityOption(alert.RawAlert.Severity),
          ...fromEscalation(alert.RawAlert.SeverityEscalation),
          conditions: [], // Include empty array to register field structure
        }
        // Reset first without spawning rows to avoid rendering empty operator fields
        formControl.reset(resetData)
        // Set conditions in timeout to ensure proper registration after reset
        setTimeout(() => {
          // Seed previous operator values BEFORE setting conditions to prevent clearing
          prevOperatorValuesRef.current = formattedConditions.map((c) =>
            (c.Operator?.value || '').toLowerCase()
          )

          // Process each condition with proper normalization
          const processedConditions = formattedConditions.map((cond, idx) => {
            let finalInput = cond.Input
            const isList = cond.Property?.value?.startsWith('List:')
            const operatorVal = cond.Operator?.value
            const isMembership = operatorVal === 'in' || operatorVal === 'notIn'

            // Normalize based on operator and property type
            if (Array.isArray(finalInput)) {
              finalInput = finalInput.map((item) =>
                typeof item === 'string' ? { label: item, value: item } : item
              )
              // Further ensure label/value presence and rebuild from schema if possible
              const schemaOptions = auditLogSchema[cond.Property?.value] || []
              finalInput = finalInput.map((item) => {
                const match = schemaOptions.find(
                  (opt) => opt.value === item.value
                )
                return {
                  value: item.value,
                  label: item.label || match?.label || item.value,
                }
              })
              originalMembershipInputsRef.current[idx] = finalInput
            } else if (isList && !isMembership) {
              // Single selection list value
              if (typeof finalInput === 'string') {
                finalInput = { label: finalInput, value: finalInput }
              } else if (
                finalInput &&
                typeof finalInput === 'object' &&
                !finalInput.label &&
                finalInput.value
              ) {
                finalInput = {
                  label: finalInput.value,
                  value: finalInput.value,
                }
              }
            }

            return {
              Property: cond.Property,
              Operator: cond.Operator,
              Input: finalInput,
            }
          })

          // Set the entire conditions array at once with processed values
          formControl.setValue('conditions', processedConditions, {
            shouldValidate: false,
            shouldDirty: true,
            shouldTouch: false,
          })

          // Try setting individual paths as backup
          processedConditions.forEach((cond, idx) => {
            formControl.setValue(`conditions.${idx}`, cond, {
              shouldValidate: false,
            })
          })

          // Spawn condition rows only after conditions exist to ensure autocomplete visibility
          setAddedEvent(processedConditions.map((_, i) => ({ id: i })))
          formControl.trigger()
          // Defer another snapshot to catch any async UI transformations
          setTimeout(() => {
            const deferredSnapshot = formControl.getValues('conditions') || []
            // Rehydrate membership arrays if they were nulled out by Autocomplete uncontrolled clears
            deferredSnapshot.forEach((cond, idx) => {
              const op = cond?.Operator?.value
              if (
                (op === 'in' || op === 'notIn') &&
                (cond.Input === null || cond.Input === undefined)
              ) {
                const original = originalMembershipInputsRef.current[idx]
                if (
                  original &&
                  Array.isArray(original) &&
                  original.length > 0
                ) {
                  formControl.setValue(`conditions.${idx}.Input`, original, {
                    shouldValidate: false,
                  })
                }
              }
            })
          }, 150)
          setIsLoadingExistingAlert(false)
        }, 100)
      }
    }
  }, [existingAlert.isSuccess, router, editAlert])

  useEffect(() => {
    formControl.reset()
  }, [alertType])

  useEffect(() => {
    if (commandValue && commandValue.value?.recommendedRunInterval) {
      const updatedRecurrenceOptions = recurrenceOptions.map((opt) => ({
        ...opt,
        label: opt.label.replace(' (Recommended)', ''), // Clear any previous "Recommended" text
      }))

      const recommendedOption = updatedRecurrenceOptions?.find(
        (opt) => opt.value === commandValue.value.recommendedRunInterval
      )

      if (recommendedOption) {
        recommendedOption.label += ' (Recommended)'
      }
      setRecurrenceOptions(updatedRecurrenceOptions)

      // Only set the recommended recurrence if we're NOT editing an existing alert
      if (!editAlert) {
        formControl.setValue('recurrence', recommendedOption)
      }
    }
  }, [commandValue, editAlert])

  // An alert with a minimumRunInterval only offers recurrences at or above it, and an existing alert saved
  // with a shorter one is raised to the minimum (the scheduler skips its extra runs until it is saved).
  const minimumInterval = commandValue?.value?.minimumRunInterval
  const allowedRecurrenceOptions = minimumInterval
    ? recurrenceOptions.filter(
        (opt) =>
          recurrenceSeconds(opt.value) >= recurrenceSeconds(minimumInterval)
      )
    : recurrenceOptions
  useEffect(() => {
    const current = formControl.getValues('recurrence')?.value
    if (!minimumInterval || !current) return
    if (recurrenceSeconds(current) < recurrenceSeconds(minimumInterval)) {
      formControl.setValue(
        'recurrence',
        recurrenceOptions.find((opt) => opt.value === minimumInterval)
      )
    }
  }, [commandValue, minimumInterval])

  // Seed catalog defaults for the chosen alert's inputs. Only for a new alert: an existing one
  // is reset from its stored parameters, which must win over the catalog.
  useEffect(() => {
    const command = commandValue?.value
    if (!command?.requiresInput || editAlert) return
    const inputs = command.multipleInput ? command.inputs || [] : [command]
    inputs.forEach((input) => {
      if (input.inputName && input.defaultValue !== undefined) {
        formControl.setValue(input.inputName, input.defaultValue, {
          shouldDirty: true,
        })
      }
    })
  }, [commandValue, editAlert])

  useEffect(() => {
    if (!selectedPreset) return
    setIsLoadingPreset(true)
    const selectedTemplate = auditLogTemplates?.find(
      (template) => template.value === selectedPreset.value
    )
    if (!selectedTemplate) {
      setIsLoadingPreset(false)
      return
    }
    const rawConditions = selectedTemplate.template.conditions || []
    const formattedConditions = rawConditions.map((condition) => {
      const opVal = condition.Operator?.value || ''
      const lower = opVal.toLowerCase()
      const mappedOp = lower === 'notin' ? 'notIn' : lower // keep UI canonical value for notIn
      const normalizedOp = { ...condition.Operator, value: mappedOp }
      const isString = condition.Property?.value === 'String'
      const isList = condition.Property?.value?.startsWith('List:')
      const isInSet = mappedOp === 'in' || mappedOp === 'notIn'
      let Input
      if (isString) {
        Input = { value: condition.Input?.value ?? '' }
      } else if (isList && isInSet) {
        Input = Array.isArray(condition.Input) ? condition.Input : []
      } else {
        Input = condition.Input ?? (isList ? [] : '')
      }
      return { Property: condition.Property, Operator: normalizedOp, Input }
    })
    formControl.setValue('conditions', formattedConditions)
    if (selectedTemplate.template.logbook) {
      formControl.setValue('logbook', selectedTemplate.template.logbook)
    }
    setAddedEvent(formattedConditions.map((_, i) => ({ id: i })))
    prevOperatorValuesRef.current = formattedConditions.map((c) =>
      (c.Operator?.value || '').toLowerCase()
    )
    // Ensure React Hook Form registers nested fields before releasing the guard
    setTimeout(() => {
      formattedConditions.forEach((cond, idx) => {
        if (cond.Property?.value === 'String') {
          formControl.setValue(
            `conditions.${idx}.Input.value`,
            cond.Input?.value ?? '',
            {
              shouldValidate: false,
            }
          )
        } else {
          formControl.setValue(`conditions.${idx}.Input`, cond.Input, {
            shouldValidate: false,
          })
        }
      })
      setIsLoadingPreset(false)
    }, 75)
  }, [selectedPreset])

  const getAuditLogSchema = (logbook) => {
    const common = auditLogSchema.Common
    const log = auditLogSchema[logbook]
    const combined = { ...common, ...log }
    return Object.keys(combined).map((key) => ({
      label: key,
      value: combined[key],
    }))
  }

  const handleAuditSubmit = (values) => {
    values.conditions = values.conditions.filter(
      (condition) => condition?.Property
    )
    apiRequest.mutate(
      {
        url: '/api/AddAlert',
        data: { ...values, SeverityEscalation: toEscalation(values) },
      },
      {
        onSuccess: () => {
          // Prevent form reload after successful save
          setHasLoadedExistingAlert(true)
        },
      }
    )
  }

  const handleScriptSubmit = (values) => {
    const getInputParams = () => {
      if (values.command.value.requiresInput) {
        if (values.command.value.multipleInput) {
          // Collect all input values into InputValue object
          const inputValue = {}
          values.command.value.inputs.forEach((input) => {
            if (
              values[input.inputName] !== undefined &&
              values[input.inputName] !== null
            ) {
              inputValue[input.inputName] = values[input.inputName]
            }
          })
          return { InputValue: inputValue }
        } else {
          return {
            InputValue: values[values.command.value.inputName],
          }
        }
      }
      return {}
    }

    const tenants = Array.isArray(values.tenantFilter)
      ? values.tenantFilter
      : [values.tenantFilter]
    const tenantLabel = tenants.map((t) => t.label || t.value).join(', ')

    const postObject = {
      RowKey: router.query.clone
        ? undefined
        : router.query.id
          ? router.query.id
          : undefined,
      tenantFilter: values.tenantFilter,
      excludedTenants: values.excludedTenants,
      Name: values.CustomSubject
        ? `${tenantLabel}: ${values.CustomSubject}`
        : `${tenantLabel}: ${values.command.label}`,
      Command: { value: `Get-CIPPAlert${values.command.value.name}` },
      Parameters: getInputParams(),
      ScheduledTime: Math.floor(new Date().getTime() / 1000) + 60,
      DesiredStartTime: values.startDateTime
        ? values.startDateTime.toString()
        : null,
      Recurrence: values.recurrence,
      PostExecution: values.postExecution,
      AlertComment: values.AlertComment,
      CustomSubject: values.CustomSubject,
      PsaTicketStrategy:
        values.PsaTicketStrategy?.value ?? values.PsaTicketStrategy ?? '',
      PsaTicketPriority:
        values.PsaTicketPriority?.value ?? values.PsaTicketPriority ?? '',
      AlertReNotify: values.AlertReNotify === true,
      Severity: values.Severity?.value ?? '',
      SeverityEscalation: toEscalation(values),
    }
    apiRequest.mutate(
      { url: '/api/AddScriptedAlert', data: postObject },
      {
        onSuccess: () => {
          // Prevent form reload after successful save
          setHasLoadedExistingAlert(true)
        },
      }
    )
  }

  const handleAddCondition = () => {
    const currentConditions = formControl.getValues('conditions') || []
    // Append a blank condition placeholder so indices align immediately
    currentConditions.push({ Property: null, Operator: null, Input: null })
    formControl.setValue('conditions', currentConditions, {
      shouldValidate: false,
    })
    setAddedEvent(currentConditions.map((_, idx) => ({ id: idx })))
  }

  const handleRemoveCondition = (id) => {
    const currentConditions = formControl.getValues('conditions') || []
    const updatedConditions = currentConditions.filter(
      (_, index) => index !== id
    )
    formControl.setValue('conditions', updatedConditions, {
      shouldValidate: false,
    })
    // Rebuild addedEvent to keep ids aligned with new indices
    setAddedEvent(updatedConditions.map((_, idx) => ({ id: idx })))
  }

  const { isValid } = useFormState({ control: formControl.control })
  return (
    <Box sx={{ flexGrow: 1, pb: 4 }}>
      <CippHead title={editAlert ? 'Edit Alert' : 'Add Alert'} />
      <Container maxWidth={'xl'}>
        <Stack spacing={4}>
          {existingAlert.isLoading && <Skeleton />}
          <Stack
            direction="row"
            spacing={2}
            sx={{
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Typography variant="h4">
              {editAlert ? 'Edit' : 'Add'} Alert
            </Typography>
          </Stack>

          <Grid container spacing={1}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card>
                <CardActionArea onClick={() => setAlertType('audit')}>
                  <CardContent>
                    <Typography variant="h6">Audit Log Alert</Typography>
                    <Typography variant="body2">
                      Select this option to create an alert based on a received
                      Microsoft Audit log.
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Card>
                <CardActionArea onClick={() => setAlertType('script')}>
                  <CardContent>
                    <Typography variant="h6">Scripted CIPP Alert</Typography>
                    <Typography variant="body2">
                      Select this option to set up an alert based on data
                      processed by CIPP.
                    </Typography>
                  </CardContent>
                </CardActionArea>
              </Card>
            </Grid>

            {/* Audit Log Form */}
            {alertType === 'audit' && (
              <Grid
                container
                spacing={4}
                sx={{
                  justifyContent: 'space-around',
                  mt: 2,
                  width: '100%',
                }}
              >
                <Grid size={12}>
                  <form
                    id="auditAlertForm"
                    onSubmit={formControl.handleSubmit(handleAuditSubmit)}
                  >
                    <Grid
                      container
                      spacing={3}
                      sx={{
                        justifyContent: 'space-around',
                      }}
                    >
                      <Grid size={12}>
                        <CippButtonCard title="Tenant Selector" sx={{ mb: 3 }}>
                          <Grid container spacing={3}>
                            <Grid size={12}>
                              <CippFormTenantSelector
                                multiple={true}
                                formControl={formControl}
                                allTenants={true}
                                label="Included Tenants for alert"
                                includeGroups={true}
                                required={true}
                                validators={{
                                  validate: (value) =>
                                    value?.length > 0 ||
                                    'At least one tenant must be selected',
                                }}
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormTenantSelector
                                multiple={true}
                                label="Excluded Tenants for alert"
                                formControl={formControl}
                                allTenants={false}
                                includeGroups={true}
                                name="excludedTenants"
                                helperText="Optional. Tenants selected here are skipped even if they fall within the included tenants or group."
                              />
                            </Grid>
                          </Grid>
                        </CippButtonCard>
                      </Grid>

                      <Grid size={12}>
                        <CippButtonCard title="Alert Criteria" sx={{ mb: 3 }}>
                          <Grid container spacing={3} sx={{ mb: 2 }}>
                            <Grid size={12}>
                              <CippFormComponent
                                type="autoComplete"
                                multiple={false}
                                name="preset"
                                formControl={formControl}
                                label="Select an alert preset, or customize your own"
                                options={auditLogTemplates.map((template) => ({
                                  value: template.value,
                                  label: template.name,
                                }))}
                              />
                            </Grid>

                            <Grid size={12}>
                              <CippFormComponent
                                type="autoComplete"
                                name="logbook"
                                multiple={false}
                                creatable={false}
                                formControl={formControl}
                                validators={{
                                  required: {
                                    value: true,
                                    message: 'This field is required',
                                  },
                                }}
                                label="Select the log source"
                                options={logbookOptions}
                              />
                            </Grid>
                          </Grid>
                          <Grid size={12} sx={{ mb: 2 }}>
                            <Button
                              color="primary"
                              onClick={() => handleAddCondition()}
                              startIcon={
                                <SvgIcon>
                                  <CippIcons.PlusIcon />
                                </SvgIcon>
                              }
                            >
                              Add a condition
                            </Button>
                          </Grid>
                          {addedEvent.map((event) => (
                            <Grid
                              container
                              spacing={2}
                              key={event.id}
                              sx={{
                                justifyContent: 'space-around',
                                mb: 2,
                              }}
                            >
                              <Grid size={{ xs: 12, md: 4 }}>
                                <CippFormComponent
                                  type="autoComplete"
                                  multiple={false}
                                  name={`conditions.${event.id}.Property`}
                                  formControl={formControl}
                                  label="Select property"
                                  options={getAuditLogSchema(
                                    logbookWatcher?.value
                                  )}
                                  creatable={true}
                                  onCreateOption={(option) => {
                                    const propertyName = option.label || option

                                    // Return the option with String type for immediate use
                                    const newOption = {
                                      label: propertyName,
                                      value: 'String', // Always set to String for custom properties
                                    }

                                    return newOption
                                  }}
                                />
                              </Grid>
                              <Grid size={{ xs: 12, md: 4 }}>
                                <CippFormComponent
                                  type="autoComplete"
                                  multiple={false}
                                  name={`conditions.${event.id}.Operator`}
                                  formControl={formControl}
                                  label="is"
                                  options={[
                                    { value: 'eq', label: 'Equals to' },
                                    { value: 'ne', label: 'Not Equals to' },
                                    { value: 'like', label: 'Like' },
                                    { value: 'notlike', label: 'Not like' },
                                    {
                                      value: 'notmatch',
                                      label: 'Does not match',
                                    },
                                    { value: 'gt', label: 'Greater than' },
                                    { value: 'lt', label: 'Less than' },
                                    { value: 'in', label: 'In' },
                                    { value: 'notIn', label: 'Not In' },
                                  ]}
                                />
                              </Grid>
                              <Grid size={{ xs: 12, md: 3 }}>
                                {/* Show textField for String properties when NOT using in/notIn operators */}
                                <CippFormCondition
                                  field={`conditions.${event.id}.Property`}
                                  formControl={formControl}
                                  compareType="contains"
                                  compareValue={'String'}
                                  clearOnHide={false}
                                >
                                  <CippFormCondition
                                    field={`conditions.${event.id}.Operator`}
                                    formControl={formControl}
                                    compareType="isNotOneOf"
                                    compareValue={[
                                      { value: 'in', label: 'In' },
                                      { value: 'notIn', label: 'Not In' },
                                    ]}
                                  >
                                    <CippFormComponent
                                      type="textFieldWithVariables"
                                      name={`conditions.${event.id}.Input.value`}
                                      formControl={formControl}
                                      label="Input"
                                      includeSystemVariables={true}
                                    />
                                  </CippFormCondition>
                                </CippFormCondition>

                                {/* Show autocomplete with creatable for in/notIn operators (any property type) */}
                                <CippFormCondition
                                  field={`conditions.${event.id}.Operator`}
                                  formControl={formControl}
                                  compareType="isOneOf"
                                  compareValue={[
                                    { value: 'in', label: 'In' },
                                    { value: 'notIn', label: 'Not In' },
                                  ]}
                                  clearOnHide={false}
                                >
                                  <CippFormComponent
                                    type="autoComplete"
                                    multiple={true}
                                    name={`conditions.${event.id}.Input`}
                                    formControl={formControl}
                                    label="Input"
                                    creatable={true}
                                    options={
                                      propertyWatcher?.[
                                        event.id
                                      ]?.Property?.value?.startsWith('List:')
                                        ? auditLogSchema[
                                            propertyWatcher?.[event.id]
                                              ?.Property?.value
                                          ]
                                        : []
                                    }
                                    onCreateOption={(inputValue) => {
                                      if (typeof inputValue === 'string') {
                                        return {
                                          label: inputValue,
                                          value: inputValue,
                                        }
                                      }
                                      return inputValue
                                    }}
                                  />
                                </CippFormCondition>

                                {/* Show autocomplete for List properties when NOT using in/notIn operators */}
                                <CippFormCondition
                                  field={`conditions.${event.id}.Property`}
                                  formControl={formControl}
                                  compareType="contains"
                                  compareValue="List:"
                                  clearOnHide={false}
                                >
                                  <CippFormCondition
                                    field={`conditions.${event.id}.Operator`}
                                    formControl={formControl}
                                    compareType="isNotOneOf"
                                    compareValue={[
                                      { value: 'in', label: 'In' },
                                      { value: 'notIn', label: 'Not In' },
                                    ]}
                                  >
                                    <CippFormComponent
                                      type="autoComplete"
                                      multiple={
                                        propertyWatcher?.[event.id]?.Property
                                          ?.multi ?? false
                                      }
                                      name={`conditions.${event.id}.Input`}
                                      formControl={formControl}
                                      label="Input"
                                      options={
                                        auditLogSchema[
                                          propertyWatcher?.[event.id]?.Property
                                            ?.value
                                        ]
                                      }
                                    />
                                  </CippFormCondition>
                                </CippFormCondition>
                              </Grid>
                              <Grid size={{ xs: 12, md: 1 }}>
                                <Tooltip title="Remove condition">
                                  <IconButton
                                    color="error"
                                    onClick={() =>
                                      handleRemoveCondition(event.id)
                                    }
                                  >
                                    <CippIcons.Delete />
                                  </IconButton>
                                </Tooltip>
                              </Grid>
                            </Grid>
                          ))}
                        </CippButtonCard>
                      </Grid>

                      <Grid size={12}>
                        <CippButtonCard
                          title="Notification Settings"
                          sx={{ mb: 3 }}
                          CardButton={
                            <Button
                              disabled={isValid ? false : true}
                              type="submit"
                              startIcon={<CippIcons.Save />}
                            >
                              Save Alert
                            </Button>
                          }
                        >
                          <Grid container spacing={2}>
                            <Grid size={12}>
                              <CippFormComponent
                                type="autoComplete"
                                name="Actions"
                                label="Actions to take"
                                validators={{
                                  required: {
                                    value: true,
                                    message: 'This field is required',
                                  },
                                }}
                                formControl={formControl}
                                multiple={true}
                                creatable={false}
                                options={alertActions}
                              />
                            </Grid>
                            {psaPriorityEnabled && (
                              <CippFormCondition
                                field="Actions"
                                compareType="valueEq"
                                compareValue="generatePSA"
                                formControl={formControl}
                              >
                                <Grid size={12}>
                                  <CippFormComponent
                                    type="autoComplete"
                                    name="PsaTicketPriority"
                                    label="PSA Ticket Priority"
                                    formControl={formControl}
                                    multiple={false}
                                    creatable={false}
                                    options={psaPriorityOptions}
                                    disabled={psaPriorityUnavailable}
                                    isFetching={haloPriorityRequest.isFetching}
                                    helperText={psaPriorityHelperText}
                                  />
                                </Grid>
                              </CippFormCondition>
                            )}
                            {severityFields}
                            <CippFormCondition
                              formControl={formControl}
                              field="Actions"
                              compareType="valueContains"
                              compareValue="becremediate"
                            >
                              <Grid size={12}>
                                <CippFormComponent
                                  type="autoComplete"
                                  name="BecActions"
                                  label="BEC containment actions to run"
                                  formControl={formControl}
                                  multiple={true}
                                  creatable={false}
                                  helperText="Leave empty for the default set: reset password, block sign-in, revoke sessions, disable inbox rules (the four this action has always run). Critical actions run without a typed confirmation when triggered by an alert."
                                  api={{
                                    url: '/api/ListBECRemediationActions',
                                    queryKey: 'ListBECRemediationActions',
                                    labelField: (option) =>
                                      `${option.Label} (${option.Impact})`,
                                    valueField: 'Id',
                                  }}
                                />
                              </Grid>
                            </CippFormCondition>
                            <Grid size={12}>
                              <CippFormComponent
                                type="textField"
                                name="CustomSubject"
                                label="Custom Subject"
                                formControl={formControl}
                                helperText="This text will be prefixed with the Tenant default domain name for easier filtering (e.g. $TenantDomain - $CustomSubject). Leave blank to use default subject format."
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormComponent
                                type="textField"
                                name="AlertComment"
                                label="Alert Comment"
                                formControl={formControl}
                                multiline={true}
                                rows={3}
                                placeholder="Add documentation, FAQ links, or instructions for when this alert triggers..."
                              />
                            </Grid>

                            <Grid size={12}>
                              <CippApiResults apiObject={apiRequest} />
                            </Grid>
                          </Grid>
                        </CippButtonCard>
                      </Grid>
                    </Grid>
                  </form>
                </Grid>
              </Grid>
            )}

            {/* Scripted CIPP Alert Form */}
            {alertType === 'script' && (
              <Grid container spacing={3} sx={{ mt: 2, width: '100%' }}>
                <Grid size={12}>
                  <form
                    id="scriptAlertForm"
                    onSubmit={formControl.handleSubmit(handleScriptSubmit)}
                    disabled={isValid === false}
                  >
                    <Grid container spacing={3}>
                      <Grid size={12}>
                        <CippButtonCard title="Tenant Selector">
                          <Grid container spacing={3}>
                            <Grid size={12}>
                              <CippFormTenantSelector
                                allTenants={true}
                                multiple={true}
                                formControl={formControl}
                                label="Included Tenants for alert"
                                includeGroups={true}
                                required={true}
                                validators={{
                                  validate: (value) =>
                                    value?.length > 0 ||
                                    'At least one tenant or *All Tenants must be selected',
                                }}
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormTenantSelector
                                multiple={true}
                                label="Excluded Tenants for alert"
                                formControl={formControl}
                                allTenants={false}
                                includeGroups={true}
                                name="excludedTenants"
                                helperText="Optional. Tenants selected here are skipped even if they fall within the included tenants or group."
                              />
                            </Grid>
                          </Grid>
                        </CippButtonCard>
                      </Grid>

                      <Grid size={12}>
                        <CippButtonCard title="Alert Criteria">
                          <Grid spacing={2} container>
                            <Grid size={{ xs: 12, md: 6 }}>
                              <CippFormComponent
                                type="autoComplete"
                                validators={{ required: 'This field is required' }}
                                multiple={false}
                                creatable={false}
                                name="command"
                                formControl={formControl}
                                label="What alerting script should run"
                                options={alertList.map((cmd) => ({
                                  value: cmd,
                                  label: cmd.label,
                                }))}
                              />
                            </Grid>
                            <Grid size={{ xs: 12, md: 6 }}>
                              <CippFormComponent
                                type="autoComplete"
                                multiple={false}
                                creatable={false}
                                name="recurrence"
                                validators={{
                                  required: {
                                    value: true,
                                    message: 'This field is required',
                                  },
                                }}
                                formControl={formControl}
                                label="When should the alert run"
                                options={allowedRecurrenceOptions}
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormComponent
                                type="datePicker"
                                name="startDateTime"
                                formControl={formControl}
                                label="When should the first alert run?"
                                dateTimeType="datetime"
                              />
                            </Grid>
                            <Grid size={12}>
                              {commandValue?.value?.requiresInput &&
                                !commandValue.value?.multipleInput && (
                                  <CippFormComponent
                                    type={commandValue.value?.inputType}
                                    name={commandValue.value?.inputName}
                                    formControl={formControl}
                                    label={commandValue.value?.inputLabel}
                                    required={
                                      commandValue.value?.required || false
                                    }
                                    validators={{
                                      ...(commandValue.value?.validators || {}),
                                      ...(commandValue.value?.required
                                        ? {
                                            required: {
                                              value: true,
                                              message: 'This field is required',
                                            },
                                          }
                                        : {}),
                                    }}
                                    {...(commandValue.value?.inputType ===
                                    'autoComplete'
                                      ? {
                                          ...(commandValue.value?.api
                                            ? { api: commandValue.value.api }
                                            : {
                                                options:
                                                  commandValue.value?.options ||
                                                  [],
                                              }),
                                          creatable:
                                            commandValue.value?.creatable ??
                                            true,
                                          multiple:
                                            commandValue.value?.multiple ??
                                            true,
                                        }
                                      : {})}
                                  />
                                )}
                              {commandValue?.value?.multipleInput &&
                                commandValue.value?.inputs?.map(
                                  (input, index) => (
                                    <Grid
                                      container
                                      spacing={2}
                                      key={index}
                                      sx={{ mt: index > 0 ? 2 : 0 }}
                                    >
                                      <Grid size={12}>
                                        <CippFormComponent
                                          type={input.inputType}
                                          name={input.inputName}
                                          formControl={formControl}
                                          label={input.inputLabel}
                                          required={input.required || false}
                                          validators={{
                                            ...(input.validators || {}),
                                            ...(input.required
                                              ? {
                                                  required: {
                                                    value: true,
                                                    message:
                                                      'This field is required',
                                                  },
                                                }
                                              : {}),
                                          }}
                                          {...(input.inputType ===
                                          'autoComplete'
                                            ? {
                                                ...(input.api
                                                  ? { api: input.api }
                                                  : {
                                                      options:
                                                        input.options || [],
                                                    }),
                                                creatable:
                                                  input.creatable ?? true,
                                                multiple:
                                                  input.multiple ?? true,
                                              }
                                            : {})}
                                        />
                                      </Grid>
                                    </Grid>
                                  )
                                )}
                            </Grid>
                          </Grid>
                        </CippButtonCard>
                      </Grid>

                      <Grid size={12}>
                        <CippButtonCard
                          title="Notification Settings"
                          sx={{ mb: 3 }}
                          CardButton={
                            <Button
                              disabled={isValid ? false : true}
                              type="submit"
                              startIcon={<CippIcons.Save />}
                            >
                              Save Alert
                            </Button>
                          }
                        >
                          <Grid container spacing={2}>
                            <Grid size={12}>
                              <CippFormComponent
                                type="autoComplete"
                                name="postExecution"
                                label="Actions to take"
                                validators={{
                                  required: {
                                    value: true,
                                    message: 'This field is required',
                                  },
                                }}
                                formControl={formControl}
                                multiple={true}
                                creatable={false}
                                options={postExecutionOptions}
                                helperText={pushEnrolmentHint(pushDevices)}
                              />
                            </Grid>

                            <CippFormCondition
                              field="postExecution"
                              compareType="valueEq"
                              compareValue="PSA"
                              formControl={formControl}
                            >
                              <Grid size={12}>
                                <CippFormComponent
                                  type="autoComplete"
                                  name="PsaTicketStrategy"
                                  label="PSA Ticket Strategy"
                                  formControl={formControl}
                                  multiple={false}
                                  creatable={false}
                                  helperText="Overrides the HaloPSA Link Tickets to affected Users toggle for this alert. Handy for wide alerts (e.g. users without MFA) where you want one ticket per user or one ticket per tenant."
                                  options={psaStrategyDropdownOptions}
                                />
                              </Grid>
                            </CippFormCondition>

                            {psaPriorityEnabled && (
                              <CippFormCondition
                                field="postExecution"
                                compareType="valueEq"
                                compareValue="PSA"
                                formControl={formControl}
                              >
                                <Grid size={12}>
                                  <CippFormComponent
                                    type="autoComplete"
                                    name="PsaTicketPriority"
                                    label="PSA Ticket Priority"
                                    formControl={formControl}
                                    multiple={false}
                                    creatable={false}
                                    options={psaPriorityOptions}
                                    disabled={psaPriorityUnavailable}
                                    isFetching={haloPriorityRequest.isFetching}
                                    helperText={psaPriorityHelperText}
                                  />
                                </Grid>
                              </CippFormCondition>
                            )}

                            {severityFields}
                            <Grid size={12}>
                              <CippFormComponent
                                type="switch"
                                name="AlertReNotify"
                                label="Notify on every run while the alert is still active"
                                formControl={formControl}
                                helperText="Off: you are notified once when an item first appears or comes back. On: still-active items are sent again on every run. Snoozed items stay silent."
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormComponent
                                type="textField"
                                name="CustomSubject"
                                label="Custom Subject"
                                formControl={formControl}
                                helperText="This text will be prefixed with the Tenant default domain name for easier filtering (e.g. $TenantDomain - $CustomSubject). Leave blank to use default subject format."
                              />
                            </Grid>
                            <Grid size={12}>
                              <CippFormComponent
                                type="textField"
                                name="AlertComment"
                                label="Alert Comment"
                                formControl={formControl}
                                multiline={true}
                                rows={3}
                                placeholder="Add documentation, FAQ links, or instructions for when this alert triggers. Variable replacement like %tenantfilter%, %tenantname% and custom variables are supported. You can also use %resultcount% to include the number of results that triggered the alert."
                              />
                            </Grid>

                            <Grid size={12}>
                              <CippApiResults apiObject={apiRequest} />
                            </Grid>
                          </Grid>
                        </CippButtonCard>
                      </Grid>
                    </Grid>
                  </form>
                </Grid>
              </Grid>
            )}
          </Grid>
        </Stack>
      </Container>
    </Box>
  )
}

AlertWizard.getLayout = (page) => <DashboardLayout usesTenant={false}>{page}</DashboardLayout>

export default AlertWizard
