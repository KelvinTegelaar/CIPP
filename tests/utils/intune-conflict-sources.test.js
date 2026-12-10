import { describe, it, expect } from 'vitest'
import {
  baselineTemplateIds,
  hasIntuneTemplates,
  isCatalogTemplate,
  splitCheckable,
} from '../../src/utils/intune-conflict-sources'

const templates = [
  { GUID: 'cat-1', Displayname: 'Catalog one', Type: 'Catalog' },
  { GUID: 'cat-2', Displayname: 'Catalog two', Type: 'Catalog' },
  { GUID: 'old-1', Displayname: 'Untyped', RAWJson: '{"settingInstance":{}}' },
  { GUID: 'dev-1', Displayname: 'Device config', Type: 'Device' },
  { GUID: 'adm-1', Displayname: 'Admin template', Type: 'Admin' },
]
const packages = [
  { value: 'Windows', templates: [{ GUID: 'cat-2' }, { GUID: 'dev-1' }] },
]
const baseline = {
  stages: [
    {
      standardsConfig: [
        { standard: 'laps', variables: null },
        {
          standard: 'IntuneTemplate',
          variables: {
            intuneTemplate: { label: 'Catalog one', value: 'cat-1' },
          },
        },
      ],
    },
    {
      standardsConfig: [
        { standard: 'IntuneTemplate', variables: { intuneTemplate: 'adm-1' } },
        {
          standard: 'IntuneTemplatePackage',
          variables: { intuneTemplatePackage: { value: 'windows' } },
        },
      ],
    },
  ],
}

describe('isCatalogTemplate', () => {
  it('goes by Type, and by the stored settings when Type is missing', () => {
    expect(templates.map(isCatalogTemplate)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ])
    expect(
      isCatalogTemplate({ GUID: 'x', RAWJson: '{"omaSettings":[]}' })
    ).toBe(false)
  })
})

describe('baselineTemplateIds', () => {
  it('collects templates and package members from every stage', () => {
    expect(baselineTemplateIds(baseline, packages)).toEqual([
      'cat-1',
      'adm-1',
      'cat-2',
      'dev-1',
    ])
  })

  it('yields nothing for a package that no longer exists', () => {
    expect(baselineTemplateIds(baseline, [])).toEqual(['cat-1', 'adm-1'])
  })
})

describe('hasIntuneTemplates', () => {
  it('is true only for a baseline holding Intune template standards', () => {
    expect(hasIntuneTemplates(baseline)).toBe(true)
    expect(
      hasIntuneTemplates({
        stages: [{ standardsConfig: [{ standard: 'laps' }] }],
      })
    ).toBe(false)
    expect(hasIntuneTemplates({})).toBe(false)
  })
})

describe('splitCheckable', () => {
  it('separates catalog templates from the ones that cannot be checked', () => {
    const { checkable, skipped, missing } = splitCheckable(
      [...baselineTemplateIds(baseline, packages), 'cat-1', 'deleted'],
      templates
    )
    expect(checkable.map((template) => template.GUID)).toEqual([
      'cat-1',
      'cat-2',
    ])
    expect(skipped.map((template) => template.GUID)).toEqual(['adm-1', 'dev-1'])
    expect(missing).toBe(1)
  })
})
