import { useEffect, useState } from 'react'
import { Button, Divider, Stack, Typography } from '@mui/material'
import { Grid } from '@mui/system'
import { useForm, useWatch } from 'react-hook-form'
import { CippIcons } from '../../utils/icon-registry'
import { CippOffCanvas } from './CippOffCanvas'
import CippFormComponent from './CippFormComponent'
import { CippFormCondition } from './CippFormCondition'
import { CippApiResults } from './CippApiResults'
import { ApiPostCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { getRowTenant } from '../../utils/resolve-row-templates'

const DIRECTIONS = [
  { value: 'Inbound', label: 'Inbound: mail coming into Microsoft 365' },
  { value: 'Outbound', label: 'Outbound: mail leaving Microsoft 365' },
]
const CONNECTOR_TYPES = [
  { value: 'Partner', label: 'Partner organisation or third-party service' },
  {
    value: 'OnPremises',
    label: "The customer's own (on-premises) mail server",
  },
]
const EF_MODES = [
  { value: 'off', label: 'Off' },
  { value: 'lastIP', label: 'Skip the last sending IP' },
  { value: 'ips', label: 'Skip specific IP addresses' },
]
const TLS_SETTINGS = [
  { value: 'None', label: 'Default (no specific requirement)' },
  { value: 'EncryptionOnly', label: 'Encrypt only' },
  {
    value: 'CertificateValidation',
    label: 'Encrypt and require a trusted certificate',
  },
  {
    value: 'DomainValidation',
    label: 'Encrypt and require a certificate for a specific domain',
  },
]

const VALIDATION_MODES = [
  { value: 'Opportunistic', label: 'Opportunistic (default)' },
  { value: 'Mandatory', label: 'Mandatory' },
  { value: 'None', label: 'Off' },
]

const toList = (value) =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .map((item) => String(item?.value ?? item).trim())
    .filter(Boolean)
const toOptions = (value) =>
  toList(value).map((item) => ({ label: item, value: item }))
// Get-InboundConnector returns domains as address spaces (smtp:contoso.com;1).
const toDomain = (value) => value.replace(/^smtp:/i, '').replace(/;\d+$/, '')
const isEmpty = (value) =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && !value.length)

export const directionOf = (row) =>
  String(row?.cippconnectortype ?? '').toLowerCase() === 'outbound'
    ? 'Outbound'
    : 'Inbound'

// Turns a connector or template row into form values.
export const toFormValues = (row) => ({
  Direction: directionOf(row),
  Name: row?.Name ?? row?.name ?? '',
  Comment: row?.Comment ?? '',
  Enabled: row?.Enabled ?? true,
  ConnectorType: row?.ConnectorType ?? 'Partner',
  SenderDomains: toOptions(toList(row?.SenderDomains).map(toDomain)),
  SenderIPAddresses: toOptions(row?.SenderIPAddresses),
  RequireTls: row?.RequireTls ?? false,
  TlsSenderCertificateName: row?.TlsSenderCertificateName ?? '',
  RestrictDomainsToIPAddresses: row?.RestrictDomainsToIPAddresses ?? false,
  RestrictDomainsToCertificate: row?.RestrictDomainsToCertificate ?? false,
  TreatMessagesAsInternal: row?.TreatMessagesAsInternal ?? false,
  EFMode: row?.EFSkipLastIP
    ? 'lastIP'
    : toList(row?.EFSkipIPs).length
      ? 'ips'
      : 'off',
  EFSkipIPs: toOptions(row?.EFSkipIPs),
  EFUsers: toOptions(row?.EFUsers),
  AssociatedAcceptedDomains: toOptions(row?.AssociatedAcceptedDomains),
  TrustedOrganizations: toOptions(
    toList(row?.TrustedOrganizations).map(toDomain)
  ),
  RecipientDomains: toOptions(row?.RecipientDomains),
  UseMXRecord: row?.UseMXRecord ?? true,
  SmartHosts: toOptions(row?.SmartHosts),
  TlsSettings: row?.TlsSettings || 'None',
  TlsDomain: row?.TlsDomain ?? '',
  RouteAllMessagesViaOnPremises: row?.RouteAllMessagesViaOnPremises ?? false,
  IsTransportRuleScoped: row?.IsTransportRuleScoped ?? false,
  CloudServicesMailEnabled: row?.CloudServicesMailEnabled ?? false,
  TestMode: row?.TestMode ?? false,
  AllAcceptedDomains: row?.AllAcceptedDomains ?? false,
  SenderRewritingEnabled: row?.SenderRewritingEnabled ?? false,
  MtaStsMode: row?.MtaStsMode || 'Opportunistic',
  SmtpDaneMode: row?.SmtpDaneMode || 'Opportunistic',
})

