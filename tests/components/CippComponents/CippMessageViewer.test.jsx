import React from 'react'
import { fireEvent, screen, within } from '@testing-library/react'
import { renderWithProviders } from '../../test-utils'
import { CippMessageViewer } from '../../../src/components/CippComponents/CippMessageViewer'
import {
  quarantineTnefMessage,
  tnefBytes,
} from '../../mocks/quarantine-tnef-message'
import TimeAgo from 'javascript-time-ago'
import en from 'javascript-time-ago/locale/en'

try {
  TimeAgo.addDefaultLocale(en)
} catch (e) {
  /* already added */
}

const eml = [
  'From: Sender <sender@contoso.example>',
  'To: User <user@fabrikam.example>',
  'Subject: Statement',
  'Date: Thu, 10 Sep 2026 10:00:00 +0000',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain; charset="utf-8"',
  '',
  'See attached.',
  '--b1',
  'Content-Type: application/pdf; name="=?Windows-1252?Q?2024.11.08_-_Statement_of_Account.pdf?="',
  'Content-Disposition: attachment;',
  ' filename="=?Windows-1252?Q?2024.11.08_-_Statement_of_Account.pdf?="',
  'Content-Transfer-Encoding: base64',
  '',
  'JVBERi0xLjQK',
  '--b1',
  'Content-Type: image/png; name="image001.png"',
  'Content-Disposition: inline; filename="image001.png"',
  'Content-Transfer-Encoding: base64',
  '',
  'iVBORw0KGgo=',
  '--b1--',
  '',
].join('\r\n')

describe('CippMessageViewer attachments', () => {
  it('shows decoded file names in a wrapping row', async () => {
    renderWithProviders(<CippMessageViewer emailSource={eml} />)

    const decoded = await screen.findByText('2024.11.08 - Statement of Account.pdf')
    expect(decoded).toBeInTheDocument()
    expect(screen.queryByText(/=\?Windows-1252\?/)).toBeNull()

    const button = decoded.closest('button')
    expect(button).not.toBeNull()
    expect(getComputedStyle(button.parentElement).flexWrap).toBe('wrap')
    expect(screen.getByText('image001.png').closest('button')).toBeInTheDocument()
  })
})

const base64 = (text) => btoa(text)
const messageWith = (attachmentHeaders, content) =>
  [
    'From: Sender <sender@contoso.example>',
    'To: User <user@fabrikam.example>',
    'Subject: Statement',
    'Date: Thu, 10 Sep 2026 10:00:00 +0000',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/plain; charset="utf-8"',
    '',
    'See attached.',
    '--b1',
    ...attachmentHeaders,
    'Content-Transfer-Encoding: base64',
    '',
    base64(content),
    '--b1--',
    '',
  ].join('\r\n')

const pageSource = '<html><body><h1>Attached page</h1></body></html>'
const forwarded = [
  'From: Other <other@contoso.example>',
  'Subject: Forwarded statement',
  '',
  'Inner text.',
  '',
].join('\r\n')

describe('CippMessageViewer attachment actions', () => {
  let open
  let anchorClick

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:attachment')
    URL.revokeObjectURL = vi.fn()
    open = vi.spyOn(window, 'open').mockReturnValue({ location: {} })
    anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const openMenu = async (name) => {
    fireEvent.click((await screen.findByText(name)).closest('button'))
    return within(await screen.findByRole('menu'))
  }

  it.each([
    ['application/xhtml+xml; name="context.xhtml"', 'context.xhtml'],
    ['image/svg+xml; name="logo.svg"', 'logo.svg'],
    ['application/xml; name="text.xml"', 'text.xml'],
    ['application/octet-stream; name="statement.pdf"', 'statement.pdf'],
  ])('offers only Download for %s', async (contentType, name) => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={messageWith([`Content-Type: ${contentType}`], pageSource)}
      />
    )

    const menu = await openMenu(name)
    expect(menu.queryByText('View')).toBeNull()

    fireEvent.click(menu.getByText('Download'))
    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(anchorClick.mock.contexts[0].download).toBe(name)
    expect(open).not.toHaveBeenCalled()
  })

  it.each([
    ['Text/HTML; name="pdf.html"', 'pdf.html'],
    ['text/xml; name="feed.xml"', 'feed.xml'],
  ])('shows %s as its source text', async (contentType, name) => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={messageWith([`Content-Type: ${contentType}`], pageSource)}
      />
    )

    fireEvent.click((await openMenu(name)).getByText('View'))
    expect(open).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText(/Attached page/)).toBeInTheDocument()
    expect(dialog.querySelector('h1, iframe, object, embed')).toBeNull()
  })

  it('previews an image inside the dialog', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={messageWith(
          ['Content-Type: Image/PNG; name="chart.png"'],
          'png'
        )}
      />
    )

    fireEvent.click((await openMenu('chart.png')).getByText('View'))

    const image = within(await screen.findByRole('dialog')).getByRole('img')
    expect(image).toHaveAttribute('src', 'blob:attachment')
    expect(open).not.toHaveBeenCalled()
  })

  it('previews a PDF inside the dialog', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={messageWith(
          ['Content-Type: Application/PDF; name="statement.pdf"'],
          '%PDF-1.4'
        )}
      />
    )

    fireEvent.click((await openMenu('statement.pdf')).getByText('View'))
    expect(open).not.toHaveBeenCalled()

    const dialog = await screen.findByRole('dialog')
    expect(dialog.querySelector('object')).toHaveAttribute(
      'data',
      'blob:attachment'
    )
    expect(URL.createObjectURL.mock.calls.map(([blob]) => blob.type)).toContain(
      'application/pdf'
    )
  })

  it('opens an attached message in a nested viewer', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={messageWith(
          [
            'Content-Type: Message/RFC822; name="forwarded.eml"',
            'Content-Disposition: attachment; filename="forwarded.eml"',
          ],
          forwarded
        )}
      />
    )

    fireEvent.click((await openMenu('forwarded.eml')).getByText('View'))

    const dialog = await screen.findByRole('dialog')
    expect(
      await within(dialog).findByText('Forwarded statement')
    ).toBeInTheDocument()
    expect(open).not.toHaveBeenCalled()
  })
})

