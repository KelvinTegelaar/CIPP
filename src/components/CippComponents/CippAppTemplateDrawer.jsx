import React, { useEffect, useCallback, useState } from 'react'
import { CippIcons } from '../../utils/icon-registry'
import {
  Button,
  CircularProgress,
  Divider,
  Typography,
  Chip,
  IconButton,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  Alert,
  Stack,
  Tooltip,
} from '@mui/material'
import { Grid } from '@mui/system'
import { useForm, useWatch } from 'react-hook-form'
import { CippOffCanvas } from './CippOffCanvas'
import CippFormComponent from './CippFormComponent'
import { CippFormCondition } from './CippFormCondition'
import { CippApiResults } from './CippApiResults'
import { ApiGetCall, ApiPostCall } from '../../api/ApiCall'
import { CippAppPackageFields } from './CippAppPackageFields'
import { CippMacAppPackageFields } from './CippMacAppPackageFields'
import { downloadAppPackage } from '../../utils/intunewin-package'
import edgeLanguageList from '../../data/edgeLanguageList.json'
import officeLanguageList from '../../data/officeLanguageList.json'

const appTypeLabels = {
  mspApp: 'MSP Vendor App',
  StoreApp: 'Store App',
  chocolateyApp: 'Chocolatey App',
  officeApp: 'Microsoft Office',
  edgeApp: 'Microsoft Edge',
  win32ScriptApp: 'Custom Application',
  win32PackageApp: 'Win32 App (.exe, .msi or .intunewin)',
  macOSPackageApp: 'macOS Package (.pkg/.dmg)',
}

