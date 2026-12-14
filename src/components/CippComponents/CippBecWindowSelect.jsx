import { useEffect } from 'react'
import { Box, Stack, Typography } from '@mui/material'
import { useForm, useWatch } from 'react-hook-form'
import { CippAutoComplete } from './CippAutocomplete'
import CippFormComponent from './CippFormComponent'
import {
  BEC_WINDOW_CUSTOM,
  BEC_WINDOW_LICENSE_NOTE,
  BEC_WINDOW_OPTIONS,
  becWindowOption,
} from '../../utils/bec-objectives'

// How far back the next BEC run looks, picked before it starts. value is { value, start, end }: the
// option's value ('' = automatic) and, for a custom range, its start and end as Unix seconds (end
// empty = now). onChange gets the same shape; post it through becWindowRequest. Sits beside the start
// button on the case page: children (the buttons) share the field's line, and the custom range
// pickers and the license note span the row below it.
export const CippBecWindowSelect = ({
  value,
  onChange,
  disabled = false,
  children,
}) => {
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: {
      windowStart: value?.start ?? null,
      windowEnd: value?.end ?? null,
    },
  })
  const [start, end] = useWatch({
    control: formControl.control,
    name: ['windowStart', 'windowEnd'],
  })
  useEffect(() => {
    if (start !== (value?.start ?? null) || end !== (value?.end ?? null))
      onChange({ ...value, start: start ?? null, end: end ?? null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start, end])
  const isCustom = becWindowOption(value?.value).value === BEC_WINDOW_CUSTOM

  const row = {
    direction: 'row',
    spacing: 1,
    useFlexGap: true,
    sx: { alignItems: 'center', flexWrap: 'wrap' },
  }
  const fieldWidth = { width: { xs: '100%', sm: 380 } }

  return (
    <Stack spacing={1} sx={{ width: '100%' }}>
      <Stack {...row}>
        <Box sx={fieldWidth}>
          <CippAutoComplete
            fullWidth
            multiple={false}
            creatable={false}
            disableClearable
            label="How far back to look"
            options={BEC_WINDOW_OPTIONS}
            value={becWindowOption(value?.value)}
            onChange={(newValue) =>
              onChange({ ...value, value: newValue?.value ?? '' })
            }
            disabled={disabled}
          />
        </Box>
        {children}
      </Stack>
      {isCustom && (
        <Stack {...row}>
          <Box sx={fieldWidth}>
            <CippFormComponent
              type="datePicker"
              name="windowStart"
              label="Start"
              formControl={formControl}
              minutesStep={5}
              disableFuture
              disabled={disabled}
            />
          </Box>
          <Box sx={fieldWidth}>
            <CippFormComponent
              type="datePicker"
              name="windowEnd"
              label="End (leave empty for now)"
              formControl={formControl}
              minutesStep={5}
              disableFuture
              disabled={disabled}
            />
          </Box>
        </Stack>
      )}
      <Typography variant="caption" color="text.secondary">
        {BEC_WINDOW_LICENSE_NOTE}
      </Typography>
    </Stack>
  )
}
