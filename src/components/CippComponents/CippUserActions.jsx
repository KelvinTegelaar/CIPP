import { useEffect } from 'react'
import { CippIcons } from '../../utils/icon-registry'
import { getCippLicenseTranslation } from '../../utils/get-cipp-license-translation'
import { useSettings } from '../../hooks/use-settings.js'
import { usePermissions } from '../../hooks/use-permissions'
import { Tooltip, Box, Divider, Typography, Alert, Skeleton, Link, IconButton } from '@mui/material'
import CippFormComponent from './CippFormComponent'
import { MfaVerifyForm } from './CippMfaVerifyForm'
import { CippSharedMailboxLicenseAlert } from './CippSharedMailboxLicenseAlert'
import { CippOneDriveCopyLibraryPicker } from './CippOneDriveCopyLibraryPicker'
import { oneDriveShortcutLocation } from '../../utils/onedrive-copy-fields'
import { CippFormCondition } from './CippFormCondition'
import { useWatch } from 'react-hook-form'
import { ApiGetCall } from '../../api/ApiCall'
import { isMultiTenant, tenantScope } from '../../utils/tenant-selection'
import { BEC_WINDOW_FIELDS, becInvestigateRequest } from '../../utils/bec-objectives'
import { getRowTenant } from '../../utils/resolve-row-templates'

// Separate component for Manage Licenses form to avoid hook issues
const ManageLicensesForm = ({ formControl, tenant }) => {
  const licenseOperation = useWatch({
    control: formControl.control,
    name: 'LicenseOperation',
  })

  const removeAllLicenses = useWatch({
    control: formControl.control,
    name: 'RemoveAllLicenses',
  })

  const replaceAllLicenses = useWatch({
    control: formControl.control,
    name: 'ReplaceAllLicenses',
  })

  // Handle both string values and object values with .value property
  const licenseOpValue = licenseOperation?.value || licenseOperation

  const isRemoveOperation = licenseOpValue === 'Remove'
  const isReplaceOperation = licenseOpValue === 'Replace'
  const showLicensesToRemove = isRemoveOperation && !removeAllLicenses
  const showLicensesToReplace = isReplaceOperation && !replaceAllLicenses

  // Clear fields when operation changes to prevent stale data submission
  useEffect(() => {
    if (licenseOpValue) {
      // Clear all license-related fields when switching operations
      if (licenseOpValue === 'Add') {
        // Clear Remove/Replace specific fields
        formControl.setValue('RemoveAllLicenses', false)
        formControl.setValue('ReplaceAllLicenses', false)
        formControl.setValue('LicensesToRemove', [])
        formControl.setValue('LicensesToReplace', [])
      } else if (licenseOpValue === 'Remove') {
        // Clear Add/Replace specific fields
        formControl.setValue('ReplaceAllLicenses', false)
        formControl.setValue('LicensesToReplace', [])
        formControl.setValue('Licenses', [])
      } else if (licenseOpValue === 'Replace') {
        // Clear Remove specific fields
        formControl.setValue('RemoveAllLicenses', false)
        formControl.setValue('LicensesToRemove', [])
      }
    }
  }, [licenseOpValue, formControl])

  // Clear LicensesToReplace when ReplaceAllLicenses is toggled
  useEffect(() => {
    if (isReplaceOperation && replaceAllLicenses) {
      formControl.setValue('LicensesToReplace', [])
    }
  }, [replaceAllLicenses, isReplaceOperation, formControl])

  return (
    <>
      <CippFormComponent
        type="radio"
        name="LicenseOperation"
        label="License Operation"
        formControl={formControl}
        options={[
          { label: 'Add Licenses', value: 'Add' },
          { label: 'Remove Licenses', value: 'Remove' },
          { label: 'Replace Licenses', value: 'Replace' },
        ]}
        validators={{ required: 'Please select a license operation' }}
      />

      {isRemoveOperation && (
        <CippFormComponent
          type="switch"
          name="RemoveAllLicenses"
          label="Remove All Existing Licenses"
          formControl={formControl}
        />
      )}

      {isReplaceOperation && (
        <CippFormComponent
          type="switch"
          name="ReplaceAllLicenses"
          label="Replace All Existing Licenses"
          formControl={formControl}
        />
      )}

      {showLicensesToRemove && (
        <CippFormComponent
          type="autoComplete"
          name="LicensesToRemove"
          label="Select Licenses to Remove"
          multiple={true}
          creatable={false}
          formControl={formControl}
          validators={{ required: 'Please select at least one license to remove' }}
          api={{
            url: '/api/ListLicenses',
            labelField: (option) => option.displayName || option.skuPartNumber,
            valueField: 'skuId',
            data: { IncludeExcluded: true },
            queryKey: `ListLicenses-${tenant}`,
            showRefresh: true,
          }}
        />
      )}

      {showLicensesToReplace && (
        <CippFormComponent
          type="autoComplete"
          name="LicensesToReplace"
          label="Select Licenses to Replace"
          multiple={true}
          creatable={false}
          formControl={formControl}
          validators={{ required: 'Please select at least one license to replace' }}
          api={{
            url: '/api/ListLicenses',
            labelField: (option) => option.displayName || option.skuPartNumber,
            valueField: 'skuId',
            data: { IncludeExcluded: true },
            queryKey: `ListLicenses-${tenant}`,
            showRefresh: true,
          }}
        />
      )}

      {(licenseOpValue === 'Add' || isReplaceOperation) && (
        <CippFormComponent
          type="autoComplete"
          name="Licenses"
          label={isReplaceOperation ? 'Select New Licenses' : 'Select Licenses'}
          multiple={true}
          creatable={false}
          formControl={formControl}
          validators={{ required: 'Please select at least one license' }}
          api={{
            url: '/api/ListLicenses',
            labelField: (option) =>
              `${option.displayName || option.skuPartNumber} (${
                option.availableUnits || 0
              } available)`,
            valueField: 'skuId',
            data: { IncludeExcluded: true },
            queryKey: `ListLicenses-Available-${tenant}`,
            showRefresh: true,
          }}
        />
      )}
    </>
  )
}

