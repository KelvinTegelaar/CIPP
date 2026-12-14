import { Layout as DashboardLayout } from '../../../../../layouts/index'
import { CippIcons } from '../../../../../utils/icon-registry'
import { useSettings } from '../../../../../hooks/use-settings'
import { useRouter } from 'next/router'
import { ApiGetCall } from '../../../../../api/ApiCall'
import CippFormSkeleton from '../../../../../components/CippFormPages/CippFormSkeleton'
import { HeaderedTabbedLayout } from '../../../../../layouts/HeaderedTabbedLayout'
import tabOptions from './tabOptions'
import { CippUserSwitcher } from '../../../../../components/CippComponents/CippUserSwitcher'
import { CippTimeAgo } from '../../../../../components/CippComponents/CippTimeAgo'
import { CippCopyToClipBoard } from '../../../../../components/CippComponents/CippCopyToClipboard'
import { Box, Stack } from '@mui/system'
import { Grid } from '@mui/system'
import { CippBannerListCard } from '../../../../../components/CippCards/CippBannerListCard'
import { CippExchangeInfoCard } from '../../../../../components/CippCards/CippExchangeInfoCard'
import { useEffect, useState, useMemo } from 'react'
import CippExchangeSettingsForm from '../../../../../components/CippFormPages/CippExchangeSettingsForm'
import { useForm } from 'react-hook-form'
import { Alert, Button, Collapse, CircularProgress, Typography } from '@mui/material'
import { CippApiResults } from '../../../../../components/CippComponents/CippApiResults'
import { CippPropertyListCard } from '../../../../../components/CippCards/CippPropertyListCard'
import { getCippTranslation } from '../../../../../utils/get-cipp-translation'
import { getCippFormatting } from '../../../../../utils/get-cipp-formatting'
import CippExchangeActions from '../../../../../components/CippComponents/CippExchangeActions'
import { CippApiDialog } from '../../../../../components/CippComponents/CippApiDialog'
import { useDialog } from '../../../../../hooks/use-dialog'
import CippAliasDialog from '../../../../../components/CippComponents/CippAliasDialog'
import CippMailboxPermissionsDialog from '../../../../../components/CippComponents/CippMailboxPermissionsDialog'
import CippCalendarPermissionsDialog from '../../../../../components/CippComponents/CippCalendarPermissionsDialog'
import CippContactPermissionsDialog from '../../../../../components/CippComponents/CippContactPermissionsDialog'
import { buildCustomAttributeRows } from '../../../../../components/CippComponents/CippMailboxCustomAttributeRows'

const permissionOptionGroupOrder = {
  'System Users': 0,
  Users: 1,
  'Mail-enabled Security Groups': 2,
  'Guests (external sharing)': 3,
}

const sortPermissionOptions = (options) =>
  options.sort(
    (a, b) =>
      permissionOptionGroupOrder[a.group] - permissionOptionGroupOrder[b.group] ||
      a.label.localeCompare(b.label)
  )

