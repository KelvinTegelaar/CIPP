import React from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import {
  CippSharePointQuotaCard,
  formatStorage,
} from '../../../src/components/CippCards/CippSharePointQuotaCard'

const state = vi.hoisted(() => ({ tenant: 'contoso.com', calls: [], response: {} }))
vi.mock('../../../src/api/ApiCall', () => ({
  ApiGetCall: (props) => {
    state.calls.push(props)
    return { isFetching: false, refetch: state.refetch, ...state.response }
  },
}))
vi.mock('../../../src/hooks/use-settings', () => ({
  useSettings: () => ({ currentTenant: state.tenant }),
}))
vi.mock('../../../src/hooks/use-permissions', () => ({
  usePermissions: () => ({ checkPermissions: () => true }),
}))
vi.mock('../../../src/components/CippTable/CippDataTable', () => ({
  CippDataTable: ({ title }) => <div>{title} table</div>,
}))

const lastCall = () => state.calls[state.calls.length - 1]

describe('CippSharePointQuotaCard', () => {
  beforeEach(() => {
    state.tenant = 'contoso.com'
    state.calls = []
    state.refetch = vi.fn(() => Promise.resolve())
    state.response = { data: { GeoUsedStorageMB: 250, TenantStorageMB: 1000 } }
  })

  it('reads the report cache by default, under the key the dashboard shares', () => {
    render(<CippSharePointQuotaCard />)

    expect(lastCall().data).toEqual({ tenantFilter: 'contoso.com' })
    expect(lastCall().queryKey).toBe('contoso.com-ListSharepointQuota')
    expect(screen.getByText('Used 250 MB')).toBeInTheDocument()
  })

  it('labels the pool as the quota and rolls large figures up', () => {
    state.response = { data: { GeoUsedStorageMB: 512000, TenantStorageMB: 1048576 } }
    render(<CippSharePointQuotaCard />)

    expect(screen.getByText('Quota 1.00 TB')).toBeInTheDocument()
    expect(screen.getByText('Free 524.00 GB')).toBeInTheDocument()
    expect(screen.queryByText(/^Total /)).not.toBeInTheDocument()
  })

  it('shows how far over quota a tenant is instead of negative megabytes', () => {
    state.response = { data: { GeoUsedStorageMB: 5421137, TenantStorageMB: 3502244 } }
    render(<CippSharePointQuotaCard />)

    expect(screen.getByText('Over quota by 1.83 TB')).toBeInTheDocument()
    expect(screen.queryByText(/^Free /)).not.toBeInTheDocument()
    expect(formatStorage(-1917512)).toBe('-1.83 TB')
    expect(formatStorage(-2048)).toBe('-2.00 GB')
  })

  it('asks for live figures under a separate key in live mode', () => {
    render(<CippSharePointQuotaCard live />)

    expect(lastCall().data).toEqual({ tenantFilter: 'contoso.com', live: true })
    expect(lastCall().queryKey).toBe('contoso.com-ListSharepointQuota-live')
  })

  it('stays on the report cache for All Tenants even in live mode', () => {
    state.tenant = 'AllTenants'
    state.response = { data: [] }
    render(<CippSharePointQuotaCard live />)

    expect(lastCall().data).not.toHaveProperty('live')
    expect(lastCall().queryKey).toBe('AllTenants-ListSharepointQuota')
  })

  it('reloads once after a sync or refresh, skipping the response cache for that request only', async () => {
    const { rerender } = render(<CippSharePointQuotaCard />)
    let sentWith
    state.refetch.mockImplementation(() => {
      sentWith = lastCall().data
      return Promise.resolve()
    })
    rerender(<CippSharePointQuotaCard refreshCount={1} />)

    expect(state.refetch).toHaveBeenCalledTimes(1)
    expect(sentWith).toEqual({ tenantFilter: 'contoso.com', InvalidateCIPPCache: true })
    expect(lastCall().queryKey).toBe('contoso.com-ListSharepointQuota')
    await waitFor(() => expect(lastCall().data).toEqual({ tenantFilter: 'contoso.com' }))
    expect(state.refetch).toHaveBeenCalledTimes(1)
  })

  it('does not reload or skip the cache when mounted with an earlier refresh count', () => {
    render(<CippSharePointQuotaCard refreshCount={3} />)

    expect(state.refetch).not.toHaveBeenCalled()
    expect(lastCall().data).toEqual({ tenantFilter: 'contoso.com' })
  })
})
