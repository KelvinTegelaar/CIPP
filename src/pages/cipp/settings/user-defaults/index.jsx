import { useEffect } from 'react'
import { useRouter } from 'next/router'
import { Box, Button, Container, Stack, SvgIcon } from '@mui/material'
import { Grid } from '@mui/system'
import { useForm } from 'react-hook-form'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { ApiGetCall } from '../../../../api/ApiCall'
import { CippHead } from '../../../../components/CippComponents/CippHead'
import { CippIcons } from '../../../../utils/icon-registry'
import { CippPropertyListCard } from '../../../../components/CippCards/CippPropertyListCard'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippSettingsSideBar } from '../../../../components/CippComponents/CippSettingsSideBar'
import { CippOrgBookmarkSettings } from '../../../../components/CippSettings/CippOrgBookmarkSettings'
import { CippOffboardingDefaultSettings } from '../../../../components/CippComponents/CippOffboardingDefaultSettings'
import {
  CippGeneralPreferences,
  CippNavigationPreferences,
  CippPortalLinkPreferences,
  builtInDefaults,
  defaultPortalLinks,
  enforceableSettings,
} from '../../../../components/CippSettings/CippUserSettingsFields'

const Page = () => {
  const router = useRouter()
  const userSettings = ApiGetCall({
    url: '/api/ListUserSettings',
    queryKey: 'userSettings',
  })
  const formControl = useForm({ mode: 'onChange' })

  useEffect(() => {
    if (!userSettings.data) return
    const { orgDefaults = {}, enforcedSettings = [] } = userSettings.data
    formControl.reset({
      ...builtInDefaults,
      ...orgDefaults,
      portalLinks: { ...defaultPortalLinks, ...orgDefaults.portalLinks },
      enforced: Object.fromEntries(
        enforceableSettings.map(({ name }) => [
          name,
          enforcedSettings.includes(name),
        ])
      ),
    })
  }, [userSettings.dataUpdatedAt])

  return (
    <>
      <CippHead title="User Preference Defaults" />
      <Box sx={{ flexGrow: 1 }}>
        <Container maxWidth="xl">
          <Stack spacing={1}>
            <div>
              <Button
                color="inherit"
                startIcon={
                  <SvgIcon fontSize="small">
                    <CippIcons.ArrowLeftIcon />
                  </SvgIcon>
                }
                onClick={() => router.push('/cipp/settings')}
              >
                Back
              </Button>
            </div>
            {!userSettings.data ? (
              <div>Loading...</div>
            ) : (
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, lg: 8 }}>
                  <Stack spacing={3}>
                    <CippGeneralPreferences formControl={formControl} orgMode />
                    <CippNavigationPreferences
                      formControl={formControl}
                      orgMode
                    />
                    <CippOrgBookmarkSettings />
                    <CippOffboardingDefaultSettings formControl={formControl} />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, lg: 4 }}>
                  <Stack spacing={3}>
                    <CippPropertyListCard
                      showDivider={false}
                      title="Settings users cannot change"
                      propertyItems={enforceableSettings.map(
                        ({ name, label }) => ({
                          label,
                          value: (
                            <CippFormComponent
                              type="switch"
                              name={`enforced.${name}`}
                              formControl={formControl}
                            />
                          ),
                        })
                      )}
                    />
                    <CippSettingsSideBar formcontrol={formControl} orgMode />
                    <CippPortalLinkPreferences formControl={formControl} />
                  </Stack>
                </Grid>
              </Grid>
            )}
          </Stack>
        </Container>
      </Box>
    </>
  )
}

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>{page}</DashboardLayout>
)

export default Page