const Page = () => {
  const userSettingsDefaults = useSettings()
  const [waiting, setWaiting] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [actionData, setActionData] = useState({ ready: false })
  const [includeSecurityGroups, setIncludeSecurityGroups] = useState(false)
  const createDialog = useDialog()
  const aliasDialog = useDialog()
  const permissionsDialog = useDialog()
  const calendarPermissionsDialog = useDialog()
  const contactPermissionsDialog = useDialog()
  const router = useRouter()
  const { userId } = router.query

  const formControl = useForm({
    mode: 'onChange',
    defaultValues: {
      tenantFilter: userSettingsDefaults.currentTenant,
    },
  })
  const graphUserRequest = ApiGetCall({
    url: `/api/ListUsers?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `ListUsers-${userId}`,
    waiting: waiting,
  })
  const userRequest = ApiGetCall({
    url: `/api/ListUserMailboxDetails?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}&userMail=${encodeURIComponent(graphUserRequest.data?.[0]?.userPrincipalName ?? '')}`,
    queryKey: `Mailbox-${userId}`,
    waiting: waiting && !!graphUserRequest.data?.[0]?.userPrincipalName,
  })

  const mailboxAccessRequest = ApiGetCall({
    // Encode the UPN - guest UPNs contain #EXT#, which would truncate the query string
    url: `/api/ListMailboxPermissions?tenantFilter=${userSettingsDefaults.currentTenant}&UseReportDB=true&ByUser=true&User=${encodeURIComponent(
      graphUserRequest.data?.[0]?.userPrincipalName ?? ''
    )}`,
    queryKey: `MailboxAccess-${userId}`,
    waiting: waiting && !!graphUserRequest.data?.[0]?.userPrincipalName,
  })

  const usersList = ApiGetCall({
    url: '/api/ListGraphRequest',
    data: {
      Endpoint: `users`,
      tenantFilter: userSettingsDefaults.currentTenant,
      $select: 'id,displayName,userPrincipalName,mail',
      $top: 999,
    },
    queryKey: `UserNames-${userSettingsDefaults.currentTenant}`,
  })

  const oooRequest = ApiGetCall({
    url: `/api/ListOoO?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `ooo-${userId}`,
    waiting: waiting,
  })

  const calPermissions = ApiGetCall({
    url: `/api/ListCalendarPermissions?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `CalendarPermissions-${userId}`,
    waiting: waiting,
  })

  const contactPermissions = ApiGetCall({
    url: `/api/ListContactPermissions?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `ContactPermissions-${userId}`,
    waiting: waiting,
  })

  const mailboxRulesRequest = ApiGetCall({
    url: `/api/ListUserMailboxRules?UserId=${userId}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `MailboxRules-${userId}`,
    waiting: waiting,
  })

  const mobileDevicesRequest = ApiGetCall({
    url: `/api/ListMailboxMobileDevices?tenantFilter=${userSettingsDefaults.currentTenant}&Mailbox=${encodeURIComponent(
      graphUserRequest.data?.[0]?.userPrincipalName ?? ''
    )}`,
    queryKey: `MobileDevices-${userSettingsDefaults.currentTenant}-${userId}`,
    waiting: waiting && !!graphUserRequest.data?.[0]?.userPrincipalName,
  })

  const junkEmailConfigRequest = ApiGetCall({
    url: `/api/ListUserTrustedBlockedSenders?UserId=${userId}&userPrincipalName=${graphUserRequest.data?.[0]?.userPrincipalName}&tenantFilter=${userSettingsDefaults.currentTenant}`,
    queryKey: `TrustedBlockedSenders-${userId}`,
    waiting: waiting && !!graphUserRequest.data?.[0]?.userPrincipalName,
  })

  const groupsList = ApiGetCall({
    url: '/api/ListGraphRequest',
    data: {
      Endpoint: `groups`,
      tenantFilter: userSettingsDefaults.currentTenant,
      $filter: 'securityEnabled eq true and mailEnabled eq true',
      $select: 'id,displayName,mail,description',
      $top: 999,
    },
    queryKey: `MailEnabledSecurityGroups-${userSettingsDefaults.currentTenant}`,
    waiting: includeSecurityGroups,
  })

  const getPermissionInfo = (userIdentifier, groupsList) => {
    // Handle undefined/null cases first
    if (!userIdentifier) {
      return {
        type: 'Unknown',
        displayName: 'Unknown User',
      }
    }

    // Handle arrays by joining them
    if (Array.isArray(userIdentifier)) {
      userIdentifier = userIdentifier.join(', ')
    }

    // Ensure userIdentifier is a string
    if (typeof userIdentifier !== 'string') {
      userIdentifier = String(userIdentifier)
    }

    // Handle special built-in cases
    if (userIdentifier === 'Default' || userIdentifier === 'Anonymous') {
      return {
        type: 'System',
        displayName: userIdentifier,
      }
    }

    // Check if it's a group - handle Exchange's different naming patterns
    const matchingGroup = groupsList?.data?.Results?.find((group) => {
      // Ensure group properties exist before comparison
      if (!group) return false

      return (
        // Exact match on mail address (SMTP addresses are case-insensitive)
        (typeof group.mail === 'string' &&
          group.mail.toLowerCase() === userIdentifier.toLowerCase()) ||
        // Exact match on display name
        (group.displayName && group.displayName === userIdentifier) ||
        // Display name followed only by a numeric timestamp suffix. Any other suffix is a
        // different object: "IT Support" is not the group "IT".
        (typeof group.displayName === 'string' &&
          userIdentifier.startsWith(group.displayName) &&
          /^\d+$/.test(userIdentifier.slice(group.displayName.length)))
      )
    })

    if (matchingGroup) {
      return {
        type: 'Group',
        displayName: matchingGroup.displayName, // Use clean name from Graph API
      }
    }

    // If not a system entity or group, assume it's a user
    return {
      type: 'User',
      displayName: userIdentifier, // Keep original for users
    }
  }

  // Define API configurations for the dialogs
  const aliasApiConfig = {
    type: 'POST',
    url: '/api/EditUserAliases',
    relatedQueryKeys: [`ListUsers-${userId}`, `Mailbox-${userId}`],
    confirmText: 'Add the specified proxy addresses to this user?',
    customDataformatter: (row, action, formData) => {
      return {
        id: userId,
        tenantFilter: userSettingsDefaults.currentTenant,
        AddedAliases: formData?.AddedAliases?.join(',') || '',
        userPrincipalName: graphUserRequest?.data?.[0]?.userPrincipalName,
      }
    },
  }

  const permissionsApiConfig = {
    type: 'POST',
    url: '/api/ExecModifyMBPerms',
    relatedQueryKeys: `Mailbox-${userId}`,
    confirmText: 'Add the specified permissions to this mailbox?',
    customDataformatter: (row, action, data) => {
      const permissions = []
      const { permissions: permissionValues } = data
      const autoMap = permissionValues.AutoMap === undefined ? true : permissionValues.AutoMap

      // Build permissions array based on form values
      if (permissionValues?.AddFullAccess) {
        permissions.push({
          UserID: permissionValues.AddFullAccess,
          PermissionLevel: 'FullAccess',
          Modification: 'Add',
          AutoMap: autoMap,
        })
      }
      if (permissionValues?.AddSendAs) {
        permissions.push({
          UserID: permissionValues.AddSendAs,
          PermissionLevel: 'SendAs',
          Modification: 'Add',
        })
      }
      if (permissionValues?.AddSendOnBehalf) {
        permissions.push({
          UserID: permissionValues.AddSendOnBehalf,
          PermissionLevel: 'SendOnBehalf',
          Modification: 'Add',
        })
      }

      return {
        userID: graphUserRequest.data?.[0]?.userPrincipalName,
        tenantFilter: userSettingsDefaults.currentTenant,
        permissions: permissions,
      }
    },
  }

  const calendarPermissionsApiConfig = {
    type: 'POST',
    url: '/api/ExecModifyCalPerms',
    relatedQueryKeys: `CalendarPermissions-${userId}`,
    confirmText: 'Add the specified permissions to this calendar?',
    customDataformatter: (row, action, data) => {
      if (!data.UserToGetPermissions || !data.Permissions) return null

      // Build permission object dynamically
      const permission = {
        UserID: data.UserToGetPermissions,
        PermissionLevel: data.Permissions,
        FolderName: calPermissions.data?.[0]?.FolderName ?? 'Calendar',
        Modification: 'Add',
      }

      if (data.CanViewPrivateItems) {
        permission.CanViewPrivateItems = true
      }

      // Always include SendNotificationToUser explicitly (default false)
      permission.SendNotificationToUser = Boolean(data.SendNotificationToUser)

      return {
        userID: graphUserRequest.data?.[0]?.userPrincipalName,
        tenantFilter: userSettingsDefaults.currentTenant,
        permissions: [permission],
      }
    },
  }

  const contactPermissionsApiConfig = {
    type: 'POST',
    url: '/api/ExecModifyContactPerms',
    relatedQueryKeys: `ContactPermissions-${userId}`,
    confirmText: 'Add the specified permissions to this contact folder?',
    customDataformatter: (row, action, data) => {
      if (!data.UserToGetPermissions || !data.Permissions) return null

      // Build permission object dynamically
      const permission = {
        UserID: data.UserToGetPermissions,
        PermissionLevel: data.Permissions,
        FolderName: contactPermissions.data?.[0]?.FolderName ?? 'Contact',
        Modification: 'Add',
      }

      // Always include SendNotificationToUser explicitly (default false)
      permission.SendNotificationToUser = Boolean(data.SendNotificationToUser)

      return {
        userID: graphUserRequest.data?.[0]?.userPrincipalName,
        tenantFilter: userSettingsDefaults.currentTenant,
        permissions: [permission],
      }
    },
  }

  useEffect(() => {
    if (permissionsDialog.open) {
      usersList.refetch()
    }
  }, [permissionsDialog.open])

  useEffect(() => {
    if (
      !permissionsDialog.open &&
      !calendarPermissionsDialog.open &&
      !contactPermissionsDialog.open
    ) {
      setIncludeSecurityGroups(false)
    }
  }, [permissionsDialog.open, calendarPermissionsDialog.open, contactPermissionsDialog.open])

  useEffect(() => {
    if (oooRequest.isSuccess) {
      formControl.setValue('ooo.ExternalMessage', oooRequest.data?.ExternalMessage)
      formControl.setValue('ooo.InternalMessage', oooRequest.data?.InternalMessage)
      formControl.setValue('ooo.AutoReplyState', {
        value: oooRequest.data?.AutoReplyState,
        label: oooRequest.data?.AutoReplyState,
      })
      formControl.setValue(
        'ooo.StartTime',
        new Date(oooRequest.data?.StartTime).getTime() / 1000 || null
      )
      formControl.setValue(
        'ooo.EndTime',
        new Date(oooRequest.data?.EndTime).getTime() / 1000 || null
      )
    }
  }, [oooRequest.isSuccess, oooRequest.data])

  useEffect(() => {
    //if userId is defined, we can fetch the user data
    if (userId) {
      setWaiting(true)
    }
  }, [userId])

  useEffect(() => {
    if (userRequest.isSuccess && userRequest.data?.[0]) {
      const currentSettings = userRequest.data[0]
      let forwardingAddress = currentSettings.ForwardingAddress
      const forwardingSmtpAddress = currentSettings.MailboxActionsData?.ForwardingSmtpAddress
      const forwardAndDeliver = currentSettings.ForwardAndDeliver

      // Handle ForwardingAddress being an array or string
      if (Array.isArray(forwardingAddress)) {
        forwardingAddress = forwardingAddress.join(', ')
      }

      let forwardingType = 'disabled'
      let cleanAddress = ''

      if (forwardingSmtpAddress) {
        // External forwarding
        forwardingType = 'ExternalAddress'
        cleanAddress = forwardingSmtpAddress
      } else if (forwardingAddress) {
        // Internal forwarding
        forwardingType = 'internalAddress'
        cleanAddress = forwardingAddress
      }

      // Set form values
      formControl.setValue('forwarding.forwardOption', forwardingType)
      formControl.setValue('forwarding.KeepCopy', forwardAndDeliver === true)

      if (forwardingType === 'internalAddress') {
        const forwardingContact = currentSettings.ForwardingContact
        formControl.setValue(
          'forwarding.ForwardInternal',
          forwardingContact?.id
            ? {
                label: `${forwardingContact.displayName} (${forwardingContact.mail}) - Contact`,
                value: forwardingContact.id,
              }
            : cleanAddress
        )
        formControl.setValue('forwarding.ForwardExternal', '')
      } else if (forwardingType === 'ExternalAddress') {
        formControl.setValue('forwarding.ForwardExternal', cleanAddress)
        formControl.setValue('forwarding.ForwardInternal', '')
      } else {
        formControl.setValue('forwarding.ForwardInternal', '')
        formControl.setValue('forwarding.ForwardExternal', '')
      }

      const mailbox = [].concat(currentSettings.Mailbox || [])[0]
      formControl.setValue('attributeRows', buildCustomAttributeRows(mailbox))
    }
  }, [userRequest.isSuccess, userRequest.dataUpdatedAt, formControl])

  const title = graphUserRequest.isSuccess ? graphUserRequest.data?.[0]?.displayName : 'Loading...'

  // Create options array for mailbox permissions (no system users)
  const mailboxPermissionOptions = useMemo(() => {
    const options = []

    // Add users
    if (usersList?.data?.Results) {
      usersList.data.Results.forEach((user) => {
        options.push({
          value: user.userPrincipalName,
          label: `${user.displayName} (${user.userPrincipalName})`,
          type: 'user',
          group: 'Users',
        })
      })
    }

    // Add mail-enabled security groups
    if (includeSecurityGroups && groupsList?.data?.Results) {
      groupsList.data.Results.forEach((group) => {
        options.push({
          value: group.mail,
          label: `${group.displayName} (${group.mail})`,
          type: 'group',
          group: 'Mail-enabled Security Groups',
        })
      })
    }

    return sortPermissionOptions(options)
  }, [usersList?.data?.Results, groupsList?.data?.Results, includeSecurityGroups])

  // Create options array for calendar permissions (includes system users)
  const calendarPermissionOptions = useMemo(() => {
    const options = []

    // Add special system users for calendar permissions
    options.push({
      value: 'Default',
      label: 'Default',
      type: 'system',
      group: 'System Users',
    })

    // Add users; guests are how a calendar is shared with someone outside the tenant
    if (usersList?.data?.Results) {
      usersList.data.Results.forEach((user) => {
        const isGuest = user.userPrincipalName?.includes('#EXT#')
        options.push({
          value: user.userPrincipalName,
          label: `${user.displayName} (${(isGuest && user.mail) || user.userPrincipalName})`,
          type: 'user',
          group: isGuest ? 'Guests (external sharing)' : 'Users',
        })
      })
    }

    // Add mail-enabled security groups
    if (includeSecurityGroups && groupsList?.data?.Results) {
      groupsList.data.Results.forEach((group) => {
        options.push({
          value: group.mail,
          label: `${group.displayName} (${group.mail})`,
          type: 'group',
          group: 'Mail-enabled Security Groups',
        })
      })
    }

    return sortPermissionOptions(options)
  }, [usersList?.data?.Results, groupsList?.data?.Results, includeSecurityGroups])

  const contactPermissionOptions = useMemo(() => {
    const options = []

    // Add special system users for calendar permissions
    options.push({
      value: 'Default',
      label: 'Default',
      type: 'system',
      group: 'System Users',
    })

    // Add users
    if (usersList?.data?.Results) {
      usersList.data.Results.forEach((user) => {
        options.push({
          value: user.userPrincipalName,
          label: `${user.displayName} (${user.userPrincipalName})`,
          type: 'user',
          group: 'Users',
        })
      })
    }

    // Add mail-enabled security groups
    if (includeSecurityGroups && groupsList?.data?.Results) {
      groupsList.data.Results.forEach((group) => {
        options.push({
          value: group.mail,
          label: `${group.displayName} (${group.mail})`,
          type: 'group',
          group: 'Mail-enabled Security Groups',
        })
      })
    }

    return sortPermissionOptions(options)
  }, [usersList?.data?.Results, groupsList?.data?.Results, includeSecurityGroups])

  const isUserGroupLoading =
    usersList.isFetching || (includeSecurityGroups && groupsList.isFetching)

  const subtitle = graphUserRequest.isSuccess
    ? [
        {
          icon: <CippIcons.Mail />,
          text: (
            <CippCopyToClipBoard type="chip" text={graphUserRequest.data?.[0]?.userPrincipalName} />
          ),
        },
        {
          icon: <CippIcons.Fingerprint />,
          text: <CippCopyToClipBoard type="chip" text={graphUserRequest.data?.[0]?.id} />,
        },
        {
          icon: <CippIcons.CalendarIcon />,
          text: (
            <>
              Created: <CippTimeAgo data={graphUserRequest.data?.[0]?.createdDateTime} />
            </>
          ),
        },
        {
          icon: <CippIcons.Launch />,
          text: (
            <Button
              color="muted"
              style={{ paddingLeft: 0 }}
              size="small"
              href={`https://entra.microsoft.com/${userSettingsDefaults.currentTenant}/#view/Microsoft_AAD_UsersAndTenants/UserProfileMenuBlade/~/overview/userId/${userId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View in Entra
            </Button>
          ),
        },
      ]
    : []

  const data = userRequest.data?.[0]

  const compose = data?.MessageConfiguration
  const onOff = (value, on = 'On', off = 'Off') =>
    value === true ? on : value === false ? off : 'Unknown'
  const readReceiptLabels = {
    DoNotAutomaticallySend: 'Ask the user each time',
    AlwaysSend: 'Always send a receipt',
    NeverSend: 'Never send a receipt',
  }
  const composeSettingsItems = [
    {
      label: 'Undo send',
      value:
        compose?.MailSendUndoInterval == null
          ? 'Unknown'
          : compose.MailSendUndoInterval > 0
            ? `${compose.MailSendUndoInterval} seconds`
            : 'Off',
    },
    { label: 'Always show From', value: onOff(compose?.AlwaysShowFrom, 'Yes', 'No') },
    { label: 'Always show Bcc', value: onOff(compose?.AlwaysShowBcc, 'Yes', 'No') },
    { label: 'Forgotten attachment reminder', value: onOff(compose?.CheckForForgottenAttachments) },
    {
      label: 'Default reply action',
      value: onOff(compose?.IsReplyAllTheDefaultResponse, 'Reply all', 'Reply'),
    },
    {
      label: 'Message format',
      value: { Html: 'HTML', PlainText: 'Plain text' }[compose?.DefaultFormat] ?? 'Unknown',
    },
    {
      label: 'Read receipt requests',
      value: readReceiptLabels[compose?.ReadReceiptResponse] ?? 'Unknown',
    },
    { label: 'Link previews', value: onOff(compose?.LinkPreviewEnabled) },
    {
      label: 'Default font',
      value: compose?.DefaultFontName
        ? `${compose.DefaultFontName}, size ${compose.DefaultFontSize}, ${compose.DefaultFontColor}`
        : 'Unknown',
    },
  ]
  const formatOptions = [
    { label: 'HTML', value: 'Html' },
    { label: 'Plain text', value: 'PlainText' },
  ]
  const fontOptions = [
    'Aptos',
    'Arial',
    'Calibri',
    'Cambria',
    'Georgia',
    'Helvetica',
    'Segoe UI',
    'Tahoma',
    'Times New Roman',
    'Trebuchet MS',
    'Verdana',
  ].map((font) => ({ label: font, value: font }))
  const readReceiptOptions = Object.entries(readReceiptLabels).map(([value, label]) => ({
    label,
    value,
  }))
  const regional = data?.RegionalConfiguration
  const capitalise = (day) => day.charAt(0).toUpperCase() + day.slice(1)
  const regionalItems = [
    { label: 'Language', value: regional?.Language || regional?.Locale || 'Unknown' },
    { label: 'Time zone', value: regional?.TimeZone || 'Unknown' },
    {
      label: 'Working days',
      value: regional?.WorkDays?.length ? regional.WorkDays.map(capitalise).join(', ') : 'Unknown',
    },
    {
      label: 'Working hours',
      value:
        regional?.WorkingHoursStart && regional?.WorkingHoursEnd
          ? `${regional.WorkingHoursStart} to ${regional.WorkingHoursEnd}`
          : 'Unknown',
    },
    // Only worth a row when Outlook has it out of step with the mailbox time zone
    ...(regional?.WorkingHoursTimeZone && regional.WorkingHoursTimeZone !== regional.TimeZone
      ? [{ label: 'Working hours time zone', value: regional.WorkingHoursTimeZone }]
      : []),
  ]
  const exchangeActions = CippExchangeActions()
  const regionalActions = exchangeActions
    .filter((action) =>
      ['Set Mailbox Locale', 'Set Mailbox Time Zone', 'Set Working Hours'].includes(action.label)
    )
    .map((action) => ({ ...action, relatedQueryKeys: [`Mailbox-${userId}`] }))
  const composeSettingsActions = [
    {
      label: 'Edit compose settings',
      type: 'POST',
      url: '/api/ExecSetMailboxComposeSettings',
      icon: <CippIcons.Edit />,
      // Switches cannot say "unknown", so editing waits until the current settings have been read
      condition: () => typeof compose?.AlwaysShowFrom === 'boolean',
      relatedQueryKeys: [`Mailbox-${userId}`],
      confirmText: 'Change the Outlook compose settings for [UPN]?',
      defaultvalues: {
        MailSendUndoInterval: compose?.MailSendUndoInterval ?? 0,
        AlwaysShowFrom: compose?.AlwaysShowFrom,
        AlwaysShowBcc: compose?.AlwaysShowBcc,
        CheckForForgottenAttachments: compose?.CheckForForgottenAttachments,
        IsReplyAllTheDefaultResponse: compose?.IsReplyAllTheDefaultResponse,
        LinkPreviewEnabled: compose?.LinkPreviewEnabled,
        DefaultFormat: formatOptions.find((o) => o.value === compose?.DefaultFormat),
        ReadReceiptResponse: readReceiptOptions.find((o) => o.value === compose?.ReadReceiptResponse),
        DefaultFontName: compose?.DefaultFontName
          ? { label: compose.DefaultFontName, value: compose.DefaultFontName }
          : undefined,
        DefaultFontSize: compose?.DefaultFontSize ?? '',
        DefaultFontColor: compose?.DefaultFontColor ?? '',
      },
      customDataformatter: (row, action, formData) => ({
        ...formData,
        tenantFilter: userSettingsDefaults.currentTenant,
        ID: row.UPN,
        DefaultFormat: formData.DefaultFormat?.value,
        ReadReceiptResponse: formData.ReadReceiptResponse?.value,
        DefaultFontName: formData.DefaultFontName?.value,
      }),
      fields: [
        {
          type: 'number',
          name: 'MailSendUndoInterval',
          label: 'Undo send delay (seconds)',
          helperText: '0 turns undo send off. Up to 10 seconds.',
          validators: {
            required: 'Enter a delay from 0 to 10',
            min: { value: 0, message: 'Minimum value is 0' },
            max: { value: 10, message: 'Maximum value is 10' },
          },
        },
        { type: 'switch', name: 'AlwaysShowFrom', label: 'Always show From' },
        { type: 'switch', name: 'AlwaysShowBcc', label: 'Always show Bcc' },
        {
          type: 'switch',
          name: 'CheckForForgottenAttachments',
          label: 'Forgotten attachment reminder',
        },
        {
          type: 'switch',
          name: 'IsReplyAllTheDefaultResponse',
          label: 'Reply all by default',
        },
        { type: 'switch', name: 'LinkPreviewEnabled', label: 'Link previews' },
        {
          type: 'autoComplete',
          name: 'DefaultFormat',
          label: 'Message format',
          multiple: false,
          creatable: false,
          options: formatOptions,
          validators: { required: 'Choose a message format' },
        },
        {
          type: 'autoComplete',
          name: 'ReadReceiptResponse',
          label: 'Read receipt requests',
          multiple: false,
          creatable: false,
          options: readReceiptOptions,
          validators: { required: 'Choose how read receipts are handled' },
        },
        {
          type: 'autoComplete',
          name: 'DefaultFontName',
          label: 'Default font',
          multiple: false,
          creatable: true,
          options: fontOptions,
          helperText: 'You can type a font that is not in this list.',
        },
        {
          type: 'number',
          name: 'DefaultFontSize',
          label: 'Default font size',
          helperText: '1-7 is the Outlook scale where 3 is 12pt. 8 to 72 is a point size, so 11 gives 11pt.',
          validators: {
            min: { value: 1, message: 'Minimum value is 1' },
            max: { value: 72, message: 'Maximum value is 72' },
          },
        },
        { type: 'colorPicker', name: 'DefaultFontColor', label: 'Default font colour' },
      ],
    },
  ]

  const mailboxPermissionActions = [
    {
      label: 'Remove Permission',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/ExecModifyMBPerms',
      customDataformatter: (row, action, formData) => {
        var permissions = []
        if (Array.isArray(row)) {
          row.forEach((item) => {
            // Safely extract original user identifier
            const originalUser = item?._raw?.User || item?.User
            if (originalUser) {
              // Only add if we have a valid user
              permissions.push({
                UserID: originalUser, // Use original identifier for API calls
                PermissionLevel: item?.AccessRights || 'Unknown',
                Modification: 'Remove',
              })
            }
          })
        } else {
          // Safely extract original user identifier
          const originalUser = row?._raw?.User || row?.User
          if (originalUser) {
            // Only add if we have a valid user
            permissions.push({
              UserID: originalUser, // Use original identifier for API calls
              PermissionLevel: row?.AccessRights || 'Unknown',
              Modification: 'Remove',
            })
          }
        }

        return {
          userID: graphUserRequest.data?.[0]?.userPrincipalName,
          tenantFilter: userSettingsDefaults.currentTenant,
          permissions: permissions,
        }
      },
      confirmText: 'Are you sure you want to remove this permission?',
      multiPost: false,
      relatedQueryKeys: `Mailbox-${userId}`,
    },
  ]

  const mailboxPermissionsData = userRequest.data?.[0]?.Permissions ?? []

  const permissions = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: userRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : mailboxPermissionsData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Mailbox Permissions',
      subtext: userRequest.isError
        ? 'Could not load mailbox permissions - refresh to try again'
        : mailboxPermissionsData.length !== 0
          ? 'Other users or groups have access to this mailbox'
          : 'No other users or groups have access to this mailbox',
      statusColor: 'green.main',
      cardLabelBoxActions: (
        <Button
          startIcon={<CippIcons.PersonAdd />}
          onClick={() => permissionsDialog.handleOpen()}
          variant="outlined"
          color="primary"
          size="small"
        >
          Add Permissions
        </Button>
      ),
      table: {
        title: 'Mailbox Permissions',
        hideTitle: true,
        data:
          userRequest.data?.[0]?.Permissions?.map((permission) => {
            const userIdentifier = permission?.User
            const permissionInfo = getPermissionInfo(permission.User, groupsList)
            return {
              User: permissionInfo.displayName, // Show clean name
              AccessRights: permission.AccessRights,
              Type: permissionInfo.type,
              _raw: permission,
            }
          }) || [],
        refreshFunction: () => userRequest.refetch(),
        isFetching: userRequest.isFetching,
        simpleColumns: ['User', 'AccessRights', 'Type'],
        actions: mailboxPermissionActions,
        offCanvas: {
          children: (data) => {
            const originalUser = data?._raw?.User || data?.User
            const permissionInfo = getPermissionInfo(originalUser, groupsList)
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Permission Details"
                propertyItems={[
                  {
                    label: 'User/Group',
                    value: permissionInfo.displayName,
                  },
                  {
                    label: 'Type',
                    value: permissionInfo.type,
                  },
                  {
                    label: 'Access Rights',
                    value: data?.AccessRights || 'Unknown',
                  },
                ]}
                actionItems={mailboxPermissionActions}
              />
            )
          },
        },
      },
    },
  ]

  const mailboxAccessActions = [
    {
      label: 'Remove Permission',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/ExecModifyMBPerms',
      customDataformatter: (row, action, formData) => {
        const rowArray = Array.isArray(row) ? row : [row]
        return {
          mailboxRequests: rowArray.map((r) => ({
            userID: r.MailboxUPN,
            permissions: [
              {
                UserID: graphUserRequest.data?.[0]?.userPrincipalName,
                PermissionLevel: r.AccessRights,
                Modification: 'Remove',
              },
            ],
          })),
          tenantFilter: userSettingsDefaults.currentTenant,
        }
      },
      confirmText: "Are you sure you want to remove this user's access to the selected mailboxes?",
      multiPost: false,
      relatedQueryKeys: [`MailboxAccess-${userId}`],
    },
  ]

  const mailboxAccessData = mailboxAccessRequest.data?.[0]?.Permissions ?? []

  const mailboxAccessCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: mailboxAccessRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : mailboxAccessData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Mailbox Access',
      subtext: mailboxAccessRequest.isError
        ? 'Could not load the cached permission report - sync the mailbox permissions cache and try again'
        : mailboxAccessData.length !== 0
          ? 'This user has access to other mailboxes (from the cached permission report)'
          : 'This user has no access to other mailboxes (from the cached permission report)',
      statusColor: 'green.main',
      table: {
        title: 'Mailbox Access',
        hideTitle: true,
        data: mailboxAccessData,
        refreshFunction: () => mailboxAccessRequest.refetch(),
        isFetching: mailboxAccessRequest.isFetching,
        simpleColumns: ['Mailbox', 'MailboxUPN', 'AccessRights'],
        actions: mailboxAccessActions,
      },
    },
  ]

  const calPermissionsData = calPermissions.data ?? []

  const calCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: calPermissions.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : calPermissionsData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Calendar permissions',
      subtext: calPermissions.isError
        ? 'Could not load calendar permissions - refresh to try again'
        : calPermissionsData.length !== 0
          ? 'Other users or groups have access to this calendar'
          : 'No other users or groups have access to this calendar',
      statusColor: 'green.main',
      cardLabelBoxActions: (
        <Button
          startIcon={<CippIcons.CalendarToday />}
          onClick={() => calendarPermissionsDialog.handleOpen()}
          variant="outlined"
          color="primary"
          size="small"
        >
          Add Permissions
        </Button>
      ),
      table: {
        title: 'Calendar Permissions',
        hideTitle: true,
        data:
          calPermissions.data?.map((permission) => {
            const userIdentifier = permission?.User
            const permissionInfo = getPermissionInfo(permission.User, groupsList)
            const isExternal = permission?.AccessScope?.startsWith('External')
            return {
              User: permission?.ExternalAddress || permissionInfo.displayName,
              AccessRights: permission?.AccessRights?.join(', ') || 'Unknown',
              FolderName: permission?.FolderName || 'Unknown',
              Type: isExternal ? permission.AccessScope : permissionInfo.type,
              _raw: permission,
            }
          }) || [],
        refreshFunction: () => calPermissions.refetch(),
        isFetching: calPermissions.isFetching,
        simpleColumns: ['User', 'AccessRights', 'FolderName', 'Type'],
        actions: [
          {
            label: 'Remove Permission',
            type: 'POST',
            icon: <CippIcons.Delete />,
            url: '/api/ExecModifyCalPerms',
            customDataformatter: (row, action, formData) => {
              const rows = Array.isArray(row) ? row : [row]
              // UserId is the resolved recipient; User is only a display
              // name, which Exchange cannot resolve when two share it.
              const permissions = rows.map((item) => ({
                UserID: item._raw?.UserId || item._raw?.User || item.User,
                DisplayName: item._raw?.User || item.User,
                PermissionLevel: item.AccessRights,
                FolderName: item.FolderName,
                Modification: 'Remove',
              }))
              return {
                userID: graphUserRequest.data?.[0]?.userPrincipalName,
                tenantFilter: userSettingsDefaults.currentTenant,
                permissions: permissions,
              }
            },
            confirmText: 'Are you sure you want to remove this calendar permission?',
            multiPost: false,
            relatedQueryKeys: `CalendarPermissions-${userId}`,
            condition: (row) => row.User !== 'Default' && row.User !== 'Anonymous',
          },
        ],
        offCanvas: {
          children: (data) => {
            const originalUser = data._raw ? data._raw.User : data.User
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Permission Details"
                propertyItems={[
                  {
                    label: 'User/Group',
                    value: data.User,
                  },
                  {
                    label: 'Type',
                    value: data.Type,
                  },
                  {
                    label: 'Access Rights',
                    value: data.AccessRights,
                  },
                  {
                    label: 'Folder Name',
                    value: data.FolderName,
                  },
                ]}
                actionItems={[
                  {
                    label: 'Remove Permission',
                    type: 'POST',
                    icon: <CippIcons.Delete />,
                    url: '/api/ExecModifyCalPerms',
                    data: {
                      userID: graphUserRequest.data?.[0]?.userPrincipalName,
                      tenantFilter: userSettingsDefaults.currentTenant,
                      permissions: [
                        {
                          UserID: data._raw?.UserId || originalUser,
                          DisplayName: originalUser,
                          PermissionLevel: data.AccessRights,
                          FolderName: data.FolderName,
                          Modification: 'Remove',
                        },
                      ],
                    },
                    confirmText: 'Are you sure you want to remove this calendar permission?',
                    multiPost: false,
                    relatedQueryKeys: `CalendarPermissions-${userId}`,
                  },
                ]}
              />
            )
          },
        },
      },
    },
  ]

  const contactPermissionsData = contactPermissions.data ?? []

  const contactCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: contactPermissions.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : contactPermissionsData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Contact permissions',
      subtext: contactPermissions.isError
        ? 'Could not load contact permissions - refresh to try again'
        : contactPermissionsData.length !== 0
          ? 'Other users or groups have access to this contact folder'
          : 'No other users or groups have access to this contact folder',
      statusColor: 'green.main',
      cardLabelBoxActions: (
        <Button
          startIcon={<CippIcons.CalendarToday />}
          onClick={() => contactPermissionsDialog.handleOpen()}
          variant="outlined"
          color="primary"
          size="small"
        >
          Add Permissions
        </Button>
      ),
      table: {
        title: 'Contact Permissions',
        hideTitle: true,
        data:
          contactPermissions.data?.map((permission) => {
            const userIdentifier = permission?.User
            const permissionInfo = getPermissionInfo(permission.User, groupsList)
            return {
              User: permissionInfo.displayName,
              AccessRights: permission?.AccessRights?.join(', ') || 'Unknown',
              FolderName: permission?.FolderName || 'Unknown',
              Type: permissionInfo.type,
              _raw: permission,
            }
          }) || [],
        refreshFunction: () => contactPermissions.refetch(),
        isFetching: contactPermissions.isFetching,
        simpleColumns: ['User', 'AccessRights', 'FolderName', 'Type'],
        actions: [
          {
            label: 'Remove Permission',
            type: 'POST',
            icon: <CippIcons.Delete />,
            url: '/api/ExecModifyContactPerms',
            customDataformatter: (row, action, formData) => {
              const rows = Array.isArray(row) ? row : [row]
              // UserId is the resolved recipient; User is only a display
              // name, which Exchange cannot resolve when two share it.
              const permissions = rows.map((item) => ({
                UserID: item._raw?.UserId || item._raw?.User || item.User,
                DisplayName: item._raw?.User || item.User,
                PermissionLevel: item.AccessRights,
                FolderName: item.FolderName,
                Modification: 'Remove',
              }))
              return {
                userID: graphUserRequest.data?.[0]?.userPrincipalName,
                tenantFilter: userSettingsDefaults.currentTenant,
                permissions: permissions,
              }
            },
            confirmText: 'Are you sure you want to remove this contact permission?',
            multiPost: false,
            relatedQueryKeys: `ContactPermissions-${userId}`,
            condition: (row) => row.User !== 'Default' && row.User !== 'Anonymous',
          },
        ],
        offCanvas: {
          children: (data) => {
            const originalUser = data._raw ? data._raw.User : data.User
            const permissionInfo = getPermissionInfo(originalUser, groupsList)
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Permission Details"
                propertyItems={[
                  {
                    label: 'User/Group',
                    value: permissionInfo.displayName,
                  },
                  {
                    label: 'Type',
                    value: permissionInfo.type,
                  },
                  {
                    label: 'Access Rights',
                    value: data.AccessRights,
                  },
                  {
                    label: 'Folder Name',
                    value: data.FolderName,
                  },
                ]}
                actionItems={[
                  {
                    label: 'Remove Permission',
                    type: 'POST',
                    icon: <CippIcons.Delete />,
                    url: '/api/ExecModifyContactPerms',
                    data: {
                      userID: graphUserRequest.data?.[0]?.userPrincipalName,
                      tenantFilter: userSettingsDefaults.currentTenant,
                      permissions: [
                        {
                          UserID: data._raw?.UserId || originalUser,
                          DisplayName: originalUser,
                          PermissionLevel: data.AccessRights,
                          FolderName: data.FolderName,
                          Modification: 'Remove',
                        },
                      ],
                    },
                    confirmText: 'Are you sure you want to remove this contact permission?',
                    multiPost: false,
                    relatedQueryKeys: `ContactPermissions-${userId}`,
                  },
                ]}
              />
            )
          },
        },
      },
    },
  ]

  const mailboxRuleActions = [
    {
      label: 'Enable Mailbox Rule',
      type: 'POST',
      icon: <CippIcons.PlayArrow />,
      url: '/api/ExecSetMailboxRule',
      customDataformatter: (row, action, formData) => {
        const rows = Array.isArray(row) ? row : [row]
        const result = rows.map((r) => ({
          ruleId: r?.Identity,
          userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
          ruleName: r?.Name,
          Enable: true,
          tenantFilter: userSettingsDefaults.currentTenant,
        }))
        return Array.isArray(row) ? result : result[0]
      },
      condition: (row) => row && !row.Enabled,
      hideCondition: (row) => row?.Enabled,
      confirmText: 'Are you sure you want to enable this mailbox rule?',
      multiPost: false,
    },
    {
      label: 'Disable Mailbox Rule',
      type: 'POST',
      icon: <CippIcons.Block />,
      url: '/api/ExecSetMailboxRule',
      customDataformatter: (row, action, formData) => {
        const rows = Array.isArray(row) ? row : [row]
        const result = rows.map((r) => ({
          ruleId: r?.Identity,
          userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
          ruleName: r?.Name,
          Disable: true,
          tenantFilter: userSettingsDefaults.currentTenant,
        }))
        return Array.isArray(row) ? result : result[0]
      },
      condition: (row) => row && row.Enabled,
      hideCondition: (row) => !row?.Enabled,
      confirmText: 'Are you sure you want to disable this mailbox rule?',
      multiPost: false,
    },
    {
      label: 'Remove Mailbox Rule',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/ExecRemoveMailboxRule',
      customDataformatter: (row, action, formData) => {
        const rows = Array.isArray(row) ? row : [row]
        const result = rows.map((r) => ({
          ruleId: r?.Identity,
          ruleName: r?.Name,
          userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
          tenantFilter: userSettingsDefaults.currentTenant,
        }))
        return Array.isArray(row) ? result : result[0]
      },
      confirmText: 'Are you sure you want to remove this mailbox rule?',
      multiPost: false,
      relatedQueryKeys: `MailboxRules-${userId}`,
    },
  ]

  const mailboxRulesData = mailboxRulesRequest.data ?? []

  const mailboxRulesCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: mailboxRulesRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : mailboxRulesData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Current Mailbox Rules',
      subtext: mailboxRulesRequest.isError
        ? 'Could not load mailbox rules - refresh to try again'
        : mailboxRulesData.length !== 0
          ? 'Mailbox rules are configured for this user'
          : 'No mailbox rules configured for this user',
      statusColor: 'green.main',
      table: {
        title: 'Mailbox Rules',
        hideTitle: true,
        data: mailboxRulesData,
        refreshFunction: () => mailboxRulesRequest.refetch(),
        isFetching: mailboxRulesRequest.isFetching,
        simpleColumns: ['Enabled', 'Name', 'Description', 'Priority'],
        actions: mailboxRuleActions,
        offCanvas: {
          children: (data) => {
            const keys = Object.keys(data).filter(
              (key) => !key.includes('@odata') && !key.includes('@data')
            )
            const properties = []
            keys.forEach((key) => {
              if (data[key] && data[key].length > 0) {
                properties.push({
                  label: getCippTranslation(key),
                  value: getCippFormatting(data[key], key),
                })
              }
            })
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Rule Details"
                propertyItems={properties}
                actionItems={[
                  {
                    label: 'Enable Mailbox Rule',
                    type: 'POST',
                    icon: <CippIcons.PlayArrow />,
                    url: '/api/ExecSetMailboxRule',
                    data: {
                      ruleId: data?.Identity,
                      userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
                      ruleName: data?.Name,
                      Enable: true,
                      tenantFilter: userSettingsDefaults.currentTenant,
                    },
                    hideCondition: () => data?.Enabled,
                    confirmText: 'Are you sure you want to enable this mailbox rule?',
                    multiPost: false,
                  },
                  {
                    label: 'Disable Mailbox Rule',
                    type: 'POST',
                    icon: <CippIcons.Block />,
                    url: '/api/ExecSetMailboxRule',
                    data: {
                      ruleId: data?.Identity,
                      userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
                      ruleName: data?.Name,
                      Disable: true,
                      tenantFilter: userSettingsDefaults.currentTenant,
                    },
                    hideCondition: () => !data?.Enabled,
                    confirmText: 'Are you sure you want to disable this mailbox rule?',
                    multiPost: false,
                  },
                  {
                    label: 'Remove Mailbox Rule',
                    type: 'POST',
                    icon: <CippIcons.Delete />,
                    url: '/api/ExecRemoveMailboxRule',
                    data: {
                      ruleId: data?.Identity,
                      ruleName: data?.Name,
                      userPrincipalName: graphUserRequest.data?.[0]?.userPrincipalName,
                      tenantFilter: userSettingsDefaults.currentTenant,
                    },
                    confirmText: 'Are you sure you want to remove this mailbox rule?',
                    multiPost: false,
                    relatedQueryKeys: `MailboxRules-${userId}`,
                  },
                ]}
              />
            )
          },
        },
      },
    },
  ]

  const mobileDeviceWipePending = (row) =>
    !!row?.accountOnlyWipeRequestTime &&
    (!row.accountOnlyWipeAckTime || row.accountOnlyWipeAckTime < row.accountOnlyWipeRequestTime)

  const mobileDeviceAction = (label, icon, flags, confirmText, extra = {}) => ({
    label,
    type: 'POST',
    icon,
    url: '/api/ExecMailboxMobileDevices',
    customDataformatter: (row) => {
      const result = (Array.isArray(row) ? row : [row]).map((r) => ({
        Userid: graphUserRequest.data?.[0]?.userPrincipalName,
        deviceid: r?.deviceID,
        guid: r?.Guid,
        tenantFilter: userSettingsDefaults.currentTenant,
        ...flags,
      }))
      return Array.isArray(row) ? result : result[0]
    },
    confirmText,
    multiPost: false,
    relatedQueryKeys: `MobileDevices-${userSettingsDefaults.currentTenant}-${userId}`,
    ...extra,
  })

  const mobileDeviceActions = [
    mobileDeviceAction(
      'Allow Device',
      <CippIcons.CheckCircle />,
      { Quarantine: false, Delete: false },
      'Are you sure you want to allow the device [deviceFriendlyName] ([deviceModel])?',
      { condition: (row) => row?.deviceAccessState !== 'Allowed' }
    ),
    mobileDeviceAction(
      'Block Device',
      <CippIcons.Block />,
      { Quarantine: true, Delete: false },
      'Are you sure you want to block the device [deviceFriendlyName] ([deviceModel])?',
      { condition: (row) => row?.deviceAccessState !== 'Blocked' }
    ),
    mobileDeviceAction(
      'Account-only Wipe',
      <CippIcons.CleaningServices />,
      { Wipe: true },
      'Are you sure you want to wipe the mailbox data from the device [deviceFriendlyName] ([deviceModel])? Only the email, calendar and contacts of this account are removed; the rest of the device is left alone. The wipe runs the next time the device connects.',
      {
        condition: (row) => !mobileDeviceWipePending(row),
        hideCondition: (row) => mobileDeviceWipePending(row),
      }
    ),
    mobileDeviceAction(
      'Cancel Wipe',
      <CippIcons.Undo />,
      { CancelWipe: true },
      'Are you sure you want to cancel the pending wipe for the device [deviceFriendlyName] ([deviceModel])?',
      {
        condition: (row) => mobileDeviceWipePending(row),
        hideCondition: (row) => !mobileDeviceWipePending(row),
      }
    ),
    mobileDeviceAction(
      'Delete Device',
      <CippIcons.Delete />,
      { Quarantine: false, Delete: true },
      'Are you sure you want to delete the device [deviceFriendlyName] ([deviceModel])? This action cannot be undone.'
    ),
  ]

  const mobileDevicesData = mobileDevicesRequest.data ?? []

  const mobileDevicesCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: mobileDevicesRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : mobileDevicesData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Mobile Devices',
      subtext: mobileDevicesRequest.isError
        ? 'Could not load mobile devices - refresh to try again'
        : mobileDevicesData.length !== 0
          ? `${mobileDevicesData.length} mobile device${mobileDevicesData.length === 1 ? ' is' : 's are'} connected to this mailbox`
          : 'No mobile devices are connected to this mailbox',
      statusColor: 'green.main',
      table: {
        title: 'Mobile Devices',
        hideTitle: true,
        data: mobileDevicesData,
        refreshFunction: () => mobileDevicesRequest.refetch(),
        isFetching: mobileDevicesRequest.isFetching,
        simpleColumns: [
          'deviceFriendlyName',
          'deviceModel',
          'deviceOS',
          'clientType',
          'deviceAccessState',
          'lastSuccessSync',
          'status',
        ],
        actions: mobileDeviceActions,
        offCanvas: {
          extendedInfoFields: [
            'deviceFriendlyName',
            'deviceModel',
            'deviceOS',
            'deviceType',
            'clientType',
            'clientVersion',
            'deviceAccessState',
            'deviceAccessStateReason',
            'status',
            'firstSync',
            'lastSyncAttempt',
            'lastSuccessSync',
            'accountOnlyWipeRequestTime',
            'accountOnlyWipeAckTime',
            'deviceID',
          ],
          actions: mobileDeviceActions,
        },
      },
    },
  ]

  const junkEmailConfigActions = [
    {
      label: 'Remove Entry',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/RemoveTrustedBlockedSender',
      customDataformatter: (row) =>
        (Array.isArray(row) ? row : [row]).map((entry) => ({
          userPrincipalName: entry?.UserPrincipalName,
          typeProperty: entry?.TypeProperty,
          value: entry?.Value,
          tenantFilter: userSettingsDefaults.currentTenant,
        })),
      confirmText: 'Are you sure you want to remove [Value] from the trusted/blocked list?',
      multiPost: false,
      relatedQueryKeys: `TrustedBlockedSenders-${userId}`,
    },
  ]

  const junkEmailConfigData = junkEmailConfigRequest.data ?? []

  const junkEmailConfigCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: junkEmailConfigRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : junkEmailConfigData.length !== 0 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Trusted and Blocked Senders/Domains',
      subtext: junkEmailConfigRequest.isError
        ? 'Could not load trusted and blocked senders - refresh to try again'
        : junkEmailConfigData.length !== 0
          ? 'Trusted/Blocked senders and domains are configured for this user'
          : 'No trusted or blocked senders/domains entries for this user',
      statusColor: 'green.main',
      table: {
        title: 'Trusted and Blocked Senders/Domains',
        hideTitle: true,
        data: junkEmailConfigData,
        refreshFunction: () => junkEmailConfigRequest.refetch(),
        isFetching: junkEmailConfigRequest.isFetching,
        simpleColumns: ['Type', 'Value'],
        actions: junkEmailConfigActions,
        offCanvas: {
          children: (data) => {
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Entry Details"
                propertyItems={[
                  {
                    label: 'Type',
                    value: data.Type,
                  },
                  {
                    label: 'Value',
                    value: data.Value,
                  },
                  {
                    label: 'Property',
                    value: data.TypeProperty,
                  },
                ]}
                actionItems={junkEmailConfigActions}
              />
            )
          },
        },
      },
    },
  ]

  const proxyAddressActions = [
    {
      label: 'Make Primary',
      type: 'POST',
      icon: <CippIcons.Star />,
      url: '/api/EditUserAliases',
      data: {
        id: userId,
        tenantFilter: userSettingsDefaults.currentTenant,
        MakePrimary: 'Address',
      },
      confirmText: 'Are you sure you want to make this the primary proxy address?',
      multiPost: false,
      relatedQueryKeys: [`ListUsers-${userId}`, `Mailbox-${userId}`],
      condition: (row) => row && row.Type === 'Alias',
    },
    {
      label: 'Remove Proxy Address',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/EditUserAliases',
      data: {
        id: userId,
        tenantFilter: userSettingsDefaults.currentTenant,
        RemovedAliases: 'Address',
      },
      confirmText: 'Are you sure you want to remove this proxy address?',
      multiPost: false,
      relatedQueryKeys: [`ListUsers-${userId}`, `Mailbox-${userId}`],
      condition: (row) => row && row.Type === 'Alias',
    },
  ]

  // Merge Entra ID proxyAddresses (fast, primary source) with the mailbox EmailAddresses
  // from Exchange so forward-sync drift between the two directories is visible.
  const graphProxyAddresses = (graphUserRequest.data?.[0]?.proxyAddresses || []).filter(
    (address) => typeof address === 'string'
  )
  // Mailbox serializes as an array with one element
  const mailboxDetails = [].concat(userRequest.data?.[0]?.Mailbox || [])[0]
  const exchangeProxyAddresses = []
    .concat(mailboxDetails?.EmailAddresses || [])
    .filter((address) => typeof address === 'string')
  // Only assess sync when Exchange returned addresses; a mailbox always has at least a primary
  const exchangeAddressesLoaded = userRequest.isSuccess && exchangeProxyAddresses.length > 0
  const proxyAddressType = (address) =>
    address.startsWith('SMTP:')
      ? 'Primary'
      : address.startsWith('smtp:')
        ? 'Alias'
        : address.split(':')[0]
  const proxyAddressRows = (() => {
    const rows = new Map()
    graphProxyAddresses.forEach((address) => {
      rows.set(address.toLowerCase(), { Address: address, inGraph: true, inExchange: false })
    })
    exchangeProxyAddresses.forEach((address) => {
      const existing = rows.get(address.toLowerCase())
      if (existing) {
        existing.inExchange = true
      } else {
        rows.set(address.toLowerCase(), { Address: address, inGraph: false, inExchange: true })
      }
    })
    return [...rows.values()].map((row) => ({
      Address: row.Address,
      Type: proxyAddressType(row.Address),
      Source: !exchangeAddressesLoaded
        ? 'Checking'
        : row.inGraph && row.inExchange
          ? 'Entra ID & Exchange'
          : row.inGraph
            ? 'Entra ID only'
            : 'Exchange only',
    }))
  })()
  const mismatchedAddresses = exchangeAddressesLoaded
    ? proxyAddressRows.filter((row) => row.Source !== 'Entra ID & Exchange')
    : []

  const proxyAddressesCard = [
    {
      id: 1,
      cardLabelBox: {
        cardLabelBoxHeader: graphUserRequest.isFetching ? (
          <CircularProgress size="25px" color="inherit" />
        ) : mismatchedAddresses.length === 0 &&
          graphUserRequest.data?.[0]?.proxyAddresses?.length > 1 ? (
          <CippIcons.Check />
        ) : (
          <CippIcons.Error />
        ),
      },
      text: 'Proxy Addresses',
      subtext:
        mismatchedAddresses.length > 0
          ? `${mismatchedAddresses.length} address(es) only exist in one of Entra ID or Exchange - Microsoft may still be propagating recent changes`
          : graphUserRequest.data?.[0]?.proxyAddresses?.length > 1
            ? 'Proxy addresses are configured for this user'
            : 'No proxy addresses configured for this user',
      statusColor: 'green.main',
      cardLabelBoxActions: (
        <Button
          startIcon={<CippIcons.AlternateEmail />}
          onClick={() => aliasDialog.handleOpen()}
          variant="outlined"
          color="primary"
          size="small"
        >
          Add Alias
        </Button>
      ),
      table: {
        title: 'Proxy Addresses',
        hideTitle: true,
        data: proxyAddressRows,
        refreshFunction: () => {
          graphUserRequest.refetch()
          userRequest.refetch()
        },
        isFetching: graphUserRequest.isFetching,
        simpleColumns: ['Address', 'Type', 'Source'],
        actions: proxyAddressActions,
        offCanvas: {
          children: (data) => {
            return (
              <CippPropertyListCard
                cardSx={{ p: 0, m: -2 }}
                title="Address Details"
                propertyItems={[
                  {
                    label: 'Address',
                    value: data.Address,
                  },
                  {
                    label: 'Type',
                    value: data.Type,
                  },
                  {
                    label: 'Source',
                    value: data.Source,
                  },
                ]}
                actionItems={proxyAddressActions}
              />
            )
          },
        },
      },
    },
  ]

  return (
    <HeaderedTabbedLayout
      tabOptions={tabOptions}
      title={title}
      titleControl={
        <CippUserSwitcher
          title={title}
          currentUserId={userId}
          tenantFilter={userSettingsDefaults.currentTenant}
        />
      }
      subtitle={subtitle}
      actions={exchangeActions}
      actionsData={userRequest.data?.[0]?.MailboxActionsData}
      queryKeys={[`Mailbox-${userId}`]}
      isFetching={graphUserRequest.isLoading}
    >
      {userRequest.isError && (
        <CippApiResults apiObject={userRequest} errorsOnly={true} />
      )}
      {graphUserRequest.isLoading && <CippFormSkeleton layout={[2, 1, 2, 2]} />}
      {graphUserRequest.isSuccess && (
        <Box
          sx={{
            flexGrow: 1,
            py: 1,
          }}
        >
          <Grid container spacing={2}>
            {userRequest?.data?.[0]?.Mailbox?.[0]?.error && (
              <Grid size={12}>
                <Alert severity="error">
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Typography variant="body2">
                      {userRequest?.data?.[0]?.Mailbox?.[0]?.error.includes(
                        'Microsoft.Exchange.Configuration.Tasks.ManagementObjectNotFoundException'
                      )
                        ? 'This user does not have a mailbox, make sure they are licensed for Exchange.'
                        : 'An error occurred while fetching the mailbox details.'}
                    </Typography>
                    <Button
                      size="small"
                      onClick={() => setShowDetails(!showDetails)}
                      sx={{ mr: 1 }}
                    >
                      {showDetails ? 'Hide Details' : 'Show Details'}
                    </Button>
                  </Box>
                  <Collapse in={showDetails}>
                    <Box
                      sx={{
                        mt: 2,
                      }}
                    >
                      {userRequest?.data?.[0]?.Mailbox?.[0]?.error}
                    </Box>
                  </Collapse>
                </Alert>
              </Grid>
            )}
            {!userRequest?.data?.[0]?.Mailbox?.[0]?.error?.includes(
              'Microsoft.Exchange.Configuration.Tasks.ManagementObjectNotFoundException'
            ) && (
              <>
                {/* Stacked below lg — a 4/8 split at phone widths leaves both columns too
                    narrow to hold a label, breaking the text one word per line. */}
                <Grid size={{ xs: 12, lg: 4 }}>
                  <Stack spacing={3}>
                    <CippExchangeInfoCard
                      exchangeData={data}
                      isLoading={userRequest.isLoading}
                      isFetching={userRequest.isFetching}
                      handleRefresh={() => userRequest.refetch()}
                    />
                    <CippPropertyListCard
                      title="Outlook compose settings"
                      isFetching={userRequest.isLoading}
                      showDivider={false}
                      propertyItems={composeSettingsItems}
                      actionItems={composeSettingsActions}
                      data={data?.MailboxActionsData}
                    />
                    <CippPropertyListCard
                      title="Regional settings"
                      isFetching={userRequest.isLoading}
                      showDivider={false}
                      propertyItems={regionalItems}
                      actionItems={regionalActions}
                      data={data?.MailboxActionsData}
                    />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, lg: 8 }}>
                  <Stack spacing={3}>
                    <CippBannerListCard
                      isFetching={graphUserRequest.isLoading}
                      items={proxyAddressesCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={userRequest.isLoading}
                      items={permissions}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={mailboxAccessRequest.isLoading}
                      items={mailboxAccessCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={calPermissions.isLoading}
                      items={calCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={contactPermissions.isLoading}
                      items={contactCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={mailboxRulesRequest.isLoading}
                      items={mailboxRulesCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={mobileDevicesRequest.isLoading}
                      items={mobileDevicesCard}
                      isCollapsible={true}
                    />
                    <CippBannerListCard
                      isFetching={junkEmailConfigRequest.isLoading}
                      items={junkEmailConfigCard}
                      isCollapsible={true}
                    />
                    <CippExchangeSettingsForm
                      userId={userId}
                      calPermissions={calPermissions.data}
                      currentSettings={userRequest.data?.[0]}
                      isFetching={userRequest.isFetching}
                      formControl={formControl}
                      oooRequest={oooRequest}
                    />
                  </Stack>
                </Grid>
              </>
            )}
          </Grid>
        </Box>
      )}
      {actionData.ready && (
        <CippApiDialog
          createDialog={createDialog}
          title="Confirmation"
          api={actionData.action}
          row={actionData.data}
        />
      )}
      <CippApiDialog
        createDialog={aliasDialog}
        title="Add Proxy Addresses"
        api={aliasApiConfig}
        row={graphUserRequest.data?.[0]}
      >
        {({ formHook }) => <CippAliasDialog formHook={formHook} />}
      </CippApiDialog>

      <CippApiDialog
        createDialog={permissionsDialog}
        title="Add Mailbox Permissions"
        api={permissionsApiConfig}
        row={graphUserRequest.data?.[0]}
        allowResubmit={true}
      >
        {({ formHook }) => (
          <CippMailboxPermissionsDialog
            formHook={formHook}
            combinedOptions={mailboxPermissionOptions}
            isUserGroupLoading={isUserGroupLoading}
            includeGroups={includeSecurityGroups}
            onIncludeGroupsChange={setIncludeSecurityGroups}
            defaultAutoMap={true}
          />
        )}
      </CippApiDialog>

      <CippApiDialog
        createDialog={calendarPermissionsDialog}
        title="Add Calendar Permissions"
        api={calendarPermissionsApiConfig}
        row={graphUserRequest.data?.[0]}
        allowResubmit={true}
      >
        {({ formHook }) => (
          <CippCalendarPermissionsDialog
            formHook={formHook}
            combinedOptions={calendarPermissionOptions}
            isUserGroupLoading={isUserGroupLoading}
            includeGroups={includeSecurityGroups}
            onIncludeGroupsChange={setIncludeSecurityGroups}
          />
        )}
      </CippApiDialog>

      <CippApiDialog
        createDialog={contactPermissionsDialog}
        title="Add Contact Permissions"
        api={contactPermissionsApiConfig}
        row={graphUserRequest.data?.[0]}
        allowResubmit={true}
      >
        {({ formHook }) => (
          <CippContactPermissionsDialog
            formHook={formHook}
            combinedOptions={contactPermissionOptions}
            isUserGroupLoading={isUserGroupLoading}
            includeGroups={includeSecurityGroups}
            onIncludeGroupsChange={setIncludeSecurityGroups}
          />
        )}
      </CippApiDialog>
    </HeaderedTabbedLayout>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout allTenantsSupport={false}>{page}</DashboardLayout>
)

export default Page