// Separate component for the Temporary Access Pass form so it can query the tenant's
// TAP policy to validate the allowed lifetime range and enforce one-time use when forced
export const TemporaryAccessPassForm = ({ formControl, row }) => {
  const tenantFilter = useSettings().currentTenant
  const rowData = Array.isArray(row) ? row[0] : row
  const tenant = isMultiTenant(tenantFilter) && rowData?.Tenant ? rowData.Tenant : tenantFilter

  const tapPolicy = ApiGetCall({
    url: '/api/ListGraphRequest',
    data: {
      Endpoint:
        'policies/authenticationMethodsPolicy/authenticationMethodConfigurations/TemporaryAccessPass',
      ...tenantScope(tenant),
    },
    queryKey: `TAPPolicy-${tenant}`,
  })

  const policy = tapPolicy.data?.Results?.[0]
  const oneTimeUseForced = policy?.isUsableOnce === true

  useEffect(() => {
    if (!policy) return
    // Deferred a tick: CippApiDialog resets the form in a mount effect that runs after
    // this child effect, so an immediate setValue would be wiped when the query is cached
    const timer = setTimeout(() => {
      formControl.setValue('isUsableOnce', oneTimeUseForced)
    }, 0)
    return () => clearTimeout(timer)
  }, [tapPolicy.dataUpdatedAt])

  if (tapPolicy.isLoading) {
    return (
      <>
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={40} />
      </>
    )
  }

  return (
    <>
      {tapPolicy.isSuccess && policy?.state !== 'enabled' && (
        <Alert
          severity="error"
          action={
            <Tooltip title="Re-check the TAP policy state">
              <span>
                <IconButton
                  size="small"
                  color="inherit"
                  onClick={() => tapPolicy.refetch()}
                  disabled={tapPolicy.isFetching}
                >
                  <CippIcons.Refresh fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          }
        >
          Temporary Access Pass is not enabled in this tenant's authentication method policy and
          creating a TAP will fail. Enable it on the{' '}
          <Link href="/tenant/administration/authentication-methods" target="_blank">
            Authentication Methods
          </Link>{' '}
          page first, then re-check.
        </Alert>
      )}
      <CippFormComponent
        type="number"
        name="lifetimeInMinutes"
        label="Lifetime (Minutes)"
        formControl={formControl}
        placeholder="Leave blank for default"
        helperText={
          policy
            ? `Tenant policy allows ${policy.minimumLifetimeInMinutes ?? 10} to ${
                policy.maximumLifetimeInMinutes ?? 480
              } minutes (default ${policy.defaultLifetimeInMinutes ?? 60})`
            : undefined
        }
        validators={
          policy
            ? {
                min: {
                  value: policy.minimumLifetimeInMinutes ?? 10,
                  message: `Minimum lifetime is ${policy.minimumLifetimeInMinutes ?? 10} minutes`,
                },
                max: {
                  value: policy.maximumLifetimeInMinutes ?? 480,
                  message: `Maximum lifetime is ${policy.maximumLifetimeInMinutes ?? 480} minutes`,
                },
              }
            : undefined
        }
      />
      <Tooltip
        title={oneTimeUseForced ? 'One-time use is enforced by the tenant TAP policy' : ''}
        placement="bottom"
      >
        <Box>
          <CippFormComponent
            type="switch"
            name="isUsableOnce"
            label={
              oneTimeUseForced ? 'One-time use only (enforced by policy)' : 'One-time use only'
            }
            formControl={formControl}
            disabled={oneTimeUseForced}
          />
        </Box>
      </Tooltip>
      <CippFormComponent
        type="datePicker"
        name="startDateTime"
        label="Start Date/Time (leave blank for immediate)"
        dateTimeType="datetime"
        formControl={formControl}
      />
      <CippFormComponent
        type="switch"
        name="generatePwPushLink"
        label="Generate PwPush link"
        helperText="Returns a PwPush link instead of the plain TAP so it can be shared securely. Requires the PwPush integration to be enabled; falls back to the plain TAP if the link cannot be created."
        formControl={formControl}
      />
    </>
  )
}

