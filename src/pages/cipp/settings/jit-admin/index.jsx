import { useEffect } from 'react'
import { useRouter } from 'next/router'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  Divider,
  IconButton,
  Stack,
  SvgIcon,
  Typography,
} from '@mui/material'
import { Grid } from '@mui/system'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { CippIcons } from '../../../../utils/icon-registry'
import { Layout as DashboardLayout } from '../../../../layouts/index'
import { ApiGetCall, ApiPostCall } from '../../../../api/ApiCall'
import { CippHead } from '../../../../components/CippComponents/CippHead'
import { CippApiResults } from '../../../../components/CippComponents/CippApiResults'
import CippFormComponent from '../../../../components/CippComponents/CippFormComponent'
import { CippFormTenantSelector } from '../../../../components/CippComponents/CippFormTenantSelector'
import jitAdminRoles from '../../../../data/JitAdminRoles.json'

const emptyRule = {
  ApprovalTenants: [],
  ApprovalTriggerRoles: [],
  ApproverRoles: [],
  RequiredApprovals: 1,
}

const durationOptions = [
  { label: '1 Hour', value: 'PT1H' },
  { label: '4 Hours', value: 'PT4H' },
  { label: '8 Hours', value: 'PT8H' },
  { label: '1 Day', value: 'P1D' },
  { label: '3 Days', value: 'P3D' },
  { label: '7 Days', value: 'P7D' },
  { label: '14 Days', value: 'P14D' },
  { label: '30 Days', value: 'P30D' },
]

const iso8601Regex =
  /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/

