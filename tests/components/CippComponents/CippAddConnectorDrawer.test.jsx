import { describe, expect, it, vi } from 'vitest'

vi.mock('../../../src/utils/get-cipp-formatting', () => ({
  getCippFormatting: (value) => value,
}))
vi.mock('../../../src/utils/get-cipp-translation', () => ({
  getCippTranslation: (key) => `t:${key}`,
}))

import { toPreviewItems } from '../../../src/components/CippComponents/CippAddConnectorDrawer'

describe('toPreviewItems', () => {
  it('lists the settings a template will create, without the GUID or empty values', () => {
    const { items, invalid } = toPreviewItems(
      JSON.stringify({
        name: 'Inbound from gateway',
        cippconnectortype: 'Inbound',
        GUID: 'abc',
        EFSkipLastIP: true,
        RequireTls: false,
        EFSkipIPs: [],
        Comment: '',
        TlsSenderCertificateName: null,
        SenderDomains: ['contoso.com'],
      })
    )
    expect(invalid).toBeUndefined()
    expect(items).toEqual([
      { label: 'Name', value: 'Inbound from gateway' },
      { label: 'Direction', value: 'Inbound' },
      { label: 't:EFSkipLastIP', value: true },
      { label: 't:RequireTls', value: false },
      { label: 't:SenderDomains', value: ['contoso.com'] },
    ])
  })

  it('flags text that is not a JSON object', () => {
    expect(toPreviewItems('{ not json').invalid).toBe(true)
    expect(toPreviewItems('[1, 2]').invalid).toBe(true)
  })

  it('returns nothing for an empty box', () => {
    expect(toPreviewItems('')).toEqual({ items: [] })
    expect(toPreviewItems(undefined)).toEqual({ items: [] })
  })
})