// Separate component for Out of Office form to avoid hook issues
export const OutOfOfficeForm = ({ formControl, row }) => {
  const tenantFilter = useSettings().currentTenant
  const rowData = Array.isArray(row) ? row[0] : row
  const tenant = isMultiTenant(tenantFilter) && rowData?.Tenant ? rowData.Tenant : tenantFilter
  // Only prefill for a single selected user; with multiple users there is no single current value
  const singleUserUpn =
    (!Array.isArray(row) || row.length === 1) && rowData?.userPrincipalName
      ? rowData.userPrincipalName
      : null

  const currentOoO = ApiGetCall({
    url: '/api/ListOoO',
    data: { UserId: singleUserUpn, ...tenantScope(tenant) },
    queryKey: `ListOoO-${singleUserUpn}-${tenant}`,
    waiting: !!singleUserUpn,
  })

  // Send the browser's IANA timezone so the API can display local times in the response
  useEffect(() => {
    try {
      formControl.setValue('timezone', Intl.DateTimeFormat().resolvedOptions().timeZone)
    } catch {
      // Fallback: leave timezone unset; API will display UTC
    }
  }, [])

  useEffect(() => {
    const data = currentOoO.data
    if (!data?.AutoReplyState) return
    // Deferred a tick: CippApiDialog resets the form in a mount effect that runs after
    // this child effect, so an immediate setValue would be wiped when the query is cached
    const timer = setTimeout(() => {
      formControl.setValue('AutoReplyState', {
        label: data.AutoReplyState,
        value: data.AutoReplyState,
      })
      formControl.setValue('InternalMessage', data.InternalMessage || '')
      formControl.setValue('ExternalMessage', data.ExternalMessage || '')
      formControl.setValue(
        'StartTime',
        data.StartTime ? new Date(data.StartTime).getTime() / 1000 : null
      )
      formControl.setValue('EndTime', data.EndTime ? new Date(data.EndTime).getTime() / 1000 : null)
      formControl.setValue('CreateOOFEvent', data.CreateOOFEvent === true)
      formControl.setValue('OOFEventSubject', data.OOFEventSubject || '')
      formControl.setValue(
        'AutoDeclineFutureRequestsWhenOOF',
        data.AutoDeclineFutureRequestsWhenOOF === true
      )
      formControl.setValue('DeclineEventsForScheduledOOF', data.DeclineEventsForScheduledOOF === true)
      formControl.setValue('DeclineMeetingMessage', data.DeclineMeetingMessage || '')
    }, 0)
    return () => clearTimeout(timer)
  }, [currentOoO.dataUpdatedAt])

  // Watch the Auto Reply State value
  const autoReplyState = useWatch({
    control: formControl.control,
    name: 'AutoReplyState',
  })

  // Calculate if date fields should be disabled
  const areDateFieldsDisabled = autoReplyState?.value !== 'Scheduled'

  if (singleUserUpn && currentOoO.isLoading) {
    return (
      <>
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={40} />
        <Skeleton variant="rounded" height={80} />
        <Skeleton variant="rounded" height={80} />
      </>
    )
  }

  return (
    <>
      <CippFormComponent
        type="autoComplete"
        name="AutoReplyState"
        label="Auto Reply State"
        multiple={false}
        formControl={formControl}
        creatable={false}
        options={[
          { label: 'Enabled', value: 'Enabled' },
          { label: 'Disabled', value: 'Disabled' },
          { label: 'Scheduled', value: 'Scheduled' },
        ]}
      />

      <Tooltip
        title={
          areDateFieldsDisabled
            ? 'Scheduling is only available when Auto Reply State is set to Scheduled'
            : ''
        }
        placement="bottom"
      >
        <Box>
          <CippFormComponent
            type="datePicker"
            label="Start Date/Time"
            name="StartTime"
            formControl={formControl}
            disabled={areDateFieldsDisabled}
          />
        </Box>
      </Tooltip>

      <Tooltip
        title={
          areDateFieldsDisabled
            ? 'Scheduling is only available when Auto Reply State is set to Scheduled'
            : ''
        }
        placement="bottom"
      >
        <Box>
          <CippFormComponent
            type="datePicker"
            label="End Date/Time"
            name="EndTime"
            formControl={formControl}
            disabled={areDateFieldsDisabled}
          />
        </Box>
      </Tooltip>

      <CippFormComponent
        type="richText"
        label="Internal Message"
        name="InternalMessage"
        formControl={formControl}
        multiline
        rows={4}
      />

      <CippFormComponent
        type="richText"
        label="External Message"
        name="ExternalMessage"
        formControl={formControl}
        multiline
        rows={4}
      />

      {!areDateFieldsDisabled && (
        <>
          <Divider sx={{ my: 1 }} />
          <Typography variant="subtitle2">Calendar Options</Typography>

          <CippFormComponent
            type="switch"
            name="CreateOOFEvent"
            label="Block my calendar for this period"
            formControl={formControl}
          />
          <CippFormCondition
            formControl={formControl}
            field="CreateOOFEvent"
            compareType="is"
            compareValue={true}
          >
            <CippFormComponent
              type="textField"
              name="OOFEventSubject"
              label="Calendar Event Subject"
              formControl={formControl}
            />
          </CippFormCondition>

          <CippFormComponent
            type="switch"
            name="AutoDeclineFutureRequestsWhenOOF"
            label="Automatically decline new invitations during this period"
            formControl={formControl}
          />

          <CippFormComponent
            type="switch"
            name="DeclineEventsForScheduledOOF"
            label="Decline and cancel my meetings during this period"
            formControl={formControl}
          />
          <CippFormCondition
            formControl={formControl}
            field="DeclineEventsForScheduledOOF"
            compareType="is"
            compareValue={true}
          >
            <CippFormComponent
              type="richText"
              name="DeclineMeetingMessage"
              label="Decline Message"
              formControl={formControl}
              multiline
              rows={3}
            />
          </CippFormCondition>
        </>
      )}
    </>
  )
}

