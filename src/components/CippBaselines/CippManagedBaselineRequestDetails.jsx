import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  Skeleton,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from '@mui/material'
import { Grid } from '@mui/system'
import Link from 'next/link'
import { ApiGetCall } from '../../api/ApiCall'
import { CippCodeBlock } from '../CippComponents/CippCodeBlock'
import { CippIcons } from '../../utils/icon-registry'
import { parseCippDate } from '../../utils/parse-cipp-date'
import { getCippTranslation } from '../../utils/get-cipp-translation'

// The API serializes single-element arrays as a bare object; lists need real arrays.
const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : [])

const formatDate = (value) =>
  value ? parseCippDate(value).toLocaleDateString() : 'Not yet'

const boxSx = {
  p: 1.5,
  borderRadius: '12px',
  border: '1px solid',
  borderColor: 'divider',
  bgcolor: 'background.paper',
}

const SectionTitle = ({ children }) => (
  <Typography
    variant="caption"
    sx={{
      fontWeight: 600,
      color: 'text.secondary',
      textTransform: 'uppercase',
      letterSpacing: 0.5,
    }}
  >
    {children}
  </Typography>
)

const TextSection = ({ title, text }) =>
  text ? (
    <Stack spacing={0.5}>
      <SectionTitle>{title}</SectionTitle>
      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
        {text}
      </Typography>
    </Stack>
  ) : null

const Fact = ({ label, value }) => (
  <Box sx={{ ...boxSx, p: 1, height: '100%' }}>
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      {label}
    </Typography>
    <Typography variant="subtitle2" sx={{ wordBreak: 'break-word' }}>
      {value || 'N/A'}
    </Typography>
  </Box>
)

const steps = [
  'CIPP compares the tenant',
  'CyberDrain builds it',
  'You review it',
  'In use',
]

const stepOf = (row) => {
  const status = asArray(row.status)
  if (status.includes('Implemented')) return steps.length
  if (row.ready === true) return 2
  return row.sentDateTime ? 1 : 0
}

// How a compared standard came out, in the order worth reading.
const outcomes = [
  { status: 'Drift', label: 'Differs from the CIPP default', color: 'warning' },
  { status: 'Compliant', label: 'Already matches', color: 'success' },
  { status: 'Needs a choice', label: 'Needs a choice', color: 'info' },
  { status: 'No licence', label: 'No licence', color: 'default' },
  { status: 'No Data', label: 'Could not be compared', color: 'default' },
]

// The settings a standard differs on, named once each: a position in a list is not a setting.
const settingNames = (entry, named = {}) => [
  ...new Set(
    asArray(entry.differsOn).map(
      (name) =>
        named[name] ||
        getCippTranslation(
          `${name}`.replace(/\[\d+\]/g, '').replace(/\.\d+(?=\.|$)/g, '')
        )
    )
  ),
]

