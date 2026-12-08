import { useMemo } from 'react'
import { useRouter } from 'next/router'
import { Button } from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import { useSettings } from '../../hooks/use-settings'
import { ApiGetCall } from '../../api/ApiCall'
import { CippCopyToClipBoard } from './CippCopyToClipboard'
import { CippTimeAgo } from './CippTimeAgo'
import { CippEntitySwitcher } from './CippEntitySwitcher'
import { useCippIntuneAppActions } from './CippIntuneAppActions.jsx'

// The app request and header (switcher, chips, actions) shared by every tab of the
// application page. Spread `layoutProps` onto HeaderedTabbedLayout.
export const useCippIntuneAppHeader = () => {
  const router = useRouter()
  const { appId } = router.query
  const currentTenant = useSettings().currentTenant
  const tenantFilter = router.query.tenantFilter ?? currentTenant
  const appQueryKey = `IntuneApp-${tenantFilter}-${appId}`

  const appRequest = ApiGetCall({
    url: '/api/ListGraphRequest',
    data: {
      Endpoint: `deviceAppManagement/mobileApps/${appId}`,
      $expand: 'assignments',
      tenantFilter,
    },
    queryKey: appQueryKey,
    waiting: Boolean(appId),
  })
  const results = appRequest.data?.Results
  const app = Array.isArray(results) ? results[0] : results

  const appActions = useCippIntuneAppActions()
  const actionsData = useMemo(
    () => (app ? { ...app, Tenant: tenantFilter } : undefined),
    [app, tenantFilter]
  )

  const title = !appId
    ? 'No application selected'
    : appRequest.isError || (appRequest.isSuccess && !app?.displayName)
      ? 'Application not found'
      : (app?.displayName ?? 'Loading...')

  const subtitle = app
    ? [
        {
          icon: <CippIcons.Apps />,
          text: app['@odata.type']?.replace('#microsoft.graph.', ''),
        },
        {
          icon: <CippIcons.Fingerprint />,
          text: <CippCopyToClipBoard type="chip" text={app.id} />,
        },
        {
          icon: <CippIcons.CalendarIcon />,
          text: (
            <>
              Last modified: <CippTimeAgo data={app.lastModifiedDateTime} />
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
              href={`https://intune.microsoft.com/${tenantFilter}/#view/Microsoft_Intune_Apps/SettingsMenu/~/0/appId/${app.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              View in Intune
            </Button>
          ),
        },
      ]
    : []

  return {
    appId,
    tenantFilter,
    appQueryKey,
    appRequest,
    app,
    title,
    layoutProps: {
      title,
      titleControl: (
        <CippEntitySwitcher
          title={title}
          currentId={appId}
          queryParamKey="appId"
          entityName="application"
          api={{
            url: '/api/ListGraphRequest',
            data: {
              Endpoint: 'deviceAppManagement/mobileApps',
              tenantFilter,
              $select: 'id,displayName,publisher',
              $top: 999,
            },
            queryKey: `AppSwitcher-${tenantFilter}`,
          }}
          getPrimary={(item) => item.displayName}
          getSecondary={(item) => item.publisher}
          sortByPrimary
        />
      ),
      subtitle,
      actions: app ? appActions : [],
      actionsData,
      queryKeys: [appQueryKey],
      backUrl: '/endpoint/applications/list',
      isFetching: appRequest.isLoading,
    },
  }
}