// On-premises attributes Microsoft documents as clearable on cloud-only users once directory sync is gone:
// https://learn.microsoft.com/entra/identity/hybrid/connect/tshoot-clear-on-premises-attributes
const onPremAttributeOptions = [
  {
    label: 'Immutable ID (onPremisesImmutableId)',
    value: 'onPremisesImmutableId',
  },
  {
    label: 'Distinguished Name (onPremisesDistinguishedName)',
    value: 'onPremisesDistinguishedName',
  },
  {
    label: 'Domain Name (onPremisesDomainName)',
    value: 'onPremisesDomainName',
  },
  {
    label: 'SAM Account Name (onPremisesSamAccountName)',
    value: 'onPremisesSamAccountName',
  },
  {
    label: 'Security Identifier (onPremisesSecurityIdentifier)',
    value: 'onPremisesSecurityIdentifier',
  },
  {
    label: 'User Principal Name (onPremisesUserPrincipalName)',
    value: 'onPremisesUserPrincipalName',
  },
  {
    label: 'Object Identifier (onPremisesObjectIdentifier)',
    value: 'onPremisesObjectIdentifier',
  },
]

export const useCippUserActions = () => {
  const tenant = useSettings().currentTenant

  const { checkPermissions } = usePermissions()
  const canWriteUser = checkPermissions(['Identity.User.ReadWrite'])
  const canWriteDirectory = checkPermissions(['Tenant.Directory.ReadWrite'])
  const canWriteMailbox = checkPermissions(['Exchange.Mailbox.ReadWrite'])
  const canWriteGroup = checkPermissions(['Identity.Group.ReadWrite'])

  return [
    {
      //tested
      label: 'View User',
      link: '/identity/administration/users/user?userId=[id]',
      pinned: true,
      multiPost: false,
      icon: <CippIcons.EyeIcon />,
      color: 'success',
    },
    {
      //tested
      label: 'Edit User',
      link: '/identity/administration/users/user/edit?userId=[id]',
      pinned: true,
      icon: <CippIcons.Edit />,
      color: 'success',
      target: '_self',
      condition: () => canWriteUser,
    },
    {
      label: 'Exchange Settings',
      link: '/identity/administration/users/user/exchange?userId=[id]',
      pinned: true,
      icon: <CippIcons.Mail />,
      color: 'success',
      target: '_self',
    },
    {
      label: 'Offboard User',
      link: '/identity/administration/offboarding-wizard?tenantFilter=[Tenant]&users=[userPrincipalName]',
      pinned: true,
      multiPost: false,
      icon: <CippIcons.PersonOff />,
      color: 'warning',
      target: '_self',
      condition: () => canWriteUser,
    },
    {
      label: 'View in Entra',
      link: 'https://entra.microsoft.com/[Tenant]/#view/Microsoft_AAD_UsersAndTenants/UserProfileMenuBlade/~/overview/userId/[id]',
      pinned: true,
      icon: <CippIcons.Launch />,
      color: 'info',
      target: '_blank',
      multiPost: false,
      external: true,
    },
    {
      label: 'Create Template from User',
      type: 'POST',
      icon: <CippIcons.ContentCopy />,
      url: '/api/AddUserDefaults',
      fields: [
        {
          type: 'textField',
          name: 'templateName',
          label: 'Template Name',
          validators: { required: 'Please enter a template name' },
        },
        {
          type: 'switch',
          name: 'defaultForTenant',
          label: 'Default for Tenant',
        },
      ],
      customDataformatter: (row, action, formData) => {
        const user = Array.isArray(row) ? row[0] : row
        const licenses =
          user.assignedLicenses?.map((l) => ({
            label: getCippLicenseTranslation([l])?.[0] || l.skuId,
            value: l.skuId,
          })) || []
        const primDomain = user.userPrincipalName?.split('@')[1] || ''
        return {
          ...tenantScope(tenant),
          templateName: formData.templateName,
          defaultForTenant: formData.defaultForTenant || false,
          sourceUserId: user.id,
          primDomain: primDomain,
          jobTitle: user.jobTitle || '',
          department: user.department || '',
          streetAddress: user.streetAddress || '',
          city: user.city || '',
          state: user.state || '',
          postalCode: user.postalCode || '',
          country: user.country || '',
          companyName: user.companyName || '',
          mobilePhone: user.mobilePhone || '',
          'businessPhones[0]': user.businessPhones?.[0] || '',
          usageLocation: user.usageLocation || '',
          licenses: licenses,
        }
      },
      confirmText:
        "Create a new user default template based on [displayName]'s properties (job title, department, location, licenses, and group memberships).",
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      // Queues one BEC run per selected user (bulk-capable); results land on
      // the BEC Reports page
      label: 'BEC Remediation',
      type: 'POST',
      url: '/api/ExecBECBulkCheck',
      icon: <CippIcons.MagnifyingGlassIcon />,
      data: { UserIds: 'id' },
      multiPost: true,
      bulkFilterEligible: true,
      fields: BEC_WINDOW_FIELDS,
      customDataformatter: (row, _action, formData) =>
        becInvestigateRequest(row, 'id', getRowTenant(row, tenant), formData),
      confirmText:
        'Queue a Business Email Compromise investigation for the selected users? Each run is kept; see the Business Email Compromise page under Identity.',
      condition: (row) => row.userType !== 'Guest',
    },
    {
      //tested
      label: 'Create Temporary Access Pass',
      type: 'POST',
      icon: <CippIcons.Key />,
      url: '/api/ExecCreateTAP',
      data: { ID: 'userPrincipalName' },
      children: ({ formHook, row }) => <TemporaryAccessPassForm formControl={formHook} row={row} />,
      confirmText:
        'Are you sure you want to create a Temporary Access Pass for [userPrincipalName]?',
      multiPost: false,
      allowResubmit: true,
      condition: () => canWriteUser,
    },
    {
      //tested
      label: 'Re-require MFA registration',
      type: 'POST',
      icon: <CippIcons.PhonelinkSetup />,
      url: '/api/ExecResetMFA',
      data: { ID: 'userPrincipalName' },
      confirmText: 'Are you sure you want to reset MFA for [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      //tested
      label: 'Send MFA Push',
      type: 'POST',
      icon: <CippIcons.PhonelinkLock />,
      url: '/api/ExecSendPush',
      data: { UserEmail: 'userPrincipalName' },
      children: ({ formHook, row }) => <MfaVerifyForm formControl={formHook} row={row} />,
      confirmText: 'Send an MFA request to [userPrincipalName]?',
      multiPost: false,
    },
    {
      //tested
      label: 'Set Per-User MFA',
      type: 'POST',
      icon: <CippIcons.Fingerprint />,
      url: '/api/ExecPerUserMFA',
      data: { userId: 'id', userPrincipalName: 'userPrincipalName' },
      fields: [
        {
          type: 'autoComplete',
          name: 'State',
          label: 'State',
          options: [
            { label: 'Enforced', value: 'Enforced' },
            { label: 'Enabled', value: 'Enabled' },
            { label: 'Disabled', value: 'Disabled' },
          ],
          multiple: false,
          creatable: false,
          validators: { required: 'Please select an MFA state' },
        },
      ],
      confirmText: 'Are you sure you want to set per-user MFA for these users?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      //tested
      label: 'Convert Mailbox',
      type: 'POST',
      icon: <CippIcons.SwapHoriz />,
      url: '/api/ExecConvertMailbox',
      data: { ID: 'userPrincipalName' },
      fields: [
        {
          type: 'radio',
          name: 'MailboxType',
          label: 'Mailbox Type',
          options: [
            { label: 'User Mailbox', value: 'Regular' },
            { label: 'Shared Mailbox', value: 'Shared' },
            { label: 'Room Mailbox', value: 'Room' },
            { label: 'Equipment Mailbox', value: 'Equipment' },
          ],
          validators: { required: 'Please select a mailbox type' },
        },
        { name: 'sharedMailboxLicenseWarning', component: CippSharedMailboxLicenseAlert },
      ],
      confirmText: 'Pick the type of mailbox you want to convert [userPrincipalName] to:',
      multiPost: false,
      condition: () => canWriteMailbox,
    },
    {
      //tested
      label: 'Enable Online Archive',
      type: 'POST',
      icon: <CippIcons.Archive />,
      url: '/api/ExecEnableArchive',
      data: { ID: 'userPrincipalName' },
      confirmText: 'Are you sure you want to enable the online archive for [userPrincipalName]?',
      multiPost: false,
      condition: (row) => canWriteMailbox,
    },
    {
      //tested
      label: 'Set Out of Office',
      type: 'POST',
      icon: <CippIcons.MeetingRoom />,
      url: '/api/ExecSetOoO',
      data: {
        userId: 'userPrincipalName',
        tenantFilter: 'Tenant',
      },
      children: ({ formHook: formControl, row }) => (
        <OutOfOfficeForm formControl={formControl} row={row} />
      ),
      confirmText: 'Are you sure you want to set the out of office?',
      multiPost: false,
      condition: () => canWriteMailbox,
    },
    {
      label: 'Add to Group',
      type: 'POST',
      icon: <CippIcons.GroupAdd />,
      url: '/api/EditGroup',
      customDataformatter: (row, action, formData) => {
        // Build the member list from selected users
        let addMember = []
        if (Array.isArray(row)) {
          row
            .map((r) => ({
              label: r.displayName,
              value: r.id,
              addedFields: {
                id: r.id,
                userPrincipalName: r.userPrincipalName,
                displayName: r.displayName,
              },
            }))
            .forEach((r) => addMember.push(r))
        } else {
          addMember.push({
            label: row.displayName,
            value: row.id,
            addedFields: {
              id: row.id,
              userPrincipalName: row.userPrincipalName,
              displayName: row.displayName,
            },
          })
        }

        // Handle multiple groups - return an array of requests (one per group)
        const selectedGroups = Array.isArray(formData.groupId)
          ? formData.groupId
          : [formData.groupId]

        return selectedGroups.map((group) => ({
          addMember: addMember,
          ...tenantScope(tenant),
          groupId: group,
        }))
      },
      fields: [
        {
          type: 'autoComplete',
          name: 'groupId',
          label: 'Select groups to add the user to',
          multiple: true,
          creatable: false,
          validators: { required: 'Please select at least one group' },
          api: {
            url: '/api/ListGroups',
            labelField: (option) => {
              const name = option?.mail
                ? `${option.displayName} - ${option.mail}`
                : (option?.displayName ?? '')
              return option?.calculatedGroupType
                ? `${name} (${option.calculatedGroupType})`
                : name
            },
            valueField: 'id',
            addedField: {
              groupType: 'groupType',
              groupName: 'displayName',
            },
            queryKey: `groups-${tenant}`,
            showRefresh: true,
          },
        },
      ],
      confirmText: 'Are you sure you want to add [userPrincipalName] to the selected groups?',
      multiPost: false,
      allowResubmit: true,
      condition: () => canWriteGroup,
    },
    {
      label: 'Manage Licenses',
      type: 'POST',
      url: '/api/ExecBulkLicense',
      icon: <CippIcons.CardMembership />,
      data: { userIds: 'id' },
      multiPost: true,
      allowResubmit: true,
      children: ({ formHook: formControl }) => (
        <ManageLicensesForm formControl={formControl} tenant={tenant} />
      ),
      confirmText: 'Are you sure you want to manage licenses for the selected users?',
      condition: () => canWriteUser,
    },
    {
      label: 'Disable Email Forwarding',
      type: 'POST',
      url: '/api/ExecEmailForward',
      icon: <CippIcons.ForwardToInbox />,
      data: {
        username: 'userPrincipalName',
        userid: 'userPrincipalName',
        ForwardOption: '!disabled',
      },
      confirmText: "Are you sure you want to disable forwarding of [userPrincipalName]'s emails?",
      multiPost: false,
      condition: () => canWriteMailbox,
    },
    {
      label: 'Pre-provision OneDrive',
      type: 'POST',
      icon: <CippIcons.CloudDone />,
      url: '/api/ExecOneDriveProvision',
      data: { UserPrincipalName: 'userPrincipalName' },
      confirmText: 'Are you sure you want to pre-provision OneDrive for [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Set OneDrive External Sharing',
      type: 'POST',
      icon: <CippIcons.Share />,
      url: '/api/ExecSetOneDriveSharing',
      data: { UPN: 'userPrincipalName' },
      fields: [
        {
          type: 'autoComplete',
          name: 'SharingCapability',
          label: 'Sharing Level',
          multiple: false,
          creatable: false,
          validators: { required: 'Please select a sharing level' },
          options: [
            { label: 'Disabled - No external sharing allowed', value: 'Disabled' },
            {
              label: 'External User Sharing Only - Guests must sign in',
              value: 'ExternalUserSharingOnly',
            },
            {
              label: 'External User and Guest Sharing - Anyone links allowed',
              value: 'ExternalUserAndGuestSharing',
            },
            {
              label: 'Existing External User Sharing Only - Existing guests only',
              value: 'ExistingExternalUserSharingOnly',
            },
          ],
        },
      ],
      confirmText: "Select the sharing level for [userPrincipalName]'s OneDrive:",
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Add OneDrive Shortcut',
      type: 'POST',
      icon: <CippIcons.Shortcut />,
      url: '/api/ExecOneDriveShortCut',
      data: {
        username: 'userPrincipalName',
        userid: 'id',
      },
      defaultvalues: {
        destination: { label: 'Shortcuts folder (Microsoft UI)', value: 'shortcuts' },
      },
      fields: [
        { name: 'location', component: CippOneDriveCopyLibraryPicker, ...oneDriveShortcutLocation },
        {
          type: 'autoComplete',
          name: 'destination',
          label: 'Shortcut location',
          multiple: false,
          creatable: false,
          options: [
            { label: 'OneDrive root', value: 'root' },
            { label: 'Shortcuts folder (Microsoft UI)', value: 'shortcuts' },
          ],
          validators: { required: 'Please select a shortcut location' },
        },
        {
          type: 'textField',
          name: 'shortcutName',
          label: 'Shortcut name (optional)',
          helperText: 'Leave blank to keep the library or site name.',
          validators: {
            validate: (value) => {
              if (!value) return true
              if (/["*:<>?/\\|]/.test(value)) return 'Cannot contain any of: " * : < > ? / \\ |'
              if (value !== value.trim()) return 'Cannot start or end with a space'
              if (value.endsWith('.')) return 'Cannot end with a period'
              if (value.length > 255) return 'Cannot be longer than 255 characters'
              return true
            },
          },
        },
      ],
      confirmText: 'Select a SharePoint site and where to create the OneDrive shortcut:',
      // One request for all selected users: the backend attempts every user and reports each
      // failure in place, so a bulk rollout does not stop at the first user that already has it.
      multiPost: true,
      allowResubmit: true,
      condition: () => canWriteUser,
    },
    {
      label: 'Migrate OneDrive Shortcuts',
      type: 'POST',
      icon: <CippIcons.FolderOpen />,
      url: '/api/ExecMigrateOneDriveShortCuts',
      data: {
        username: 'userPrincipalName',
        userid: 'id',
      },
      confirmText:
        'Migrate root OneDrive shortcuts for [userPrincipalName] into the Shortcuts folder?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Set Sign In State',
      type: 'POST',
      icon: <CippIcons.LockPerson />,
      url: '/api/ExecDisableUser',
      data: { ID: 'id' },
      // Pre-select the current sign-in state; leave unselected when the
      // selected rows have mixed states. String values match what a radio
      // click produces (e.target.value is always a string).
      defaultvalues: (row) => {
        const states = [...new Set((Array.isArray(row) ? row : [row]).map((r) => r?.accountEnabled))]
        return states.length === 1 && typeof states[0] === 'boolean'
          ? { Enable: String(states[0]) }
          : {}
      },
      fields: [
        {
          type: 'radio',
          name: 'Enable',
          label: 'Sign In State',
          options: [
            { label: 'Enabled', value: true },
            { label: 'Disabled', value: false },
          ],
          validators: {
            required: 'Please select a sign-in state',
            validate: (value, formValues, row) => {
              const states = [
                ...new Set((Array.isArray(row) ? row : [row]).map((r) => r?.accountEnabled)),
              ]
              if (
                states.length === 1 &&
                typeof states[0] === 'boolean' &&
                String(value) === String(states[0])
              ) {
                return 'Sign-in state is unchanged'
              }
              return true
            },
          },
        },
      ],
      confirmText: 'Are you sure you want to set the sign-in state for [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Reset Password',
      type: 'POST',
      icon: <CippIcons.LockReset />,
      url: '/api/ExecResetPass',
      data: {
        ID: 'userPrincipalName',
        displayName: 'displayName',
      },
      fields: [
        {
          type: 'switch',
          name: 'MustChange',
          label: 'Must Change Password at Next Logon',
          helperText:
            'Not supported for directory-synced (on-premises AD) accounts. Those resets go through password writeback, which always requires a change at next logon.',
        },
      ],
      confirmText: 'Are you sure you want to reset the password for [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Require Password Change at Next Logon',
      type: 'POST',
      icon: <CippIcons.Password />,
      url: '/api/ExecRequirePasswordChange',
      data: {
        ID: 'id',
      },
      confirmText:
        'Require [userPrincipalName] to change their password at next logon? This does not reset the password. Not supported for directory-synced accounts.',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Set Password Expiration',
      type: 'POST',
      icon: <CippIcons.LockClock />,
      url: '/api/ExecPasswordNeverExpires',
      data: { userId: 'id', userPrincipalName: 'userPrincipalName' },
      fields: [
        {
          type: 'radio',
          name: 'PasswordPolicy',
          label: 'Password Policy',
          options: [
            { label: 'Disable Password Expiration', value: 'DisablePasswordExpiration' },
            { label: 'Enable Password Expiration', value: 'None' },
          ],
          validators: { required: 'Please select a password policy' },
        },
      ],
      confirmText:
        'Set Password Never Expires state for [userPrincipalName]. If the password of the user is older than the set expiration date of the organization, the user will be prompted to change their password at their next login.',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Clear On-Premises Attributes',
      type: 'POST',
      icon: <CippIcons.Clear />,
      url: '/api/ExecClrOnPremAttributes',
      data: {
        ID: 'id',
      },
      // Everything pre-selected: after a move to cloud-only the documented advice is to clear the whole set
      defaultvalues: { Attributes: onPremAttributeOptions },
      fields: [
        {
          type: 'autoComplete',
          name: 'Attributes',
          label: 'Attributes to clear',
          multiple: true,
          creatable: false,
          options: onPremAttributeOptions,
          validators: { required: 'Select at least one attribute' },
        },
      ],
      confirmText:
        'Clear the selected on-premises attributes for [userPrincipalName]? Only cloud-only accounts can be updated. The previous values are written to the log.',
      multiPost: false,
      // Cloud-only accounts that still carry something left over from directory sync
      condition: (row) =>
        !row?.onPremisesSyncEnabled &&
        !!(
          row?.onPremisesImmutableId ||
          row?.OnPremisesImmutableId ||
          row?.onPremisesDistinguishedName ||
          row?.onPremisesDomainName ||
          row?.onPremisesSamAccountName ||
          row?.onPremisesSecurityIdentifier ||
          row?.onPremisesUserPrincipalName
        ) &&
        canWriteUser,
    },
    {
      label: 'Set Source of Authority',
      type: 'POST',
      url: '/api/ExecSetCloudManaged',
      icon: <CippIcons.CloudSync />,
      data: {
        ID: 'id',
        displayName: 'displayName',
        type: '!User',
      },
      // Pre-select the current source of authority (onPremisesSyncEnabled: true means
      // on-premises managed; null/false means cloud managed); leave unselected when
      // the selected rows have mixed states
      defaultvalues: (row) => {
        const states = [
          ...new Set(
            (Array.isArray(row) ? row : [row]).map((r) => r?.onPremisesSyncEnabled === true)
          ),
        ]
        return states.length === 1 ? { isCloudManaged: String(!states[0]) } : {}
      },
      fields: [
        {
          type: 'radio',
          name: 'isCloudManaged',
          label: 'Source of Authority',
          options: [
            { label: 'Cloud Managed', value: true },
            { label: 'On-Premises Managed', value: false },
          ],
          validators: {
            required: 'Please select a source of authority',
            validate: (value, formValues, row) => {
              const states = [
                ...new Set(
                  (Array.isArray(row) ? row : [row]).map((r) => r?.onPremisesSyncEnabled === true)
                ),
              ]
              if (states.length === 1 && String(value) === String(!states[0])) {
                return 'Source of authority is unchanged'
              }
              return true
            },
          },
        },
      ],
      confirmText:
        'Are you sure you want to change the source of authority for [userPrincipalName]? Setting it to On-Premises Managed will take until the next sync cycle to show the change.',
      multiPost: false,
      // Only meaningful for users that are on-premises managed (convert to cloud) or
      // were synced at some point (revert to on-premises); hide for cloud-native users
      condition: (row) =>
        row?.onPremisesSyncEnabled === true ||
        !!(
          row?.onPremisesImmutableId ||
          row?.OnPremisesImmutableId ||
          row?.onPremisesLastSyncDateTime ||
          row?.onPremisesDistinguishedName
        ),
    },
    {
      label: 'Reprocess License Assignments',
      type: 'POST',
      icon: <CippIcons.Autorenew />,
      url: '/api/ExecReprocessUserLicenses',
      data: { ID: 'id', userPrincipalName: 'userPrincipalName' },
      confirmText:
        'Are you sure you want to reprocess license assignments for [userPrincipalName]?',
      multiPost: false,
      condition: (row) => canWriteUser,
    },
    {
      label: 'Revoke all user sessions',
      type: 'POST',
      icon: <CippIcons.PersonOff />,
      url: '/api/ExecRevokeSessions',
      data: { ID: 'id', Username: 'userPrincipalName' },
      confirmText: 'Are you sure you want to revoke all sessions for [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Enable Hard Deletion Protection (Preview)',
      type: 'POST',
      icon: <CippIcons.Shield />,
      url: '/api/ExecHardDeleteProtection',
      data: { ID: 'id', Type: '!users', displayName: 'userPrincipalName' },
      confirmText:
        'Enable hard deletion protection for [userPrincipalName]? Once soft deleted, the user cannot be permanently deleted for seven days. This protection cannot be removed after it is enabled.',
      multiPost: false,
      condition: (row) => canWriteDirectory && row?.isHardDeleteProtectionEnabled !== true,
    },
    {
      label: 'Delete User',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/RemoveUser',
      data: { ID: 'id', userPrincipalName: 'userPrincipalName' },
      confirmText: 'Are you sure you want to delete [userPrincipalName]?',
      multiPost: false,
      condition: () => canWriteUser,
    },
    {
      label: 'Edit Properties',
      icon: <CippIcons.EditAttributes />,
      multiPost: true,
      noConfirm: true,
      customFunction: (users, action, formData) => {
        // Handle both single user and multiple users
        const userData = Array.isArray(users) ? users : [users]

        // Store users in session storage to avoid URL length limits
        sessionStorage.setItem('patchWizardUsers', JSON.stringify(userData))

        // Use Next.js router for internal navigation
        import('next/router')
          .then(({ default: router }) => {
            router.push('/identity/administration/users/patch-wizard')
          })
          .catch(() => {
            // Fallback to window.location if router is not available
            window.location.href = '/identity/administration/users/patch-wizard'
          })
      },
      condition: () => canWriteUser,
    },
    {
      label: 'Re-onboard user',
      link: '/identity/administration/onboarding-wizard?users=[userPrincipalName]',
      icon: <CippIcons.PersonAdd />,
      multiPost: false,
      condition: () => canWriteUser,
    },
  ]
}

// Legacy wrapper function for backward compatibility - but this should not be used
// Instead, components should use the useCippUserActions hook
export const CippUserActions = () => {
  console.warn('CippUserActions() function is deprecated. Use useCippUserActions() hook instead.')
  return useCippUserActions()
}

export default CippUserActions

export const actionSearch = {
  page: '/identity/administration/users/user',
  idParam: 'userId',
  useActions: useCippUserActions,
}
