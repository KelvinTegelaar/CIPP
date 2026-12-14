import { Alert, Divider, InputAdornment, Typography } from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import CippFormComponent from '../CippComponents/CippFormComponent'
import { getCippValidator } from '../../utils/get-cipp-validator'
import { toAutoCompleteOptions } from '../../utils/to-autocomplete-options'
import { generateUsername } from '../../utils/generate-username'
import { CippFormCondition } from '../CippComponents/CippFormCondition'
import { CippFormDomainSelector } from '../CippComponents/CippFormDomainSelector'
import { CippFormUserSelector } from '../CippComponents/CippFormUserSelector'
import countryList from '../../data/countryList.json'
import { CippFormLicenseSelector } from '../CippComponents/CippFormLicenseSelector'
import { Grid } from '@mui/system'
import { ApiGetCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { useQueryClient } from '@tanstack/react-query'
import { useWatch } from 'react-hook-form'
import {
  filterCspSubscriptionsByLicence,
  getSingleCspLicenceMatch,
} from '../../utils/filter-csp-subscriptions'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/router'

// Exchange only sends a sharing invitation for these calendar access levels.
const sharedCalendarPermissionOptions = [
  { label: 'Editor', value: 'Editor' },
  { label: 'Reviewer', value: 'Reviewer' },
  { label: 'Limited Details', value: 'LimitedDetails' },
  { label: 'Availability Only', value: 'AvailabilityOnly' },
]

const sharedMailboxPermissionOptions = [
  { label: 'Full Access', value: 'FullAccess' },
  { label: 'Full Access (no Automapping)', value: 'FullAccessNoAutoMap' },
  { label: 'Send As', value: 'SendAs' },
  { label: 'Send on Behalf', value: 'SendOnBehalf' },
]

// Both selectors offer the same set: only shared mailboxes of the tenant are accepted.
const sharedMailboxApi = (tenantDomain) => ({
  queryKey: `SharedMailboxes-${tenantDomain}`,
  url: '/api/ListMailboxes',
  data: { RecipientTypeDetails: 'SharedMailbox', Minimal: true },
  labelField: (option) => `${option.displayName} (${option.UPN})`,
  valueField: 'UPN',
})

const sharePointSiteRoleOptions = [
  { label: 'Members', value: 'Members' },
  { label: 'Owners', value: 'Owners' },
  { label: 'Visitors', value: 'Visitors' },
]

const sharePointSiteApi = (tenantDomain) => ({
  queryKey: `SharePointSites-${tenantDomain}`,
  url: '/api/ListSites',
  data: { type: 'SharePointSiteUsage' },
  labelField: (option) => `${option.displayName} (${option.webUrl})`,
  valueField: 'webUrl',
  addedField: {
    rootWebTemplate: 'rootWebTemplate',
    ownerPrincipalName: 'ownerPrincipalName',
  },
})

const CippAddEditUser = (props) => {
  const { formControl, userSettingsDefaults, formType = 'add' } = props
  const tenantDomain = useSettings().currentTenant
  const [selectedTemplate, setSelectedTemplate] = useState(null)
  const [displayNameManuallySet, setDisplayNameManuallySet] = useState(false)
  const [usernameManuallySet, setUsernameManuallySet] = useState(false)
  // Tracks the template already applied to the form so we can tell a first
  // apply (fill empty fields) apart from a switch (replace/clear stale values)
  const appliedTemplateKeyRef = useRef(null)
  const router = useRouter()
  const { userId } = router.query

  // Get user default templates (only in add mode)
  const userTemplates = ApiGetCall({
    url: `/api/ListNewUserDefaults?TenantFilter=${tenantDomain}`,
    queryKey: `UserDefaults-${tenantDomain}`,
    refetchOnReconnect: false,
    enabled: formType === 'add',
  })
  const integrationSettings = ApiGetCall({
    url: '/api/ListExtensionsConfig',
    queryKey: 'ListExtensionsConfig',
    refetchOnMount: false,
    refetchOnReconnect: false,
  })
  // One CSP provider is active at a time; External CSP posts its SKU as cspLicense.
  const isExternalCsp =
    integrationSettings?.data?.ExternalCSP?.Enabled === true
  const cspLicenceLabel = isExternalCsp ? 'CSP' : 'Sherweb'
  const cspTermsParty = isExternalCsp ? 'your CSP provider' : 'Sherweb'
  // The Microsoft licences being bought: selected with no seats left.
  const selectedLicences = useWatch({
    control: formControl.control,
    name: 'licenses',
  })
  const licencesToBuy = (Array.isArray(selectedLicences) ? selectedLicences : [])
    .filter((licence) => licence?.label?.includes('(0 available)'))
    .map((licence) => licence.value)

  // Get all groups the is the user is a member of
  const userGroups = ApiGetCall({
    url: `/api/ListUserGroups?userId=${userId}&tenantFilter=${tenantDomain}`,
    queryKey: `User-${userId}-Groups-${tenantDomain}`,
    refetchOnMount: false,
    refetchOnReconnect: false,
    waiting: !!userId,
  })

  // Get all groups for the tenant
  const tenantGroups = ApiGetCall({
    url: `/api/ListGroups?tenantFilter=${tenantDomain}`,
    queryKey: `TenantGroupsList-${tenantDomain}`,
    refetchOnMount: false,
    refetchOnReconnect: false,
  })

  // Get manual entry custom data mappings for current tenant
  const manualEntryMappings = ApiGetCall({
    url: `/api/ListCustomDataMappings?sourceType=Manual Entry&directoryObject=User&tenantFilter=${tenantDomain}`,
    queryKey: `ManualEntryMappings-${tenantDomain}`,
    refetchOnMount: false,
    refetchOnReconnect: false,
  })

  // Use mappings directly since they're already filtered by the API
  const currentTenantManualMappings = useMemo(() => {
    if (manualEntryMappings.isSuccess) {
      return manualEntryMappings.data?.Results || []
    }
    return []
  }, [manualEntryMappings.isSuccess, manualEntryMappings.data])

  // Prefill manual entry custom data fields in edit mode. The fetched user's extension values sit
  // at the top level of the form (edit.jsx resets with the spread user object), while these fields
  // live under customData.*
  const currentUserObjectId = useWatch({
    control: formControl.control,
    name: 'id',
  })
  // Watched so a later form reset (the user query refetches after a save and on mount) re-seeds
  // the customData.* fields: reset wipes them, and without this the effect would not run again
  // because the user id did not change, leaving a saved value showing as unset.
  const manualAttributeNames = useMemo(
    () =>
      currentTenantManualMappings
        .map((mapping) => mapping.customDataAttribute?.value)
        .filter(Boolean),
    [currentTenantManualMappings]
  )
  const manualAttributeValues = useWatch({
    control: formControl.control,
    name: manualAttributeNames,
  })
  const manualAttributeValuesKey = JSON.stringify(manualAttributeValues ?? [])
  useEffect(() => {
    if (
      formType === 'add' ||
      !currentUserObjectId ||
      currentTenantManualMappings.length === 0
    )
      return
    currentTenantManualMappings.forEach((mapping) => {
      const attribute = mapping.customDataAttribute?.value
      if (!attribute) return
      const existing = formControl.getValues(`customData.${attribute}`)
      if (existing !== undefined && existing !== null && existing !== '') return
      const value = formControl.getValues(attribute)
      if (value !== undefined && value !== null) {
        formControl.setValue(`customData.${attribute}`, value)
      }
    })
  }, [
    formType,
    currentUserObjectId,
    currentTenantManualMappings,
    manualAttributeValuesKey,
  ])

  // Make new list of groups by removing userGroups from tenantGroups
  const filteredTenantGroups = useMemo(() => {
    if (tenantGroups.isSuccess && userGroups.isSuccess) {
      const tenantGroupsList = tenantGroups?.data || []

      return tenantGroupsList.filter(
        (tenantGroup) =>
          !userGroups?.data?.some(
            (userGroup) => userGroup.id === tenantGroup.id
          )
      )
    }
    return []
  }, [
    tenantGroups.isSuccess,
    userGroups.isSuccess,
    tenantGroups.data,
    userGroups.data,
  ])

  const watcher = useWatch({
    control: formControl.control,
    name: ['givenName', 'surname', 'userTemplate', 'AddToGroups'],
  })

  // Debounce givenName/surname so auto-generated displayName/username
  // don't trigger setValue on every keystroke
  const rawGivenName = watcher[0]
  const rawSurname = watcher[1]
  const [debouncedName, setDebouncedName] = useState({
    givenName: rawGivenName,
    surname: rawSurname,
  })
  const debounceRef = useRef(null)
  useEffect(() => {
    debounceRef.current = setTimeout(() => {
      setDebouncedName({ givenName: rawGivenName, surname: rawSurname })
    }, 250)
    return () => clearTimeout(debounceRef.current)
  }, [rawGivenName, rawSurname])

  // useWatch with a name array returns values in the same order
  const watchedFields = {
    givenName: debouncedName.givenName,
    surname: debouncedName.surname,
    userTemplate: watcher[2],
    AddToGroups: watcher[3],
  }

  // On edit, an empty licence box posts the same payload as "no licence change", which the
  // backend skips. Clearing the last licence therefore switches on Remove all licenses.
  const [licensesValue, removeLicensesValue] = useWatch({
    control: formControl.control,
    name: ['licenses', 'removeLicenses'],
  })
  const originalLicenseCount =
    formControl.formState.defaultValues?.licenses?.length ?? 0
  const hasLicenses = Array.isArray(licensesValue)
    ? licensesValue.length > 0
    : Boolean(licensesValue)
  const lastLicenseCleared =
    formType === 'edit' && originalLicenseCount > 0 && !hasLicenses
  const autoRemoveLicensesRef = useRef(false)
  useEffect(() => {
    if (lastLicenseCleared && !autoRemoveLicensesRef.current) {
      autoRemoveLicensesRef.current = true
      formControl.setValue('removeLicenses', true, { shouldDirty: true })
    } else if (!lastLicenseCleared && autoRemoveLicensesRef.current) {
      // Only undo our own switch, so a licence added back is not stripped on submit.
      autoRemoveLicensesRef.current = false
      formControl.setValue('removeLicenses', false)
    }
  }, [lastLicenseCleared])

  // Duplicate-username warning. The Users table already pulled the tenant's user list into the
  // tanstack cache when it loaded, so this reads that cache and makes no API request. The entry
  // is an infinite query (the table pages through nextLinks), so every page must be flattened -
  // checking one page would miss most of the tenant. Warning-only: the cache can be partial or
  // stale, so no conflict found is never presented as the name being available.
  const queryClient = useQueryClient()
  const usernameValue = useWatch({
    control: formControl.control,
    name: 'username',
  })
  const primDomainValue = useWatch({
    control: formControl.control,
    name: 'primDomain',
  })
  const usernameConflict = useMemo(() => {
    if (formType !== 'add' || !usernameValue || !primDomainValue?.value)
      return null
    const cachedUsers = queryClient
      .getQueryData([`Users - ${tenantDomain}`])
      ?.pages?.flatMap((page) => page?.Results ?? [])
    if (!cachedUsers?.length) return null
    const candidateUPN =
      `${usernameValue}@${primDomainValue.value}`.toLowerCase()
    const candidateSmtp = `smtp:${candidateUPN}`
    return (
      cachedUsers.find(
        (user) =>
          user?.userPrincipalName?.toLowerCase() === candidateUPN ||
          (Array.isArray(user?.proxyAddresses) &&
            user.proxyAddresses.some(
              (address) => address?.toLowerCase() === candidateSmtp
            ))
      ) ?? null
    )
  }, [
    formType,
    usernameValue,
    primDomainValue?.value,
    tenantDomain,
    queryClient,
  ])

  const validateOtherMails = (value) => {
    if (!value || (Array.isArray(value) && value.length === 0)) {
      return true
    }

    const emailList = (Array.isArray(value) ? value.join(',') : value)
      .split(',')
      .map((email) => email.trim())
      .filter(Boolean)

    const invalidEmail = emailList.find(
      (email) => getCippValidator(email, 'email') !== true
    )

    return !invalidEmail || `This is not a valid email: ${invalidEmail}`
  }

  useEffect(() => {
    //if watch.firstname changes, and watch.lastname changes, set displayname to firstname + lastname
    if (
      watchedFields.givenName &&
      watchedFields.surname &&
      formType === 'add'
    ) {
      // Only auto-set display name if user hasn't manually changed it
      if (!displayNameManuallySet) {
        // Build base display name from first and last name
        let displayName = `${watchedFields.givenName} ${watchedFields.surname}`

        // Add template displayName as suffix if it exists
        if (selectedTemplate?.displayName) {
          displayName += selectedTemplate.displayName
        }

        formControl.setValue('displayName', displayName, {
          shouldDirty: true,
          shouldValidate: true,
        })
      }

      // Auto-generate username if template has usernameFormat
      if (selectedTemplate?.usernameFormat && !usernameManuallySet) {
        // Extract the actual format string - it might be an object {label, value} or a string
        const formatString =
          typeof selectedTemplate.usernameFormat === 'string'
            ? selectedTemplate.usernameFormat
            : selectedTemplate.usernameFormat?.value ||
              selectedTemplate.usernameFormat?.label

        if (formatString) {
          const spaceHandling =
            typeof selectedTemplate.usernameSpaceHandling === 'string'
              ? selectedTemplate.usernameSpaceHandling
              : selectedTemplate.usernameSpaceHandling?.value ||
                selectedTemplate.usernameSpaceHandling?.label ||
                'keep'

          const spaceReplacement =
            typeof selectedTemplate.usernameSpaceReplacement === 'string'
              ? selectedTemplate.usernameSpaceReplacement
              : selectedTemplate.usernameSpaceReplacement?.value ||
                selectedTemplate.usernameSpaceReplacement?.label ||
                ''

          const generatedUsername = generateUsername(
            formatString,
            watchedFields.givenName,
            watchedFields.surname,
            spaceHandling,
            spaceReplacement
          )
          if (generatedUsername) {
            formControl.setValue('username', generatedUsername, {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        }
      }
    }
  }, [watchedFields.givenName, watchedFields.surname, selectedTemplate])

  // Reset manual flags and selected template when form is reset (fields become empty)
  useEffect(() => {
    if (
      formType === 'add' &&
      !watchedFields.givenName &&
      !watchedFields.surname &&
      !watchedFields.userTemplate
    ) {
      setDisplayNameManuallySet(false)
      setUsernameManuallySet(false)
      // Only clear selected template if it's not the default template
      if (selectedTemplate && !selectedTemplate.defaultForTenant) {
        setSelectedTemplate(null)
        appliedTemplateKeyRef.current = null
      }
    }
  }, [
    watchedFields.givenName,
    watchedFields.surname,
    watchedFields.userTemplate,
    formType,
    selectedTemplate,
  ])

  // Auto-select default template for tenant
  useEffect(() => {
    if (
      formType === 'add' &&
      userTemplates.isSuccess &&
      !watchedFields.userTemplate
    ) {
      const defaultTemplate = userTemplates.data?.find(
        (template) => template.defaultForTenant === true
      )
      if (defaultTemplate) {
        formControl.setValue('userTemplate', {
          label: defaultTemplate.templateName,
          value: defaultTemplate.GUID,
          addedFields: defaultTemplate,
        })
        setSelectedTemplate(defaultTemplate)
      }
    }
  }, [userTemplates.isSuccess, formType])

  // Auto-populate fields when template selected
  useEffect(() => {
    if (formType !== 'add' || !watchedFields.userTemplate?.addedFields) return
    const template = watchedFields.userTemplate.addedFields
    const templateKey =
      watchedFields.userTemplate.value ?? template.GUID ?? template.templateName

    // Apply a template once per selection. useWatch hands back a freshly cloned userTemplate
    // whenever any other watched field changes - AddToGroups included - so without this guard the
    // effect re-fires while the operator is still filling the form and overwrites whatever they
    // have done to the template-driven fields since. That is what made groups appended after the
    // template silently disappear (or linger on screen while never reaching the API).
    if (appliedTemplateKeyRef.current === templateKey) return

    // Distinguish the first apply from a switch. On a switch we replace
    // template-driven fields (and clear ones the new template doesn't define)
    // so stale values from the previous template don't linger. On the first
    // apply we only fill fields that have a template value, so we don't clobber
    // input the user already entered or copied from another user.
    const isSwitch = appliedTemplateKeyRef.current !== null
    appliedTemplateKeyRef.current = templateKey

    setSelectedTemplate(template)

    // Reset manual edit flags when template changes
    setDisplayNameManuallySet(false)
    setUsernameManuallySet(false)

    // Apply a template value to a field. When the template has a value we set
    // it; when it doesn't and this is a switch we clear the field (emptyValue)
    // so the previous template's value doesn't linger.
    const applyField = (fieldName, value, emptyValue = '') => {
      const hasValue = Array.isArray(value)
        ? value.length > 0
        : value !== undefined && value !== null && value !== ''
      if (hasValue) {
        formControl.setValue(fieldName, value, {
          shouldDirty: true,
          shouldValidate: true,
        })
      } else if (isSwitch) {
        formControl.setValue(fieldName, emptyValue, {
          shouldDirty: true,
          shouldValidate: true,
        })
      }
    }

    // Primary domain - accept both object and string formats
    const primDomainValue = template.primDomain
      ? typeof template.primDomain === 'string'
        ? { label: template.primDomain, value: template.primDomain }
        : template.primDomain
      : null
    applyField('primDomain', primDomainValue, null)

    // Usage location - accept both object and string formats
    const usageLocationCode =
      typeof template.usageLocation === 'string'
        ? template.usageLocation
        : template.usageLocation?.value
    const country = usageLocationCode
      ? countryList.find((c) => c.Code === usageLocationCode)
      : null
    applyField(
      'usageLocation',
      country ? { label: country.Name, value: country.Code } : null,
      null
    )

    applyField('jobTitle', template.jobTitle)
    applyField('addedAliases', template.addedAliases)
    applyField('streetAddress', template.streetAddress)
    applyField('city', template.city)
    applyField('state', template.state)
    applyField('postalCode', template.postalCode)
    applyField('country', template.country)
    applyField('companyName', template.companyName)
    applyField('department', template.department)
    applyField('mobilePhone', template.mobilePhone)
    applyField('Autopassword', template.Autopassword === true, false)
    applyField('MustChangePass', template.MustChangePass === true, false)
    applyField('perUserMfa', template.perUserMfa === true, false)

    const templateBusinessPhone = Array.isArray(template.businessPhones)
      ? template.businessPhones[0]
      : template.businessPhones
    applyField(
      'businessPhones',
      templateBusinessPhone ? [templateBusinessPhone] : [],
      []
    )

    // Licenses - match the format expected by CippFormLicenseSelector
    applyField(
      'licenses',
      Array.isArray(template.licenses) ? template.licenses : [],
      []
    )

    // Groups from template
    const templateGroups = template.addToGroups || template.groupMemberships
    const rawGroups = templateGroups
      ? Array.isArray(templateGroups)
        ? templateGroups
        : [templateGroups]
      : []
    const groups = rawGroups.map((g) => {
      if (g.label && g.value) return g
      const groupType = g.groupTypes?.includes('Unified')
        ? 'Microsoft 365'
        : g.mailEnabled && !g.groupTypes?.includes('Unified')
          ? g.securityEnabled
            ? 'Mail-Enabled Security'
            : 'Distribution list'
          : 'Security'
      return {
        label: g.mail ? `${g.displayName} - ${g.mail}` : g.displayName,
        value: g.id,
        addedFields: { groupType },
      }
    })
    applyField('AddToGroups', groups, [])

    // Shared mailbox/calendar selections may be stored as option objects or as bare values
    // depending on when the template was saved, so normalise before handing them to the fields.
    applyField(
      'sharedMailboxes',
      toAutoCompleteOptions(template.sharedMailboxes),
      []
    )
    applyField(
      'sharedMailboxPermission',
      toAutoCompleteOptions(
        template.sharedMailboxPermission,
        sharedMailboxPermissionOptions
      ),
      []
    )
    applyField(
      'sharedCalendars',
      toAutoCompleteOptions(template.sharedCalendars),
      []
    )
    applyField(
      'sharedCalendarPermission',
      toAutoCompleteOptions(
        template.sharedCalendarPermission,
        sharedCalendarPermissionOptions
      )[0] ?? null,
      null
    )
    applyField('sharePointSites', toAutoCompleteOptions(template.sharePointSites), [])
    applyField(
      'sharePointSiteRole',
      toAutoCompleteOptions(template.sharePointSiteRole, sharePointSiteRoleOptions)[0] ?? null,
      null
    )
    applyField('setManager', toAutoCompleteOptions(template.setManager)[0] ?? null, null)
    if (userSettingsDefaults?.userAttributes?.some((attribute) => attribute.value === 'sponsor')) {
      applyField('setSponsor', toAutoCompleteOptions(template.setSponsor)[0] ?? null, null)
    }

    // Custom user attributes. On a switch, clear every known attribute field
    // first so attributes the new template doesn't define don't linger, then
    // apply the template's values.
    if (isSwitch) {
      userSettingsDefaults?.userAttributes
        ?.filter((attribute) => attribute.value !== 'sponsor')
        .forEach((attribute) => {
          formControl.setValue(
            `defaultAttributes.${attribute.label}.Value`,
            '',
            {
              shouldDirty: true,
            }
          )
        })
    }
    if (template.defaultAttributes) {
      Object.entries(template.defaultAttributes).forEach(([key, attr]) => {
        applyField(`defaultAttributes.${key}.Value`, attr?.Value)
      })
    }
  }, [watchedFields.userTemplate, formType])

  return (
    <Grid container spacing={2}>
      {formType === 'add' && (
        <>
          <Grid size={{ md: 6, xs: 12 }}>
            <CippFormUserSelector
              formControl={formControl}
              name="userProperties"
              label="Copy properties from another user"
              multiple={false}
              select={
                'id,userPrincipalName,displayName,givenName,surname,mailNickname,jobTitle,department,streetAddress,city,state,postalCode,companyName,mobilePhone,businessPhones,usageLocation,office'
              }
              addedField={{
                groupType: 'calculatedGroupType',
                displayName: 'displayName',
                userPrincipalName: 'userPrincipalName',
                id: 'id',
                givenName: 'givenName',
                surname: 'surname',
                mailNickname: 'mailNickname',
                jobTitle: 'jobTitle',
                department: 'department',
                streetAddress: 'streetAddress',
                city: 'city',
                state: 'state',
                postalCode: 'postalCode',
                companyName: 'companyName',
                mobilePhone: 'mobilePhone',
                businessPhones: 'businessPhones',
                usageLocation: 'usageLocation',
                office: 'office',
              }}
              showRefresh={true}
            />
          </Grid>
          <Grid size={{ md: 6, xs: 12 }}>
            <CippFormComponent
              type="autoComplete"
              label="User Template (optional)"
              name="userTemplate"
              multiple={false}
              options={
                userTemplates.isSuccess
                  ? userTemplates.data?.map((template) => ({
                      label: template.templateName,
                      value: template.GUID,
                      addedFields: template,
                    }))
                  : []
              }
              customAction={{
                icon: <CippIcons.Sync />,
                tooltip: 'Refresh templates',
                onClick: () => {
                  userTemplates.refetch()
                },
                position: 'outside',
              }}
              isFetching={userTemplates.isFetching}
              formControl={formControl}
            />
          </Grid>
        </>
      )}
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="First Name"
          name="givenName"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 64,
              message: 'First Name cannot exceed 64 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Last Name"
          name="surname"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 64,
              message: 'Last Name cannot exceed 64 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Display Name"
          name="displayName"
          formControl={formControl}
          validators={{
            required: 'Display Name is required',
            maxLength: {
              value: 256,
              message: 'Display Name cannot exceed 256 characters',
            },
          }}
          onChange={(e) => {
            setDisplayNameManuallySet(true)
          }}
          required={true}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Username"
          slotProps={{ input: { endAdornment: <InputAdornment position="end">@</InputAdornment> } }}
          name="username"
          formControl={formControl}
          validators={{
            required: 'Username is required',
            maxLength: {
              value: 64,
              message: 'Username cannot exceed 64 characters',
            },
            pattern: {
              value: /^[A-Za-z0-9'.\-_!#^~]+$/,
              message:
                "Username can only contain letters, numbers, and ' . - _ ! # ^ ~ characters",
            },
          }}
          onChange={(e) => {
            setUsernameManuallySet(true)
          }}
          required={true}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormDomainSelector
          formControl={formControl}
          name="primDomain"
          label="Primary Domain name"
          validators={{ required: 'Primary Domain is required' }}
          showRefresh={true}
        />
      </Grid>
      {formType === 'add' && usernameConflict && (
        <Grid size={{ xs: 12 }}>
          <Alert severity="warning">
            {`${usernameValue}@${primDomainValue?.value} is already in use by "${usernameConflict.displayName}" (${usernameConflict.userPrincipalName}).`}
          </Alert>
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Add Aliases"
          placeholder="One alias per line"
          name="addedAliases"
          formControl={formControl}
          multiline
          rows={4}
        />
      </Grid>

      <Grid size={{ xs: 12 }}>
        <Typography variant="h6">Settings</Typography>
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CippFormComponent
          type="switch"
          label="Create password manually"
          name="Autopassword"
          formControl={formControl}
        />
        <CippFormCondition
          formControl={formControl}
          field="Autopassword"
          compareType="is"
          compareValue={true}
        >
          <Grid size={{ xs: 12 }}>
            <CippFormComponent
              type="password"
              fullWidth
              label="Password"
              name="password"
              formControl={formControl}
              validators={{
                validate: (value) => {
                  const isManualPasswordEnabled =
                    formControl.getValues('Autopassword')
                  if (!isManualPasswordEnabled) {
                    return true
                  }
                  return Boolean(value)
                },
              }}
            />
          </Grid>
        </CippFormCondition>
      </Grid>
      <Grid size={{ xs: 12, sm: 6 }}>
        <CippFormComponent
          type="switch"
          label="Require password change at next logon"
          name="MustChangePass"
          formControl={formControl}
        />
      </Grid>
      {formType === 'add' && (
        <Grid size={{ xs: 12, sm: 6 }}>
          <CippFormComponent
            type="switch"
            label="Enforce Per-User MFA"
            name="perUserMfa"
            formControl={formControl}
          />
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <CippFormComponent
          type="autoComplete"
          label="Usage Location"
          name="usageLocation"
          multiple={false}
          defaultValue={userSettingsDefaults?.usageLocation || 'US'}
          options={countryList.map(({ Code, Name }) => ({
            label: Name,
            value: Code,
          }))}
          formControl={formControl}
        />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <CippFormLicenseSelector
          label="Licenses"
          name="licenses"
          formControl={formControl}
          showRefresh={true}
        />
      </Grid>
      {(integrationSettings?.data?.Sherweb?.Enabled === true ||
        isExternalCsp) && (
        <>
          <CippFormCondition
            formControl={formControl}
            field="licenses"
            compareType="labelContains"
            compareValue="(0 available)"
            labelCompare={true}
          >
            <Grid size={{ xs: 12, sm: 6 }}>
              <CippFormComponent
                type="switch"
                label="0 Licences available. Purchase new licence?"
                name="sherweb"
                formControl={formControl}
              />
            </Grid>
            <CippFormCondition
              formControl={formControl}
              field="sherweb"
              compareType="is"
              compareValue={true}
            >
              <Grid size={{ xs: 12 }}>
                <Alert severity="info">
                  This will Purchase a new {cspLicenceLabel} License for the
                  user, according to the terms and conditions with{' '}
                  {cspTermsParty}. When the
                  license becomes available, CIPP will assign the license to
                  this user.
                </Alert>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="autoComplete"
                  // Options are filtered when they load, so remount when the licences change.
                  key={`csp-${licencesToBuy.join(',')}`}
                  api={{
                    queryKey: `SKU-${tenantDomain}`,
                    url: '/api/ListCSPsku',
                    data: { currentSkuOnly: true },
                    labelField: (option) =>
                      `${option?.productName ?? option?.name} (${option?.sku})`,
                    valueField: 'sku',
                    // External CSP providers can tag subscriptions with the Microsoft skuId.
                    ...(isExternalCsp && {
                      dataFilter: (options) => {
                        const match = getSingleCspLicenceMatch(
                          options,
                          licencesToBuy
                        )
                        if (match) {
                          formControl.setValue('cspLicense', match)
                        }
                        return filterCspSubscriptionsByLicence(
                          options,
                          licencesToBuy
                        )
                      },
                    }),
                  }}
                  label={`${cspLicenceLabel} License`}
                  name={isExternalCsp ? 'cspLicense' : 'sherwebLicense'}
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>
          </CippFormCondition>
        </>
      )}
      <Grid size={{ xs: 12, sm: 6 }}>
        <CippFormComponent
          type="switch"
          label="Remove all licenses"
          name="removeLicenses"
          formControl={formControl}
        />
      </Grid>
      {lastLicenseCleared && (
        <Grid size={{ xs: 12 }}>
          {removeLicensesValue ? (
            <Alert severity="warning">
              All licenses will be removed from this user when you submit.
            </Alert>
          ) : (
            <Alert severity="info">
              Licenses will not be changed. Turn on Remove all licenses to take
              the last license off this user.
            </Alert>
          )}
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Job Title"
          name="jobTitle"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 128,
              message: 'Job Title cannot exceed 128 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Street"
          name="streetAddress"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 1024,
              message: 'Street Address cannot exceed 1024 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="City"
          name="city"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 128,
              message: 'City cannot exceed 128 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="State/Province"
          name="state"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 128,
              message: 'State/Province cannot exceed 128 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Postal Code"
          name="postalCode"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 40,
              message: 'Postal Code cannot exceed 40 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Country"
          name="country"
          formControl={formControl}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Company Name"
          name="companyName"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 64,
              message: 'Company Name cannot exceed 64 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Department"
          name="department"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 64,
              message: 'Department cannot exceed 64 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Mobile #"
          name="mobilePhone"
          formControl={formControl}
          validators={{
            maxLength: {
              value: 64,
              message: 'Mobile # cannot exceed 64 characters',
            },
          }}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Business #"
          name="businessPhones[0]"
          formControl={formControl}
        />
      </Grid>
      <Grid size={{ md: 6, xs: 12 }}>
        <CippFormComponent
          type="textField"
          fullWidth
          label="Alternate Email Addresses (comma separated)"
          name="otherMails"
          formControl={formControl}
          validators={{ validate: validateOtherMails }}
        />
      </Grid>
      {userSettingsDefaults?.userAttributes
        ?.filter((attribute) => attribute.value !== 'sponsor')
        .map((attribute, idx) => (
          <Grid size={{ xs: 12, sm: 6 }} key={idx}>
            <CippFormComponent
              type="textField"
              fullWidth
              label={attribute.label}
              name={`defaultAttributes.${attribute.label}.Value`}
              formControl={formControl}
            />
          </Grid>
        ))}

      {/* Set Manager */}
      <Grid size={{ xs: 12 }}>
        <CippFormUserSelector
          formControl={formControl}
          name="setManager"
          label="Set Manager"
          valueField="userPrincipalName"
          select={
            'id,userPrincipalName,displayName,givenName,surname,mailNickname,jobTitle,department,streetAddress,city,state,postalCode,companyName,mobilePhone,businessPhones,usageLocation,office'
          }
          multiple={false}
          showRefresh={true}
        />
      </Grid>
      {userSettingsDefaults?.userAttributes?.some(
        (attribute) => attribute.value === 'sponsor'
      ) && (
        <Grid size={{ xs: 12 }}>
          <CippFormUserSelector
            formControl={formControl}
            name="setSponsor"
            label="Set Sponsor"
            valueField="userPrincipalName"
            select={
              'id,userPrincipalName,displayName,givenName,surname,mailNickname,jobTitle,department,streetAddress,city,state,postalCode,companyName,mobilePhone,businessPhones,usageLocation,office'
            }
            multiple={false}
            showRefresh={true}
          />
        </Grid>
      )}
      <Grid size={{ xs: 12 }}>
        <CippFormUserSelector
          formControl={formControl}
          name="copyFrom"
          label="Copy groups from user"
          select={
            'id,userPrincipalName,displayName,givenName,surname,mailNickname,jobTitle,department,streetAddress,city,state,postalCode,companyName,mobilePhone,businessPhones,usageLocation,office'
          }
          multiple={false}
          showRefresh={true}
        />
      </Grid>
      <Grid size={{ xs: 12 }}>
        <CippFormComponent
          type="autoComplete"
          label="Add to Groups"
          name="AddToGroups"
          multiple={true}
          options={
            (formType === 'edit'
              ? filteredTenantGroups
              : tenantGroups?.data
            )?.map((group) => ({
              label: group.mail ? `${group.displayName} - ${group.mail}` : group.displayName,
              value: group.id,
              addedFields: {
                groupType: group.groupType,
                calculatedGroupType: group.calculatedGroupType,
              },
            })) || []
          }
          isFetching={tenantGroups.isFetching}
          creatable={false}
          formControl={formControl}
          customAction={{
            icon: <CippIcons.Sync />,
            tooltip: 'Refresh groups',
            onClick: () => {
              tenantGroups.refetch()
              if (formType === 'edit') {
                userGroups.refetch()
              }
            },
            position: 'outside',
          }}
        />
      </Grid>
      {formType === 'add' && (
        <>
          <Grid size={{ xs: 12, md: 8 }}>
            <CippFormComponent
              type="autoComplete"
              label="Shared Mailboxes"
              name="sharedMailboxes"
              multiple={true}
              creatable={false}
              api={sharedMailboxApi(tenantDomain)}
              helperText="Access is granted 15 minutes after creation, once Exchange has provisioned the user's mailbox. With Full Access, Outlook adds the mailbox automatically."
              formControl={formControl}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <CippFormComponent
              type="autoComplete"
              label="Shared Mailbox Permissions"
              name="sharedMailboxPermission"
              multiple={true}
              creatable={false}
              options={sharedMailboxPermissionOptions}
              helperText="Defaults to Full Access. Select several to grant them together."
              formControl={formControl}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 8 }}>
            <CippFormComponent
              type="autoComplete"
              label="Shared Calendars"
              name="sharedCalendars"
              multiple={true}
              creatable={false}
              api={sharedMailboxApi(tenantDomain)}
              helperText="The user is sent a sharing invitation for these calendars 15 minutes after creation, once Exchange has provisioned their mailbox."
              formControl={formControl}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <CippFormComponent
              type="autoComplete"
              label="Shared Calendar Permission"
              name="sharedCalendarPermission"
              multiple={false}
              creatable={false}
              options={sharedCalendarPermissionOptions}
              helperText="Defaults to Editor."
              formControl={formControl}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 8 }}>
            <CippFormComponent
              type="autoComplete"
              label="SharePoint Sites"
              name="sharePointSites"
              multiple={true}
              creatable={false}
              api={sharePointSiteApi(tenantDomain)}
              helperText="The user is added to these sites 15 minutes after creation, once the account has replicated to SharePoint."
              formControl={formControl}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <CippFormComponent
              type="autoComplete"
              label="SharePoint Site Role"
              name="sharePointSiteRole"
              multiple={false}
              creatable={false}
              options={sharePointSiteRoleOptions}
              helperText="Defaults to Members."
              formControl={formControl}
            />
          </Grid>
        </>
      )}
      {formType === 'edit' && (
        <Grid size={{ xs: 12 }}>
          <CippFormComponent
            type="autoComplete"
            label="Remove from Groups"
            name="RemoveFromGroups"
            multiple={true}
            options={userGroups?.data?.map((userGroups) => ({
              label: userGroups.DisplayName,
              value: userGroups.id,
              addedFields: {
                groupType: userGroups.groupType,
                calculatedGroupType: userGroups.calculatedGroupType,
              },
            }))}
            creatable={false}
            formControl={formControl}
            customAction={{
              icon: <CippIcons.Sync />,
              tooltip: 'Refresh groups',
              onClick: () => {
                tenantGroups.refetch()
                if (formType === 'edit') {
                  userGroups.refetch()
                }
              },
              position: 'outside',
            }}
          />
        </Grid>
      )}
      {/* Manual Entry Custom Data Fields */}
      {currentTenantManualMappings.length > 0 && (
        <>
          <Grid size={{ xs: 12 }}>
            <Typography variant="h6">Custom Data</Typography>
          </Grid>
          {currentTenantManualMappings.map((mapping, index) => {
            const fieldName = `customData.${mapping.customDataAttribute.value}`
            const fieldLabel = mapping.manualEntryFieldLabel
            const dataType = mapping.customDataAttribute.addedFields.dataType

            // Determine field type based on the custom data attribute type
            const getFieldType = (dataType) => {
              switch (dataType?.toLowerCase()) {
                case 'boolean':
                  return 'switch'
                case 'datetime':
                case 'date':
                  return 'datePicker'
                case 'string':
                default:
                  return 'textField'
              }
            }

            return (
              <Grid size={{ md: 6, xs: 12 }} key={`manual-entry-${index}`}>
                <CippFormComponent
                  type={getFieldType(dataType)}
                  fullWidth
                  label={fieldLabel}
                  name={fieldName}
                  formControl={formControl}
                  placeholder={`Enter ${fieldLabel.toLowerCase()}`}
                />
              </Grid>
            )
          })}
        </>
      )}
      {/* Schedule User Creation / Edit */}
      <>
        <Grid size={{ xs: 12 }}>
          <Divider />
        </Grid>
        <Grid size={{ xs: 12 }}>
          <CippFormComponent
            type="switch"
            label={
              formType === 'add'
                ? 'Schedule user creation'
                : 'Schedule this user edit'
            }
            name="Scheduled.enabled"
            formControl={formControl}
          />
          <CippFormCondition
            formControl={formControl}
            field="Scheduled.enabled"
            compareType="is"
            compareValue={true}
          >
            <Grid size={{ xs: 12 }}>
              <label>
                {formType === 'add'
                  ? 'Scheduled creation Date'
                  : 'Scheduled edit date'}
              </label>
              <CippFormComponent
                type="datePicker"
                name="Scheduled.date"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Send results to Webhook"
                name="postExecution.webhook"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="Send results to E-mail"
                name="postExecution.email"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="Send results to PSA"
                name="postExecution.psa"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="Push notification to my devices"
                name="postExecution.push"
                formControl={formControl}
              />
              <CippFormComponent
                type="textField"
                fullWidth
                label="Reference"
                name="reference"
                placeholder="Enter a reference that will be added to the notification title"
                formControl={formControl}
              />
            </Grid>
            {integrationSettings?.data?.HaloPSA?.Enabled === true && (
              <CippFormCondition
                formControl={formControl}
                field="postExecution.psa"
                compareType="is"
                compareValue={true}
              >
                {/* These Grids sit inside a plain Grid item, not the form's spacing={2} container,
                    so the gap has to be set here or the box butts against Reference. */}
                <Grid size={{ xs: 12 }} sx={{ mt: 2 }}>
                  <CippFormComponent
                    type="number"
                    fullWidth
                    label="HaloPSA Ticket"
                    name="PsaTicketId"
                    placeholder="Enter the related HaloPSA Ticket ID"
                    helperText="The results are added to the associated ticket in HaloPSA as a note instead of raising a new ticket."
                    formControl={formControl}
                  />
                </Grid>
              </CippFormCondition>
            )}
          </CippFormCondition>
        </Grid>
      </>
    </Grid>
  );
}

export default CippAddEditUser
