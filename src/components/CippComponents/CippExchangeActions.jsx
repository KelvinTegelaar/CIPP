import { CippIcons } from "../../utils/icon-registry"
import { useSettings } from "../../hooks/use-settings.js";
import { useMemo } from "react";
import { MfaVerifyForm } from "./CippMfaVerifyForm";
import { CippSharedMailboxLicenseAlert } from "./CippSharedMailboxLicenseAlert";
import CippMailboxCustomAttributeRows, {
  canEditMailboxCustomAttributes,
} from "./CippMailboxCustomAttributeRows";
import timezoneList from "../../data/timezoneList.json";
import { workDayOptions, workTimeOptions } from "../../utils/get-onboarding-fixes";
import { tenantScope } from "../../utils/tenant-selection";

const timezoneOptions = timezoneList.map((tz) => ({
  label: `${tz.standardTime} - ${tz.timezone}`,
  value: tz.standardTime,
}));

const calendarPermissionLevels = [
  { value: "Author", label: "Author" },
  { value: "Contributor", label: "Contributor" },
  { value: "Editor", label: "Editor" },
  { value: "Owner", label: "Owner" },
  { value: "NonEditingAuthor", label: "Non Editing Author" },
  { value: "PublishingAuthor", label: "Publishing Author" },
  { value: "PublishingEditor", label: "Publishing Editor" },
  { value: "Reviewer", label: "Reviewer" },
  { value: "LimitedDetails", label: "Limited Details" },
  { value: "AvailabilityOnly", label: "Availability Only" },
];

// Exchange only sends a sharing notification for these levels
const notifyLevels = ["AvailabilityOnly", "LimitedDetails", "Reviewer", "Editor"];

