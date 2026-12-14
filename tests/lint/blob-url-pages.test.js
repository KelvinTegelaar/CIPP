import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

// A blob URL belongs to CIPP's own address, so a file opened from one as a page of its own is
// treated by the browser as part of CIPP. Files are downloaded or shown inside the page instead.
// This walks src/ and fails on a file that builds a blob URL and also opens an empty window or
// sends a window to a new address.

const SRC = path.resolve(__dirname, '../../src')

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return walk(full)
    return /\.(js|jsx)$/.test(entry.name) ? [full] : []
  })

describe('blob URLs', () => {
  it('are never opened as a page of their own', () => {
    const offenders = walk(SRC).flatMap((file) => {
      const source = fs.readFileSync(file, 'utf8')
      if (!source.includes('createObjectURL')) return []
      return source
        .split('\n')
        .flatMap((line, index) =>
          /window\.open\(\s*\)|\.location\.href\s*=[^=]/.test(line)
            ? [`${path.relative(SRC, file)}:${index + 1}`]
            : []
        )
    })

    expect(offenders).toEqual([])
  })
})