const htmlMessage = (body, parts = []) =>
  [
    'From: Sender <sender@contoso.example>',
    'To: User <user@fabrikam.example>',
    'Subject: Statement',
    'Date: Thu, 10 Sep 2026 10:00:00 +0000',
    'MIME-Version: 1.0',
    'Content-Type: multipart/related; boundary="b1"',
    '',
    '--b1',
    'Content-Type: text/html; charset="utf-8"',
    '',
    body,
    ...parts,
    '--b1--',
    '',
  ].join('\r\n')

describe('CippMessageViewer message body', () => {
  it('renders the text of a message without its style sheet and form fields', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={htmlMessage(
          '<p>Quarterly statement</p><style>p{color:red}</style>' +
            '<div style="color: blue"><form action="https://contoso.example/">' +
            '<input name="user"><select><option>One</option></select>' +
            '<textarea>Notes</textarea><button type="submit">Send</button>' +
            '</form></div>'
        )}
      />
    )

    const body = (await screen.findByText('Quarterly statement')).parentElement
    expect(
      body.querySelector('style, form, input, select, textarea, button')
    ).toBeNull()
    expect(body.querySelector('div').style.color).toBe('blue')
    expect(within(body).getByText(/Send/)).toBeInTheDocument()
  })

  it('shows an inline image whose Content-ID has no angle brackets', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={htmlMessage('<p>Logo below</p><img src="cid:img1@x">', [
          '--b1',
          'Content-Type: image/png; name="logo.png"',
          'Content-ID: img1@x',
          'Content-Disposition: inline',
          'Content-Transfer-Encoding: base64',
          '',
          'iVBORw0KGgo=',
        ])}
      />
    )

    const body = (await screen.findByText('Logo below')).parentElement
    expect(body.querySelector('img')).toHaveAttribute(
      'src',
      'data:image/png;base64,iVBORw0KGgo='
    )
  })
})

const tnefBase64 = btoa(String.fromCharCode(...tnefBytes)).replace(
  /(.{76})/g,
  '$1\r\n'
)
const outlookRichText = [
  'From: Sender <sender@contoso.example>',
  'To: User <user@fabrikam.example>',
  'Subject: Rich text',
  'Date: Thu, 22 Oct 2026 10:00:00 +0000',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b1"',
  '',
  '--b1',
  'Content-Type: text/plain; charset="utf-8"',
  '',
  'See attached.',
  '--b1',
  'Content-Type: application/ms-tnef; name="winmail.dat"',
  'Content-Disposition: attachment; filename="winmail.dat"',
  'Content-Transfer-Encoding: base64',
  '',
  tnefBase64,
  '--b1--',
  '',
].join('\r\n')

describe('CippMessageViewer winmail.dat', () => {
  it('shows the body and files of a quarantine export that is one binary TNEF part', async () => {
    renderWithProviders(
      <CippMessageViewer
        emailSource={quarantineTnefMessage.Message}
        emlBase64={quarantineTnefMessage.EmlBase64}
      />
    )

    expect(await screen.findByText('Invoice_2026-10.pdf')).toBeInTheDocument()
    expect(screen.getByText('ViewDocument.html')).toBeInTheDocument()
    expect(screen.queryByText('winmail.dat')).toBeNull()
    expect(screen.getByText('Test message for issue 962.')).toBeInTheDocument()
  })

  it('expands a base64 winmail.dat attachment from an Outlook rich-text sender', async () => {
    renderWithProviders(<CippMessageViewer emailSource={outlookRichText} />)

    expect(await screen.findByText('Invoice_2026-10.pdf')).toBeInTheDocument()
    expect(screen.getByText('ViewDocument.html')).toBeInTheDocument()
    expect(screen.queryByText('winmail.dat')).toBeNull()
  })

  it('keeps winmail.dat when only the UTF-8 decoded export is available', async () => {
    renderWithProviders(
      <CippMessageViewer emailSource={quarantineTnefMessage.Message} />
    )

    expect(await screen.findByText('winmail.dat')).toBeInTheDocument()
  })
})
