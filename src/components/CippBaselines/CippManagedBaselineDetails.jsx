import { useState } from 'react'
import {
  Box,
  Button,
  Chip,
  LinearProgress,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import { Grid } from '@mui/system'
import Link from 'next/link'
import { ApiGetCall } from '../../api/ApiCall'
import { CippApiDialog } from '../CippComponents/CippApiDialog'
import { useDialog } from '../../hooks/use-dialog'
import { CippIcons } from '../../utils/icon-registry'
import { parseCippDate } from '../../utils/parse-cipp-date'
import { ManagedBaselineMarkdown } from './CippManagedBaselineGuide'

// The API serializes single-element arrays as a bare object; lists need real arrays.
const asArray = (value) => (Array.isArray(value) ? value : value ? [value] : [])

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

const areaOf = (standard) =>
  (standard.category || 'Other').replace(/ Standards$/, '')

// Areas with the most standards first, each with its standards in the order CyberDrain lists them.
const groupByArea = (standards) => {
  const areas = new Map()
  standards.forEach((standard) => {
    const area = areaOf(standard)
    if (!areas.has(area)) areas.set(area, [])
    areas.get(area).push(standard)
  })
  return [...areas.entries()]
    .map(([area, items]) => ({ area, items }))
    .sort((a, b) => b.items.length - a.items.length)
}

const Fact = ({ label, value }) => (
  <Box sx={{ ...boxSx, p: 1, height: '100%' }}>
    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
      {label}
    </Typography>
    <Typography variant="subtitle1">{value ?? 'N/A'}</Typography>
  </Box>
)

const addAction = {
  label: 'Add to My Baselines',
  type: 'POST',
  url: '/api/ExecManagedBaseline',
  data: { Action: '!Import', id: 'id' },
  confirmText:
    'Add [name] to your baselines? It arrives assigned to a placeholder, so nothing runs until you assign tenants in the editor.',
  multiPost: false,
  relatedQueryKeys: ['ListManagedBaseline*', 'ListBaseline*'],
}

// A published managed baseline at a glance: what it needs, what it covers and what each stage does.
export const CippManagedBaselineDetails = ({ row, onOpenGuide }) => {
  const [search, setSearch] = useState('')
  const addDialog = useDialog()
  const guide = ApiGetCall({
    url: '/api/ListManagedBaselineGuide',
    data: { id: row.id },
    queryKey: `ManagedBaselineGuide-${row.id}`,
    waiting: !!row.id,
  })
  const guideStages = asArray(guide.data?.Results?.stages)

  // The guide reply knows which template or manual task is behind a standard; the catalog does not.
  const stages = asArray(row.stages).map((stage) => {
    const detailed = asArray(
      guideStages.find((entry) => entry.name === stage.name)?.standards
    )
    return {
      ...stage,
      standards: detailed.length > 0 ? detailed : asArray(stage.standards),
    }
  })
  const coverage = groupByArea(stages.flatMap((stage) => stage.standards))
  const largest = coverage[0]?.items.length ?? 0
  const term = search.trim().toLowerCase()

  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      <Stack spacing={1}>
        <Typography variant="h6">{row.name}</Typography>
        {asArray(row.tags).length > 0 && (
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{ flexWrap: 'wrap' }}
          >
            {asArray(row.tags).map((tag) => (
              <Chip key={tag} size="small" color="info" label={tag} />
            ))}
          </Stack>
        )}
        {row.description && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {row.description}
          </Typography>
        )}
      </Stack>

      <Grid container spacing={1}>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact label="Standards" value={row.standardsCount} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact label="Stages" value={stages.length} />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact
            label={row.imported ? 'Yours / CyberDrain' : 'Version'}
            value={
              row.imported
                ? `${row.importedVersion} / ${row.version}`
                : row.version
            }
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 3 }}>
          <Fact
            label="Updated"
            value={
              row.updatedAt
                ? parseCippDate(row.updatedAt).toLocaleDateString()
                : 'N/A'
            }
          />
        </Grid>
      </Grid>

      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
        {row.imported ? (
          <Button
            variant="contained"
            component={Link}
            href={`/tenant/baselines/template?id=${row.baselineGuid}`}
            startIcon={<CippIcons.Edit />}
          >
            Edit Baseline
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<CippIcons.AddBox />}
            onClick={addDialog.handleOpen}
          >
            Add to My Baselines
          </Button>
        )}
        <Button
          variant="outlined"
          startIcon={<CippIcons.Book />}
          onClick={onOpenGuide}
        >
          Implementation Guide
        </Button>
      </Stack>
      <CippApiDialog
        createDialog={addDialog}
        title="Confirmation"
        api={addAction}
        row={row}
      />

      {coverage.length > 0 && (
        <Stack spacing={1}>
          <SectionTitle>What It Covers</SectionTitle>
          {coverage.map(({ area, items }) => (
            <Stack
              key={area}
              direction="row"
              spacing={1}
              sx={{ alignItems: 'center' }}
            >
              <Typography variant="body2" sx={{ width: 130, flexShrink: 0 }}>
                {area}
              </Typography>
              <LinearProgress
                variant="determinate"
                value={largest ? (items.length / largest) * 100 : 0}
                sx={{ flexGrow: 1, borderRadius: 1 }}
              />
              <Typography
                variant="body2"
                sx={{ color: 'text.secondary', width: 28, textAlign: 'right' }}
              >
                {items.length}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}

      <Stack spacing={1.5}>
        <SectionTitle>Stages</SectionTitle>
        <TextField
          size="small"
          fullWidth
          placeholder="Find a standard"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          slotProps={{ htmlInput: { 'aria-label': 'Find a standard' } }}
        />
        {stages.map((stage, index) => {
          const stageGuide = guideStages.find(
            (entry) => entry.name === stage.name
          )
          const summary = `${stageGuide?.guide ?? ''}`
            .trim()
            .split(/\n\s*\n/)[0]
          const messages = asArray(stageGuide?.communications).length
          const shown = stage.standards.filter(
            (standard) =>
              !term ||
              `${standard.title ?? ''} ${standard.label}`
                .toLowerCase()
                .includes(term)
          )
          return (
            <Box key={`${stage.name}-${index}`} sx={boxSx}>
              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                sx={{
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                }}
              >
                <Typography variant="subtitle2">
                  Stage {index + 1}: {stage.name}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {stage.standards.length} standard
                  {stage.standards.length === 1 ? '' : 's'}
                </Typography>
              </Stack>
              {!guide.isSuccess && !guide.isError && (
                <Skeleton variant="rounded" height={48} sx={{ mt: 1 }} />
              )}
              {(summary || messages > 0) && (
                <Box
                  sx={{
                    mt: 1,
                    p: 1,
                    borderRadius: 1,
                    bgcolor: 'background.default',
                  }}
                >
                  {summary && (
                    <ManagedBaselineMarkdown>{summary}</ManagedBaselineMarkdown>
                  )}
                  <Button size="small" onClick={onOpenGuide}>
                    {messages > 0
                      ? `Read the guidance and ${messages} client message${messages === 1 ? '' : 's'}`
                      : 'Read the guidance'}
                  </Button>
                </Box>
              )}
              {groupByArea(shown).map(({ area, items }) => (
                <Box key={area} sx={{ mt: 1.5 }}>
                  <Typography
                    variant="caption"
                    sx={{ color: 'text.secondary' }}
                  >
                    {area} ({items.length})
                  </Typography>
                  {items.map((standard, standardIndex) => (
                    <Stack
                      key={`${standard.name}-${standardIndex}`}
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
                        <Typography variant="body2">
                          {standard.title || standard.label}
                        </Typography>
                        {standard.title && (
                          <Typography
                            variant="caption"
                            sx={{ color: 'text.secondary' }}
                          >
                            {standard.label}
                          </Typography>
                        )}
                      </Box>
                      {standard.impact && (
                        <Chip
                          size="small"
                          variant="outlined"
                          color={standard.impactColour || 'default'}
                          label={standard.impact.replace(/ Impact$/, '')}
                        />
                      )}
                    </Stack>
                  ))}
                </Box>
              ))}
              {term && shown.length === 0 && (
                <Typography
                  variant="body2"
                  sx={{ color: 'text.secondary', mt: 1 }}
                >
                  No standard in this stage matches.
                </Typography>
              )}
            </Box>
          )
        })}
      </Stack>
    </Stack>
  )
}
