import { Button, Chip, SvgIcon, Typography } from '@mui/material'
import { useRouter } from 'next/router'
import { CippIcons } from '../../utils/icon-registry'
import CippButtonCard from '../CippCards/CippButtonCard'
import { ApiGetCall } from '../../api/ApiCall'

const CippUserDefaultsSettings = () => {
  const router = useRouter()
  const userSettings = ApiGetCall({
    url: '/api/ListUserSettings',
    queryKey: 'userSettings',
  })
  const enforcedCount = userSettings.data?.enforcedSettings?.length ?? 0

  return (
    <CippButtonCard
      title="User Preference Defaults"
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
          onClick={() => router.push('/cipp/settings/user-defaults')}
        >
          Configure
        </Button>
      }
    >
      <Typography variant="body2">
        Set the default preferences for everyone who uses CIPP, and choose which
        settings users cannot change for themselves.
      </Typography>
      <Chip
        label={
          userSettings.isLoading
            ? 'Loading...'
            : userSettings.isError
              ? 'Failed to load'
              : `${enforcedCount} of 4 settings enforced`
        }
        size="small"
        color={userSettings.isError ? 'error' : 'primary'}
        variant="outlined"
        sx={{ mt: 1, fontWeight: 600 }}
      />
    </CippButtonCard>
  )
}

export default CippUserDefaultsSettings
