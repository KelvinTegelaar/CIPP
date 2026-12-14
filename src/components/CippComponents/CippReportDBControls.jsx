import { useState, useMemo, useCallback } from "react";
import { CippIcons } from "../../utils/icon-registry";
import { Button, Chip, SvgIcon, Tooltip } from "@mui/material";
import { Stack } from "@mui/system";
import { useSettings } from "../../hooks/use-settings";
import { useDialog } from "../../hooks/use-dialog";
import { CippApiDialog } from "./CippApiDialog";
import { CippQueueTracker } from "../CippTable/CippQueueTracker";
import { isMultiTenant, isTenantGroup, tenantScope } from "../../utils/tenant-selection";
import { useTenantLabel } from "../../hooks/use-tenant-label";

/**
 * Hook + UI component that encapsulates all CIPP Reporting DB cache/live mode logic.
 *
 * @param {Object} config
 * @param {string} config.apiUrl          - Base API URL without query params (e.g. "/api/ListMailboxes")
 * @param {string} config.queryKey        - Base query key (e.g. "ListMailboxes")
 * @param {string|string[]} config.cacheName - Cache type name for sync (e.g. "Mailboxes"), or several when the
 *   report is built from more than one cache; Sync then runs each of them.
 * @param {string} config.syncTitle       - Title for the sync dialog (e.g. "Sync Mailboxes")
 * @param {string} [config.syncConfirmText] - Custom confirm text. Default auto-generated from cacheName + tenant.
 * @param {Object} [config.syncData]      - Extra data to pass to ExecCIPPDBCache. Merged with { Name: cacheName }.
 * @param {boolean} [config.allowToggle=true] - Whether the user can toggle between cached and live. False = always cached.
 * @param {boolean} [config.defaultCached=true] - Initial cached state (when toggle is allowed).
 * @param {boolean} [config.allowAllTenantsLive=false] - Allow switching to live when AllTenants is selected. Still opens cached; tenant groups stay cached.
 * @param {boolean} [config.allowAllTenantSync=false] - Allow syncing when AllTenants is selected (fans out to all tenants).
 * @param {string[]} [config.cacheColumns=["CacheTimestamp"]] - Extra columns to show when in cached mode.
 * @param {string} [config.tenantColumn="Tenant"] - Column name for tenant (shown in AllTenants mode).
 * @param {Object} [config.apiData]       - Additional static API data to merge (e.g. extra params).
 * @param {Function} [config.onSyncComplete] - Called each time a started sync queue finishes (once per
 *   cache type), for refreshing data on the page that the table query does not cover.
 * @param {boolean} [config.serverPagination=false] - Server-side paging for cached reads; the
 *   endpoint must support manualPagination and the page must pass apiDataKey={reportDB.apiDataKey}.
 *
 * @returns {Object}
 *   - useReportDB {boolean}          - Current cache mode
 *   - setUseReportDB {Function}      - Manual override (rarely needed)
 *   - isAllTenants {boolean}         - Whether AllTenants is selected
 *   - resolvedApiUrl {string}        - API URL with ?UseReportDB=true appended when needed
 *   - resolvedApiData {Object|undefined} - Merged apiData (for pages that use apiData instead of URL params)
 *   - resolvedQueryKey {string}      - Query key including tenant and cache mode
 *   - apiDataKey {string|undefined}  - Pass as apiDataKey when serverPagination is set ('Results' in cached mode)
 *   - cacheColumns {string[]}        - Columns to prepend/append when cached (includes Tenant for AllTenants)
 *   - controls {JSX.Element}         - Ready-to-render JSX for the cache toggle, sync button, and queue tracker
 *   - syncDialog {JSX.Element}       - The CippApiDialog element to render alongside CippTablePage
 */
