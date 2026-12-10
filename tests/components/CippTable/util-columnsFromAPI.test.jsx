import { utilColumnsFromAPI, resolveSimpleColumnVariables } from '../../../src/components/CippTable/util-columnsFromAPI'

describe('utilColumnsFromAPI', () => {
  it('generates columns from simple flat data', () => {
    const data = [
      { displayName: 'Alice Smith', mail: 'alice@contoso.com', department: 'IT' },
      { displayName: 'Bob Johnson', mail: 'bob@contoso.com', department: 'Sales' },
    ]
    const columns = utilColumnsFromAPI(data)
    const ids = columns.map((c) => c.id)
    expect(ids).toContain('displayName')
    expect(ids).toContain('mail')
    expect(ids).toContain('department')
  })

  it('types a Yes/No column from a row past the sample when the sample has no value', () => {
    const data = Array.from({ length: 60 }, (_, index) => ({
      MFARegistration: index === 55 ? false : null,
    }))

    const column = utilColumnsFromAPI(data).find((c) => c.id === 'MFARegistration')

    expect(column.filterVariant).toBe('select')
    expect(column.filterFn).toBe('booleanEquals')
  })

  it('includes assigned license filter options found after the heuristic sample', () => {
    const businessPremiumSku = 'cbdc14ab-d96c-4c30-b9f4-6ada7cdc1d46'
    const data = Array.from({ length: 51 }, (_, index) => ({
      assignedLicenses: index === 50 ? [{ skuId: businessPremiumSku }] : [],
    }))

    const licenseColumn = utilColumnsFromAPI(data).find(
      (column) => column.id === 'assignedLicenses'
    )

    expect(licenseColumn.filterSelectOptions).toContainEqual({
      label: 'Microsoft 365 Business Premium',
      value: businessPremiumSku,
    })
  })

  it('sorts object-array columns by item count but leaves string arrays alone', () => {
    const data = [
      { Members: [], proxyAddresses: ['SMTP:a@contoso.com'] },
      { Members: [{ id: '1', displayName: 'Alice' }], proxyAddresses: ['SMTP:b@contoso.com'] },
    ]
    const columns = utilColumnsFromAPI(data)
    expect(columns.find((c) => c.id === 'Members').sortingFn).toBe('arrayLength')
    expect(columns.find((c) => c.id === 'proxyAddresses').sortingFn).toBeUndefined()
  })

  it('sizes date columns by the rendered date, not the Date text the formatter returns', () => {
    // ListJITAdminRequests shape: unix-second window plus an ISO request time
    const data = [
      {
        Reason: 'Patching',
        StartDate: 1791590400,
        EndDate: 1791676800,
        RequestedAt: '2026-10-08T01:02:03.0000000Z',
      },
    ]
    const columns = utilColumnsFromAPI(data)
    const size = (id) => columns.find((column) => column.id === id).size

    expect(size('EndDate')).toBe(size('StartDate'))
    expect(size('RequestedAt')).toBeLessThan(250)
  })

  it('renders exact dates in date cells when asked, keeping the Never label', () => {
    const data = [{ createdDateTime: '2026-10-08T01:02:03Z' }, { createdDateTime: 0 }]
    const cell = (absoluteDates, row) =>
      utilColumnsFromAPI(data, null, absoluteDates)
        .find((column) => column.id === 'createdDateTime')
        .Cell({ row: { original: row } })

    expect(cell(true, data[0])).toBe(new Date('2026-10-08T01:02:03Z').toLocaleString())
    expect(cell(false, data[0])).not.toBe(cell(true, data[0]))
    expect(cell(true, data[1])).toEqual(cell(false, data[1]))
  })

  it('generates columns for nested object properties', () => {
    const data = [
      { info: { city: 'Seattle', state: 'WA' }, name: 'Test' },
    ]
    const columns = utilColumnsFromAPI(data)
    const ids = columns.map((c) => c.id)
    expect(ids).toContain('info.city')
    expect(ids).toContain('info.state')
  })

  it('shows tenant names in tenant columns only when a name map is given', () => {
    const data = [
      { Tenant: 'Contoso.onmicrosoft.com', Tenants: ['contoso.onmicrosoft.com', 'unknown.com'], mail: 'contoso.onmicrosoft.com' },
    ]
    const names = new Map([['contoso.onmicrosoft.com', 'Contoso Billing']])
    const value = (columns, id) => columns.find((c) => c.id === id).accessorFn(data[0])

    const named = utilColumnsFromAPI(data, names)
    expect(value(named, 'Tenant')).toBe('Contoso Billing')
    expect(value(named, 'Tenants')).toBe('Contoso Billing, unknown.com')
    expect(value(named, 'mail')).toBe('contoso.onmicrosoft.com')
    expect(value(utilColumnsFromAPI(data), 'Tenant')).toBe('Contoso.onmicrosoft.com')

    const byId = [{ TenantId: 'AAAA-1111', tenantId: 'unknown-id' }]
    const idColumns = utilColumnsFromAPI(byId, new Map([['aaaa-1111', 'Contoso Billing']]))
    expect(idColumns.find((c) => c.id === 'TenantId').accessorFn(byId[0])).toBe('Contoso Billing')
    expect(idColumns.find((c) => c.id === 'tenantId').accessorFn(byId[0])).toBe('unknown-id')

    const picked = [{ Tenant: { label: 'contoso.onmicrosoft.com', value: 'contoso.onmicrosoft.com', type: 'Tenant' } }]
    expect(utilColumnsFromAPI(picked, names)[0].accessorFn(picked[0])).toBe('Contoso Billing')
  })

  it('returns empty array for empty data', () => {
    const columns = utilColumnsFromAPI([])
    expect(columns).toEqual([])
  })

  it('handles null/undefined values in data', () => {
    const data = [
      { name: 'Alice', email: null },
      { name: 'Bob', email: 'bob@test.com' },
    ]
    const columns = utilColumnsFromAPI(data)
    const ids = columns.map((c) => c.id)
    expect(ids).toContain('name')
    expect(ids).toContain('email')
  })

  it('accessorFn resolves nested paths through formatting', () => {
    const data = [{ info: { city: 'Seattle' } }]
    const columns = utilColumnsFromAPI(data)
    const cityColumn = columns.find((c) => c.id === 'info.city')
    expect(cityColumn).toBeDefined()
    expect(cityColumn.accessorFn({ info: { city: 'Seattle' } })).toBe('Seattle')
    expect(cityColumn.accessorFn({})).toBe('No data')
  })

  it('each column has required MRT properties', () => {
    const data = [{ displayName: 'Alice', accountEnabled: true }]
    const columns = utilColumnsFromAPI(data)
    for (const col of columns) {
      expect(col).toHaveProperty('id')
      expect(col).toHaveProperty('header')
      expect(col).toHaveProperty('accessorFn')
    }
  })
})

describe('resolveSimpleColumnVariables', () => {
  it('returns columns as-is when no variables present', () => {
    const columns = ['displayName', 'mail', 'department']
    const result = resolveSimpleColumnVariables(columns, [])
    expect(result).toEqual(['displayName', 'mail', 'department'])
  })

  it('returns empty array for empty input', () => {
    const result = resolveSimpleColumnVariables([], [])
    expect(result).toEqual([])
  })

  it('resolves %cippuserschema% to the first _cippUser property', () => {
    const data = [
      { displayName: 'Alice', extension_abc123_cippUser: 'alice@contoso.com' },
    ]
    const result = resolveSimpleColumnVariables(['displayName', '%cippuserschema%'], data)
    expect(result).toEqual(['displayName', 'extension_abc123_cippUser'])
  })

  it('falls back to literal name when no _cippUser property exists', () => {
    const data = [{ displayName: 'Alice' }]
    const result = resolveSimpleColumnVariables(['%cippuserschema%'], data)
    expect(result).toEqual(['cippuserschema'])
  })
})
