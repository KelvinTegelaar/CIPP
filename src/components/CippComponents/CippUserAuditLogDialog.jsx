import { useCallback, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
} from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import { CippDataTable } from '../CippTable/CippDataTable'
import { CippPropertyListCard } from '../CippCards/CippPropertyListCard'
import CippJsonView from '../CippFormPages/CippJSONView'
import {
  buildUserAuditFilter,
  getUserAuditChanges,
  toUserAuditRow,
} from '../../utils/user-audit'

const RANGES = [
  { days: 1, label: '1 day' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
]

const FILTERS = [
  { filterName: 'Changes to this user', relation: 'Target' },
  { filterName: 'Changes made by this user', relation: 'Initiator' },
  { filterName: 'Changes to their own account', relation: 'Both' },
].map(({ filterName, relation }) => ({
  filterName,
  value: [{ id: 'Relation', value: relation }],
  type: 'column',
}))

const COLUMNS = [
  'activityDateTime',
  'activityDisplayName',
  'Relation',
  'InitiatedBy',
  'Target',
  'result',
  'category',
]

const offCanvas = {
  size: 'xl',
  children: ({ Relation, InitiatedBy, Target, ...event }) => {
    const changes = getUserAuditChanges(event)
    return (
      <Stack spacing={2}>
        {changes.length > 0 && (
          <CippPropertyListCard
            title="What changed"
            cardSx={{ width: '100%' }}
            propertyItems={changes.map((change) => ({
              label: `${change.property} (${change.target})`,
              value: `${change.oldValue || 'Not set'} → ${change.newValue || 'Not set'}`,
            }))}
          />
        )}
        <CippJsonView
          object={event}
          defaultOpen={changes.length === 0}
          title="Audit Event Details"
        />
      </Stack>
    )
  },
}

export const CippUserAuditLogDialog = ({
  open,
  onClose,
  userId,
  tenantFilter,
}) => {
  const [days, setDays] = useState(7)
  // Stable across renders: the filter carries a timestamp and the table re-derives on new props.
  const filter = useMemo(
    () => buildUserAuditFilter(userId, days),
    [userId, days]
  )
  const dataMap = useCallback((row) => toUserAuditRow(row, userId), [userId])

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xl" fullWidth>
      <DialogTitle sx={{ py: 2 }}>
        Audit Log
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CippIcons.Close />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <CippDataTable
          title="Audit Log"
          hideTitle={true}
          isInDialog={true}
          queryKey={`UserAuditLog-${tenantFilter}-${userId}-${days}`}
          api={{
            url: '/api/ListGraphRequest',
            data: {
              Endpoint: 'auditLogs/directoryAudits',
              tenantFilter,
              $filter: filter,
              $orderby: 'activityDateTime desc',
              $top: 999,
              manualPagination: true,
            },
            dataKey: 'Results',
          }}
          dataMap={dataMap}
          simpleColumns={COLUMNS}
          filters={FILTERS}
          offCanvas={offCanvas}
          offCanvasOnRowClick={true}
          cardButton={
            <ToggleButtonGroup
              value={days}
              exclusive
              size="small"
              aria-label="Time range"
              onChange={(event, newDays) => {
                if (newDays !== null) setDays(newDays)
              }}
              sx={{
                '& .MuiToggleButton-root': {
                  py: 0.5,
                  px: 1.5,
                  fontSize: '0.8125rem',
                },
              }}
            >
              {RANGES.map((range) => (
                <ToggleButton key={range.days} value={range.days}>
                  {range.label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
          }
        />
      </DialogContent>
    </Dialog>
  )
}
