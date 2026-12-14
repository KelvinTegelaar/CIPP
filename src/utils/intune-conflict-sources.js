const TEMPLATE_STANDARDS = ['IntuneTemplate', 'IntuneTemplatePackage']

// Older templates have no Type: keep those holding catalog settings
export const isCatalogTemplate = (template) =>
  template?.Type
    ? template.Type === 'Catalog'
    : `${template?.RAWJson}`.includes('settingInstance')

const selected = (variable) => variable?.value ?? variable

const templateConfigs = (baseline) =>
  (baseline?.stages ?? []).flatMap((stage) =>
    (stage?.standardsConfig ?? []).filter((config) =>
      TEMPLATE_STANDARDS.includes(config?.standard)
    )
  )

export const hasIntuneTemplates = (baseline) =>
  templateConfigs(baseline).length > 0

// GUIDs of every Intune template a baseline deploys, across all of its stages
export const baselineTemplateIds = (baseline, packages = []) =>
  templateConfigs(baseline).flatMap((config) => {
    if (config.standard === 'IntuneTemplate') {
      return [selected(config.variables?.intuneTemplate)]
    }
    const name = `${selected(config.variables?.intuneTemplatePackage)}`
    const match = packages.find(
      (item) => `${item.value}`.toLowerCase() === name.toLowerCase()
    )
    return (match?.templates ?? []).map((template) => template.GUID)
  })

// Splits template GUIDs into the ones the conflict check can compare and the rest
export const splitCheckable = (ids, templates = []) => {
  const byId = new Map(templates.map((template) => [template.GUID, template]))
  const unique = [...new Set(ids)]
  const found = unique
    .map((id) => byId.get(id))
    .filter((template) => !!template)
  return {
    missing: unique.length - found.length,
    checkable: found.filter(isCatalogTemplate),
    skipped: found.filter((template) => !isCatalogTemplate(template)),
  }
}
