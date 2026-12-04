import { useEffect, useState } from 'react'
import { Card, Chip, Skeleton, Stack, SvgIcon, Tooltip, Typography } from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import { Box } from '@mui/system'
import { ApiGetCall } from '../../api/ApiCall'
import { useSettings } from '../../hooks/use-settings'
import { usePermissions } from '../../hooks/use-permissions'
import { LinearProgressWithLabel } from '../linearProgressWithLabel'
import { CippDataTable } from '../CippTable/CippDataTable'
import { isMultiTenant, tenantScope } from '../../utils/tenant-selection'

// SharePoint reports the tenant quota in MB, and a tenant pool is routinely multiple TB.
// Roll the unit up so the figures stay readable instead of printing seven-digit megabytes.
// The unit is picked from the magnitude, so a negative figure (over quota) rolls up the same way.
export const formatStorage = (sizeInMB) => {
  const size = Number(sizeInMB)
  if (!Number.isFinite(size)) return 'N/A'
  const magnitude = Math.abs(size)
  if (magnitude >= 1024 * 1024) return `${(size / 1024 / 1024).toFixed(2)} TB`
  if (magnitude >= 1024) return `${(size / 1024).toFixed(2)} GB`
  return `${Math.round(size)} MB`
}

const toGb = (sizeInMB) => Math.round((Number(sizeInMB) / 1024) * 100) / 100

/**
 * Slim tenant-wide SharePoint storage bar, ported from the "SharePoint Quota" donut on the
 * classic (v1) dashboard. The figures come from the SPO admin StorageQuotas API (read from the
 * report cache, or directly when `live` is set), so they are unaffected by the usage-report
 * anonymization that can blank out the per-site columns in the table below.
 *
 * The totals are tenant-wide: on a Multi-Geo tenant the endpoint sums used storage across
 * every geo location against the shared tenant pool. A per-geo chip row is added when there
 * is more than one location, so the aggregate never hides where the storage actually sits.
 *
 * On AllTenants it renders a per-tenant table from the report cache instead.
 * Renders nothing for a user without the Sharepoint.Admin read permission the endpoint requires.
 */
