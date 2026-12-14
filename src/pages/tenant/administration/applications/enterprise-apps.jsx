import { Layout as DashboardLayout } from '../../../../layouts/index'
import { CippIcons } from '../../../../utils/icon-registry'
import { TabbedLayout } from '../../../../layouts/TabbedLayout'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { usePermissions } from '../../../../hooks/use-permissions.js'
import { useSettings } from '../../../../hooks/use-settings'
import tabOptions from './tabOptions'
import { Button, Chip, Tooltip } from '@mui/material'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { getEnterpriseAppListActions } from '../../../../components/CippComponents/EnterpriseAppActions.jsx'
import { ApiGetCall } from '../../../../api/ApiCall'
import { getRowTenant } from '../../../../utils/resolve-row-templates'
import {
  useAppSignInActivity,
  appSignInActivityColumns,
  appSignInActivityFilters,
} from '../../../../hooks/use-app-sign-in-activity'
import vendorTenantList from '../../../../data/vendorTenantList.json'

const microsoftTenantIds = vendorTenantList
  .filter((vendor) => vendor.vendorType === 'Microsoft')
  .map((vendor) => vendor.vendorTenantId)

const Page = () => {
  const pageTitle = 'Enterprise Applications'
  const apiUrl = '/api/ListGraphRequest'
  const tenant = useSettings().currentTenant
  const [showMicrosoftApps, setShowMicrosoftApps] = useState(false)

  const { checkPermissions } = usePermissions()
  const canWriteApplication = checkPermissions(['Tenant.Application.ReadWrite'])

  const tenantList = ApiGetCall({ url: '/api/ListTenants', queryKey: 'ListTenants' })
  const tenantIds = useMemo(() => {
    const map = new Map()
    for (const t of Array.isArray(tenantList.data) ? tenantList.data : []) {
      if (!t?.customerId) continue
      for (const key of [t.customerId, t.defaultDomainName, t.initialDomainName]) {
        if (key) map.set(String(key).toLowerCase(), String(t.customerId).toLowerCase())
      }
    }
    return map
  }, [tenantList.data])

  const isHomeTenantApp = (row) => {
    const owner = String(row?.appOwnerOrganizationId ?? '').toLowerCase()
    const rowTenant = String(getRowTenant(row, tenant) ?? '').toLowerCase()
    return owner !== '' && tenantIds.get(rowTenant) === owner
  }

  const actions = getEnterpriseAppListActions(canWriteApplication, isHomeTenantApp)
  const signInActivity = useAppSignInActivity(tenant)

  const offCanvas = {
    extendedInfoFields: [
      'displayName',
      'createdDateTime',
      'accountEnabled',
      'publisherName',
      'replyUrls',
      'appOwnerOrganizationId',
      'tags',
      'passwordCredentials',
      'keyCredentials',
      'isHardDeleteProtectionEnabled',
    ],
    actions: actions,
  }

  const simpleColumns = [
    'info.logoUrl',
    'displayName',
    'appId',
    'accountEnabled',
    'createdDateTime',
    'publisherName',
    'homepage',
    'passwordCredentials',
    'keyCredentials',
    // Sign-in activity is read per tenant from the CIPP DB, so it is not shown for All Tenants.
    ...(signInActivity.enabled ? appSignInActivityColumns : []),
  ]

  const apiParams = {
    Endpoint: 'servicePrincipals',
    $select:
      'id,appId,displayName,createdDateTime,accountEnabled,homepage,publisherName,signInAudience,replyUrls,verifiedPublisher,info,applicationTemplateId,appOwnerOrganizationId,tags,passwordCredentials,keyCredentials,isHardDeleteProtectionEnabled',
    // By owner, not Entra's integrated-app tag: service principals created through Graph, as CIPP deploys apps, lack it.
    ...(!showMicrosoftApps && {
      $filter: `not(appOwnerOrganizationId in (${microsoftTenantIds.join(', ')}))`,
    }),
    $count: true,
    $top: 999,
  }

  // 'Visible to users?' in the MyApps portal is stored as the 'HideApp' tag on the service
  // principal; a column filter on the (already-returned) tags collection surfaces hidden apps.
  const filters = [
    {
      filterName: 'Hidden from MyApps portal',
      value: [{ id: 'tags', value: 'HideApp' }],
      type: 'column',
    },
    ...(signInActivity.enabled ? appSignInActivityFilters : []),
  ]

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl={apiUrl}
      apiData={apiParams}
      apiDataKey="Results"
      queryKey={`${pageTitle} - ${tenant} - ${showMicrosoftApps}`}
      dataSourceControls={
        <Tooltip
          title={
            showMicrosoftApps
              ? 'Showing Microsoft first-party apps — click to hide them'
              : 'Microsoft first-party apps are hidden — click to show them'
          }
        >
          <Chip
            icon={
              showMicrosoftApps ? (
                <CippIcons.Visibility />
              ) : (
                <CippIcons.VisibilityOff />
              )
            }
            label={
              showMicrosoftApps
                ? 'Microsoft apps shown'
                : 'Microsoft apps hidden'
            }
            color="primary"
            size="small"
            variant="outlined"
            clickable
            onClick={() => setShowMicrosoftApps((prev) => !prev)}
          />
        </Tooltip>
      }
      actions={actions}
      offCanvas={offCanvas}
      dataTransform={signInActivity.dataTransform}
      rowOpen={{
        link: '/tenant/administration/applications/enterprise-app?spId=[id]&tenantFilter=[Tenant]',
        condition: (row) => Boolean(row?.id),
      }}
      simpleColumns={simpleColumns}
      filters={filters}
      cardButton={
        <>
          <Button
            component={Link}
            href="/tenant/tools/appapproval"
            startIcon={<CippIcons.RocketLaunch />}
          >
            Deploy Template
          </Button>
        </>
      }
    />
  )
}

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
)

export default Page
