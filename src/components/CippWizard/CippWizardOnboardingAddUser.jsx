import { Alert, Stack } from '@mui/material'
import { useEffect, useMemo, useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useSettings } from '../../hooks/use-settings'
import {
  getNewUserRequest,
  getTemplateSetupDefaults,
  isCalendarLevelMissing,
} from '../../utils/get-onboarding-fixes'
import { ONBOARDING_PROGRESS_ACTIONS } from '../CippComponents/CippJobProgress'
import CippAddEditUser from '../CippFormPages/CippAddEditUser'
import {
  CippWizardOnboardingSetup,
  SETUP_FIELD,
} from './CippWizardOnboardingSetup'
import { CippWizardStepButtons } from './CippWizardStepButtons'

const SETUP_TEMPLATE_FIELD = 'HIDDEN_setupTemplate'

// Defined once: a new object on each render would restart the progress polling.
export const ONBOARDING_JOB_PROGRESS = {
  idField: 'DeploymentId',
  title: 'Onboarding Progress',
  url: (id) => `/api/ListOnboardingProgress?DeploymentId=${id}`,
  actions: ONBOARDING_PROGRESS_ACTIONS,
}

// Hosts the Add User form as the wizard's last step. The form keeps its own state; its values and
// the mailbox and OneDrive setup, kept in the wizard's form, are posted as one onboarding job.
export const CippWizardOnboardingAddUser = (props) => {
  const { formControl, onPreviousStep, onNextStep, currentStep, lastStep } =
    props
  const settings = useSettings()
  const tenant = useWatch({
    control: formControl.control,
    name: 'tenantFilter',
  })?.value
  // The Add User form loads its domains, licenses and groups for the tenant in the tenant selector.
  const tenantMatches = tenant === settings.currentTenant

  const addForm = useForm({
    mode: 'onChange',
    defaultValues: {
      tenantFilter: tenant,
      usageLocation: settings.usageLocation,
    },
  })
  const copied = useWatch({ control: addForm.control, name: 'userProperties' })
  const setup = useWatch({ control: formControl.control, name: SETUP_FIELD })
  const userTemplate = useWatch({
    control: addForm.control,
    name: 'userTemplate',
  })

  // The tenant's default template also pre-fills the mailbox and OneDrive setup, once per
  // template: the marker lives in the wizard's form so stepping back and forth does not re-apply it.
  useEffect(() => {
    if (!userTemplate?.addedFields?.defaultForTenant) return
    if (formControl.getValues(SETUP_TEMPLATE_FIELD) === userTemplate.value)
      return
    formControl.setValue(SETUP_TEMPLATE_FIELD, userTemplate.value)
    const defaults = getTemplateSetupDefaults(
      userTemplate.addedFields,
      formControl.getValues(SETUP_FIELD)
    )
    Object.entries(defaults).forEach(([field, value]) =>
      formControl.setValue(`${SETUP_FIELD}.${field}`, value)
    )
  }, [userTemplate?.value])

  // Copy properties from another user, as the Add User drawer does.
  useEffect(() => {
    if (!copied) return
    const { userPrincipalName, usageLocation, ...fields } =
      copied.addedFields || {}
    const [mailNickname, domain] = (userPrincipalName ?? '').split('@')
    if (mailNickname) fields.mailNickname = mailNickname
    if (domain) fields.primDomain = { label: domain, value: domain }
    if (usageLocation)
      fields.usageLocation = { label: usageLocation, value: usageLocation }
    fields.tenantFilter = tenant
    const currentTemplate = addForm.getValues('userTemplate')
    if (currentTemplate) fields.userTemplate = currentTemplate
    addForm.reset(fields)
  }, [copied])

  const submitControl = useMemo(
    () => ({
      ...addForm,
      getValues: () =>
        getNewUserRequest(
          tenant,
          addForm.getValues(),
          formControl.getValues(SETUP_FIELD)
        ),
    }),
    [addForm, tenant]
  )
  // The progress renders below a long form; bring it into view.
  const resultsEnd = useRef(null)
  const showResults = () =>
    setTimeout(() => resultsEnd.current?.scrollIntoView({ block: 'end' }), 300)

  return (
    <Stack spacing={3}>
      {!tenantMatches && (
        <Alert severity="warning">
          New users are created in the tenant selected in the tenant selector at
          the top of the page. Switch it to {tenant}, or go back and choose that
          tenant, to continue.
        </Alert>
      )}
      {tenantMatches && (
        <CippAddEditUser
          formControl={addForm}
          userSettingsDefaults={settings}
          formType="add"
        />
      )}
      {tenantMatches && (
        <CippWizardOnboardingSetup
          formControl={formControl}
          tenant={tenant}
          note="These run 15 to 30 minutes after the user is created, once the licence has taken effect. A step that fails can be run again from the progress shown here or from the User Onboarding page."
        />
      )}
      <CippWizardStepButtons
        postUrl="/api/ExecOnboardUser"
        queryKeys={[`Users-${tenant}`, 'OnboardingJobs*']}
        jobProgress={ONBOARDING_JOB_PROGRESS}
        currentStep={currentStep}
        lastStep={lastStep}
        onPreviousStep={onPreviousStep}
        onNextStep={onNextStep}
        formControl={submitControl}
        noSubmitButton={!tenantMatches}
        submitButtonDisabled={isCalendarLevelMissing(setup)}
        onSuccess={showResults}
      />
      <div ref={resultsEnd} />
    </Stack>
  )
}

export default CippWizardOnboardingAddUser