const Page = () => {
  const router = useRouter()
  const jitSettings = ApiGetCall({
    url: '/api/ExecJITAdminSettings?Action=Get',
    queryKey: 'jitAdminSettings',
  })
  const jitChange = ApiPostCall({
    datafromUrl: true,
    relatedQueryKeys: ['jitAdminSettings'],
  })

  const formControl = useForm({
    mode: 'onChange',
    defaultValues: {
      MaxDuration: '',
      RequireApproval: false,
      ApprovalRules: [emptyRule],
    },
  })
  const requireApproval = useWatch({
    control: formControl.control,
    name: 'RequireApproval',
  })
  const { fields, append, remove, swap } = useFieldArray({
    control: formControl.control,
    name: 'ApprovalRules',
  })

  useEffect(() => {
    if (jitSettings.isSuccess && jitSettings.data) {
      formControl.reset({
        MaxDuration: jitSettings.data?.MaxDuration || '',
        RequireApproval: jitSettings.data?.RequireApproval ?? false,
        ApprovalRules: jitSettings.data?.ApprovalRules?.length
          ? jitSettings.data.ApprovalRules
          : [emptyRule],
      })
    }
  }, [jitSettings.isSuccess, jitSettings.data])

  const handleSave = () => {
    const formData = formControl.getValues()
    jitChange.mutate({
      url: '/api/ExecJITAdminSettings',
      data: {
        Action: 'Set',
        MaxDuration: formData.MaxDuration || null,
        RequireApproval: formData.RequireApproval,
        ApprovalRules: formData.ApprovalRules,
      },
      queryKey: 'jitAdminSettingsPost',
    })
  }

  return (
    <>
      <CippHead title="JIT Admin Settings" noTenant />
      <Box sx={{ flexGrow: 1 }}>
        <Container maxWidth="lg">
          <Stack spacing={2}>
            <Stack
              direction="row"
              spacing={2}
              useFlexGap
              sx={{
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Typography variant="h4">JIT Admin Settings</Typography>
              <Button
                size="small"
                startIcon={
                  <SvgIcon fontSize="small">
                    <CippIcons.ArrowLeftIcon />
                  </SvgIcon>
                }
                onClick={() => router.push('/cipp/settings')}
              >
                Settings
              </Button>
            </Stack>
            <Card>
              <CardContent>
                <Stack spacing={2}>
                  <Stack
                    direction="row"
                    spacing={2}
                    useFlexGap
                    sx={{
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Typography variant="h6">Maximum Duration</Typography>
                    <Button
                      variant="contained"
                      onClick={handleSave}
                      disabled={
                        jitChange.isPending ||
                        jitSettings.isLoading ||
                        !formControl.formState.isValid
                      }
                      startIcon={
                        <SvgIcon fontSize="small">
                          <CippIcons.CheckIcon />
                        </SvgIcon>
                      }
                    >
                      Save Settings
                    </Button>
                  </Stack>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, md: 4 }}>
                      <CippFormComponent
                        type="autoComplete"
                        name="MaxDuration"
                        label="Maximum Duration (ISO 8601)"
                        placeholder="Leave empty for no limit"
                        options={durationOptions}
                        creatable={true}
                        multiple={false}
                        validators={{
                          validate: {
                            iso8601duration: (value) =>
                              !value ||
                              typeof value !== 'string' ||
                              value.trim() === '' ||
                              iso8601Regex.test(value) ||
                              'Invalid format. Use PT1H, P1D, P7D, P28D, etc.',
                          },
                        }}
                        formControl={formControl}
                      />
                    </Grid>
                    <Grid size={{ xs: 12, md: 8 }}>
                      <Alert severity="info">
                        Leave empty for no limit on JIT admin account duration.
                        When set, technicians cannot create JIT admin accounts
                        with durations exceeding this limit. This setting
                        applies globally to all tenants.
                      </Alert>
                    </Grid>
                  </Grid>
                  <Divider />
                  <Typography variant="h6">Approval</Typography>
                  <CippFormComponent
                    type="switch"
                    name="RequireApproval"
                    label="Require approval for JIT Admin requests"
                    formControl={formControl}
                  />
                  {requireApproval && (
                    <Stack spacing={2} divider={<Divider />}>
                      <Typography
                        variant="body2"
                        sx={{ color: 'text.secondary' }}
                      >
                        When more than one rule matches a request, the rule
                        that needs the most approvals is used. If two matching
                        rules need the same number, the one higher in the list
                        is used. Requests that match no rule do not need
                        approval.
                      </Typography>
                      {fields.map((field, index) => (
                        <Stack key={field.id} spacing={1.5}>
                          <Stack
                            direction="row"
                            spacing={0.5}
                            sx={{ alignItems: 'center' }}
                          >
                            <Typography
                              variant="subtitle2"
                              sx={{ flexGrow: 1 }}
                            >
                              Rule {index + 1}
                            </Typography>
                            <IconButton
                              size="small"
                              aria-label="Move rule up"
                              title="Move rule up"
                              disabled={index === 0}
                              onClick={() => swap(index, index - 1)}
                            >
                              <CippIcons.KeyboardArrowUp fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label="Move rule down"
                              title="Move rule down"
                              disabled={index === fields.length - 1}
                              onClick={() => swap(index, index + 1)}
                            >
                              <CippIcons.KeyboardArrowDown fontSize="small" />
                            </IconButton>
                            <IconButton
                              size="small"
                              aria-label="Remove rule"
                              title="Remove rule"
                              disabled={fields.length === 1}
                              onClick={() => remove(index)}
                            >
                              <CippIcons.Delete fontSize="small" />
                            </IconButton>
                          </Stack>
                          <Grid container spacing={2}>
                            <Grid size={{ xs: 12, md: 6, lg: 3.5 }}>
                              <CippFormTenantSelector
                                name={`ApprovalRules.${index}.ApprovalTenants`}
                                label="Tenants that need approval"
                                placeholder="Leave empty to apply this rule in every tenant"
                                valueField="customerId"
                                includeGroups={true}
                                required={false}
                                formControl={formControl}
                              />
                            </Grid>
                            <Grid size={{ xs: 12, md: 6, lg: 3.5 }}>
                              <CippFormComponent
                                type="autoComplete"
                                name={`ApprovalRules.${index}.ApprovalTriggerRoles`}
                                label="Roles that need approval"
                                placeholder="Leave empty to apply this rule to every request"
                                options={jitAdminRoles.map((role) => ({
                                  label: role.Name,
                                  value: role.ObjectId,
                                }))}
                                multiple={true}
                                creatable={false}
                                formControl={formControl}
                              />
                            </Grid>
                            <Grid size={{ xs: 12, md: 8, lg: 3 }}>
                              <CippFormComponent
                                type="autoComplete"
                                name={`ApprovalRules.${index}.ApproverRoles`}
                                label="Approver roles"
                                placeholder="CIPP roles whose users can approve requests"
                                api={{
                                  url: '/api/ListCustomRole',
                                  queryKey: 'CustomRoleList',
                                  labelField: 'RoleName',
                                  valueField: 'RoleName',
                                }}
                                multiple={true}
                                creatable={false}
                                formControl={formControl}
                                validators={{
                                  validate: (value) =>
                                    !requireApproval ||
                                    value?.length > 0 ||
                                    'Select at least one approver role',
                                }}
                              />
                            </Grid>
                            <Grid size={{ xs: 12, md: 4, lg: 2 }}>
                              <CippFormComponent
                                type="number"
                                name={`ApprovalRules.${index}.RequiredApprovals`}
                                label="Approvals required"
                                formControl={formControl}
                                validators={{
                                  min: {
                                    value: 1,
                                    message: 'At least one approval is required',
                                  },
                                }}
                              />
                            </Grid>
                          </Grid>
                        </Stack>
                      ))}
                      <Box>
                        <Button
                          size="small"
                          startIcon={<CippIcons.Add fontSize="small" />}
                          onClick={() => append(emptyRule)}
                        >
                          Add Rule
                        </Button>
                      </Box>
                      <Typography
                        variant="body2"
                        sx={{ color: 'text.secondary' }}
                      >
                        Each approver gets an email about new requests, and the
                        requester gets one with the decision. The configured
                        notification methods receive every event as well, and
                        on the new CIPP infrastructure approvers also get a
                        push if they have it enabled. The requester cannot
                        approve their own request, and any rejection ends the
                        request.
                      </Typography>
                    </Stack>
                  )}
                </Stack>
                <CippApiResults apiObject={jitChange} />
              </CardContent>
            </Card>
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
