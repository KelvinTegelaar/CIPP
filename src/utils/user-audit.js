// Directory audit events where the user is the target of a change or the one who made it.
export const buildUserAuditFilter = (userId, days) => {
  const start = new Date(Date.now() - days * 86400000)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
  const id = String(userId).replace(/'/g, "''")
  return `activityDateTime ge ${start} and (targetResources/any(s:s/id eq '${id}') or initiatedBy/user/id eq '${id}')`
}

// Graph stores each side of a change as JSON text ('"Sales"', '["a","b"]').
const readAuditValue = (value) => {
  if (value === null || value === undefined || value === '') return ''
  try {
    return [JSON.parse(value)]
      .flat()
      .filter((item) => item !== null)
      .map((item) =>
        typeof item === 'object' ? JSON.stringify(item) : String(item)
      )
      .join(', ')
  } catch {
    return String(value)
  }
}

const targetName = (target) =>
  target?.userPrincipalName || target?.displayName || target?.id || ''

export const getUserAuditChanges = (event) =>
  (event?.targetResources ?? []).flatMap((target) =>
    (target?.modifiedProperties ?? []).map((property) => ({
      target: targetName(target),
      property: property.displayName,
      oldValue: readAuditValue(property.oldValue),
      newValue: readAuditValue(property.newValue),
    }))
  )

export const toUserAuditRow = (event, userId) => {
  const id = String(userId ?? '').toLowerCase()
  const targets = event?.targetResources ?? []
  const isTarget = targets.some(
    (target) => String(target?.id ?? '').toLowerCase() === id
  )
  const isInitiator =
    String(event?.initiatedBy?.user?.id ?? '').toLowerCase() === id
  return {
    ...event,
    Relation:
      isTarget && isInitiator ? 'Both' : isInitiator ? 'Initiator' : 'Target',
    InitiatedBy:
      event?.initiatedBy?.user?.userPrincipalName ||
      event?.initiatedBy?.user?.displayName ||
      event?.initiatedBy?.app?.displayName ||
      'Unknown',
    Target: targets.map(targetName).filter(Boolean).join(', '),
  }
}