export function useCippReportDB(config) {
  const {
    apiUrl,
    queryKey,
    cacheName,
    syncTitle,
    syncConfirmText,
    syncData,
    allowToggle = true,
    defaultCached = true,
    allowAllTenantsLive = false,
    allowAllTenantSync = false,
    cacheColumns = ['CacheTimestamp'],
    tenantColumn = 'Tenant',
    apiData: extraApiData,
    serverPagination = false,
    onSyncComplete,
  } = config

  const currentTenant = useSettings().currentTenant;
  const tenantLabel = useTenantLabel(currentTenant);
  const isAllTenants = isMultiTenant(currentTenant);
  const dialog = useDialog();
  const [syncQueueIds, setSyncQueueIds] = useState([]);
  const [cacheOverride, setCacheOverride] = useState({ tenant: null, value: null });
  // Multi-tenant views are cached-only unless the page can also read AllTenants live.
  const forceCached = isAllTenants && !(allowAllTenantsLive && !isTenantGroup(currentTenant));
  const tenantDefault = isAllTenants ? true : defaultCached;
  const useReportDB = forceCached
    ? true
    : cacheOverride.tenant === currentTenant
      ? cacheOverride.value
      : tenantDefault;
  const setUseReportDB = useCallback(
    (valueOrUpdater) => {
      setCacheOverride((prev) => {
        const previousValue = prev.tenant === currentTenant ? prev.value : tenantDefault;
        const nextValue =
          typeof valueOrUpdater === "function" ? valueOrUpdater(previousValue) : valueOrUpdater;

        return { tenant: currentTenant, value: nextValue };
      });
    },
    [currentTenant, tenantDefault],
  );

  // Whether the toggle is actually clickable
  const canToggle = allowToggle && !forceCached

  // Resolved API URL — append UseReportDB param when cached
  const resolvedApiUrl = useMemo(() => {
    if (!useReportDB) return apiUrl
    const sep = apiUrl.includes('?') ? '&' : '?'
    return `${apiUrl}${sep}UseReportDB=true`
  }, [apiUrl, useReportDB])

  // Keep mode flag in the URL only; CippTablePage merges apiData into query params.
  // serverPagination adds manualPagination on cached reads.
  const resolvedApiData = useMemo(() => {
    const paging = serverPagination && useReportDB ? { manualPagination: true } : {}
    if (!extraApiData && !serverPagination) return undefined
    return {
      ...paging,
      ...extraApiData,
    }
  }, [extraApiData, serverPagination, useReportDB])

  // Paged responses nest rows under Results; the legacy bare array needs no dataKey.
  const apiDataKey = serverPagination && useReportDB ? 'Results' : undefined

  // Query key that includes tenant + mode for proper cache separation
  const resolvedQueryKey = useMemo(() => {
    return `${queryKey}-${currentTenant}-${useReportDB}`
  }, [queryKey, currentTenant, useReportDB])

  // Extra columns to show when in cached mode
  const extraColumns = useMemo(() => {
    const cols = []
    if (isAllTenants) {
      cols.push(tenantColumn)
    }
    if (useReportDB) {
      cols.push(...cacheColumns)
    }
    return cols
  }, [useReportDB, isAllTenants, tenantColumn, cacheColumns])

  // One queue per cache type: each is tracked, so the page reloads as each one finishes
  // rather than only when the last one started does.
  const syncCount = Array.isArray(cacheName) ? cacheName.length : 1
  const handleSyncSuccess = useCallback(
    (result) => {
      const queueId = result?.Metadata?.QueueId
      if (queueId) {
        setSyncQueueIds((prev) => [...prev, queueId].slice(-syncCount))
      }
    },
    [syncCount]
  )

  // Tooltip text
  const tooltipText = !allowToggle
    ? 'This page always uses cached data from the CIPP reporting database.'
    : forceCached
      ? isTenantGroup(currentTenant)
        ? 'Tenant groups always use cached data'
        : 'All Tenants always uses cached data'
      : useReportDB
        ? 'Showing cached data — click to switch to live'
        : 'Showing live data — click to switch to cache'

  const cacheNames = Array.isArray(cacheName) ? cacheName : [cacheName]
  const confirmText =
    syncConfirmText ||
    `Run ${cacheNames.join(', ')} cache sync for ${tenantLabel}? This will update data immediately.`

  // The controls JSX
  const controls = (
    <Stack direction="row" spacing={1} sx={{
      alignItems: "center"
    }}>
      {useReportDB && (
        <>
          {syncQueueIds.map((queueId, index) => (
            <CippQueueTracker
              key={index}
              queueId={queueId}
              queryKey={resolvedQueryKey}
              title={syncTitle}
              onQueueComplete={onSyncComplete}
            />
          ))}
          <Button
            startIcon={
              <SvgIcon fontSize="small">
                <CippIcons.Sync />
              </SvgIcon>
            }
            size="xs"
            onClick={dialog.handleOpen}
            disabled={isAllTenants && !allowAllTenantSync}
          >
            Sync
          </Button>
        </>
      )}
      {/* Not `disabled` when it cannot be toggled: this is a status badge, and MUI's disabled
          fade drops the label to ~2:1. Not clickable and without onClick it is already inert. */}
      <Tooltip title={tooltipText}>
        <span>
          <Chip
            icon={useReportDB ? <CippIcons.CloudDone /> : <CippIcons.Bolt />}
            label={useReportDB ? 'Cached' : 'Live'}
            color="primary"
            size="small"
            onClick={canToggle ? () => setUseReportDB((prev) => !prev) : undefined}
            clickable={canToggle}
            variant="outlined"
          />
        </span>
      </Tooltip>
    </Stack>
  )

  // The sync dialog JSX — render alongside the table page
  const syncDialogElement = (
    <CippApiDialog
      createDialog={dialog}
      title={syncTitle}
      fields={[]}
      api={{
        type: 'GET',
        url: '/api/ExecCIPPDBCache',
        confirmText,
        relatedQueryKeys: [`${queryKey}-${currentTenant}-true`],
        data: {
          Name: cacheNames[0],
          ...(cacheName === "Mailboxes" ? { Types: "None" } : {}),
          ...(syncData || {}),
        },
        // One request per cache type, each with its own queue tracker.
        // multiPost: false is what makes CippApiDialog send a GET array as separate requests.
        ...(cacheNames.length > 1
          ? {
              multiPost: false,
              customDataformatter: () =>
                cacheNames.map((name) => ({
                  ...tenantScope(currentTenant),
                  Name: name,
                  ...(syncData || {}),
                })),
            }
          : {}),
        onSuccess: handleSyncSuccess,
      }}
    />
  )

  return {
    useReportDB,
    setUseReportDB,
    isAllTenants,
    resolvedApiUrl,
    resolvedApiData,
    resolvedQueryKey,
    apiDataKey,
    cacheColumns: extraColumns,
    controls,
    syncDialog: syncDialogElement,
  }
}
