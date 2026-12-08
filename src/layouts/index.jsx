import { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { Divider, Stack } from '@mui/material'
import { styled } from '@mui/material/styles'
import { useIsMobileLayout } from '../hooks/use-breakpoint'
import { useSettings } from '../hooks/use-settings'
import { SettingsContext } from '../contexts/settings-context'
import { Footer } from './footer'
import { MobileNav } from './mobile-nav'
import { SideNav } from './side-nav'
import { TopNav } from './top-nav'
import { ApiGetCall } from '../api/ApiCall'
import { useDispatch } from 'react-redux'
import { showToast } from '../store/toasts'
import { CippErrorState } from '../components/CippComponents/CippErrorState'
import {
  isMultiTenant,
  isTenantGroup,
  toTenantGroup,
} from '../utils/tenant-selection'
import { nativeMenuItems } from './config'
import { CippBreadcrumbNav } from '../components/CippComponents/CippBreadcrumbNav'
import { SsoMigrationDialog } from '../components/CippComponents/SsoMigrationDialog'
import { ForcedSsoMigrationDialog } from '../components/CippComponents/ForcedSsoMigrationDialog'
import { SubscriptionEndedDialog } from '../components/CippComponents/SubscriptionEndedDialog'
import { FailedPaymentDialog } from '../components/CippComponents/FailedPaymentDialog'
import { LegacyInfrastructureDialog } from '../components/CippComponents/LegacyInfrastructureDialog'
import { CippMaintenanceBanner } from '../components/CippComponents/CippMaintenanceBanner'
import { CippImpersonationBanner } from '../components/CippComponents/CippImpersonationBanner'
import { filterMenuItems, getHiddenPages } from '../utils/filter-menu-items'

import {
  CHROME_TOP_OFFSET,
  SIDE_NAV_COLLAPSED_WIDTH,
  SIDE_NAV_WIDTH,
} from './constants'

const useMobileNav = () => {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  const handlePathnameChange = useCallback(() => {
    if (open) {
      setOpen(false)
    }
  }, [open])

  useEffect(() => {
    handlePathnameChange()
  }, [pathname])

  const handleOpen = useCallback(() => {
    setOpen(true)
  }, [])

  const handleClose = useCallback(() => {
    setOpen(false)
  }, [])

  return {
    handleClose,
    handleOpen,
    open,
  }
}

// No breakpoint paddingLeft here: the side-nav offset is applied once, via the inline
// `sx` on the rendered LayoutRoot (it depends on pinNav). A second static rule at lg+
// used to fight that dynamic one over the same property.
// 100vh includes the area under iOS Safari's collapsing URL bar, which clips the
// bottom of the contained LayoutContainer scroller. Match CippAuthShell: dvh when
// supported, vh as the fallback. CHROME_TOP_OFFSET clears the fixed top nav, any
// maintenance/impersonation banner, and the notch when no banner is covering it.
const LayoutRoot = styled('div')(({ theme }) => ({
  backgroundColor: theme.palette.background.default,
  display: 'flex',
  flex: '1 1 auto',
  maxWidth: '100%',
  height: '100vh',
  '@supports (height: 100dvh)': {
    height: '100dvh',
  },
  overflow: 'hidden',
  paddingTop: CHROME_TOP_OFFSET,
}))

const LayoutContainer = styled('div')({
  display: 'flex',
  flex: '1 1 auto',
  flexDirection: 'column',
  width: '100%',
  overflowY: 'auto',
  overscrollBehavior: 'contain',
})

export const Layout = (props) => {
  // showBreadcrumb: the error routes opt out — there is no trail to a page that
  // doesn't exist or just crashed, and the bookmark button lives in there too.
  // tenantGroupSupport: only pages whose API calls declare TenantGroup support can show a tenant group
  const {
    children,
    allTenantsSupport = true,
    tenantGroupSupport = false,
    // false on pages that never use the selected tenant (settings, templates)
    usesTenant = true,
    showBreadcrumb = true,
  } = props
  // one gate for the swap: drawer, the hamburger that opens it (top-nav), the gutter below
  const navCollapsed = useIsMobileLayout()
  const settings = useSettings()
  const mobileNav = useMobileNav()
  const [fetchingVisible, setFetchingVisible] = useState([])
  const [menuItems, setMenuItems] = useState(nativeMenuItems)
  const lastUserSettingsUpdate = useRef(null)
  const currentTenant = settings?.currentTenant
  // A page that doesn't use the tenant runs as it does with All Tenants while a group is selected
  const pageSettings = useMemo(
    () =>
      !usesTenant && isTenantGroup(currentTenant)
        ? { ...settings, currentTenant: 'AllTenants' }
        : null,
    [usesTenant, currentTenant, settings]
  )
  const urlTenant = useSearchParams()?.get('tenantFilter')
  // Same query as the tenant selector, so this reads its cache rather than fetching again.
  const tenantList = ApiGetCall({
    url: '/api/listTenants',
    data: { AllTenantSelector: true },
    queryKey: 'TenantSelector',
    refetchOnMount: false,
  })
  const urlTenantMatch = tenantList.isSuccess
    ? (tenantList.data ?? []).find((t) =>
        [t.defaultDomainName, t.customerId, t.initialDomainName].includes(
          urlTenant
        )
      )
    : undefined
  // A tenant the user cannot access shows a notice instead of a page full of failing calls, and a
  // page waits for the URL's tenant to be applied so its first call is not sent without one.
  const urlTenantUnavailable =
    !!urlTenant && tenantList.isSuccess && !urlTenantMatch
  const urlGroup = useSearchParams()?.get('tenantGroup')
  const groupList = ApiGetCall({
    url: '/api/ListTenantGroups',
    data: { TenantSelector: true },
    queryKey: 'TenantSelectorGroups',
    refetchOnMount: false,
  })
  const urlGroupUnavailable =
    !!urlGroup &&
    groupList.isSuccess &&
    !(groupList.data?.Results ?? []).some((group) => group.Id === urlGroup)
  const urlTenantDiffers =
    (!!urlTenant &&
      !urlTenantUnavailable &&
      !tenantList.isError &&
      (urlTenantMatch?.defaultDomainName ?? urlTenant) !== currentTenant) ||
    (!!urlGroup &&
      !urlGroupUnavailable &&
      !groupList.isError &&
      currentTenant !== toTenantGroup(urlGroup))
  // A table row action in All Tenants scopes the selection to its tenant and leaves the URL alone,
  // so only a URL selection that was never applied keeps the page waiting.
  const urlSelection = `${urlTenant ?? ''}|${urlGroup ?? ''}`
  const [appliedUrlSelection, setAppliedUrlSelection] = useState(null)
  if (!urlTenantDiffers && appliedUrlSelection !== urlSelection) {
    setAppliedUrlSelection(urlSelection)
  }
  const urlTenantPending =
    urlTenantDiffers && appliedUrlSelection !== urlSelection
  const [hideSidebar, setHideSidebar] = useState(false)

  const swaStatus = ApiGetCall({
    url: '/.auth/me',
    queryKey: 'authmeswa',
    staleTime: 120000,
    refetchOnWindowFocus: true,
  })

  const currentRole = ApiGetCall({
    url: '/api/me',
    queryKey: 'authmecipp',
    waiting: swaStatus.isSuccess && swaStatus.data?.clientPrincipal !== null,
  })

  const featureFlags = ApiGetCall({
    url: '/api/ListFeatureFlags',
    queryKey: 'featureFlags',
    staleTime: 600000, // Cache for 10 minutes
  })

  useEffect(() => {
    if (currentRole.isSuccess && !currentRole.isFetching) {
      const userRoles = currentRole.data?.clientPrincipal?.userRoles
      const userPermissions = currentRole.data?.permissions
      if (!userRoles) {
        setMenuItems([])
        setHideSidebar(true)
        return
      }

      // Get hidden pages from feature flags - only filter if we have valid data.
      const hiddenPages = featureFlags.isSuccess ? getHiddenPages(featureFlags.data) : []

      const filteredMenu = filterMenuItems(nativeMenuItems, {
        permissions: userPermissions,
        hiddenPages,
      })
      setMenuItems(filteredMenu)
    } else if (
      swaStatus.isLoading ||
      swaStatus.data?.clientPrincipal === null ||
      swaStatus.data === undefined ||
      currentRole.isLoading
    ) {
      setHideSidebar(true)
    }
  }, [
    currentRole.isSuccess,
    swaStatus.data,
    swaStatus.isLoading,
    currentRole.data?.clientPrincipal?.userRoles,
    currentRole.data?.permissions,
    currentRole.isFetching,
    featureFlags.isSuccess,
    featureFlags.data,
  ])

  const handleNavPin = useCallback(() => {
    settings.handleUpdate({
      pinNav: !settings.pinNav,
    })
  }, [settings])

  // Unpinned content offset must match the collapsed drawer's real width — the old 50px
  // constant left 23px of content underneath the 73px rail.
  const offset = settings.pinNav ? SIDE_NAV_WIDTH : SIDE_NAV_COLLAPSED_WIDTH

  const userSettingsAPI = ApiGetCall({
    url: '/api/ListUserSettings',
    queryKey: 'userSettings',
  })

  useEffect(() => {
    if (userSettingsAPI.isSuccess && !userSettingsAPI.isFetching) {
      // Only update if the data has actually changed (using dataUpdatedAt as a proxy)
      const dataUpdatedAt = userSettingsAPI.dataUpdatedAt
      if (dataUpdatedAt && dataUpdatedAt !== lastUserSettingsUpdate.current) {
        const { bookmarks: _bookmarks, ...serverSettings } =
          userSettingsAPI.data || {}
        //if userSettingsAPI.data contains offboardingDefaults.user, delete that specific key.
        if (serverSettings.offboardingDefaults?.user) {
          delete serverSettings.offboardingDefaults.user
        }
        if (serverSettings.offboardingDefaults?.keepCopy) {
          delete serverSettings.offboardingDefaults.keepCopy
        }
        if (serverSettings?.currentTheme) {
          delete serverSettings.currentTheme
        }
        // get current devtools settings (device-local only)
        var showDevtools = settings.showDevtools

        settings.handleUpdate({
          ...serverSettings,
          showDevtools,
        })

        // Track this update and set completion status
        lastUserSettingsUpdate.current = dataUpdatedAt
      }
    }
  }, [
    userSettingsAPI.isSuccess,
    userSettingsAPI.data,
    userSettingsAPI.isFetching,
    userSettingsAPI.dataUpdatedAt,
  ])

  const version = ApiGetCall({
    url: '/version.json',
    queryKey: 'LocalVersion',
  })

  const alertsAPI = ApiGetCall({
    url: `/api/GetCippAlerts?localversion=${encodeURIComponent(version?.data?.version)}`,
    queryKey: 'alertsDashboard',
    waiting: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    keepPreviousData: true,
  })

  // Hosted maintenance notice, if the instance has one set. Derived from the alerts already
  // fetched above rather than a second request.
  const maintenanceAlert = useMemo(
    () => alertsAPI.data?.find((alert) => alert.maintenance === true) ?? null,
    [alertsAPI.data]
  )
  // Legacy infrastructure warning, flagged "blocking" by the backend so it also raises a dialog
  // that has to be sat through before the instance can be used.
  const blockingAlert = useMemo(
    () => alertsAPI.data?.find((alert) => alert.blocking === true) ?? null,
    [alertsAPI.data]
  )

  useEffect(() => {
    if (!hideSidebar && version.isFetched && !alertsAPI.isFetched) {
      alertsAPI.waiting = true
      alertsAPI.refetch()
    }
  }, [version, alertsAPI, hideSidebar])

  useEffect(() => {
    if (alertsAPI.isSuccess && !alertsAPI.isFetching) {
      setFetchingVisible(new Array(alertsAPI.data.length).fill(true))
    }
  }, [alertsAPI.isSuccess, alertsAPI.data, alertsAPI.isFetching])
  const dispatch = useDispatch()
  useEffect(() => {
    if (alertsAPI.isSuccess && !alertsAPI.isFetching) {
      if (alertsAPI.data.length > 0) {
        // The maintenance notice renders as its own banner - toasting it too would surface the
        // same message three times per page load (banner, snackbar, notification bell).
        alertsAPI.data
          .filter((alert) => !alert.maintenance)
          .forEach((alert) => {
            dispatch(
              showToast({
                message: alert.Alert,
                title: alert.title,
                toastError: alert,
              })
            )
          })
      }
    }
  }, [alertsAPI.isSuccess])

  return (
    <>
      {/* Rendered outside the hideSidebar check - maintenance applies to chrome-less pages too. */}
      <CippMaintenanceBanner alert={maintenanceAlert} />
      <CippImpersonationBanner />
      {hideSidebar === false && (
        <>
          <TopNav onNavOpen={mobileNav.handleOpen} openNav={mobileNav.open} />
          {navCollapsed && (
            <MobileNav
              items={menuItems}
              onClose={mobileNav.handleClose}
              onOpen={mobileNav.handleOpen}
              open={mobileNav.open}
            />
          )}
          {!navCollapsed && (
            <SideNav
              items={menuItems}
              onPin={handleNavPin}
              pinned={!!settings.pinNav}
            />
          )}
        </>
      )}
      <LayoutRoot
        sx={{
          // same gate as the side nav above, padding for chrome that isn't there is a dead gutter
          pl: {
            lg: (hideSidebar ? '0' : offset) + 'px',
          },
        }}
      >
        <LayoutContainer>
          <SubscriptionEndedDialog
            hostedSubscriptionEnded={currentRole.data?.hostedSubscriptionEnded}
          />
          <FailedPaymentDialog
            hostedFailedPayments={currentRole.data?.hostedFailedPayments}
          />
          <LegacyInfrastructureDialog alert={blockingAlert} />
          <SsoMigrationDialog meData={currentRole.data} />
          <ForcedSsoMigrationDialog />
          {(isMultiTenant(currentTenant) ||
            urlTenant === 'AllTenants' ||
            !!urlGroup ||
            !currentTenant) &&
          !allTenantsSupport ? (
            <Stack>
              {showBreadcrumb && <CippBreadcrumbNav withRail />}
              <CippErrorState
                title="Pick a tenant"
                description="This page works on one tenant at a time. Choose a tenant from the tenant selector to continue."
                imageUrl="/cippy-404.png"
              />
            </Stack>
          ) : usesTenant &&
            (!!urlGroup || (!urlTenant && isTenantGroup(currentTenant))) &&
            !tenantGroupSupport ? (
            <Stack>
              {showBreadcrumb && <CippBreadcrumbNav withRail />}
              <CippErrorState
                title="Pick a tenant or All Tenants"
                description="This page can't show a tenant group. Choose a tenant or All Tenants from the tenant selector to continue."
                imageUrl="/cippy-404.png"
              />
            </Stack>
          ) : urlTenantUnavailable ? (
            <Stack>
              {showBreadcrumb && <CippBreadcrumbNav withRail />}
              <CippErrorState
                title="Tenant not available"
                description={`You don't have access to ${urlTenant}, or CIPP doesn't manage it. Pick another tenant from the tenant selector.`}
                imageUrl="/cippy-401.png"
                actionText="Return to Home"
                actionHref="/"
              />
            </Stack>
          ) : urlGroupUnavailable ? (
            <Stack>
              {showBreadcrumb && <CippBreadcrumbNav withRail />}
              <CippErrorState
                title="Tenant group not available"
                description="You don't have access to this tenant group, or it no longer exists. Pick a tenant or another group from the tenant selector."
                imageUrl="/cippy-401.png"
                actionText="Return to Home"
                actionHref="/"
              />
            </Stack>
          ) : urlTenantPending ? null : (
            <Stack>
              {/* The nav carries its own rail chrome (gutter + divider) so that when it
                  renders nothing — a single crumb on a phone — no hairline is left behind. */}
              {showBreadcrumb && <CippBreadcrumbNav withRail />}
              {pageSettings ? (
                <SettingsContext.Provider value={pageSettings}>{children}</SettingsContext.Provider>
              ) : (
                children
              )}
            </Stack>
          )}
          <Footer />
        </LayoutContainer>
      </LayoutRoot>
    </>
  )
}
