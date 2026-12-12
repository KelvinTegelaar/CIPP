import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Link,
  Stack,
  Typography,
} from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'

// Keyed on the notice id, like the banner, so a re-issued notice comes back for everyone.
const SNOOZE_KEY_PREFIX = 'cipp_legacy_infrastructure_snoozed:'

// The dialog stays up for 30 seconds before it can be closed, and comes back every hour.
const WAIT_SECONDS = 30
const SNOOZE_MS = 60 * 60 * 1000

const readSnoozedAt = (key) => {
  try {
    return Number(window.localStorage.getItem(key)) || 0
  } catch {
    return 0
  }
}

const writeSnoozedAt = (key, value) => {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    /* the dialog simply comes back on the next load */
  }
}

// localStorage is external state, read through useSyncExternalStore like the banner does, so the
// open/closed decision is derived during render instead of set from an effect.
const snoozeListeners = new Set()
const subscribeToSnoozes = (listener) => {
  snoozeListeners.add(listener)
  return () => snoozeListeners.delete(listener)
}
const notifySnoozeChanged = () => snoozeListeners.forEach((listener) => listener())

/**
 * Blocking error dialog for instances still on the unsupported Function App infrastructure.
 *
 * Raised by the same GetCippAlerts entry that drives the maintenance banner, when that entry is
 * flagged "blocking". The backdrop and Escape do nothing; the only way past it is the migration
 * guide or a "continue" button that unlocks after a countdown and snoozes the dialog for a while.
 */
export const LegacyInfrastructureDialog = ({ alert }) => {
  const blocking = alert?.blocking === true
  const noticeId = alert?.noticeId
  const snoozeKey = noticeId ? `${SNOOZE_KEY_PREFIX}${noticeId}` : null

  const getSnoozed = useCallback(() => {
    const snoozedAt = snoozeKey ? readSnoozedAt(snoozeKey) : 0
    return Boolean(snoozedAt) && Date.now() - snoozedAt < SNOOZE_MS
  }, [snoozeKey])
  const snoozed = useSyncExternalStore(subscribeToSnoozes, getSnoozed, () => false)
  const open = blocking && !snoozed

  const [secondsLeft, setSecondsLeft] = useState(WAIT_SECONDS)

  // One interval for the whole countdown, torn down when it reaches zero or the dialog closes.
  useEffect(() => {
    if (!open || secondsLeft <= 0) return undefined
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0))
    }, 1000)
    return () => clearInterval(timer)
  }, [open, secondsLeft])

  const handleContinue = useCallback(() => {
    if (snoozeKey) writeSnoozedAt(snoozeKey, Date.now())
    notifySnoozeChanged()
    // Re-arm the countdown so the dialog is not instantly skippable when the snooze runs out.
    setSecondsLeft(WAIT_SECONDS)
  }, [snoozeKey])

  if (!blocking) return null

  const link = alert.link
  const canContinue = secondsLeft === 0

  return (
    <Dialog
      open={open}
      maxWidth="md"
      fullWidth
      disableEscapeKeyDown
      slotProps={{
        backdrop: { onClick: (e) => e.stopPropagation() },
        paper: { sx: { border: 3, borderColor: 'error.main' } },
      }}
      aria-labelledby="legacy-infrastructure-dialog-title"
    >
      <DialogTitle
        id="legacy-infrastructure-dialog-title"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
          bgcolor: 'error.main',
          color: 'error.contrastText',
        }}
      >
        <CippIcons.ErrorOutlined fontSize="large" />
        This CIPP instance is no longer supported
      </DialogTitle>
      <DialogContent>
        <Alert severity="error" variant="filled" sx={{ mt: 3, mb: 2 }}>
          This instance runs on the legacy Function App infrastructure, which is no longer
          supported. It does not receive security updates or new features, so every security fix
          released since support ended is missing here.
        </Alert>

        <Typography sx={{ mb: 2 }}>
          CIPP now ships as a single Linux container. The new infrastructure is faster, more
          reliable and cheaper to run, and it keeps itself up to date so you never fall behind on
          releases again.
        </Typography>

        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
          What you get after migrating
        </Typography>
        <Typography component="ul" variant="body2" sx={{ pl: 3, mb: 2 }}>
          <li>Faster page loads and API responses, with no cold starts.</li>
          <li>
            Automatic updates at a restart time you choose, so new features and fixes arrive on
            their own.
          </li>
          <li>Lower Azure running costs than the Function App and Static Web App pair.</li>
          <li>Simpler troubleshooting, with one app to look at instead of two.</li>
        </Typography>

        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
          What the migration keeps
        </Typography>
        <Typography variant="body2" sx={{ mb: 2 }}>
          Your storage account and Key Vault stay where they are, so your tenants, standards,
          settings and secrets all carry across. The migration guide walks through it step by step.
        </Typography>

        <Typography
          variant="caption"
          sx={{
            color: 'text.secondary',
            display: 'block',
          }}
        >
          This message returns every hour until the instance is migrated. Questions? See the{' '}
          <Link href={link} target="_blank" rel="noopener noreferrer">
            migration guide
          </Link>
          .
        </Typography>
      </DialogContent>
      <DialogActions>
        <Stack direction="row" spacing={1}>
          <Button onClick={handleContinue} disabled={!canContinue} color="inherit">
            {canContinue
              ? 'Continue without migrating'
              : `Continue without migrating (${secondsLeft})`}
          </Button>
          <Button
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            variant="contained"
            color="error"
            startIcon={<CippIcons.OpenInNew />}
          >
            {alert.linkText || 'Open the migration guide'}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  )
}