// Turns form values into New-/Set-<Direction>Connector parameters. keepEmpty sends cleared
// fields as empty values so an edit removes them; a new connector or template leaves them out.
export const toConnectorParams = (values, keepEmpty = false) => {
  const partner = values.ConnectorType !== 'OnPremises'
  const params = {
    Name: values.Name?.trim(),
    Comment: values.Comment ?? '',
    Enabled: Boolean(values.Enabled),
    ConnectorType: values.ConnectorType,
  }
  if (values.Direction === 'Outbound') {
    Object.assign(params, {
      RecipientDomains: toList(values.RecipientDomains),
      UseMXRecord: Boolean(values.UseMXRecord),
      SmartHosts: values.UseMXRecord ? [] : toList(values.SmartHosts),
      TlsSettings: values.TlsSettings === 'None' ? null : values.TlsSettings,
      TlsDomain:
        values.TlsSettings === 'DomainValidation'
          ? (values.TlsDomain ?? '')
          : '',
      IsTransportRuleScoped: Boolean(values.IsTransportRuleScoped),
      TestMode: Boolean(values.TestMode),
      CloudServicesMailEnabled:
        !partner && Boolean(values.CloudServicesMailEnabled),
      RouteAllMessagesViaOnPremises:
        !partner && Boolean(values.RouteAllMessagesViaOnPremises),
      AllAcceptedDomains: !partner && Boolean(values.AllAcceptedDomains),
      // Only meaningful for on-premises connectors; left untouched on partner ones.
      ...(!partner && {
        SenderRewritingEnabled: Boolean(values.SenderRewritingEnabled),
      }),
      MtaStsMode: values.MtaStsMode || 'Opportunistic',
      SmtpDaneMode: values.SmtpDaneMode || 'Opportunistic',
    })
  } else {
    Object.assign(params, {
      SenderDomains: toList(values.SenderDomains),
      SenderIPAddresses: toList(values.SenderIPAddresses),
      TlsSenderCertificateName: values.TlsSenderCertificateName ?? '',
      TreatMessagesAsInternal:
        !partner && Boolean(values.TreatMessagesAsInternal),
      EFSkipLastIP: values.EFMode === 'lastIP',
      EFSkipIPs: values.EFMode === 'ips' ? toList(values.EFSkipIPs) : [],
      EFUsers: values.EFMode === 'off' ? [] : toList(values.EFUsers),
      AssociatedAcceptedDomains: toList(values.AssociatedAcceptedDomains),
      TrustedOrganizations: toList(values.TrustedOrganizations),
    })
    if (partner) {
      Object.assign(params, {
        RequireTls: Boolean(values.RequireTls),
        RestrictDomainsToIPAddresses: Boolean(
          values.RestrictDomainsToIPAddresses
        ),
        RestrictDomainsToCertificate: Boolean(
          values.RestrictDomainsToCertificate
        ),
      })
    }
  }
  if (!keepEmpty) {
    Object.keys(params).forEach(
      (key) => isEmpty(params[key]) && delete params[key]
    )
  }
  return params
}

// Template parameters: the stored template's own fields with the form's on top. Fields the form
// owns are replaced (or removed when cleared); fields it does not show are kept.
export const toTemplateParams = (template, values) => {
  const params = { ...template }
  ;['GUID', 'cippconnectortype', 'name', 'Name'].forEach(
    (key) => delete params[key]
  )
  Object.keys(toConnectorParams(values, true)).forEach(
    (key) => delete params[key]
  )
  return { ...params, ...toConnectorParams(values) }
}

