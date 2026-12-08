import { Chip, Link, SvgIcon, Tooltip, Typography } from '@mui/material'
import { CippIcons } from './icon-registry'
import NextLink from 'next/link'
import { alpha } from '@mui/material/styles'
import { Box } from '@mui/system'
import { formatCellText } from '../components/CippTable/CippCellText'
import { CippCopyToClipBoard } from '../components/CippComponents/CippCopyToClipboard'
import { getCippLicenseTranslation } from './get-cipp-license-translation'
import { formatBytes } from './instance-diagnostics'
import CippDataTableButton from '../components/CippTable/CippDataTableButton'

/**
 * True only for a string that parses as an absolute http(s) URL. Used before any value
 * from tenant data is handed to an active attribute (href, img src).
 */
export const isHttpUrl = (value) => {
  if (typeof value !== 'string') return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}
import { LinearProgressWithLabel } from '../components/linearProgressWithLabel'
import { CippLocationDialog } from '../components/CippComponents/CippLocationDialog'
import { isoDuration, en } from '@musement/iso-duration'
import { CippTimeAgo } from '../components/CippComponents/CippTimeAgo'
import { getCippRoleTranslation } from './get-cipp-role-translation'
import { getCippTranslation } from './get-cipp-translation'
import DOMPurify from 'dompurify'
import {
  formatCaCoverageReason,
  formatCaCoverageReasons,
} from './format-ca-coverage-reason'
import { getImpactResultColor, getImpactResultLabel } from './ca-policy-impact'
import { getSignInErrorCodeTranslation } from './get-cipp-signin-errorcode-translation'
import { CollapsibleChipList } from '../components/CippComponents/CollapsibleChipList'
import countryList from '../data/countryList.json'
import { getStandards } from './standards-data'
import { parseCippDate } from './parse-cipp-date'
import { archiveStatusLabel } from './sharepoint-archive'

// Helper function to convert country codes to country names
const getCountryNameFromCode = (countryCode) => {
  const country = countryList.find((c) => c.Code === countryCode)
  return country ? country.Name : countryCode
}

// Shared so the card list and the extended-info drawer can label a portal link with the
// same glyph the table cell uses.
export const portalIcons = {
  portal_m365: CippIcons.CogIcon,
  portal_exchange: CippIcons.MailOutlined,
  portal_entra: CippIcons.UserIcon,
  portal_teams: CippIcons.UsersIcon,
  portal_azure: CippIcons.ServerIcon,
  portal_intune: CippIcons.LaptopWindows,
  portal_security: CippIcons.Shield,
  portal_compliance: CippIcons.CompassCalibration,
  portal_sharepoint: CippIcons.Description,
  portal_platform: CippIcons.PrecisionManufacturing,
  portal_bi: CippIcons.BarChart,
}

// Intune policy families the backend has no name for fall back to the raw Graph assignments
// URL — read the @odata type out of it rather than printing the URL in the cell.
const INTUNE_POLICY_TYPE_NAMES = {
  macOSSoftwareUpdateConfiguration: 'macOS Update Configuration',
}
const readablePolicyTypeName = (value) => {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return value
  const type = value.match(/microsoft\.graph\.([A-Za-z0-9]+)/)?.[1]
  if (!type) return value
  return (
    INTUNE_POLICY_TYPE_NAMES[type] ??
    type
      .replace(/([a-z\d])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([A-Za-z])(\d)/g, '$1 $2')
      .replace(/^./, (c) => c.toUpperCase())
  )
}

const absoluteDateArray = [
  'uploadedDate',
  'WindowStart',
  'WindowEnd',
  'CreatedUtc',
  'DownloadedUtc',
  'ProcessedUtc',
  'NextAttemptUtc',
  'LastErrorUtc',
  'LastPolledUtc',
  'QueuedUtc', // Worker health job queue
  'StartedUtc', // Worker health job queue
  'CompletedUtc', // Worker health job queue
  'FirstSeen', // Alert lifecycle
  'LastSeen', // Alert lifecycle
  'LastChecked', // Alert lifecycle
  'ResolvedAt', // Alert lifecycle
  'ExtractedAt', // BEC run: when the investigation snapshot was taken
  'RequestedAt', // BEC run: when the run was requested
]

const timeAgoArray = [
  'ExecutedTime',
  'ScheduledTime',
  'Timestamp',
  'timestamp',
  'DateTime',
  'LastRun',
  'lastRun', // Baselines
  'lastRemediated', // Baselines
  'deviationAt', // Baselines
  'deviationExpires', // Baselines
  'overrideAt', // Baselines
  'overrideExpires', // Baselines
  'enteredStageAt', // Baselines
  'LastRefresh',
  'createdDateTime',
  'activatedDateTime',
  'lastModifiedDateTime',
  'endDateTime',
  'ReceivedTime',
  'Expires',
  'updatedAt',
  'createdAt',
  'Received',
  'Date',
  'WhenCreated',
  'WhenChanged',
  'CreationTime',
  'renewalDate',
  'commitmentTerm.renewalConfiguration.renewalDate',
  'purchaseDate',
  'NextOccurrence',
  'LastOccurrence',
  'NotBefore',
  'NotAfter',
  'latestDataCollection',
  'requestDate', // App Consent Requests
  'reviewedDate', // App Consent Requests
  'GeneratedAt', // Report Builder
  'RecordedAt', // Container update history
  'directTenantAuthDate', // Direct tenant service account
  'ServiceAccountLastAuth', // Direct tenant service account
  'firstSync', // Mailbox mobile devices
  'lastSyncAttempt', // Mailbox mobile devices
  'lastSuccessSync', // Mailbox mobile devices
  'accountOnlyWipeRequestTime', // Mailbox mobile devices
  'accountOnlyWipeAckTime', // Mailbox mobile devices
]

const matchDateTime =
  /([dD]ate[tT]ime|[Ee]xpiration|[Tt]imestamp|[sS]tart[Dd]ate|[eE]nd[Dd]ate)/

