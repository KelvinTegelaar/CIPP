import { within, waitFor, expect } from 'storybook/test'
import { CippMessageViewer } from '../../../src/components/CippComponents/CippMessageViewer'
import { growToDesktopViewport } from '../../viewport'

export default {
  title: 'Components/CippComponents/CippMessageViewer',
  component: CippMessageViewer,
  tags: ['autodocs'],
}

const fixedPositionMessage = [
  'From: Sender <sender@contoso.example>',
  'To: User <user@fabrikam.example>',
  'Subject: Statement',
  'Date: Thu, 10 Sep 2026 10:00:00 +0000',
  'MIME-Version: 1.0',
  'Content-Type: text/html; charset="utf-8"',
  '',
  '<p>Quarterly statement</p>' +
    '<div style="position:fixed;top:0;left:0;width:100vw;height:100vh;z-index:99999;background:#fff">' +
    'Full page banner</div>',
  '',
].join('\r\n')

export const FixedPositionContentStaysInTheMessage = {
  args: { emailSource: fixedPositionMessage },
  play: async ({ canvasElement }) => {
    await growToDesktopViewport()
    const canvas = within(canvasElement)
    const banner = await canvas.findByText('Full page banner')
    const subject = canvas.getByText('Statement')
    await waitFor(() => {
      const message = banner.parentElement.getBoundingClientRect()
      expect(banner.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        message.top
      )
      const heading = subject.getBoundingClientRect()
      const onTop = document.elementFromPoint(
        heading.left + heading.width / 2,
        heading.top + heading.height / 2
      )
      expect(banner.contains(onTop)).toBe(false)
    })
  },
}