// One custom baseline request: where it stands, what was asked, and what was sent to CyberDrain.
export const CippManagedBaselineRequestDetails = ({ row, onOpenGuide }) => {
  const [search, setSearch] = useState('')
  const sent = ApiGetCall({
    url: '/api/ListManagedBaselineRequests',
    data: { requestId: row.requestId },
    queryKey: `ManagedBaselineRequest-${row.requestId}`,
    waiting: !!row.requestId,
  })
  const status = asArray(row.status)
  const failed = status.includes('Failed')
  const collecting = status.includes('Waiting on data collection')
  const labels = sent.data?.Metadata?.standardLabels ?? {}
  const settings = sent.data?.Metadata?.settingLabels ?? {}
  const standards = asArray(sent.data?.Results?.standards).map((entry) => ({
    ...entry,
    label: labels[entry.standard] ?? entry.standard,
  }))
  const term = search.trim().toLowerCase()
  const groups = outcomes
    .map((outcome) => ({
      ...outcome,
      items: standards.filter((entry) => entry.status === outcome.status),
    }))
    .filter((group) => group.items.length > 0)
  const largest = Math.max(0, ...groups.map((group) => group.items.length))

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Stack spacing={1}>
        <Typography variant="h6">
          Custom baseline from {row.tenantFilter}
        </Typography>
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {status.map((entry) => (
            <Chip
              key={entry}
              size="small"
              color={
                entry === 'Failed'
                  ? 'error'
                  : entry === 'Update available'
                    ? 'warning'
                    : 'info'
              }
              label={entry}
            />
          ))}
          {[row.industry, row.clientSize, ...asArray(row.frameworks)]
            .filter(Boolean)
            .map((entry) => (
              <Chip key={entry} size="small" variant="outlined" label={entry} />
            ))}
        </Stack>
      </Stack>

      {failed ? (
        <Alert severity="error">{row.error || 'This request failed.'}</Alert>
      ) : (
        <Stepper activeStep={stepOf(row)} alternativeLabel>
          {steps.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>
      )}
      {collecting && (
        <Stack spacing={0.5}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {row.collected ?? 0} of {row.total ?? 0} standards compared
          </Typography>
          <LinearProgress
            variant="determinate"
            value={row.total ? ((row.collected ?? 0) / row.total) * 100 : 0}
            sx={{ borderRadius: 1 }}
          />
        </Stack>
      )}

      {(row.ready === true || onOpenGuide) && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
          {row.ready === true && (
            <Button
              variant="contained"
              component={Link}
              href={`/tenant/baselines/template?managedRequest=${row.requestId}`}
              startIcon={<CippIcons.TaskAlt />}
            >
              Review and Confirm
            </Button>
          )}
          {onOpenGuide && (
            <Button
              variant="outlined"
              startIcon={<CippIcons.Book />}
              onClick={onOpenGuide}
            >
              Implementation Guide
            </Button>
          )}
        </Stack>
      )}

      {row.engineerNotes && (
        <Alert severity="info" icon={false}>
          <SectionTitle>Notes from CyberDrain</SectionTitle>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
            {row.engineerNotes}
          </Typography>
        </Alert>
      )}

      <Grid container spacing={1}>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact label="Requested" value={formatDate(row.requestedDateTime)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact label="Sent" value={formatDate(row.sentDateTime)} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact
            label="Last Checked"
            value={formatDate(row.lastCheckedDateTime)}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact label="Baseline" value={row.baselineName || 'Not yet'} />
        </Grid>
      </Grid>
      {row.requestedBy && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Requested by {row.requestedBy}
        </Typography>
      )}

      <TextSection title="What You Expect" text={row.wants} />
      <TextSection title="Exceptions That Must Exist" text={row.exceptions} />
      <TextSection title="Comments" text={row.comments} />

      <Stack spacing={1}>
        <SectionTitle>
          {row.sentDateTime
            ? 'What CyberDrain Received About the Tenant'
            : 'Compared So Far'}
        </SectionTitle>
        {!sent.isSuccess && !sent.isError && (
          <Skeleton variant="rounded" height={120} />
        )}
        {groups.map((group) => (
          <Stack
            key={group.status}
            direction="row"
            spacing={1}
            sx={{ alignItems: 'center' }}
          >
            <Typography variant="body2" sx={{ width: 200, flexShrink: 0 }}>
              {group.label}
            </Typography>
            <LinearProgress
              variant="determinate"
              color={group.color === 'default' ? 'inherit' : group.color}
              value={largest ? (group.items.length / largest) * 100 : 0}
              sx={{ flexGrow: 1, borderRadius: 1 }}
            />
            <Typography
              variant="body2"
              sx={{ color: 'text.secondary', width: 28, textAlign: 'right' }}
            >
              {group.items.length}
            </Typography>
          </Stack>
        ))}
      </Stack>

      {standards.length > 0 && (
        <Stack spacing={1.5}>
          <TextField
            size="small"
            fullWidth
            placeholder="Find a standard"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            slotProps={{ htmlInput: { 'aria-label': 'Find a standard' } }}
          />
          {groups.map((group) => {
            const shown = group.items.filter(
              (entry) => !term || `${entry.label}`.toLowerCase().includes(term)
            )
            if (shown.length === 0) return null
            return (
              <Box key={group.status} sx={boxSx}>
                <Typography variant="subtitle2">
                  {group.label} ({shown.length})
                </Typography>
                {shown.map((entry) => (
                  <Stack
                    key={entry.standard}
                    direction="row"
                    spacing={1}
                    sx={{
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      py: 0.5,
                      borderTop: '1px solid',
                      borderColor: 'divider',
                    }}
                  >
                    <Box>
                      <Typography variant="body2">{entry.label}</Typography>
                      {settingNames(entry, settings[entry.standard]).length >
                        0 && (
                        <Typography
                          variant="caption"
                          sx={{ color: 'text.secondary' }}
                        >
                          Differs on{' '}
                          {settingNames(entry, settings[entry.standard]).join(
                            ', '
                          )}
                        </Typography>
                      )}
                    </Box>
                    {entry.inBaseline && (
                      <Chip
                        size="small"
                        variant="outlined"
                        label="In a baseline"
                      />
                    )}
                  </Stack>
                ))}
              </Box>
            )
          })}
        </Stack>
      )}

      {sent.isSuccess && (
        <Stack spacing={1}>
          <SectionTitle>
            {row.sentDateTime
              ? 'Exactly What Was Sent'
              : 'Exactly What Will Be Sent'}
          </SectionTitle>
          <CippCodeBlock
            code={JSON.stringify(sent.data?.Results ?? {}, null, 2)}
            language="json"
          />
        </Stack>
      )}
    </Stack>
  )
}