export const CippExchangeActions = () => {
  const tenant = useSettings().currentTenant;

  // API configuration for all user selection fields
  const userApiConfig = useMemo(
    () => ({
      url: "/api/ListGraphRequest",
      dataKey: "Results",
      labelField: (option) => `${option.displayName} (${option.userPrincipalName})`,
      valueField: "userPrincipalName",
      queryKey: `users-${tenant}`,
      data: {
        Endpoint: "users",
        ...tenantScope(tenant),
        $select: "id,displayName,userPrincipalName,mail",
        $top: 999,
      },
    }),
    [tenant]
  );

  return [
    {
      label: "Bulk Add Mailbox Permissions",
      type: "POST",
      url: "/api/ExecModifyMBPerms",
      icon: <CippIcons.PersonAdd />,
      data: {
        userID: "UPN",
      },
      confirmText: "Add the specified permissions to selected mailboxes?",
      multiPost: false,
      data: {},
      fields: [
        {
          type: "autoComplete",
          name: "fullAccessUser",
          label: "Add Full Access User",
          multiple: true,
          creatable: false,
          api: userApiConfig,
        },
        {
          type: "switch",
          name: "autoMap",
          label: "Enable Automapping",
          defaultValue: true,
          labelLocation: "behind",
        },
        {
          type: "autoComplete",
          name: "sendAsUser",
          label: "Add Send As User",
          multiple: true,
          creatable: false,
          api: userApiConfig,
        },
        {
          type: "autoComplete",
          name: "sendOnBehalfUser",
          label: "Add Send On Behalf User",
          multiple: true,
          creatable: false,
          api: userApiConfig,
        },
      ],
      customDataformatter: (rows, action, formData) => {
        const mailboxArray = Array.isArray(rows) ? rows : [rows];

        // Create bulk request array - one object per mailbox
        const bulkRequestData = mailboxArray.map((mailbox) => {
          const permissions = [];
          const autoMap = formData.autoMap === undefined ? true : formData.autoMap;

          // Add type: "user" to match format
          const addTypeToUsers = (users) => {
            return users.map((user) => ({
              ...user,
              type: "user",
            }));
          };

          // Handle FullAccess - formData.fullAccessUser is an array since multiple: true
          if (formData.fullAccessUser && formData.fullAccessUser.length > 0) {
            permissions.push({
              UserID: addTypeToUsers(formData.fullAccessUser),
              PermissionLevel: "FullAccess",
              Modification: "Add",
              AutoMap: autoMap,
            });
          }

          // Handle SendAs - formData.sendAsUser is an array since multiple: true
          if (formData.sendAsUser && formData.sendAsUser.length > 0) {
            permissions.push({
              UserID: addTypeToUsers(formData.sendAsUser),
              PermissionLevel: "SendAs",
              Modification: "Add",
            });
          }

          // Handle SendOnBehalf - formData.sendOnBehalfUser is an array since multiple: true
          if (formData.sendOnBehalfUser && formData.sendOnBehalfUser.length > 0) {
            permissions.push({
              UserID: addTypeToUsers(formData.sendOnBehalfUser),
              PermissionLevel: "SendOnBehalf",
              Modification: "Add",
            });
          }

          return {
            userID: mailbox.UPN,
            permissions: permissions,
          };
        });

        return {
          mailboxRequests: bulkRequestData,
          ...tenantScope(tenant),
        };
      },
      color: "primary",
    },
    {
      label: "Bulk Add Calendar Permissions",
      type: "POST",
      url: "/api/ExecModifyCalPerms",
      icon: <CippIcons.CalendarMonth />,
      confirmText: "Add the specified calendar permissions to the selected mailboxes?",
      multiPost: false,
      fields: [
        {
          type: "autoComplete",
          name: "calendarUsers",
          label: "Users to give access",
          multiple: true,
          creatable: false,
          api: userApiConfig,
          validators: { required: "Select at least one user" },
        },
        {
          type: "autoComplete",
          name: "permissionLevel",
          label: "Permission Level",
          multiple: false,
          creatable: false,
          validators: { required: "Select a permission level" },
          options: calendarPermissionLevels,
        },
        {
          type: "switch",
          name: "canViewPrivateItems",
          label: "Delegate with private item access",
          condition: { field: "permissionLevel", compareType: "valueEq", compareValue: "Editor" },
        },
        {
          type: "switch",
          name: "sendNotification",
          label:
            "Send notification (Availability Only, Limited Details, Reviewer and Editor only)",
        },
      ],
      customDataformatter: (rows, action, formData) => {
        const mailboxArray = Array.isArray(rows) ? rows : [rows];
        const level = formData.permissionLevel?.value;
        const permission = {
          UserID: formData.calendarUsers,
          PermissionLevel: level,
          Modification: "Add",
          CanViewPrivateItems: level === "Editor" && !!formData.canViewPrivateItems,
          SendNotificationToUser: notifyLevels.includes(level) && !!formData.sendNotification,
        };
        return {
          mailboxRequests: mailboxArray.map((mailbox) => ({
            // The object id skips a lookup and is never ambiguous
            userID: mailbox.ExternalDirectoryObjectId || mailbox.UPN,
            permissions: [permission],
          })),
          ...tenantScope(tenant),
        };
      },
      color: "primary",
    },
    {
      label: "Exchange Settings",
      link: "/identity/administration/users/user/exchange?userId=[ExternalDirectoryObjectId]",
      pinned: true,
      multiPost: false,
      color: "success",
      icon: <CippIcons.Mail />,
    },
    {
      label: "Research Compromised Account",
      link: "/identity/administration/bec/case?userId=[ExternalDirectoryObjectId]",
      color: "info",
      icon: <CippIcons.MagnifyingGlassIcon />,
    },
    {
      label: "Send MFA Push",
      type: "POST",
      url: "/api/ExecSendPush",
      data: {
        UserEmail: "UPN",
      },
      children: ({ formHook, row }) => <MfaVerifyForm formControl={formHook} row={row} />,
      confirmText: "Send an MFA request to [UPN]?",
      icon: <CippIcons.PhonelinkLock />,
    },
    {
      label: "Convert Mailbox",
      type: "POST",
      icon: <CippIcons.Email />,
      url: "/api/ExecConvertMailbox",
      data: { ID: "UPN" },
      fields: [
        {
          type: "radio",
          name: "MailboxType",
          label: "Mailbox Type",
          options: [
            { label: "User Mailbox", value: "Regular" },
            { label: "Shared Mailbox", value: "Shared" },
            { label: "Room Mailbox", value: "Room" },
            { label: "Equipment Mailbox", value: "Equipment" },
          ],
          validators: { required: "Please select a mailbox type" },
        },
        { name: "sharedMailboxLicenseWarning", component: CippSharedMailboxLicenseAlert },
      ],
      confirmText:
        "Pick the type of mailbox you want to convert [UPN] of mailbox type [recipientTypeDetails] to:",
      multiPost: false,
    },
    {
      label: "Enable Online Archive",
      type: "POST",
      icon: <CippIcons.Archive />,
      url: "/api/ExecEnableArchive",
      data: { ID: "ExchangeGuid", username: "UPN" },
      confirmText: "Are you sure you want to enable the online archive for [UPN]?",
      multiPost: false,
      condition: (row) => row.ArchiveGuid === "00000000-0000-0000-0000-000000000000",
    },
    {
      label: "Set Retention Policy",
      type: "POST",
      url: "/api/ExecSetMailboxRetentionPolicies",
      icon: <CippIcons.MailLock />,
      confirmText: "Set the specified retention policy for selected mailboxes?",
      multiPost: false,
      fields: [
        {
          type: "autoComplete",
          name: "policyName",
          label: "Retention Policy",
          multiple: false,
          creatable: false,
          validators: { required: "Please select a retention policy" },
          api: {
            url: "/api/ExecManageRetentionPolicies",
            labelField: "Name",
            valueField: "Name",
            queryKey: `RetentionPolicies-${tenant}`,
            data: {
              ...tenantScope(tenant),
            },
          },
        },
      ],
      customDataformatter: (rows, action, formData) => {
        const mailboxArray = Array.isArray(rows) ? rows : [rows];

        // Extract mailbox identities - using UPN as the identifier
        const mailboxes = mailboxArray.map((mailbox) => mailbox.UPN);

        // Handle autocomplete selection - could be string or object
        const policyName =
          typeof formData.policyName === "object" ? formData.policyName.value : formData.policyName;

        return {
          PolicyName: policyName,
          Mailboxes: mailboxes,
          ...tenantScope(tenant),
        };
      },
      color: "primary",
    },
    {
      label: "Enable Auto-Expanding Archive",
      type: "POST",
      icon: <CippIcons.PostAdd />,
      url: "/api/ExecEnableAutoExpandingArchive",
      data: { ID: "ExchangeGuid", username: "UPN" },
      confirmText:
        "Are you sure you want to enable auto-expanding archive for [UPN]? The archive must already be enabled.",
      multiPost: false,
      condition: (row) => row.ArchiveGuid !== "00000000-0000-0000-0000-000000000000",
    },
    {
      label: "Set Global Address List Visibility",
      type: "POST",
      url: "/api/ExecHideFromGAL",
      icon: <CippIcons.EyeIcon />,
      data: {
        ID: "UPN",
      },
      fields: [
        {
          type: "radio",
          name: "HidefromGAL",
          label: "Global Address List Visibility",
          options: [
            { label: "Hidden", value: true },
            { label: "Shown", value: false },
          ],
          validators: { required: "Please select a global address list state" },
        },
      ],
      confirmText:
        "Are you sure you want to set the global address list state for [UPN]? Changes can take up to 72 hours to take effect.",
    },
    {
      label: "Set Focused Inbox",
      type: "POST",
      url: "/api/ExecSetFocusedInbox",
      icon: <CippIcons.Inbox />,
      condition: (row) =>
        row.recipientTypeDetails === "UserMailbox" || row.recipientTypeDetails === "SharedMailbox",
      data: {
        ID: "UPN",
      },
      fields: [
        {
          type: "radio",
          name: "FocusedInboxOn",
          label: "Focused Inbox",
          options: [
            { label: "On", value: true },
            { label: "Off", value: false },
          ],
          validators: { required: "Please select a Focused Inbox state" },
        },
      ],
      confirmText: "Are you sure you want to set Focused Inbox for [UPN]?",
    },
    {
      label: "Start Managed Folder Assistant",
      type: "POST",
      url: "/api/ExecStartManagedFolderAssistant",
      icon: <CippIcons.PlayCircleIcon />,
      data: {
        ID: "ExchangeGuid",
        UserPrincipalName: "UPN",
      },
      confirmText: "Are you sure you want to start the managed folder assistant for [UPN]?",
    },
    {
      label: "Delete Mailbox",
      type: "POST",
      icon: <CippIcons.Delete />,
      url: "/api/RemoveUser",
      data: { ID: "UPN" },
      confirmText: "Are you sure you want to delete [UPN]?",
      multiPost: false,
    },
    {
      label: "Set Copy Sent Items for Delegated Mailboxes",
      type: "POST",
      icon: <CippIcons.MailOutlined />,
      condition: (row) =>
        row.recipientTypeDetails === "UserMailbox" || row.recipientTypeDetails === "SharedMailbox",
      url: "/api/ExecCopyForSent",
      data: { ID: "UPN" },
      fields: [
        {
          type: "radio",
          name: "messageCopyState",
          label: "Copy Sent Items",
          options: [
            { label: "Enabled", value: true },
            { label: "Disabled", value: false },
          ],
          validators: { required: "Please select a copy sent items state" },
        },
      ],
      confirmText: "Are you sure you want to set Copy Sent Items for [UPN]?",
    },
    {
      label: "Set Litigation Hold",
      type: "POST",
      url: "/api/ExecSetLitigationHold",
      data: { UPN: "UPN", Identity: "ExchangeGuid" },
      confirmText: "What do you want to set the Litigation Hold to?",
      icon: <CippIcons.Gavel />,
      condition: (row) => row.LicensedForLitigationHold === true,
      fields: [
        {
          type: "switch",
          name: "disable",
          label: "Disable Litigation Hold",
        },
        {
          type: "number",
          name: "days",
          label: "Hold Duration (Days)",
          placeholder: "Blank or 0 for indefinite",
        },
      ],
    },
    {
      label: "Set Retention Hold",
      type: "POST",
      url: "/api/ExecSetRetentionHold",
      data: { UPN: "UPN", Identity: "ExchangeGuid" },
      confirmText: "What do you want to set Retention Hold to?",
      icon: <CippIcons.MailLock />,
      fields: [
        {
          type: "switch",
          name: "disable",
          label: "Disable Retention Hold",
        },
      ],
    },
    {
      label: "Set Mailbox Locale",
      type: "POST",
      url: "/api/ExecSetMailboxLocale",
      data: { user: "UPN" },
      confirmText: "Enter a locale, e.g. en-US",
      icon: <CippIcons.Language />,
      fields: [
        {
          label: "Locale",
          name: "locale",
          type: "textField",
          placeholder: "e.g. en-US",
          validators: { required: "Please enter a locale" },
        },
      ],
    },
    {
      label: "Set Mailbox Time Zone",
      type: "POST",
      url: "/api/ExecSetMailboxTimeZone",
      data: { UPN: "UPN", Identity: "ExchangeGuid" },
      confirmText:
        "Set the time zone for [UPN]? This updates the mailbox time zone and the working hours time zone. Existing calendar items are not moved; use Migrate Calendar Time Zone for that.",
      icon: <CippIcons.AccessTime />,
      fields: [
        {
          type: "autoComplete",
          name: "TimeZone",
          label: "Time zone",
          multiple: false,
          creatable: false,
          options: timezoneOptions,
          validators: { required: "Please select a time zone" },
        },
      ],
    },
    {
      label: "Set Working Hours",
      type: "POST",
      url: "/api/ExecSetMailboxWorkingHours",
      data: { user: "UPN" },
      confirmText:
        "Set the working hours for [UPN]? They use the time zone of the mailbox.",
      icon: <CippIcons.Schedule />,
      fields: [
        {
          type: "autoComplete",
          name: "Days",
          label: "Working days",
          multiple: true,
          creatable: false,
          options: workDayOptions,
          validators: { required: "Please select the working days" },
        },
        {
          type: "autoComplete",
          name: "StartTime",
          label: "Working hours start",
          multiple: false,
          creatable: false,
          options: workTimeOptions,
          validators: { required: "Please select a start time" },
        },
        {
          type: "autoComplete",
          name: "EndTime",
          label: "Working hours end",
          multiple: false,
          creatable: false,
          options: workTimeOptions,
          validators: { required: "Please select an end time" },
        },
      ],
    },
    {
      label: "Migrate Calendar Time Zone",
      type: "POST",
      url: "/api/ExecCalendarTimeZoneMigration",
      data: { UPN: "UPN", Identity: "ExchangeGuid" },
      confirmText:
        "Move [UPN] to a new time zone? This sets the mailbox and working hours time zone, then moves the future meetings this mailbox organises to the new time zone at the same local time. Attendees receive a meeting update.",
      icon: <CippIcons.Schedule />,
      fields: [
        {
          type: "autoComplete",
          name: "FromTimeZone",
          label: "Current time zone",
          multiple: false,
          creatable: false,
          options: timezoneOptions,
          validators: { required: "Please select the current time zone" },
        },
        {
          type: "autoComplete",
          name: "ToTimeZone",
          label: "New time zone",
          multiple: false,
          creatable: false,
          options: timezoneOptions,
          validators: { required: "Please select the new time zone" },
        },
      ],
    },
    {
      label: "Set Custom Attributes",
      type: "POST",
      url: "/api/ExecSetMailboxCustomAttributes",
      data: { userid: "UPN", Identity: "ExchangeGuid" },
      confirmText:
        "Set the selected custom attributes on [UPN]? Empty values clear that attribute; unlisted attributes are left unchanged.",
      icon: <CippIcons.Edit />,
      condition: (row) => canEditMailboxCustomAttributes(row),
      fields: [
        {
          name: "attributeRows",
          component: CippMailboxCustomAttributeRows,
        },
      ],
      customDataformatter: (rows, action, formData) => {
        const mailboxArray = (Array.isArray(rows) ? rows : [rows]).filter((mailbox) =>
          canEditMailboxCustomAttributes(mailbox)
        );
        const attrs = {};
        (formData.attributeRows || []).forEach((row) => {
          const attrName = row?.attribute?.value ?? row?.attribute;
          if (attrName) {
            attrs[attrName] = row?.value ?? "";
          }
        });

        return mailboxArray.map((mailbox) => ({
          ...tenantScope(mailbox.Tenant || mailbox.tenantFilter || tenant),
          userid: mailbox.UPN || mailbox.UserPrincipalName,
          Identity: mailbox.ExchangeGuid,
          ...attrs,
        }));
      },
    },
    {
      label: "Set Max Send/Receive Size",
      type: "POST",
      url: "/api/ExecSetMailboxEmailSize",
      data: { UPN: "UPN", id: "ExternalDirectoryObjectId" },
      confirmText: "Enter a size in from 1 to 150. Leave blank to not change.",
      icon: <CippIcons.SettingsEthernet />,
      fields: [
        {
          label: "Send Size(MB)",
          name: "maxSendSize",
          type: "number",
          placeholder: "e.g. 35",
        },
        {
          label: "Receive Size(MB)",
          name: "maxReceiveSize",
          type: "number",
          placeholder: "e.g. 36",
        },
      ],
    },
    {
      label: "Set Send Quota",
      type: "POST",
      url: "/api/ExecSetMailboxQuota",
      data: { user: "UPN", ProhibitSendQuota: true },
      confirmText: "Enter a quota. e.g. 1000MB, 10GB,1TB",
      icon: <CippIcons.Outbox />,
      fields: [
        {
          label: "Quota",
          name: "quota",
          type: "textField",
          placeholder: "e.g. 1000MB, 10GB,1TB",
          validators: { required: "Please enter a quota" },
        },
      ],
    },
    {
      label: "Set Send and Receive Quota",
      type: "POST",
      url: "/api/ExecSetMailboxQuota",
      data: {
        user: "UPN",
        ProhibitSendReceiveQuota: true,
      },
      confirmText: "Enter a quota. e.g. 1000MB, 10GB,1TB",
      icon: <CippIcons.DataUsage />,
      fields: [
        {
          label: "Quota",
          name: "quota",
          type: "textField",
          placeholder: "e.g. 1000MB, 10GB,1TB",
          validators: { required: "Please enter a quota" },
        },
      ],
    },
    {
      label: "Set Quota Warning Level",
      type: "POST",
      url: "/api/ExecSetMailboxQuota",
      data: { user: "UPN", IssueWarningQuota: true },
      confirmText: "Enter a quota. e.g. 1000MB, 10GB,1TB",
      icon: <CippIcons.NotificationImportant />,
      fields: [
        {
          label: "Quota",
          name: "quota",
          type: "textField",
          placeholder: "e.g. 1000MB, 10GB,1TB",
          validators: { required: "Please enter a quota" },
        },
      ],
    },
    {
      label: "Set Calendar Processing",
      type: "POST",
      url: "/api/ExecSetCalendarProcessing",
      data: { UPN: "UPN" },
      confirmText: "Configure calendar processing settings for [UPN]",
      icon: <CippIcons.CalendarIcon />,
      condition: (row) =>
        row.recipientTypeDetails === "RoomMailbox" ||
        row.recipientTypeDetails === "EquipmentMailbox",
      fields: [
        {
          label: "Automatically Process Meeting Requests",
          name: "automaticallyProcess",
          type: "switch",
        },
        {
          label: "Automatically Accept Meeting Requests",
          name: "automaticallyAccept",
          type: "switch",
        },
        {
          label: "Allow Conflicts",
          name: "allowConflicts",
          type: "switch",
        },
        {
          label: "Maximum Number of Conflicts",
          name: "maxConflicts",
          type: "number",
          placeholder: "e.g. 2",
        },
        {
          label: "Allow Recurring Meetings",
          name: "allowRecurringMeetings",
          type: "switch",
        },
        {
          label: "Schedule Only During Work Hours",
          name: "scheduleOnlyDuringWorkHours",
          type: "switch",
        },
        {
          label: "Maximum Duration (Minutes)",
          name: "maximumDurationInMinutes",
          type: "number",
          placeholder: "e.g. 240",
        },
        {
          label: "Minimum Duration (Minutes)",
          name: "minimumDurationInMinutes",
          type: "number",
          placeholder: "e.g. 30",
        },
        {
          label: "Booking Window (Days)",
          name: "bookingWindowInDays",
          type: "number",
          placeholder: "e.g. 30",
        },
        {
          label: "Add Organizer to Subject",
          name: "addOrganizerToSubject",
          type: "switch",
        },
        {
          label: "Delete Comments",
          name: "deleteComments",
          type: "switch",
        },
        {
          label: "Delete Subject",
          name: "deleteSubject",
          type: "switch",
        },
        {
          label: "Remove Private Property",
          name: "removePrivateProperty",
          type: "switch",
        },
        {
          label: "Remove Canceled Meetings",
          name: "removeCanceledMeetings",
          type: "switch",
        },
        {
          label: "Remove Old Meeting Messages",
          name: "removeOldMeetingMessages",
          type: "switch",
        },
        {
          label: "Process External Meeting Messages",
          name: "processExternalMeetingMessages",
          type: "switch",
        },
        {
          label: "Additional Response",
          name: "additionalResponse",
          type: "textField",
          placeholder: "Additional text to add to responses",
        },
      ],
    },
  ];
};

export default CippExchangeActions;

export const actionSearch = {
  page: "/identity/administration/users/user/exchange",
  idParam: "userId",
  useActions: CippExchangeActions,
};
