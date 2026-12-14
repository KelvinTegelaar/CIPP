import { describe, expect, it } from 'vitest'
import { formatCleanupJobTime } from '../../src/utils/storage-cleanup-opportunities'

describe('formatCleanupJobTime', () => {
  it('reads the SharePoint value as UTC', () => {
    expect(formatCleanupJobTime('12/04/2026 09:49:28')).toBe(
      new Date('2026-12-04T09:49:28Z').toLocaleString()
    )
  })

  it('returns null for a job that has not finished', () => {
    expect(formatCleanupJobTime('01/01/0001 00:00:00')).toBeNull()
    expect(formatCleanupJobTime('')).toBeNull()
    expect(formatCleanupJobTime(undefined)).toBeNull()
  })
})
