import { Stack, Tooltip, Typography } from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import { ApiGetCall } from '../../api/ApiCall'
import { parseCippDate } from '../../utils/parse-cipp-date'
import { CippTimeAgo } from '../CippComponents/CippTimeAgo'
import {
  formatCountdown,
  useWallClock,
} from '../CippComponents/CippSchedulerCountdown'

const HOUR_MS = 3600000

/** Time left as text: hours and minutes, then the scheduler's m:ss inside the final hour. */
export const formatNextRun = (ms) => {
  if (ms <= 0) return 'Running now'
  if (ms < HOUR_MS) return `Next run in ${formatCountdown(ms)}`
  const totalMinutes = Math.ceil(ms / 60000)
  return `Next run in ${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`
}

// `new Date(null)` is the epoch, not an Invalid Date, so a missing time is rejected by hand.
const toTime = (value) => (value ? parseCippDate(value).getTime() : NaN)

// The next start time only exists once this run has started, so ask every minute until it does.
// Otherwise every 10 minutes, so a page left open follows a changed schedule.
const refetchInterval = (query) =>
  toTime(query.state.data?.NextRun) <= Date.now() ? 60000 : 600000

/** Live countdown to the next scheduled baseline run. Renders nothing when the time is unknown. */
export const CippBaselineNextRun = () => {
  const clock = useWallClock()
  const schedule = ApiGetCall({
    url: '/api/ListBaselineSchedule',
    queryKey: 'ListBaselineSchedule',
    refetchInterval,
  })

  const nextRun = toTime(schedule.data?.NextRun)
  if (clock === null || Number.isNaN(nextRun)) return null

  const remaining = nextRun - clock * 1000
  const lastRun = schedule.data?.LastRun

  return (
    <Tooltip
      title={
        lastRun ? (
          <>
            Last run <CippTimeAgo data={lastRun} />
          </>
        ) : (
          ''
        )
      }
    >
      {/* A group rather than a live region, so the countdown is not announced on every tick. */}
      <Stack
        direction="row"
        spacing={0.75}
        role="group"
        // Focusable only when there is a tooltip to reach with the keyboard.
        tabIndex={lastRun ? 0 : undefined}
        aria-label="Next baseline run"
        sx={{ alignItems: 'center', color: 'text.secondary' }}
      >
        <CippIcons.AccessTime sx={{ fontSize: 18 }} />
        <Typography
          variant="body2"
          noWrap
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          <Typography
            component="span"
            variant="body2"
            sx={{ color: 'text.primary' }}
          >
            {formatNextRun(remaining)}
          </Typography>
          {remaining > 0 &&
            `, due at ${new Date(nextRun).toLocaleTimeString(undefined, {
              hour: '2-digit',
              minute: '2-digit',
            })}`}
        </Typography>
      </Stack>
    </Tooltip>
  )
}

export default CippBaselineNextRun
