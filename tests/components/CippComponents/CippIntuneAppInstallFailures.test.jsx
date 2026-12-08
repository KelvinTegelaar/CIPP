import { screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { renderWithTheme } from '../../test-utils'
import {
  CippAppInstallFailureHelp,
  lookupInstallError,
} from '../../../src/components/CippComponents/CippIntuneAppInstallFailures.jsx'
import installErrors from '../../../src/data/intuneAppInstallErrors.json'

it('finds a code whatever its casing and returns nothing for an unknown or missing one', () => {
  expect(lookupInstallError('0x87D1041C').meaning).toMatch(/not detected/)
  expect(lookupInstallError(' 0x87d1041c ')).toBe(
    lookupInstallError('0x87D1041C')
  )
  expect(lookupInstallError('0xDEADBEEF')).toBeUndefined()
  expect(lookupInstallError(null)).toBeUndefined()
})

it('keys every entry in lower case with a meaning and a next step', () => {
  for (const [code, entry] of Object.entries(installErrors)) {
    expect(code).toMatch(/^0x[0-9a-f]{8}$/)
    expect(entry.meaning).toBeTruthy()
    expect(entry.nextStep).toBeTruthy()
  }
})

it('explains a known code and links to the app in Intune', () => {
  renderWithTheme(
    <CippAppInstallFailureHelp
      row={{
        Tenant: 'a.com',
        appId: 'app-1',
        errorCode: '0x80070643',
        errorText: 'Fatal error during installation',
      }}
    />
  )

  expect(screen.getByText('0x80070643')).toBeInTheDocument()
  expect(screen.getByText(/Windows Installer error 1603/)).toBeInTheDocument()
  expect(
    screen.getByRole('link', { name: 'Open the app in Intune' })
  ).toHaveAttribute(
    'href',
    expect.stringContaining('intune.microsoft.com/a.com/')
  )
})

it('says so when Intune gave no code, and points an unknown code at the reference', () => {
  const { unmount } = renderWithTheme(
    <CippAppInstallFailureHelp row={{ errorCode: '' }} />
  )
  expect(screen.getByText('No error reported by Intune')).toBeInTheDocument()
  expect(screen.getByText(/gave no error code/)).toBeInTheDocument()
  unmount()

  renderWithTheme(
    <CippAppInstallFailureHelp row={{ errorCode: '0xDEADBEEF' }} />
  )
  expect(screen.getByText(/no advice for this code yet/)).toBeInTheDocument()
  expect(
    screen.getByRole('link', {
      name: 'Intune app installation error reference',
    })
  ).toBeInTheDocument()
})