export const CippConnectorDrawer = ({
  buttonText = 'New Connector',
  templateMode = false,
  connector = null,
  template = null,
  requiredPermissions = [],
  PermissionButton = Button,
  drawerVisible: controlledDrawerVisible,
  setDrawerVisible: controlledSetDrawerVisible,
  rowAction = false,
  disabled = false,
}) => {
  // In the All Tenants and tenant group views the row names the tenant it belongs to.
  const currentTenant = getRowTenant(connector, useSettings().currentTenant)
  const row = templateMode ? template : connector
  const isEditMode = Boolean(templateMode ? template?.GUID : connector?.Guid)
  const [internalVisible, setInternalVisible] = useState(false)
  const drawerVisible = controlledDrawerVisible ?? internalVisible
  const setDrawerVisible = controlledSetDrawerVisible ?? setInternalVisible

  // Compared by content, so a re-rendered row does not wipe what was typed.
  const initialValues = JSON.stringify(toFormValues(row))
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: toFormValues(row),
  })
  const direction = useWatch({
    control: formControl.control,
    name: 'Direction',
  })
  const connectorType = useWatch({
    control: formControl.control,
    name: 'ConnectorType',
  })

  const submit = ApiPostCall({
    relatedQueryKeys: templateMode
      ? ['Exchange Connector Templates*', 'TemplateListConnectors']
      : ['Connector List*'],
  })

  useEffect(() => {
    if (drawerVisible) formControl.reset(JSON.parse(initialValues))
  }, [drawerVisible, initialValues, formControl])

  const handleClose = () => {
    setDrawerVisible(false)
    submit.reset()
  }

  const handleSubmit = formControl.handleSubmit((values) => {
    if (templateMode) {
      submit.mutate({
        url: '/api/AddExConnectorTemplate',
        data: {
          ...(isEditMode && { GUID: template.GUID }),
          name: values.Name.trim(),
          cippconnectortype: values.Direction,
          PowerShellCommand: JSON.stringify(
            toTemplateParams(isEditMode ? template : {}, values)
          ),
        },
      })
    } else if (isEditMode) {
      submit.mutate({
        url: '/api/EditExConnector',
        data: {
          tenantFilter: currentTenant,
          GUID: connector.Guid,
          Type: values.Direction,
          ...toConnectorParams(values, true),
        },
      })
    } else {
      submit.mutate({
        url: '/api/AddExConnector',
        data: {
          selectedTenants: [{ value: currentTenant, label: currentTenant }],
          PowerShellCommand: JSON.stringify({
            ...toConnectorParams(values),
            cippConnectorType: values.Direction,
          }),
        },
      })
    }
  })

  const field = ({ half, ...props }) => (
    <Grid size={{ xs: 12, md: half ? 6 : 12 }} key={props.name}>
      <CippFormComponent formControl={formControl} {...props} />
    </Grid>
  )
  const listField = (name, label, helperText) =>
    field({
      type: 'autoComplete',
      name,
      label,
      helperText,
      multiple: true,
      creatable: true,
      // No preset options: type a value and press Enter.
      freeSolo: true,
      placeholder: 'Type a value and press Enter',
      options: [],
    })
  const switchField = (name, label, helperText) =>
    field({ type: 'switch', name, label, helperText })
  const heading = (text) => (
    <Grid size={12} key={text}>
      <Divider sx={{ my: 1 }} />
      <Typography variant="h6">{text}</Typography>
    </Grid>
  )
  const subject = templateMode ? 'Template' : 'Connector'

  return (
    <>
      {!rowAction && (
        <PermissionButton
          {...(PermissionButton !== Button ? { requiredPermissions } : {})}
          onClick={() => setDrawerVisible(true)}
          startIcon={<CippIcons.Add />}
          disabled={disabled}
        >
          {buttonText}
        </PermissionButton>
      )}
      <CippOffCanvas
        title={
          isEditMode
            ? `Edit ${subject}: ${row?.Name ?? row?.name ?? ''}`
            : templateMode
              ? 'New Connector Template'
              : 'New Connector'
        }
        visible={drawerVisible}
        onClose={handleClose}
        size="lg"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={submit} />
            <Stack direction="row" spacing={1}>
              <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={submit.isPending}
              >
                {submit.isPending
                  ? 'Saving...'
                  : isEditMode
                    ? `Update ${subject}`
                    : `Create ${subject}`}
              </Button>
              <Button variant="outlined" onClick={handleClose}>
                Close
              </Button>
            </Stack>
          </Stack>
        }
      >
        <Grid container spacing={2}>
          {!isEditMode &&
            field({
              type: 'radio',
              name: 'Direction',
              label: 'Direction',
              options: DIRECTIONS,
            })}
          {field({
            type: 'textField',
            name: 'Name',
            label: 'Name',
            half: true,
            validators: { required: 'A name is required' },
          })}
          {field({
            type: 'textField',
            name: 'Comment',
            label: 'Comment',
            half: true,
          })}
          {field({
            type: 'radio',
            name: 'ConnectorType',
            label:
              direction === 'Outbound'
                ? 'Where does this mail go?'
                : 'Where does this mail come from?',
            options: CONNECTOR_TYPES,
          })}
          {switchField('Enabled', 'Enabled')}

          <CippFormCondition
            clearOnHide={false}
            formControl={formControl}
            field="Direction"
            compareType="is"
            compareValue="Inbound"
          >
            {heading('Sender')}
            {listField(
              'SenderDomains',
              'Sender domains',
              'Domains this connector accepts mail for, e.g. contoso.com or *.contoso.com. Use * for all domains.'
            )}
            {listField(
              'SenderIPAddresses',
              'Sender IP addresses',
              'IPv4 addresses or ranges (/24 to /32) the sending server uses.'
            )}
            {field({
              type: 'textField',
              name: 'TlsSenderCertificateName',
              label: 'Sender certificate domain',
              helperText:
                'The domain on the certificate the sending server presents, e.g. mail.contoso.com.',
            })}
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="ConnectorType"
              compareType="is"
              compareValue="Partner"
            >
              {switchField(
                'RequireTls',
                'Require TLS',
                'Reject mail from these senders that is not sent over an encrypted connection.'
              )}
              {switchField(
                'RestrictDomainsToIPAddresses',
                'Only accept these domains from the sender IP addresses',
                'Reject mail from the sender domains when it comes from any other IP address.'
              )}
              {switchField(
                'RestrictDomainsToCertificate',
                'Only accept these domains with the sender certificate',
                'Reject mail from the sender domains unless the server presents the certificate above.'
              )}
            </CippFormCondition>
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="ConnectorType"
              compareType="is"
              compareValue="OnPremises"
            >
              {switchField(
                'TreatMessagesAsInternal',
                'Treat messages as internal',
                'Only for on-premises servers that are not Exchange. Internal mail skips spam filtering, so use with care.'
              )}
            </CippFormCondition>

            {listField(
              'AssociatedAcceptedDomains',
              'Limit to these accepted domains (optional)',
              "Only use this connector for mail to these accepted domains of the tenant. Leave empty for all of them."
            )}
            {listField(
              'TrustedOrganizations',
              'Trusted Microsoft 365 organisations (optional)',
              'Initial domains (e.g. contoso.onmicrosoft.com) of other Microsoft 365 organisations to trust as mail sources, for example after a merger. Exchange then clears the sender IP addresses and requires TLS on this connector.'
            )}

            {heading('Enhanced Filtering')}
            {field({
              type: 'radio',
              name: 'EFMode',
              label: 'Enhanced Filtering (skip listing)',
              helperText:
                'Use this when mail passes through another filtering service or gateway before Microsoft 365, so Microsoft checks SPF, DKIM and DMARC against the real sender instead of that service.',
              options: EF_MODES,
            })}
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="EFMode"
              compareType="is"
              compareValue="lastIP"
            >
              <Grid size={12}>
                <Typography variant="body2" color="text.secondary">
                  Ignores the last server that handed the message to Microsoft
                  365. Pick this when one gateway sits directly in front of
                  Microsoft 365.
                </Typography>
              </Grid>
            </CippFormCondition>
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="EFMode"
              compareType="is"
              compareValue="ips"
            >
              {listField(
                'EFSkipIPs',
                'IP addresses to skip',
                "The filtering service's IPv4 or IPv6 addresses, as single addresses or CIDR ranges (e.g. 192.168.1.1 or 192.168.3.0/24)."
              )}
            </CippFormCondition>
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="EFMode"
              compareType="isNot"
              compareValue="off"
            >
              {listField(
                'EFUsers',
                'Only for these recipients (optional)',
                'Leave empty to apply Enhanced Filtering to everyone. Add addresses to try it on a few mailboxes first.'
              )}
            </CippFormCondition>
          </CippFormCondition>

          <CippFormCondition
            clearOnHide={false}
            formControl={formControl}
            field="Direction"
            compareType="is"
            compareValue="Outbound"
          >
            {heading('Routing')}
            {listField(
              'RecipientDomains',
              'Recipient domains',
              'Domains this connector sends mail to, e.g. contoso.com or *.contoso.com. Leave empty when a transport rule decides.'
            )}
            {switchField(
              'IsTransportRuleScoped',
              'Only use this connector when a transport rule sends mail to it',
              'Turn on when a transport rule routes mail here instead of the recipient domains.'
            )}
            {switchField(
              'UseMXRecord',
              "Deliver using the recipient domain's MX record",
              'Turn off to deliver to your own smart hosts instead.'
            )}
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="UseMXRecord"
              compareType="is"
              compareValue={false}
            >
              {listField(
                'SmartHosts',
                'Smart hosts',
                'Host names or IP addresses of the servers to deliver to, e.g. mail.contoso.com.'
              )}
            </CippFormCondition>
            {heading('Security')}
            {field({
              type: 'radio',
              name: 'TlsSettings',
              label: 'TLS',
              options: TLS_SETTINGS,
            })}
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="TlsSettings"
              compareType="is"
              compareValue="DomainValidation"
            >
              {field({
                type: 'textField',
                name: 'TlsDomain',
                label: 'Certificate domain',
                helperText:
                  "The receiving server's certificate must match this domain, e.g. *.contoso.com.",
              })}
            </CippFormCondition>
            {field({
              type: 'radio',
              name: 'MtaStsMode',
              label: 'MTA-STS validation',
              helperText:
                "Checks the recipient domain's MTA-STS policy before delivery. Off sends without checking, which weakens protection against interception.",
              options: VALIDATION_MODES.filter(
                (mode) => mode.value !== 'Mandatory'
              ),
              row: true,
            })}
            {field({
              type: 'radio',
              name: 'SmtpDaneMode',
              label: 'SMTP DANE validation',
              helperText:
                'Checks the recipient domain with DANE and DNSSEC. Mandatory only delivers to domains that pass. Off sends without checking.',
              options: VALIDATION_MODES,
              row: true,
            })}
            {switchField(
              'TestMode',
              'Test mode',
              'Mark the connector as being tested.'
            )}
            {connectorType === 'OnPremises' && heading('Hybrid')}
            <CippFormCondition
              clearOnHide={false}
              formControl={formControl}
              field="ConnectorType"
              compareType="is"
              compareValue="OnPremises"
            >
              {switchField(
                'RouteAllMessagesViaOnPremises',
                'Route all mail through the on-premises server',
                'Send all outbound mail through the on-premises server first (centralised mail transport).'
              )}
              {switchField(
                'AllAcceptedDomains',
                'Use for all accepted domains',
                "Use this connector for recipients in any of the tenant's accepted domains."
              )}
              {switchField(
                'SenderRewritingEnabled',
                'Rewrite sender addresses (SRS)',
                'Apply the Sender Rewriting Scheme to mail that qualifies before it is routed through the on-premises server.'
              )}
              {switchField(
                'CloudServicesMailEnabled',
                'Hybrid mail flow headers',
                'Only turn on when Microsoft support or the Hybrid Configuration Wizard calls for it.'
              )}
            </CippFormCondition>
          </CippFormCondition>
        </Grid>
      </CippOffCanvas>
    </>
  )
}
