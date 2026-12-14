import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const state = vi.hoisted(() => ({ search: '', currentTenant: 'AllTenants' }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/tenant/conditional/list-policies',
  useSearchParams: () => new URLSearchParams(state.search),
}))
vi.mock('react-redux', () => ({ useDispatch: () => () => {} }))
vi.mock('../../src/hooks/use-settings', () => ({
  useSettings: () => ({
    currentTenant: state.currentTenant,
    handleUpdate: () => {},
  }),
}))
vi.mock('../../src/hooks/use-breakpoint', async (importOriginal) => ({
  ...(await importOriginal()),
  useIsMobileLayout: () => false,
}))

const tenants = vi.hoisted(() => ({
  isSuccess: true,
  isError: false,
  data: [
    { defaultDomainName: 'AllTenants', customerId: 'AllTenants' },
    { defaultDomainName: 'contoso.com', customerId: 'c1' },
  ],
}))
const idle = vi.hoisted(() => ({
  isSuccess: false,
  isError: false,
  isFetching: false,
  data: undefined,
}))
vi.mock('../../src/api/ApiCall', () => ({
  ApiGetCall: ({ queryKey }) =>
    queryKey === 'TenantSelector' ? tenants : idle,
}))

vi.mock('../../src/layouts/footer', () => ({ Footer: () => null }))
vi.mock('../../src/layouts/mobile-nav', () => ({ MobileNav: () => null }))
vi.mock('../../src/layouts/side-nav', () => ({ SideNav: () => null }))
vi.mock('../../src/layouts/top-nav', () => ({ TopNav: () => null }))
vi.mock('../../src/components/CippComponents/CippBreadcrumbNav', () => ({
  CippBreadcrumbNav: () => null,
}))
vi.mock('../../src/components/CippComponents/SsoMigrationDialog', () => ({
  SsoMigrationDialog: () => null,
}))
vi.mock('../../src/components/CippComponents/ForcedSsoMigrationDialog', () => ({
  ForcedSsoMigrationDialog: () => null,
}))
vi.mock('../../src/components/CippComponents/SubscriptionEndedDialog', () => ({
  SubscriptionEndedDialog: () => null,
}))
vi.mock('../../src/components/CippComponents/FailedPaymentDialog', () => ({
  FailedPaymentDialog: () => null,
}))
vi.mock(
  '../../src/components/CippComponents/LegacyInfrastructureDialog',
  () => ({
    LegacyInfrastructureDialog: () => null,
  })
)
vi.mock('../../src/components/CippComponents/CippMaintenanceBanner', () => ({
  CippMaintenanceBanner: () => null,
}))
vi.mock('../../src/components/CippComponents/CippImpersonationBanner', () => ({
  CippImpersonationBanner: () => null,
}))

import { Layout } from '../../src/layouts/index'

const page = () => (
  <Layout tenantGroupSupport>
    <p>page content</p>
  </Layout>
)

describe('Layout URL tenant gate', () => {
  beforeEach(() => {
    state.search = ''
    state.currentTenant = 'AllTenants'
  })

  it('keeps the page when a row action scopes the selection to its tenant', () => {
    state.search = 'tenantFilter=AllTenants'
    const view = render(page())
    expect(screen.getByText('page content')).toBeInTheDocument()

    state.currentTenant = 'contoso.com'
    view.rerender(page())
    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('waits for a deep-linked tenant before rendering the page', () => {
    state.search = 'tenantFilter=contoso.com'
    const view = render(page())
    expect(screen.queryByText('page content')).toBeNull()

    state.currentTenant = 'contoso.com'
    view.rerender(page())
    expect(screen.getByText('page content')).toBeInTheDocument()
  })

  it('waits again when the URL moves to another tenant', () => {
    state.search = 'tenantFilter=AllTenants'
    const view = render(page())
    expect(screen.getByText('page content')).toBeInTheDocument()

    state.search = 'tenantFilter=contoso.com'
    view.rerender(page())
    expect(screen.queryByText('page content')).toBeNull()
  })
})
