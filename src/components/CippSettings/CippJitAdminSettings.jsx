import { Button, Chip, Stack, SvgIcon, Typography } from '@mui/material'
import { useRouter } from 'next/router'
import { CippIcons } from '../../utils/icon-registry'
import CippButtonCard from '../CippCards/CippButtonCard'
import { ApiGetCall } from '../../api/ApiCall'

const CippJitAdminSettings = () => {
  const router = useRouter()
  const jitSettings = ApiGetCall({
    url: '/api/ExecJITAdminSettings?Action=Get',
    queryKey: 'jitAdminSettings',
  })
  const ruleCount = jitSettings.data?.ApprovalRules?.length ?? 0
  const chips = jitSettings.isLoading
    ? ['Loading...']
    : jitSettings.isError
      ? ['Failed to load']
      : [
          jitSettings.data?.MaxDuration
            ? `Maximum ${jitSettings.data.MaxDuration}`
            : 'No maximum duration',
          jitSettings.data?.RequireApproval
            ? `Approval on, ${ruleCount} ${ruleCount === 1 ? 'rule' : 'rules'}`
            : 'Approval off',
        ]

  return (
    <CippButtonCard
      title="JIT Admin Settings"
      cardSx={{ display: 'flex', flexDirection: 'column', height: '100%' }}
      CardButton={
        <Button
          variant="contained"
          size="small"
          startIcon={
            <SvgIcon fontSize="small">
              <CippIcons.Cog6ToothIcon />
            </SvgIcon>
          }
          onClick={() => router.push('/cipp/settings/jit-admin')}
        >
          Configure
        </Button>
      }
    >
      <Typography variant="body2">
        Set the longest a Just-In-Time admin account may last, and require JIT
        Admin requests to be approved before they are carried out.
      </Typography>
      <Stack
        direction="row"
        spacing={1}
        useFlexGap
        sx={{ flexWrap: 'wrap', mt: 1 }}
      >
        {chips.map((label) => (
          <Chip
            key={label}
            label={label}
            size="small"
            color={jitSettings.isError ? 'error' : 'primary'}
            variant="outlined"
            sx={{ fontWeight: 600 }}
          />
        ))}
      </Stack>
    </CippButtonCard>
  )
}

export default CippJitAdminSettings