export const CippSharePointQuotaCard = ({ live = false, refreshCount = 0 }) => {
  const currentTenant = useSettings().currentTenant
  const { checkPermissions } = usePermissions()
  const canReadQuota = checkPermissions(['Sharepoint.Admin.Read', 'Sharepoint.Admin.ReadWrite'])
  const isAllTenants = isMultiTenant(currentTenant)
  const enabled = !!currentTenant && canReadQuota
  // AllTenants and tenant groups only exist in the report cache.
  const useLive = live && !isAllTenants
  // A bump of refreshCount (sync finished, table refreshed) reloads the bar once, and only that
  // one request skips the response cache, which would otherwise answer with the old figure.
  const [handledRefresh, setHandledRefresh] = useState(refreshCount)
  const skipResponseCache = refreshCount !== handledRefresh

  const quota = ApiGetCall({
    url: '/api/ListSharepointQuota',
    data: {
      ...tenantScope(currentTenant),
      ...(useLive ? { live: true } : {}),
      ...(skipResponseCache ? { InvalidateCIPPCache: true } : {}),
    },
    // Cached mode keeps the key the v1 dashboard uses, so the two share a single fetch.
    queryKey: `${currentTenant}-ListSharepointQuota${useLive ? '-live' : ''}`,
    waiting: enabled,
  })

  const refetchQuota = quota.refetch
  useEffect(() => {
    if (!skipResponseCache || !enabled) return
    refetchQuota().finally(() => setHandledRefresh(refreshCount))
  }, [skipResponseCache, refreshCount, enabled, refetchQuota])

  if (!enabled) return null

  if (isAllTenants) {
    const rows = (Array.isArray(quota.data) ? quota.data : []).map((row) => ({
      Tenant: row.Tenant,
      percentUsed:
        Number(row.TenantStorageMB) > 0
          ? Math.round((Number(row.GeoUsedStorageMB) / Number(row.TenantStorageMB)) * 1000) / 10
          : null,
      storageUsedInGigabytes: toGb(row.GeoUsedStorageMB),
      storageFreeInGigabytes: toGb(row.TenantStorageMB - row.GeoUsedStorageMB),
      storageAllocatedInGigabytes: toGb(row.TenantStorageMB),
      geoLocations: (row.GeoLocations ?? []).map((geo) => geo?.GeoLocation).join(', '),
    }))
    return (
      <CippDataTable
        title="Tenant Storage"
        queryKey="AllTenants-ListSharepointQuota-table"
        data={rows}
        isFetching={quota.isFetching}
        refreshFunction={quota}
        defaultSorting={[{ id: 'percentUsed', desc: true }]}
        simpleColumns={[
          'Tenant',
          'percentUsed',
          'storageUsedInGigabytes',
          'storageFreeInGigabytes',
          'storageAllocatedInGigabytes',
          'geoLocations',
        ]}
      />
    )
  }

  const usedMB = Number(quota.data?.GeoUsedStorageMB)
  const totalMB = Number(quota.data?.TenantStorageMB)
  // The endpoint returns a 'Not available' percentage and no figures when the SharePoint admin
  // link or the quota call fails, so gate on having real numbers rather than on the status.
  const hasQuota = Number.isFinite(usedMB) && Number.isFinite(totalMB) && totalMB > 0
  const percentage = hasQuota ? Math.min(100, Math.round((usedMB / totalMB) * 1000) / 10) : 0
  // Only worth showing when the tenant actually spans geos - a single-geo tenant's one entry
  // repeats the Used chip above it.
  const geoLocations = Array.isArray(quota.data?.GeoLocations) ? quota.data.GeoLocations : []
  const isMultiGeo = geoLocations.length > 1

  return (
    <Card>
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        spacing={2}
        sx={{
          alignItems: { xs: 'stretch', md: 'center' },
          px: 2,
          py: 1.5
        }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            alignItems: "center",
            minWidth: 180
          }}>
          <SvgIcon fontSize="small" color="primary">
            <CippIcons.Storage />
          </SvgIcon>
          <Typography variant="subtitle2" noWrap>
            Tenant Storage
          </Typography>
        </Stack>
        {quota.isFetching ? (
          <Skeleton variant="text" sx={{ flex: 1 }} />
        ) : hasQuota ? (
          <>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <LinearProgressWithLabel value={percentage} colourLevels="flipped" addedLabel="used" />
            </Box>
            <Stack direction="row" spacing={1} useFlexGap sx={{
              flexWrap: "wrap"
            }}>
              <Tooltip title="Storage used across every site in the tenant">
                <Chip size="small" variant="outlined" label={`Used ${formatStorage(usedMB)}`} />
              </Tooltip>
              {usedMB > totalMB ? (
                <Tooltip title="Storage used beyond the tenant quota">
                  <Chip
                    size="small"
                    color="error"
                    variant="outlined"
                    label={`Over quota by ${formatStorage(usedMB - totalMB)}`}
                  />
                </Tooltip>
              ) : (
                <Tooltip title="Storage still available in the tenant pool">
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`Free ${formatStorage(totalMB - usedMB)}`}
                  />
                </Tooltip>
              )}
              <Tooltip title="Total tenant storage quota">
                <Chip size="small" variant="outlined" label={`Quota ${formatStorage(totalMB)}`} />
              </Tooltip>
              {isMultiGeo &&
                geoLocations.map((geo, index) => (
                  <Tooltip
                    key={geo?.GeoLocation ?? index}
                    title={`Used in the ${geo?.GeoLocation ?? 'unknown'} geo location`}
                  >
                    <Chip
                      size="small"
                      color="primary"
                      variant="outlined"
                      label={`${geo?.GeoLocation ?? '?'} ${formatStorage(geo?.GeoUsedStorageMB)}`}
                    />
                  </Tooltip>
                ))}
            </Stack>
          </>
        ) : (
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            Tenant storage usage is unavailable for this tenant.
          </Typography>
        )}
      </Stack>
    </Card>
  );
}

export default CippSharePointQuotaCard