// Columns rendered as dates. The table sizes these columns from this check too, so a date's
// raw text form never decides the column width.
export const isCippDateColumn = (cellName) =>
  absoluteDateArray.includes(cellName) ||
  timeAgoArray.includes(cellName) ||
  matchDateTime.test(cellName)

export const getCippFormatting = (
  data,
  cellName,
  type,
  canReceive,
  flatten = true
) => {
  const isText = type === 'text'
  const cellNameLower = cellName.toLowerCase()
  // if data is a data object, return a fFormatted date
  if (cellName === 'addrow') {
    return isText ? (
      'No data'
    ) : (
      <Box component="span">
        <Chip variant="outlined" label="No data" size="small" color="info" />
      </Box>
    )
  }

  // Create a helper function to render chips with CollapsibleChipList
  const renderChipList = (items, maxItems = 4) => {
    if (!Array.isArray(items) || items.length === 0) {
      return (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }

    return (
      <CollapsibleChipList maxItems={maxItems}>
        {items.map((item, index) => {
          // Avoid JSON.stringify which can cause circular reference errors
          let key = index
          if (
            typeof item === 'string' ||
            typeof item === 'number' ||
            typeof item === 'boolean'
          ) {
            key = item
          } else if (typeof item === 'object' && item?.label) {
            key = `item-${item.label}-${index}`
          }

          return (
            <CippCopyToClipBoard
              key={key}
              text={typeof item === 'object' && item?.label ? item.label : item}
              type="chip"
              icon={item?.icon ? item.icon : null}
            />
          )
        })}
      </CollapsibleChipList>
    )
  }

  if (cellName === 'baselineOption') {
    return 'Download Baseline'
  }

  // A country-based named location carries every ISO code — chipped with an expander it
  // stays a few lines tall instead of a ~600px wall of text on a card.
  if (
    cellName === 'rangeOrLocation' &&
    typeof data === 'string' &&
    data.includes(',')
  ) {
    const entries = data
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
    return isText ? data : renderChipList(entries, 6)
  }

  if (cellName === 'PolicyTypeName') {
    return formatCellText(readablePolicyTypeName(data), isText)
  }

  if (cellName === 'Severity' || cellName === 'logsToInclude') {
    if (data == null) {
      return isText ? (
        'No data'
      ) : (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }
    if (Array.isArray(data)) {
      return isText ? data.join(', ') : renderChipList(data)
    } else {
      if (isText) return data.label ?? data
      const label = data.label ?? data
      const severityColor = {
        info: 'info',
        informational: 'info',
        warn: 'warning',
        warning: 'warning',
        error: 'error',
        critical: 'error',
        alert: 'warning',
        debug: 'default',
        medium: 'warning',
        high: 'error',
      }
      const color = severityColor[String(label).toLowerCase()] ?? 'info'
      return (
        <Chip variant="outlined" label={label} size="small" color={color} />
      )
    }
  }

  if (cellNameLower === 'compliancestate') {
    const raw = data?.label ?? data
    const complianceStateLabels = {
      compliant: 'Compliant',
      remediated: 'Remediated',
      noncompliant: 'Non-compliant',
      error: 'Error',
      conflict: 'Conflict',
      notapplicable: 'Not applicable',
      unknown: 'Unknown',
      notassigned: 'Not assigned',
      ingraceperiod: 'In grace period',
    }
    const complianceStateColor = {
      compliant: 'success',
      remediated: 'success',
      noncompliant: 'error',
      error: 'error',
      conflict: 'warning',
      ingraceperiod: 'warning',
      notapplicable: 'default',
      unknown: 'default',
      notassigned: 'default',
    }
    const key = String(raw ?? '').toLowerCase()
    const label = complianceStateLabels[key] ?? raw
    if (isText) return label
    const color = complianceStateColor[key] ?? 'default'
    return <Chip variant="outlined" label={label} size="small" color={color} />
  }

  // Microsoft Entra device trust type (Graph device.trustType)
  if (cellName === 'trustType' && typeof data === 'string' && data) {
    const trustTypeMap = {
      workplace: 'Microsoft Entra registered',
      azuread: 'Microsoft Entra joined',
      serverad: 'Microsoft Entra hybrid joined',
    }
    return trustTypeMap[data.toLowerCase()] ?? data
  }

  // Microsoft Entra device join type (Intune managedDevice.joinType)
  if (cellName === 'joinType' && typeof data === 'string' && data) {
    const joinTypeMap = {
      azureadregistered: 'Microsoft Entra registered',
      azureadjoined: 'Microsoft Entra joined',
      hybridazureadjoined: 'Microsoft Entra hybrid joined',
      unknown: 'Unknown',
    }
    return joinTypeMap[data.toLowerCase()] ?? data
  }

  // Hex color values (a sensitivity label's custom color, content-marking font colors, ...) render
  // as a swatch chip. Matches any column named Color or *Color, guarded on the value shape so
  // non-hex data in a matching column falls through untouched.
  if (
    cellNameLower.endsWith('color') &&
    typeof data === 'string' &&
    /^#[0-9A-Fa-f]{6}$/.test(data)
  ) {
    return isText ? (
      data
    ) : (
      <Chip
        variant="outlined"
        size="small"
        label={data.toUpperCase()}
        icon={
          <Box
            component="span"
            sx={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              backgroundColor: data,
              border: '1px solid rgba(0, 0, 0, 0.2)',
            }}
          />
        }
      />
    )
  }

  //if the cellName starts with portal_, return text, or a link with an icon
  if (cellName.startsWith('portal_')) {
    const IconComponent = portalIcons[cellName]
    return isText ? (
      data
    ) : (
      <Link href={data} target="_blank" rel="noreferrer">
        <SvgIcon color="action" fontSize="small">
          <IconComponent />
        </SvgIcon>
      </Link>
    )
  }

  if (
    cellName === 'prohibitSendReceiveQuotaInBytes' ||
    cellName === 'storageUsedInBytes' ||
    cellName === 'fileStreamSizeInBytes' ||
    cellName === 'cleanupReclaimBytes' ||
    cellName === 'versionEstimateBytes' ||
    cellName === 'packageSizeInBytes' ||
    cellName === 'ArchiveSize'
  ) {
    //convert bytes to GB
    const bytes = data
    if (bytes === null || bytes === undefined) {
      if (
        cellName === 'cleanupReclaimBytes' ||
        cellName === 'packageSizeInBytes' ||
        cellName === 'versionEstimateBytes'
      ) {
        return isText ? '—' : formatCellText('—', isText)
      }
      return isText ? (
        'No data'
      ) : (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }
    if (
      (cellName === 'cleanupReclaimBytes' ||
        cellName === 'versionEstimateBytes') &&
      Number(bytes) === 0
    ) {
      return isText ? '—' : formatCellText('—', isText)
    }
    if (cellName === 'packageSizeInBytes') {
      return formatCellText(formatBytes(bytes), isText)
    }
    const gb = bytes / 1024 / 1024 / 1024
    return formatCellText(`${gb.toFixed(2)} GB`, isText)
  }

  if (cellName === 'archiveStatus' && archiveStatusLabel(data) !== data) {
    return formatCellText(archiveStatusLabel(data), isText)
  }

  if (cellName === 'cleanupSignals') {
    const labels = Array.isArray(data)
      ? data.filter(Boolean)
      : data
        ? [String(data)]
        : []
    if (labels.length === 0) {
      return isText ? '—' : formatCellText('—', isText)
    }
    return isText ? labels.join(', ') : renderChipList(labels)
  }

  if (cellName === 'info.logoUrl') {
    if (isText) return data
    if (!data) return ''
    // Only render an <img> for an http(s) URL; anything else (javascript:, data:, garbage)
    // falls back to plain text so tenant-supplied data can never become an active source.
    if (!isHttpUrl(data)) return formatCellText(data, isText)
    return (
      <img src={data} alt="logo" style={{ width: '16px', height: '16px' }} />
    )
  }

  // Audit-log coverage timestamps: render as an ABSOLUTE date in the browser's local timezone
  // (long format) rather than relative "x ago". The UTC ISO values carry a Z so they're
  // unambiguous; parseCippDate also handles epoch. Checked before the relative timeAgoArray below.
  if (absoluteDateArray.includes(cellName)) {
    if (data === null || data === undefined || data === '') {
      return isText ? '' : ''
    }
    const dt = parseCippDate(data)
    if (isNaN(dt.getTime())) return isText ? '' : ''
    if (dt.getTime() === 0) return isText ? '' : 'Never'
    // text mode: Date object so MRT sorts chronologically — except when the caller can
    // receive a rendered node ('both': off-canvas, card views) or explicitly wants a
    // string (false: CSV export); a raw Date is not a valid React child.
    // cell mode: long absolute string in the browser's locale + timezone.
    if (isText)
      return canReceive === 'both' || canReceive === false
        ? dt.toLocaleString()
        : dt
    return dt.toLocaleString()
  }

  if (timeAgoArray.includes(cellName) || matchDateTime.test(cellName)) {
    return isText && canReceive === false ? (
      parseCippDate(data).toLocaleString() // This runs if canReceive is false and isText is true
    ) : isText && canReceive !== 'both' ? (
      parseCippDate(data) // This runs if isText is true and canReceive is not "both" or false
    ) : (
      <CippTimeAgo data={data} type={type} />
    )
  }
  const passwordItems = ['breachPass', 'applicationsecret', 'refreshtoken']

  if (passwordItems.includes(cellNameLower)) {
    //return a button that shows/hides the password if it has a password. In text mode, return "Password hidden"
    return isText ? (
      'Password hidden'
    ) : (
      <CippCopyToClipBoard text={data} type="password" />
    )
  }

  if (
    cellName === 'alignmentScore' ||
    cellName === 'combinedAlignmentScore' ||
    cellName === 'compliancePercentage' ||
    cellName === 'alignedPercentage' ||
    cellName === 'verifiedPercentage'
  ) {
    // Handle alignment score, return a percentage with a label
    return isText ? (
      `${data}%`
    ) : (
      <LinearProgressWithLabel
        colourLevels={true}
        variant="determinate"
        value={data}
      />
    )
  }

  if (cellName === 'currentDeviationsCount') {
    if (data === undefined || data === null)
      return isText ? (
        'N/A'
      ) : (
        <Chip variant="outlined" label="N/A" size="small" color="default" />
      )
    const count = Number(data)
    const color = count > 0 ? 'warning' : 'success'
    const label =
      count > 0 ? `${count} Deviation${count !== 1 ? 's' : ''}` : 'None'
    return isText ? (
      label
    ) : (
      <Chip variant="outlined" label={label} size="small" color={color} />
    )
  }

  if (cellName === 'LicenseMissingPercentage') {
    return isText ? (
      `${data}%`
    ) : (
      <LinearProgressWithLabel
        colourLevels={'flipped'}
        variant="determinate"
        value={data}
      />
    )
  }

  // Storage composition / capacity percentages (site of tenant, library of site, site of quota).
  if (
    cellName === 'percentOfTenant' ||
    cellName === 'percentOfSite' ||
    cellName === 'versionPercent' ||
    cellName === 'percentUsed'
  ) {
    if (data === undefined || data === null || data === '') {
      return isText ? '' : ''
    }
    const numeric = Number(data)
    if (!Number.isFinite(numeric)) {
      return isText ? String(data) : formatCellText(data, isText)
    }
    return isText ? (
      `${numeric}%`
    ) : (
      <LinearProgressWithLabel
        colourLevels={cellName === 'percentUsed' ? 'flipped' : false}
        variant="determinate"
        value={Math.max(0, Math.min(100, numeric))}
      />
    )
  }
  if (cellName === 'RepeatsEvery') {
    //convert 1d to "Every 1 day", 1w to "Every 1 week" etc.
    const match = data.match(/(\d+)([a-zA-Z]+)/)
    if (match) {
      const value = match[1]
      const unit = match[2]
      const unitText =
        unit === 'd'
          ? 'day'
          : unit === 'h'
            ? 'hour'
            : unit === 'w'
              ? 'week'
              : unit === 'm'
                ? 'minutes'
                : unit === 'y'
                  ? 'year'
                  : unit
      return isText
        ? `Every ${value} ${unitText}`
        : `Every ${value} ${unitText}`
    }
  }
  if (cellName === 'ReportInterval') {
    //domainAnalyser layouts
    //device by 86400 to get days, then return "days"
    const days = data / 86400
    return formatCellText(`${days} days`, isText)
  }
  if (cellName === 'DMARCPolicy') {
    if (data === 's') {
      data = 'Strict'
    }
    if (data === 'r') {
      data = 'Relaxed'
    }
    if (data === 'afrf') {
      data = 'Authentication Failure'
    }
    return isText ? (
      data
    ) : (
      <Chip variant="outlined" label={data} size="small" color="info" />
    )
  }

  if (cellName === 'ScorePercentage') {
    return isText ? (
      `${data}%`
    ) : (
      <LinearProgressWithLabel variant="determinate" value={data} />
    )
  }

  // Findings are {Check, Finding} objects and fall through to the table button; older results are one string.
  if (cellName === 'ScoreExplanation' && (typeof data === 'string' || (Array.isArray(data) && !data.length))) {
    const label = typeof data === 'string' ? data : 'No issues'
    return isText ? (
      label
    ) : (
      <Chip variant="outlined" label={label} size="small" color="info" />
    )
  }

  if (cellName === 'DMARCActionPolicy' || cellName === 'DMARCSubdomainPolicy') {
    if (data === '') {
      data = 'No DMARC Action'
    }
    return isText ? (
      data
    ) : (
      <Chip variant="outlined" label={data} size="small" color="info" />
    )
  }

  if (cellName === 'MailProvider') {
    if (data === 'Null') {
      data = 'Unknown'
    }
    return isText ? (
      data
    ) : (
      <Chip variant="outlined" label={data} size="small" color="info" />
    )
  }

  if (cellName === 'delegatedPrivilegeStatus') {
    return data === 'directTenant' ? 'Direct Tenant' : 'GDAP Tenant'
  }

  //if the cellName is tenantFilter, return a chip with the tenant name. This can sometimes be an array, sometimes be a single item.
  if (
    cellName === 'tenantFilter' ||
    cellName === 'Tenant' ||
    cellName === 'Tenants' ||
    cellName === 'AllowedTenants' ||
    cellName === 'BlockedTenants'
  ) {
    //check if data is an array.
    if (Array.isArray(data)) {
      // Filter out null/undefined values and map the valid items
      const validItems = data.filter(
        (item) => item !== null && item !== undefined
      )

      if (validItems.length === 0) {
        return isText ? (
          'No data'
        ) : (
          <Chip variant="outlined" label="No data" size="small" color="info" />
        )
      }

      return isText
        ? validItems
            .map((item) => (item?.label !== undefined ? item.label : item))
            .join(', ')
        : renderChipList(
            validItems.map((item, key) => {
              const itemText = item?.label !== undefined ? item.label : item
              let icon = null

              if (item?.type === 'Group') {
                icon = (
                  <SvgIcon sx={{ ml: 0.25 }}>
                    <CippIcons.GroupOutlined />
                  </SvgIcon>
                )
              } else {
                icon = (
                  <SvgIcon sx={{ ml: 0.25 }}>
                    <CippIcons.BuildingOfficeIcon />
                  </SvgIcon>
                )
              }

              return {
                label: itemText,
                icon: icon,
                key: key,
              }
            })
          )
    } else {
      // Handle null/undefined single element
      if (data === null || data === undefined) {
        return isText ? (
          'No data'
        ) : (
          <Chip variant="outlined" label="No data" size="small" color="info" />
        )
      }

      const itemText = data?.label !== undefined ? data.label : data
      let icon = null

      if (data?.type === 'Group') {
        icon = (
          <SvgIcon sx={{ ml: 0.25 }}>
            <CippIcons.GroupOutlined />
          </SvgIcon>
        )
      } else {
        icon = (
          <SvgIcon sx={{ ml: 0.25 }}>
            <CippIcons.BuildingOfficeIcon />
          </SvgIcon>
        )
      }
      return isText ? (
        itemText
      ) : (
        <CippCopyToClipBoard text={itemText} type="chip" icon={icon} />
      )
    }
  }

  if (cellName === 'PostExecution') {
    const values = data ? data?.split(',').map((item) => item.trim()) : []
    if (values.length > 0) {
      return isText
        ? data
        : values.map((value, index) => (
            <Chip
              key={index}
              size="small"
              variant="outlined"
              label={value}
              color="info"
              sx={{ mr: 0.5 }}
            />
          ))
    }
  }
  if (cellName === 'status') {
    // Baseline statuses chip-render; any other page's 'status' values fall through to the
    // generic rendering below so this stays scoped to the baseline vocabulary.
    const baselineStatusColors = {
      compliant: 'success',
      drift: 'error',
      conflict: 'error',
      error: 'error',
      accepted: 'info',
      'partially accepted': 'warning',
      'denied - remediate pending': 'warning',
      'denied - delete pending': 'warning',
      'skipped - no license': 'default',
      'no data': 'default',
      covered: 'success',
      excluded: 'warning',
    }
    const baselineColor = baselineStatusColors[String(data).toLowerCase()]
    if (baselineColor) {
      const displayLabel =
        String(data).toLowerCase() === 'covered'
          ? 'Covered'
          : String(data).toLowerCase() === 'excluded'
            ? 'Excluded'
            : data
      if (isText) return displayLabel
      // Pending states answer the "when does something happen?" question inline.
      const baselineStatusTooltips = {
        'no data': 'Not collected yet - happens automatically on the next run.',
        conflict:
          'Two baselines configure this at the same level with different settings. Nothing runs until you edit one of them - see the standard details for both sources.',
        'denied - remediate pending':
          'Fixed automatically on the next run (within 12 hours), or use Remediate Now.',
        'denied - delete pending':
          'Removed automatically on the next run (within 12 hours).',
        error:
          'The last remediation failed. Open the standard and use View Logs on the run for the error.',
      }
      const statusTooltip = baselineStatusTooltips[String(data).toLowerCase()]
      const chip = (
        <Chip
          variant="outlined"
          label={displayLabel}
          size="small"
          color={baselineColor}
        />
      )
      return statusTooltip ? (
        <Tooltip title={statusTooltip}>{chip}</Tooltip>
      ) : (
        chip
      )
    }
  }

  // GDAP role mapping group health, from ListGDAPRoles?validate=true
  if (cellName === 'GroupStatus') {
    if (isText) return data
    const groupStatusColors = {
      valid: 'success',
      stale: 'warning',
      created: 'success',
      missing: 'error',
    }
    const color = groupStatusColors[String(data).toLowerCase()] ?? 'default'
    return <Chip variant="outlined" label={data} size="small" color={color} />
  }

  if (cellName === 'outcome') {
    // Baseline run outcomes in the historic view
    if (isText) return data
    const outcomeColors = {
      compliant: 'success',
      remediated: 'info',
      drift: 'error',
      error: 'error',
      'skipped-nocache': 'default',
      'skipped-license': 'default',
    }
    const color = outcomeColors[String(data).toLowerCase()] ?? 'default'
    // Humanize the engine's internal outcome codes.
    const outcomeLabels = {
      'skipped-nocache': 'Skipped - No Data',
      'skipped-license': 'Skipped - No License',
    }
    const label = outcomeLabels[String(data).toLowerCase()] ?? data
    return <Chip variant="outlined" label={label} size="small" color={color} />
  }

  if (cellName === 'feedEvent') {
    // Baseline deviation feed events
    if (isText) return data
    const eventColors = {
      detected: 'error',
      accepted: 'info',
      suppressed: 'warning',
      'property accepted': 'info',
      remediated: 'success',
    }
    const color = eventColors[String(data).toLowerCase()] ?? 'default'
    return <Chip variant="outlined" label={data} size="small" color={color} />
  }

  if (cellName === 'sourceTemplate') {
    // Baselines: which template's configuration is effective for this row
    if (isText) return data
    const color = data === 'Tenant Override' ? 'warning' : 'info'
    return <Chip variant="outlined" label={data} size="small" color={color} />
  }

  if (cellName === 'remediationPosture') {
    // Baseline template posture
    if (isText) return data
    const postureColors = {
      remediate: 'success',
      staged: 'info',
      report: 'default',
    }
    const color = postureColors[String(data).toLowerCase()] ?? 'default'
    return <Chip variant="outlined" label={data} size="small" color={color} />
  }

  if (cellName === 'complianceStatus') {
    if (isText) return data
    const complianceColors = {
      compliant: 'success',
      'non-compliant': 'error',
      'license missing': 'warning',
      'reporting disabled': 'default',
    }
    const color = complianceColors[String(data).toLowerCase()] ?? 'default'
    return <Chip variant="outlined" label={data} size="small" color={color} />
  }

  if (cellName === 'standardName') {
    // Already resolved for templates; do a standards.json lookup for classic standards
    if (!data?.startsWith('standards.')) return formatCellText(data, isText)
    const baseName = data.split('.').slice(0, -1).join('.')
    const label =
      getStandards().find((s) => s.name === data)?.label ??
      getStandards().find((s) => s.name === baseName)?.label ??
      data
    return label
  }

  if (cellName === 'standardType') {
    return isText ? (
      data
    ) : (
      <Chip
        variant="outlined"
        label={data === 'drift' ? 'Drift Standard' : 'Classic Standard'}
        size="small"
        color="info"
      />
    )
  }

  if (cellName === 'type' && data === 'drift') {
    return isText ? (
      'Drift Standard'
    ) : (
      <Chip
        variant="outlined"
        label="Drift Standard"
        size="small"
        color="info"
      />
    )
  }

  if (
    cellName === 'ClientId' ||
    cellName === 'role' ||
    cellName === 'appId' ||
    cellName === 'SID'
  ) {
    return isText ? data : <CippCopyToClipBoard text={data} type="chip" />
  }

  if (cellName === 'countriesAndRegions') {
    if (Array.isArray(data)) {
      const countryNames = data
        .filter((item) => item !== null && item !== undefined)
        .map((countryCode) => getCountryNameFromCode(countryCode))

      return isText ? countryNames.join(', ') : renderChipList(countryNames)
    } else {
      const countryName = getCountryNameFromCode(data)
      return isText ? (
        countryName
      ) : (
        <CippCopyToClipBoard text={countryName} type="chip" />
      )
    }
  }

  if (cellName === 'excludedTenants') {
    // Handle null or undefined data
    if (data === null || data === undefined) {
      return isText ? (
        'No data'
      ) : (
        <Box component="span">
          <Chip variant="outlined" label="No data" size="small" color="info" />
        </Box>
      )
    }
    //check if data is an array.
    if (Array.isArray(data)) {
      return isText
        ? data
            .map((item) =>
              typeof item === 'object' && item?.label ? item.label : item
            )
            .join(', ')
        : renderChipList(
            data
              .filter((item) => item)
              .map((item) =>
                typeof item === 'object' && item?.label ? item.label : item
              )
          )
    }
  }
  if (cellName === 'bulkUser') {
    return isText
      ? `${data.length} new users to create`
      : `${data.length} new users to create`
  }

  if (data?.enabled === true && data?.date) {
    return isText ? (
      `Yes, Scheduled for ${new Date(data.date).toLocaleString()}`
    ) : (
      <>
        Yes, Scheduled for <CippTimeAgo data={data.date} />
      </>
    )
  }
  if (data?.enabled === true || data?.enabled === false) {
    return isText ? (
      data.enabled ? (
        'Yes'
      ) : (
        'No'
      )
    ) : data.enabled ? (
      <CippIcons.Check fontSize="10" titleAccess="Yes" />
    ) : (
      <CippIcons.Close fontSize="10" titleAccess="No" />
    )
  }

  if (cellName === 'state') {
    if (typeof data !== 'string') {
      return isText ? (
        data
      ) : (
        <Chip variant="filled" label={data} size="small" color="info" />
      )
    }

    const normalized = data.trim().toLowerCase()
    const label =
      normalized === 'enabled'
        ? 'Enabled'
        : normalized === 'disabled'
          ? 'Disabled'
          : normalized === 'enabledforreportingbutnotenforced' ||
              normalized === 'report-only' ||
              normalized === 'reportonly'
            ? 'Report Only'
            : data.charAt(0).toUpperCase() + data.slice(1)

    if (isText) {
      return label
    }

    const chipProps = {
      size: 'small',
      label,
      variant: 'filled',
      color: 'info',
    }

    if (normalized === 'enabled') {
      chipProps.color = 'info'
    } else if (normalized === 'disabled') {
      chipProps.color = 'default'
      chipProps.sx = (theme) => ({
        bgcolor:
          theme.palette.mode === 'dark'
            ? alpha(theme.palette.common.white, 0.12)
            : alpha(theme.palette.text.primary, 0.08),
        color: theme.palette.text.primary,
        borderColor: 'transparent',
      })
    } else if (
      normalized === 'enabledforreportingbutnotenforced' ||
      normalized === 'report-only' ||
      normalized === 'reportonly'
    ) {
      chipProps.color = 'warning'
    } else {
      chipProps.variant = 'outlined'
    }

    return <Chip {...chipProps} />
  }

  if (cellName === 'Parameters.ScheduledBackupValues') {
    if (!data || typeof data !== 'object') {
      return isText ? (
        'No data'
      ) : (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }
    return isText ? (
      JSON.stringify(data)
    ) : (
      <CippDataTableButton
        data={Object.keys(data).map((key) => {
          return { key, value: data[key] }
        })}
        tableTitle={getCippTranslation(cellName)}
      />
    )
  }

  if (cellName === 'AccessRights') {
    // Handle data as an array or string
    const accessRights = Array.isArray(data)
      ? data.flatMap((item) =>
          typeof item === 'string' ? item.split(', ') : []
        )
      : typeof data === 'string'
        ? data.split(', ')
        : []
    return isText ? accessRights.join(', ') : renderChipList(accessRights)
  }

  // Handle null or undefined data
  if (data === null || data === undefined) {
    return isText ? (
      'No data'
    ) : (
      <Box component="span">
        <Chip variant="outlined" label="No data" size="small" color="info" />
      </Box>
    )
  }

  if (cellName.includes('@odata.type')) {
    if (data.startsWith('#microsoft.graph')) {
      data = data.replace('#microsoft.graph.', '')
      return getCippTranslation(data, '@odata.type')
    }
    return data
  }

  // Handle From address
  if (cellName === 'From') {
    // if data is array
    if (Array.isArray(data)) {
      return isText ? data.join(', ') : renderChipList(data)
    } else {
      // split on ; , and create chips per email
      const emails = data.split(/;|,/)
      return isText ? emails.join(', ') : renderChipList(emails)
    }
  }

  // Handle proxyAddresses
  if (cellName === 'proxyAddresses') {
    if (!Array.isArray(data)) {
      data = [data]
    }

    if (data.length === 0) {
      return isText ? (
        'No data'
      ) : (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }

    const primaryEmail = data.find((email) => email.startsWith('SMTP:'))
    const emails = data.map((email) => email.replace(/smtp:/i, ''))
    return isText ? (
      emails.join(', ')
    ) : (
      <CippDataTableButton
        tableTitle={getCippTranslation(cellName)}
        data={emails.map((email) => {
          if (primaryEmail && primaryEmail.includes(email)) {
            return {
              email: email,
              primary: true,
            }
          } else {
            return {
              email: email,
              primary: false,
            }
          }
        })}
      />
    )
  }

  // Handle businessPhones
  if (cellName === 'businessPhones') {
    if (!Array.isArray(data)) {
      data = [data]
    }

    if (data.length === 0) {
      return isText ? (
        'No data'
      ) : (
        <Chip variant="outlined" label="No data" size="small" color="info" />
      )
    }

    return isText ? data.join(', ') : renderChipList(data)
  }

  //handle assignedUsers
  if (cellName === 'AssignedUsers' || cellName === 'assignedUsers') {
    //show the display name in text. otherwise, just return the obj.
    return isText ? (
      Array.isArray(data) ? (
        data.map((user) => user.displayName).join(',')
      ) : (
        data.displayName
      )
    ) : (
      <CippDataTableButton data={data} tableTitle="Assigned Users" />
    )
  }

  // handle assignedGroups
  if (cellName === 'AssignedGroups' || cellName === 'assignedGroups') {
    //show the display name in text. otherwise, just return the obj.
    return isText ? (
      Array.isArray(data) ? (
        data.map((group) => group.displayName).join(',')
      ) : (
        data.displayName
      )
    ) : (
      <CippDataTableButton data={data} tableTitle="Assigned Groups" />
    )
  }

  // Template usage (Intune templates): one chip per baseline / standards template that
  // references the template, instead of an opaque "N items" button (#1220).
  if (
    cellName === 'usage' &&
    Array.isArray(data) &&
    data.length > 0 &&
    data.every((entry) => typeof entry?.label === 'string')
  ) {
    const labels = data.map((entry) => entry.label)
    return isText ? labels.join(', ') : renderChipList(labels, 3)
  }

  // handle role members
  // Without this the CSV/PDF exports fall through to the generic object branch and emit raw
  // JSON per member. The on-screen cell keeps rendering as the items button.
  if (cellName === 'Members' && Array.isArray(data)) {
    return isText ? (
      data
        .map(
          (member) =>
            member?.displayName || member?.userPrincipalName || member?.id
        )
        .filter(Boolean)
        .join(', ')
    ) : (
      <CippDataTableButton data={data} tableTitle="Members" />
    )
  }

  // Handle assigned licenses
  if (cellName === 'assignedLicenses') {
    var translatedLicenses = getCippLicenseTranslation(data)
    return isText
      ? Array.isArray(translatedLicenses)
        ? translatedLicenses.join(', ')
        : translatedLicenses
      : Array.isArray(translatedLicenses)
        ? renderChipList(translatedLicenses)
        : translatedLicenses
  }

  // Handle license assignment states
  if (cellName === 'licenseAssignmentStates') {
    if (!Array.isArray(data) || data.length === 0) {
      return []
    }

    // Transform the array to replace skuId with translated name and remove disabledPlans
    const transformedData = data.map((license) => {
      const translatedLicense = getCippLicenseTranslation([license])
      const licenseName = Array.isArray(translatedLicense)
        ? translatedLicense[0]
        : translatedLicense

      // Return new object with skuId replaced by License and without disabledPlans
      const { skuId, disabledPlans, ...rest } = license
      return {
        License: licenseName,
        ...rest,
      }
    })

    // Render as a table
    return isText ? (
      JSON.stringify(transformedData)
    ) : (
      <CippDataTableButton
        data={transformedData}
        tableTitle="License Assignment States"
      />
    )
  }

  if (cellName === 'unifiedRoles') {
    if (Array.isArray(data)) {
      const roles = data.map((role) =>
        getCippRoleTranslation(role.roleDefinitionId)
      )
      return isText ? roles.join(', ') : renderChipList(roles, 12)
    }
    return isText ? (
      'No roles'
    ) : (
      <Chip variant="outlined" label="No roles" size="small" color="info" />
    )
  }

  // Handle roleDefinitionId
  if (cellName === 'roleDefinitionId') {
    return getCippRoleTranslation(data)
  }

  // Handle CIPPAction property
  if (cellName === 'CIPPAction') {
    try {
      var actions = JSON.parse(data)
    } catch (e) {
      actions = data
    }
    if (!Array.isArray(actions)) {
      actions = [actions]
    }
    return isText
      ? actions.map((action) => action.label).join(', ')
      : actions.map((action) => (
          <CippCopyToClipBoard
            key={action.label}
            text={action.label}
            type="chip"
          />
        ))
  }

  // if data is a json string, parse it and return a table
  if (
    typeof data === 'string' &&
    (data.startsWith('{') || data.startsWith('['))
  ) {
    try {
      const parsedData = JSON.parse(data)

      // parsedData is an array and only contains one element
      if (
        Array.isArray(parsedData) &&
        parsedData.length === 1 &&
        typeof parsedData[0] !== 'object'
      ) {
        // Handle boolean values
        if (typeof parsedData[0] === 'boolean') {
          return isText ? (
            parsedData[0] ? (
              'Yes'
            ) : (
              'No'
            )
          ) : parsedData[0] ? (
            <CippIcons.Check fontSize="10" titleAccess="Yes" />
          ) : (
            <CippIcons.Close fontSize="10" titleAccess="No" />
          )
        }

        return isText ? (
          JSON.stringify(parsedData[0])
        ) : (
          <CippCopyToClipBoard text={parsedData[0]} type="chip" />
        )
      }

      // Check if parsed data is a simple array of strings
      if (
        Array.isArray(parsedData) &&
        parsedData.every(
          (item) => typeof item === 'string' || typeof item === 'number'
        ) &&
        flatten
      ) {
        return isText ? parsedData.join(', ') : renderChipList(parsedData)
      }
      return isText ? (
        data
      ) : (
        <CippDataTableButton
          data={parsedData}
          tableTitle={getCippTranslation(cellName)}
        />
      )
    } catch (e) {
      // If parsing fails, return the original string
      return formatCellText(data, isText)
    }
  }

  if (cellName === 'key') {
    return formatCellText(getCippTranslation(data), isText)
  }

  // Handle CIPPExtendedProperties, parse JSON and display table of Name, Value
  if (cellName === 'CIPPExtendedProperties') {
    const properties = JSON.parse(data)
    return isText ? (
      JSON.stringify(properties)
    ) : (
      <CippDataTableButton
        data={properties}
        tableTitle={getCippTranslation(cellName)}
      />
    )
  }

  if (cellName === 'status.errorCode') {
    return getSignInErrorCodeTranslation(data)
  }

  if (cellName === 'location' && data?.geoCoordinates) {
    return isText ? (
      JSON.stringify(data)
    ) : (
      <CippLocationDialog location={data} />
    )
  }

  const translateProps = [
    'riskLevel',
    'riskState',
    'riskDetail',
    'enrollmentType',
    'profileType',
  ]

  if (translateProps.includes(cellName)) {
    return getCippTranslation(data)
  }

  // Handle boolean data
  if (typeof data === 'boolean' || cellNameLower === 'bool') {
    return isText ? (
      data ? (
        'Yes'
      ) : (
        'No'
      )
    ) : (
      <Box component="span">
        {data ? (
          <CippIcons.Check fontSize="10" titleAccess="Yes" />
        ) : (
          <CippIcons.Close fontSize="10" titleAccess="No" />
        )}
      </Box>
    )
  }

  // Handle null or undefined data
  if (data === null || data === undefined) {
    return isText ? (
      'No data'
    ) : (
      <Box component="span">
        <Chip variant="outlined" label="No data" size="small" color="info" />
      </Box>
    )
  }

  // handle htmlDescription
  if (cellName === 'htmlDescription') {
    return isText ? (
      data
    ) : (
      <Box
        component="span"
        dangerouslySetInnerHTML={{
          __html: DOMPurify.sanitize(data),
        }}
      />
    )
  }
  if (
    cellName === 'Status' ||
    cellName === 'Risk' ||
    cellName === 'UserImpact'
  ) {
    let color = 'default'
    let label = data

    switch (data.toLowerCase()) {
      case 'success':
        color = 'success'
        break
      case 'passed':
        color = 'success'
        break
      case 'failed':
      case 'high':
        color = 'error'
        break
      case 'in progress':
        color = 'info'
        break
      case 'not started':
        color = 'default'
        break
      case 'investigate':
      case 'medium':
      case 'warning':
      case 'skipped':
        color = 'warning'
        break
      case 'active':
        color = 'warning'
        break
      case 'inprogress':
        color = 'warning'
        break
      case 'resolved':
        color = 'success'
        break
      case 'redirected':
        color = 'success'
        break
      default:
        color = 'default'
    }
    return isText ? label : <Chip label={label} size="small" color={color} />
  }

  // ISO 8601 Duration Formatting
  // Any property whose name ends in "Duration" is auto-formatted from ISO 8601 (e.g. "PT1H23M30S")
  // into human-readable form (e.g. "1 hour 23 minutes 30 seconds") across all CIPP tables.
  // The try/catch below handles same-suffixed fields that are not actually ISO 8601.
  // Add explicit entries below for fields that don't follow the *Duration naming convention.
  const durationArray = []
  if (durationArray.includes(cellName) || cellName.endsWith('Duration')) {
    isoDuration.setLocales(
      {
        en,
      },
      {
        fallbackLocale: 'en',
      }
    )
    try {
      const duration = isoDuration(data)
      const formattedDuration = duration.humanize('en')
      if (formattedDuration) {
        return formattedDuration
      }
    } catch {
      // Fall through to the default formatter when a Duration-suffixed field is not ISO 8601.
    }
  }

  // Internal CIPP navigation links
  if (cellName === 'cippLink' && typeof data === 'string') {
    return isText ? (
      data
    ) : (
      <Link component={NextLink} href={data} underline="hover">
        View
      </Link>
    )
  }

  //if string starts with http, return a link - but only when it parses as a real
  //absolute http(s) URL. Defanged URLs (e.g. https[:]//bad.com from Check) fail to
  //parse and would otherwise render as a link relative to the CIPP instance, so
  //those are shown as plain text with only the copy button.
  if (typeof data === 'string' && data.toLowerCase().startsWith('http')) {
    const isValidUrl = isHttpUrl(data)
    if (isText) {
      return data
    }
    return isValidUrl ? (
      <>
        <Link href={data} target="_blank" rel="noreferrer">
          URL
        </Link>
        <CippCopyToClipBoard text={data} />
      </>
    ) : (
      <>
        {data}
        <CippCopyToClipBoard text={data} />
      </>
    )
  }

  if (cellName === 'Visibility') {
    const gitHubVisibility = ['public', 'private', 'internal']
    if (gitHubVisibility.includes(data)) {
      return isText ? (
        data
      ) : (
        <Chip
          variant="outlined"
          label={data}
          size="small"
          color={
            data === 'private'
              ? 'error'
              : data === 'public'
                ? 'success'
                : 'primary'
          }
          sx={{ textTransform: 'capitalize' }}
        />
      )
    }
  }

  if (cellName === 'AutoMapUrl') {
    return isText ? data : <CippCopyToClipBoard text={data} />
  }

  // CA policy usage report: how the policy itself evaluated for a sampled sign-in.
  if (cellName === 'policyResult') {
    const label = getImpactResultLabel(data)
    if (isText) {
      return label
    }
    const tone = getImpactResultColor(data)
    return (
      <Chip
        variant="outlined"
        label={label}
        size="small"
        color={tone === 'neutral' ? 'default' : tone}
      />
    )
  }

  // CA policy identity coverage: grid shows a count/top-reason summary; full lists belong in off-canvas.
  if (cellName === 'includeReasons' || cellName === 'excludeReasons') {
    const reasons = Array.isArray(data) ? data : []
    const noun = cellName === 'includeReasons' ? 'include' : 'exclude'
    const labels = formatCaCoverageReasons(reasons)
    if (isText) {
      return labels.length > 0 ? labels.join(' · ') : ''
    }
    if (reasons.length === 0) {
      return (
        <Typography variant="body2" color="text.secondary">
          -
        </Typography>
      )
    }
    if (reasons.length === 1) {
      return (
        <Typography variant="body2" noWrap title={labels[0]}>
          {labels[0]}
        </Typography>
      )
    }
    const summary = `${reasons.length} ${noun}s`
    return (
      <Tooltip title={labels.join(' · ')}>
        <Typography variant="body2" color="text.secondary">
          {summary}
        </Typography>
      </Tooltip>
    )
  }

  // handle autocomplete labels
  if (data?.label && data?.value) {
    return isText ? (
      data.label
    ) : (
      <CippCopyToClipBoard text={data.label} type="chip" />
    )
  }

  // handle array of autocomplete labels
  if (
    Array.isArray(data) &&
    data.length > 0 &&
    data[0]?.label &&
    data[0]?.value
  ) {
    return isText
      ? data.map((item) => item.label).join(', ')
      : renderChipList(
          data.map((item) => {
            return {
              label: item.label,
            }
          })
        )
  }

  // Handle arrays of strings
  if (
    Array.isArray(data) &&
    data.every((item) => typeof item === 'string') &&
    flatten
  ) {
    // if string matches json format, parse it
    if (data.every((item) => item.startsWith('{') || item.startsWith('['))) {
      try {
        const parsedData = data.map((item) => JSON.parse(item))
        // Check if parsedData contains simple strings
        if (parsedData.every((item) => typeof item === 'string')) {
          return isText ? parsedData.join(', ') : renderChipList(parsedData)
        }
        return isText ? (
          JSON.stringify(data)
        ) : (
          <CippDataTableButton
            data={parsedData}
            tableTitle={getCippTranslation(cellName)}
          />
        )
      } catch (e) {
        return isText ? JSON.stringify(data) : data.join(', ')
      }
    }

    //if the array is empty, return "No data"
    return isText ? data.join(', ') : renderChipList(data)
  }

  // Handle objects
  if (typeof data === 'object' && data !== null && flatten) {
    return isText ? (
      JSON.stringify(data)
    ) : (
      <CippDataTableButton
        data={data}
        tableTitle={getCippTranslation(cellName)}
      />
    )
  }

  // Default case: return data as-is
  return formatCellText(data, isText)
}
