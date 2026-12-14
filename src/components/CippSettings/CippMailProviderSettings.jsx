import { Button, Chip, SvgIcon, Typography } from '@mui/material'
import { useRouter } from 'next/router'
import { CippIcons } from '../../utils/icon-registry'
import CippButtonCard from '../CippCards/CippButtonCard'
import { ApiGetCall } from '../../api/ApiCall'

const CippMailProviderSettings = () => {
  const router = useRouter()
  const providers = ApiGetCall({
    url: '/api/ListMailProviders',
    queryKey: 'ListMailProviders-card',
  })
  const list = Array.isArray(providers.data) ? providers.data : []

  return (
    <CippButtonCard
      title="Mail Providers"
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
          onClick={() => router.push('/cipp/settings/mail-providers')}
        >
          Configure
        </Button>
      }
    >
      <Typography variant="body2">
        Add or override the mail providers the Domain Analyser detects from DNS
        records, and test which provider an MX host matches.
      </Typography>
      <Chip
        label={
          providers.isLoading
            ? 'Loading...'
            : providers.isError
              ? 'Failed to load'
              : `${list.length} providers`
        }
        size="small"
        color={providers.isError ? 'error' : 'primary'}
        variant="outlined"
        sx={{ mt: 1, fontWeight: 600 }}
      />
    </CippButtonCard>
  )
}

export default CippMailProviderSettings