export const CippAppTemplateDrawer = ({
  buttonText = 'Create Template',
  editData = null,
  open = false,
  onClose,
}) => {
  const [drawerVisible, setDrawerVisible] = useState(false)
  const [apps, setApps] = useState([])
  const [editGUID, setEditGUID] = useState(null)
  const formControl = useForm({ mode: 'onChange' })
  const templateFormControl = useForm({ mode: 'onChange' })

  const [fetchKey, setFetchKey] = useState(null)

  useEffect(() => {
    if (open && editData?.GUID) {
      setFetchKey(`AppTemplate-${editData.GUID}-${Date.now()}`)
    }
  }, [open, editData?.GUID])

  const templateFetch = ApiGetCall({
    url: editData?.GUID ? `/api/ListAppTemplates?ID=${editData.GUID}` : null,
    queryKey: fetchKey,
    waiting: !!(open && editData?.GUID && fetchKey),
  })

  useEffect(() => {
    if (open && editData && templateFetch.isSuccess && templateFetch.data) {
      const template = Array.isArray(templateFetch.data)
        ? templateFetch.data[0]
        : templateFetch.data
      if (!template) return

      setEditGUID(template.GUID || editData.GUID || null)
      templateFormControl.reset({
        templateName: template.displayName || editData.displayName || '',
        templateDescription: template.description || editData.description || '',
      })

      let appsArray = template.Apps || []
      if (typeof appsArray === 'string') {
        try {
          appsArray = JSON.parse(appsArray)
        } catch {
          appsArray = []
        }
      }
      if (!Array.isArray(appsArray)) {
        appsArray = []
      }
      const loadedApps = appsArray.map((app) => ({
        appType: app.appType,
        appName: app.appName,
        config: typeof app.config === 'string' ? app.config : JSON.stringify(app.config),
      }))
      setApps(loadedApps)
      setDrawerVisible(true)
    }
  }, [open, editData, templateFetch.isSuccess, templateFetch.data])

  const applicationType = useWatch({
    control: formControl.control,
    name: 'appType',
  })

  // True while a package upload or packaging is running
  const [packageBusy, setPackageBusy] = useState(false)

  const searchQuerySelection = useWatch({
    control: formControl.control,
    name: 'packageSearch',
  })

  const updateSearchSelection = useCallback(
    (searchQuerySelection) => {
      if (searchQuerySelection) {
        formControl.setValue('packagename', searchQuerySelection.value.packagename)
        formControl.setValue('applicationName', searchQuerySelection.value.applicationName)
        formControl.setValue('description', searchQuerySelection.value.description)
        if (searchQuerySelection.value.customRepo) {
          formControl.setValue('customRepo', searchQuerySelection.value.customRepo)
        }
      }
    },
    [formControl.setValue]
  )

  useEffect(() => {
    updateSearchSelection(searchQuerySelection)
  }, [updateSearchSelection, searchQuerySelection])

  const ChocosearchResults = ApiPostCall({ urlFromData: true })
  const winGetSearchResults = ApiPostCall({ urlFromData: true })
  const downloadCall = ApiPostCall({})
  const [downloadingIndex, setDownloadingIndex] = useState(null)
  const [downloadError, setDownloadError] = useState(null)

  // Only a saved package can be downloaded; one uploaded in this session still has its packageUpload
  const getSavedPackageId = (app) => {
    if (app.appType !== 'win32PackageApp' && app.appType !== 'macOSPackageApp') return null
    try {
      const config = typeof app.config === 'string' ? JSON.parse(app.config) : app.config
      return config?.packageId && !config?.packageUpload ? config.packageId : null
    } catch {
      return null
    }
  }

  const handleDownloadApp = async (index, packageId) => {
    setDownloadingIndex(index)
    setDownloadError(null)
    try {
      await downloadAppPackage({
        packageId,
        post: (url, data) => downloadCall.mutateAsync({ url, data }),
      })
    } catch (error) {
      setDownloadError(String(error?.response?.data?.Results ?? error?.message ?? 'Download failed'))
    } finally {
      setDownloadingIndex(null)
    }
  }

  const saveTemplate = ApiPostCall({
    urlFromData: true,
    relatedQueryKeys: ['ListAppTemplates*', 'ListAppPackageStorage'],
  })

  const searchApp = (searchText, type) => {
    if (type === 'choco') {
      ChocosearchResults.mutate({
        url: '/api/ListAppsRepository',
        data: { search: searchText },
        queryKey: `SearchApp-${searchText}-${type}`,
      })
    }
    if (type === 'StoreApp') {
      winGetSearchResults.mutate({
        url: '/api/ListPotentialApps',
        data: { searchString: searchText, type: 'WinGet' },
        queryKey: `SearchApp-${searchText}-${type}`,
      })
    }
  }

  const getAppName = (formData) => {
    const type = formData.appType?.value
    if (type === 'mspApp') return formData.displayName || formData.rmmname?.label || 'MSP App'
    if (type === 'officeApp') return 'Microsoft 365 Apps'
    if (type === 'edgeApp') return 'Microsoft Edge'
    return formData.applicationName || formData.packagename || 'Unnamed App'
  }

  const handleAddApp = () => {
    const formData = formControl.getValues()
    if (!formData.appType?.value) return

    const appEntry = {
      appType: formData.appType.value,
      appName: getAppName(formData),
      config: JSON.stringify(formData),
    }

    setApps((prev) => [...prev, appEntry])
    formControl.reset({ appType: null })
  }

  const handleEditApp = (index) => {
    const currentForm = formControl.getValues()
    const appToEdit = apps[index]

    setApps((prev) => {
      const updated = [...prev]
      if (currentForm.appType?.value) {
        updated.push({
          appType: currentForm.appType.value,
          appName: getAppName(currentForm),
          config: JSON.stringify(currentForm),
        })
      }
      return updated.filter((_, i) => i !== index)
    })

    const config = JSON.parse(appToEdit.config)
    if (!config.appType || typeof config.appType === 'string') {
      const typeValue = appToEdit.appType || config.appType
      config.appType = {
        label: appTypeLabels[typeValue] || typeValue,
        value: typeValue,
      }
    }
    // Normalize "Save as Template" configs to form fields, canonicalizing on the
    // lowercase applicationName so deploy-time ConvertFrom-Json never sees both casings.
    if (config.IntuneBody) {
      const body = config.IntuneBody
      if (!config.applicationName) {
        config.applicationName = config.ApplicationName || body.displayName || ''
      }
      delete config.ApplicationName
      if (!config.description) config.description = body.description || ''
      if (!config.AssignTo) config.AssignTo = config.assignTo || 'On'
      // WinGet/Store: packageIdentifier
      if (!config.packagename && body.packageIdentifier) {
        config.packagename = body.packageIdentifier
      }
      // Chocolatey: extract package name from detection rules or install command
      if (!config.packagename && body.detectionRules?.[0]?.fileOrFolderName) {
        config.packagename = body.detectionRules[0].fileOrFolderName
      }
      if (!config.packagename && body.installCommandLine) {
        const match = body.installCommandLine.match(/-Packagename\s+(\S+)/i)
        if (match) config.packagename = match[1]
      }
      // Chocolatey: custom repo
      if (!config.customRepo && body.installCommandLine) {
        const repoMatch = body.installCommandLine.match(/-CustomRepo\s+(\S+)/i)
        if (repoMatch) config.customRepo = repoMatch[1]
      }
    }
    // Canonical spelling only, same as ApplicationName above. Leaving 'assignTo' next to
    // 'AssignTo' puts both on the form and stores both on save, and PowerShell's ConvertFrom-Json
    // cannot read an object holding two casings of one key.
    if (!config.AssignTo && config.assignTo) config.AssignTo = config.assignTo
    delete config.assignTo
    formControl.reset({ appType: config.appType })
    setTimeout(() => {
      Object.entries(config).forEach(([key, value]) => {
        if (key !== 'appType') {
          formControl.setValue(key, value)
        }
      })
    }, 100)
  }

  const handleRemoveApp = (index) => {
    setApps((prev) => prev.filter((_, i) => i !== index))
  }

  const getTotalApps = () => {
    const currentForm = formControl.getValues()
    const formHasApp = !!currentForm.appType?.value
    return apps.length + (formHasApp ? 1 : 0)
  }

  const handleSaveTemplate = () => {
    const templateData = templateFormControl.getValues()
    const currentForm = formControl.getValues()

    const allApps = [...apps]
    if (currentForm.appType?.value) {
      allApps.push({
        appType: currentForm.appType.value,
        appName: getAppName(currentForm),
        config: JSON.stringify(currentForm),
      })
    }

    if (!templateData.templateName || allApps.length === 0) return

    const payload = {
      displayName: templateData.templateName,
      description: templateData.templateDescription || '',
      apps: allApps,
    }
    if (editGUID) {
      payload.GUID = editGUID
    }
    saveTemplate.mutate({
      url: '/api/AddAppTemplate',
      data: payload,
    })
  }

  const handleClose = () => {
    setDrawerVisible(false)
    formControl.reset({ appType: null })
    templateFormControl.reset({ templateName: '', templateDescription: '' })
    setApps([])
    setEditGUID(null)
    saveTemplate.reset()
    if (onClose) onClose()
  }

  return (
    <>
      {!onClose && (
        <Button onClick={() => setDrawerVisible(true)} startIcon={<CippIcons.Add />}>
          {buttonText}
        </Button>
      )}
      <CippOffCanvas
        title={editGUID ? 'Edit Application Template' : 'Create Application Template'}
        visible={drawerVisible}
        onClose={handleClose}
        size="xl"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={saveTemplate} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSaveTemplate}
                disabled={getTotalApps() === 0 || saveTemplate.isPending}
                startIcon={<CippIcons.Save />}
              >
                {saveTemplate.isPending
                  ? 'Saving...'
                  : saveTemplate.isSuccess
                    ? editGUID
                      ? 'Saved'
                      : 'Save Another'
                    : `${editGUID ? 'Update' : 'Save'} Template (${getTotalApps()} app${getTotalApps() !== 1 ? 's' : ''})`}
              </Button>
              <Button variant="outlined" onClick={handleClose}>
                Close
              </Button>
            </div>
          </Stack>
        }
      >
        <Grid container spacing={2}>
          {/* Template Info */}
          <Grid size={{ md: 6, xs: 12 }}>
            <CippFormComponent
              type="textField"
              label="Template Name"
              name="templateName"
              formControl={templateFormControl}
              validators={{ required: 'Template name is required' }}
            />
          </Grid>
          <Grid size={{ md: 6, xs: 12 }}>
            <CippFormComponent
              type="textField"
              label="Description"
              name="templateDescription"
              formControl={templateFormControl}
            />
          </Grid>

          {/* Added Apps List */}
          {apps.length > 0 && (
            <Grid size={{ xs: 12, md: 5 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Apps in this template:
              </Typography>
              {downloadError && (
                <Alert severity="error" sx={{ mb: 1 }} onClose={() => setDownloadError(null)}>
                  {downloadError}
                </Alert>
              )}
              <List dense>
                {apps.map((app, index) => {
                  const savedPackageId = getSavedPackageId(app)
                  return (
                    <ListItem key={index} divider>
                      <Chip
                        label={appTypeLabels[app.appType] || app.appType}
                        size="small"
                        color="primary"
                        variant="outlined"
                        sx={{ mr: 1 }}
                      />
                      <ListItemText primary={app.appName} />
                      <ListItemSecondaryAction>
                        {savedPackageId && (
                          <Tooltip title="Download installer">
                            <span>
                              <IconButton
                                aria-label="Download installer"
                                onClick={() => handleDownloadApp(index, savedPackageId)}
                                disabled={downloadingIndex !== null}
                                size="small"
                              >
                                {downloadingIndex === index ? (
                                  <CircularProgress size={16} />
                                ) : (
                                  <CippIcons.Download fontSize="small" />
                                )}
                              </IconButton>
                            </span>
                          </Tooltip>
                        )}
                        <IconButton onClick={() => handleEditApp(index)} size="small">
                          <CippIcons.Edit fontSize="small" />
                        </IconButton>
                        <IconButton edge="end" onClick={() => handleRemoveApp(index)} size="small">
                          <CippIcons.Delete fontSize="small" />
                        </IconButton>
                      </ListItemSecondaryAction>
                    </ListItem>
                  )
                })}
              </List>
            </Grid>
          )}

          <Grid size={{ xs: 12 }}>
            <Divider sx={{ my: 1 }} />
            <Typography variant="subtitle1" sx={{ mb: 1 }}>
              Add Application
            </Typography>
          </Grid>

          {/* App Type Selector */}
          <Grid size={{ xs: 12 }}>
            <CippFormComponent
              type="autoComplete"
              label="Select Application Type"
              name="appType"
              options={[
                { label: 'MSP Vendor App', value: 'mspApp' },
                { label: 'Store App', value: 'StoreApp' },
                { label: 'Chocolatey App', value: 'chocolateyApp' },
                { label: 'Microsoft Office', value: 'officeApp' },
                { label: 'Microsoft Edge', value: 'edgeApp' },
                { label: 'Custom Application', value: 'win32ScriptApp' },
                { label: 'Win32 App (.exe, .msi or .intunewin)', value: 'win32PackageApp' },
                { label: 'macOS Package (.pkg/.dmg)', value: 'macOSPackageApp' },
              ]}
              multiple={false}
              formControl={formControl}
            />
          </Grid>

          {/* MSP App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="mspApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Select MSP Tool"
                name="rmmname"
                options={[
                  { value: 'datto', label: 'Datto RMM' },
                  { value: 'syncro', label: 'Syncro RMM' },
                  { value: 'huntress', label: 'Huntress' },
                  { value: 'automate', label: 'CW Automate' },
                  { value: 'cwcommand', label: 'CW Command' },
                  { value: 'ninja', label: 'NinjaOne' },
                ]}
                formControl={formControl}
                multiple={false}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Display Name"
                name="displayName"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 5 }}>
              <Alert severity="info">
                Enter tenant-specific parameters (keys, URLs, IDs) below. You can enter a literal
                value that is the same for every tenant, or reference a CIPP custom variable like{' '}
                <code>%DattoSiteID%</code> (type <code>%</code> to browse). Variables are resolved
                per tenant at deployment, so define the value once per tenant in your CIPP custom
                variables and reuse this template everywhere.
              </Alert>
            </Grid>

            {/* Datto RMM */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="datto"
            >
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Server URL (e.g., https://pinotage.rmm.datto.com or %DattoURL%)"
                  name="params.DattoURL"
                  formControl={formControl}
                />
              </Grid>
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Site ID / GUID (e.g., %DattoSiteID%)"
                  name="params.DattoGUID"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>

            {/* Syncro RMM */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="syncro"
            >
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Client URL (e.g., %SyncroClientURL%)"
                  name="params.ClientURL"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>

            {/* Huntress */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="huntress"
            >
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Organization Key (e.g., %HuntressOrgKey%)"
                  name="params.Orgkey"
                  formControl={formControl}
                />
              </Grid>
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Account Key (e.g., %HuntressAccountKey%)"
                  name="params.AccountKey"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>

            {/* CW Automate */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="automate"
            >
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Automate Server incl. HTTPS (e.g., %AutomateServer%)"
                  name="params.Server"
                  formControl={formControl}
                />
              </Grid>
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Installer Token (e.g., %AutomateInstallerToken%)"
                  name="params.InstallerToken"
                  formControl={formControl}
                />
              </Grid>
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Location ID (e.g., %AutomateLocationID%)"
                  name="params.LocationID"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>

            {/* CW Command */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="cwcommand"
            >
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Client URL (e.g., %CWCommandClientURL%)"
                  name="params.ClientURL"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>

            {/* NinjaOne */}
            <CippFormCondition
              formControl={formControl}
              field="rmmname.value"
              compareType="is"
              compareValue="ninja"
            >
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="textFieldWithVariables"
                  label="Installer Token (e.g., %NinjaOneToken%)"
                  name="params.NinjaToken"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>
          </CippFormCondition>

          {/* Store/WinGet App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="StoreApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Search Packages"
                name="searchQuery"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Button
                onClick={() => searchApp(formControl.getValues('searchQuery'), 'StoreApp')}
                disabled={winGetSearchResults.isPending}
              >
                Search
              </Button>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Select Package"
                name="packageSearch"
                options={
                  winGetSearchResults.data?.data
                    ? winGetSearchResults.data.data.map((item) => ({
                        value: item,
                        label: `${item.applicationName} - ${item.packagename}`,
                      }))
                    : []
                }
                multiple={false}
                formControl={formControl}
                isFetching={winGetSearchResults.isPending}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="WinGet Package Identifier"
                name="packagename"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Application Name"
                name="applicationName"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Description"
                name="description"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Install as system"
                name="InstallAsSystem"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Mark for Uninstallation"
                name="InstallationIntent"
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>

          {/* Chocolatey App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="chocolateyApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Search Packages"
                name="searchQuery"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Button
                onClick={() => searchApp(formControl.getValues('searchQuery'), 'choco')}
                disabled={ChocosearchResults.isPending}
              >
                Search
              </Button>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Select Package"
                name="packageSearch"
                options={
                  ChocosearchResults.isSuccess && ChocosearchResults.data?.data
                    ? ChocosearchResults.data.data.Results?.map((item) => ({
                        value: item,
                        label: `${item.applicationName} - ${item.packagename}`,
                      }))
                    : []
                }
                multiple={false}
                formControl={formControl}
                isFetching={ChocosearchResults.isPending}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Chocolatey Package Name"
                name="packagename"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Application Name"
                name="applicationName"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Description"
                name="description"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Custom Repository URL"
                name="customRepo"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Custom Chocolatey Arguments"
                name="customArguments"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Install as system"
                name="InstallAsSystem"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Disable Restart"
                name="DisableRestart"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Mark for Uninstallation"
                name="InstallationIntent"
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>

          {/* Office App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="officeApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Excluded Apps"
                name="excludedApps"
                options={[
                  { value: 'access', label: 'Access' },
                  { value: 'excel', label: 'Excel' },
                  { value: 'oneNote', label: 'OneNote' },
                  { value: 'outlook', label: 'Outlook' },
                  { value: 'powerPoint', label: 'PowerPoint' },
                  { value: 'publisher', label: 'Publisher' },
                  { value: 'teams', label: 'Teams' },
                  { value: 'word', label: 'Word' },
                  { value: 'lync', label: 'Skype For Business' },
                  { value: 'bing', label: 'Bing' },
                ]}
                multiple={true}
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Update Channel"
                name="updateChannel"
                options={[
                  { value: 'current', label: 'Current Channel' },
                  { value: 'firstReleaseCurrent', label: 'Current (Preview)' },
                  { value: 'monthlyEnterprise', label: 'Monthly Enterprise' },
                  { value: 'deferred', label: 'Semi-Annual Enterprise' },
                  { value: 'firstReleaseDeferred', label: 'Semi-Annual Enterprise (Preview)' },
                ]}
                multiple={false}
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Languages"
                name="languages"
                options={officeLanguageList.map(({ language, tag }) => ({
                  value: tag,
                  label: `${language} (${tag})`,
                }))}
                multiple={true}
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Use Shared Computer Activation"
                name="SharedComputerActivation"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="64 Bit (Recommended)"
                name="arch"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Remove other versions"
                name="RemoveVersions"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Accept License"
                name="AcceptLicense"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Use Custom XML Configuration"
                name="useCustomXml"
                formControl={formControl}
              />
            </Grid>
            <CippFormCondition
              formControl={formControl}
              field="useCustomXml"
              compareType="is"
              compareValue={true}
            >
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Custom Office Configuration XML"
                  name="customXml"
                  formControl={formControl}
                  multiline
                  rows={10}
                  validators={{ required: 'Please provide custom XML configuration' }}
                />
                <Alert severity="info" sx={{ mt: 1 }}>
                  Provide a custom Office Configuration XML. When using custom XML, all other Office
                  configuration options above will be ignored. See{' '}
                  <a href="https://config.office.com/" target="_blank" rel="noopener noreferrer">
                    Office Customization Tool
                  </a>{' '}
                  to generate XML.
                </Alert>
              </Grid>
            </CippFormCondition>
          </CippFormCondition>

          {/* Edge App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="edgeApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Edge Channel"
                name="edgeChannel"
                options={[
                  { value: 'stable', label: 'Stable' },
                  { value: 'beta', label: 'Beta' },
                  { value: 'dev', label: 'Dev' },
                ]}
                multiple={false}
                formControl={formControl}
                validators={{ required: 'Please select an Edge channel' }}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="autoComplete"
                label="Display Language (optional)"
                name="displayLanguageLocale"
                options={edgeLanguageList.map(({ language, tag }) => ({
                  value: tag,
                  label: `${language} (${tag})`,
                }))}
                multiple={false}
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>

          {/* Win32 Script App Fields */}
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="win32ScriptApp"
          >
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Application Name"
                name="applicationName"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ md: 6, xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Publisher"
                name="publisher"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Description"
                name="description"
                formControl={formControl}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Install Script (PowerShell)"
                name="installScript"
                formControl={formControl}
                multiline
                rows={8}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Uninstall Script (PowerShell, Optional)"
                name="uninstallScript"
                formControl={formControl}
                multiline
                rows={6}
              />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Use Detection Script instead of file/path detection"
                name="useDetectionScript"
                formControl={formControl}
              />
            </Grid>
            <CippFormCondition
              formControl={formControl}
              field="useDetectionScript"
              compareType="is"
              compareValue={true}
            >
              <Grid size={{ xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Detection Script (PowerShell — exit 0 with STDOUT = detected)"
                  name="detectionScript"
                  formControl={formControl}
                  multiline
                  rows={6}
                  validators={{
                    required: 'Detection script is required when using script detection',
                  }}
                />
              </Grid>
            </CippFormCondition>
            <CippFormCondition
              formControl={formControl}
              field="useDetectionScript"
              compareType="is"
              compareValue={false}
            >
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Detection Path (e.g., C:\Program Files\MyApp or %ProgramData%\MyApp)"
                  name="detectionPath"
                  formControl={formControl}
                />
              </Grid>
              <Grid size={{ md: 6, xs: 12 }}>
                <CippFormComponent
                  type="textField"
                  label="Detection File/Folder Name (Optional, e.g., app.exe)"
                  name="detectionFile"
                  formControl={formControl}
                />
              </Grid>
            </CippFormCondition>
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="switch"
                label="Install as System"
                name="InstallAsSystem"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Disable Restart"
                name="DisableRestart"
                formControl={formControl}
                defaultValue={true}
              />
              <CippFormComponent
                type="switch"
                label="Run as 32-bit"
                name="runAs32Bit"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="Enforce signature check"
                name="enforceSignatureCheck"
                formControl={formControl}
              />
              <CippFormComponent
                type="switch"
                label="Mark for Uninstallation"
                name="InstallationIntent"
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>

          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="win32PackageApp"
          >
            <CippAppPackageFields formControl={formControl} onBusyChange={setPackageBusy} />
          </CippFormCondition>
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="is"
            compareValue="macOSPackageApp"
          >
            <CippMacAppPackageFields formControl={formControl} onBusyChange={setPackageBusy} />
          </CippFormCondition>

          {/* Assignment (shared across all types) */}
          {applicationType?.value && (
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="radio"
                name="AssignTo"
                label="Assignment"
                options={[
                  { label: 'Do Not Assign', value: 'On' },
                  { label: 'Assign to All Users', value: 'allLicensedUsers' },
                  { label: 'Assign to All Devices', value: 'AllDevices' },
                  { label: 'Assign to All Users and Devices', value: 'AllDevicesAndUsers' },
                  { label: 'Assign to Custom Group', value: 'customGroup' },
                ]}
                formControl={formControl}
                row
              />
            </Grid>
          )}
          <CippFormCondition
            formControl={formControl}
            field="AssignTo"
            compareType="is"
            compareValue="customGroup"
          >
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Custom Group Names separated by comma. Wildcards (*) are allowed"
                name="customGroup"
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>
          <CippFormCondition
            formControl={formControl}
            field="AssignTo"
            compareType="isNot"
            compareValue="On"
          >
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="textField"
                label="Exclude Group Names separated by comma. Wildcards (*) are allowed"
                name="excludeGroup"
                formControl={formControl}
              />
            </Grid>
          </CippFormCondition>
          <CippFormCondition
            formControl={formControl}
            field="appType.value"
            compareType="isOneOf"
            compareValue={['mspApp', 'StoreApp', 'chocolateyApp', 'win32ScriptApp', 'win32PackageApp']}
          >
            <CippFormCondition
              formControl={formControl}
              field="AssignTo"
              compareType="isOneOf"
              compareValue={['AllDevices', 'customGroup']}
            >
              <CippFormCondition
                formControl={formControl}
                field="InstallationIntent"
                compareType="isNot"
                compareValue={true}
              >
                <Grid size={{ xs: 12 }}>
                  <CippFormComponent
                    type="switch"
                    label="Also make available to all users in Company Portal, so they can reinstall it themselves"
                    name="AlsoAvailable"
                    formControl={formControl}
                  />
                </Grid>
              </CippFormCondition>
            </CippFormCondition>
          </CippFormCondition>

          {/* Add App Button */}
          {applicationType?.value && (
            <Grid size={{ xs: 12 }}>
              <Button
                variant="outlined"
                onClick={handleAddApp}
                startIcon={<CippIcons.Add />}
                disabled={packageBusy}
              >
                Add App to Template
              </Button>
            </Grid>
          )}
        </Grid>
      </CippOffCanvas>
    </>
  )
}
