import { Box, Chip } from '@mui/material'
import { Grid } from '@mui/system'
import { PropertyListItem } from '../property-list-item'
import { CippPropertyListCard } from '../CippCards/CippPropertyListCard'
import CippFormComponent from '../CippComponents/CippFormComponent'
import countryList from '../../data/countryList.json'
import { ApiGetCall } from '../../api/ApiCall'

export const defaultPortalLinks = {
  M365_Portal: true,
  Exchange_Portal: true,
  Entra_Portal: true,
  Teams_Portal: true,
  Azure_Portal: true,
  Intune_Portal: true,
  SharePoint_Admin: true,
  Security_Portal: true,
  Compliance_Portal: true,
  Power_Platform_Portal: true,
  Power_BI_Portal: true,
}

// Switches that are on until someone saves otherwise
export const builtInDefaults = {
  bookmarkSidebar: true,
  showRecentTenants: true,
}

// Settings an administrator can stop users from changing, in the order the admin page lists them
export const enforceableSettings = [
  { name: 'offboardingDefaults', label: 'Offboarding defaults' },
  {
    name: 'userAttributes',
    label: 'Added attributes when creating a new user',
  },
  { name: 'usageLocation', label: 'Default usage location' },
  { name: 'portalLinks', label: 'Portal links' },
]

// Each user's own choice, so never part of the organisation defaults
const personalFields = ['tableViewMode', 'portalLinks.Login_Hint']

export const CippLockedSetting = ({ locked, children }) =>
  locked ? (
    <Box inert sx={{ opacity: 0.6 }}>
      {children}
    </Box>
  ) : (
    children
  )

// The one way an enforced setting is marked, on a field label or a card title
// dim: off when the chip sits inside a card that is already dimmed as a whole
const withAdminChip = (label, dim = true) => (
  <Box
    sx={{
      display: 'flex',
      alignItems: 'center',
      gap: 1,
      flexWrap: 'wrap',
      opacity: dim ? 0.6 : 1,
    }}
  >
    {label}
    <Chip size="small" variant="outlined" label="Set by your administrator" />
  </Box>
)

// locked: setting names enforced for this user. orgMode: editing the organisation defaults.
const applyLocks = (items, locked, orgMode) =>
  items
    .filter(
      (item) => !(orgMode && personalFields.includes(item.value.props.name))
    )
    .map((item) => {
      const name = item.value.props.name
      if (personalFields.includes(name) || !locked.includes(name.split('.')[0]))
        return item
      return {
        label: withAdminChip(item.label),
        value: <CippLockedSetting locked>{item.value}</CippLockedSetting>,
      }
    })

// Shown side by side at the bottom of General Settings
const generalSwitches = [
  { name: 'persistFilters', label: 'Save last used table filter' },
  {
    name: 'showTenantNames',
    label: 'Show tenant names instead of domains in tables',
  },
  {
    name: 'absoluteDates',
    label: 'Show exact dates instead of relative dates in tables',
  },
  {
    name: 'portalLinks.Login_Hint',
    label: 'Preselect my account on Microsoft portal links (login_hint)',
  },
]

const addedAttributes = [
  { value: 'consentProvidedForMinor', label: 'consentProvidedForMinor' },
  { value: 'employeeId', label: 'employeeId' },
  { value: 'employeeHireDate', label: 'employeeHireDate' },
  { value: 'employeeLeaveDateTime', label: 'employeeLeaveDateTime' },
  { value: 'employeeType', label: 'employeeType' },
  { value: 'faxNumber', label: 'faxNumber' },
  {
    value: 'legalAgeGroupClassification',
    label: 'legalAgeGroupClassification',
  },
  { value: 'officeLocation', label: 'officeLocation' },
  { value: 'otherMails', label: 'otherMails' },
  { value: 'showInAddressList', label: 'showInAddressList' },
  { value: 'sponsor', label: 'sponsor' },
]

const pageSizes = [
  { value: '25', label: '25' },
  { value: '50', label: '50' },
  { value: '100', label: '100' },
  { value: '250', label: '250' },
]

const languageListOptions = countryList.map((language) => {
  return { value: language.Code, label: language.Name }
})

// Portal links configuration
const portalLinksConfig = [
  {
    name: 'portalLinks.M365_Portal',
    label: 'M365',
  },
  {
    name: 'portalLinks.Exchange_Portal',
    label: 'Exchange',
  },
  {
    name: 'portalLinks.Entra_Portal',
    label: 'Entra',
  },
  {
    name: 'portalLinks.Teams_Portal',
    label: 'Teams',
  },
  {
    name: 'portalLinks.Azure_Portal',
    label: 'Azure',
  },
  {
    name: 'portalLinks.Intune_Portal',
    label: 'Intune',
  },
  {
    name: 'portalLinks.SharePoint_Admin',
    label: 'SharePoint',
  },
  {
    name: 'portalLinks.Security_Portal',
    label: 'Security',
  },
  {
    name: 'portalLinks.Compliance_Portal',
    label: 'Purview',
  },
  {
    name: 'portalLinks.Power_Platform_Portal',
    label: 'Power Platform',
  },
  {
    name: 'portalLinks.Power_BI_Portal',
    label: 'Power BI',
  },
]

export const CippGeneralPreferences = ({
  formControl,
  locked = [],
  orgMode = false,
}) => {
  // Test suites for the default Home page suite selector (shared cache with the dashboard)
  const reportsApi = ApiGetCall({
    url: '/api/ListTestReports',
    queryKey: 'ListTestReports',
  })

  return (
    <CippPropertyListCard
      showDivider={false}
      title="General Settings"
      propertyItems={applyLocks(
        [
          {
            label: 'Default usage location for users *',
            value: (
              <CippFormComponent
                type="autoComplete"
                creatable={false}
                disableClearable={true}
                name="usageLocation"
                formControl={formControl}
                multiple={false}
                options={languageListOptions}
                validators={{
                  required: { value: true, message: 'This field is required' },
                }}
              />
            ),
          },
          {
            label: 'Default Page Size *',
            value: (
              <CippFormComponent
                type="autoComplete"
                disableClearable={true}
                defaultValue={{ value: '25', label: '25' }}
                name="tablePageSize"
                formControl={formControl}
                multiple={false}
                options={pageSizes}
                validators={{
                  required: { value: true, message: 'This field is required' },
                }}
              />
            ),
          },
          {
            label: 'Table view on small screens',
            value: (
              <CippFormComponent
                type="autoComplete"
                creatable={false}
                disableClearable={true}
                defaultValue={{
                  value: 'auto',
                  label: 'Automatic (cards on mobile)',
                }}
                name="tableViewMode"
                formControl={formControl}
                multiple={false}
                options={[
                  { value: 'auto', label: 'Automatic (cards on mobile)' },
                  { value: 'cards', label: 'Always card list' },
                  { value: 'table', label: 'Always classic table' },
                ]}
              />
            ),
          },
          {
            label: 'Default test suite on the Home page',
            value: (
              <CippFormComponent
                type="autoComplete"
                creatable={false}
                name="defaultTestSuite"
                formControl={formControl}
                multiple={false}
                options={(reportsApi.data || []).map((report) => ({
                  value: report.id,
                  label: report.name,
                }))}
                isFetching={reportsApi.isFetching}
              />
            ),
          },
          {
            label: 'Added Attributes when creating a new user',
            value: (
              <CippFormComponent
                type="autoComplete"
                options={addedAttributes}
                name="userAttributes"
                formControl={formControl}
                multiple={true}
              />
            ),
          },
        ],
        locked,
        orgMode
      ).concat({
        label: '',
        value: (
          <Grid container>
            {generalSwitches
              .filter(
                (item) => !(orgMode && personalFields.includes(item.name))
              )
              .map((item) => (
                <Grid key={item.name} size={{ xs: 12, md: 6 }}>
                  <PropertyListItem
                    component="div"
                    sx={{ px: 0, py: 0.5 }}
                    label={item.label}
                    value={
                      <CippFormComponent
                        type="switch"
                        name={item.name}
                        formControl={formControl}
                      />
                    }
                  />
                </Grid>
              ))}
          </Grid>
        ),
      })}
    />
  )
}

export const CippNavigationPreferences = ({
  formControl,
  locked = [],
  orgMode = false,
}) => (
  <CippPropertyListCard
    layout="two"
    showDivider={false}
    title="Navigation Settings"
    propertyItems={applyLocks(
      [
        {
          label: 'Show Sidebar Bookmarks',
          value: (
            <CippFormComponent
              type="switch"
              name="bookmarkSidebar"
              formControl={formControl}
            />
          ),
        },
        {
          label: 'Show Popover Bookmarks',
          value: (
            <CippFormComponent
              type="switch"
              name="bookmarkPopover"
              formControl={formControl}
            />
          ),
        },
        {
          label: 'Bookmark Reorder Mode',
          value: (
            <CippFormComponent
              type="radio"
              name="bookmarkReorderMode"
              formControl={formControl}
              row={true}
              options={[
                { value: 'arrows', label: 'Arrow Buttons' },
                { value: 'drag', label: 'Drag and Drop' },
              ]}
            />
          ),
        },
        {
          label: 'Compact Navigation',
          value: (
            <CippFormComponent
              type="switch"
              name="compactNav"
              formControl={formControl}
            />
          ),
        },
        {
          label: 'Show Recent Tenants in Tenant Selector',
          value: (
            <CippFormComponent
              type="switch"
              name="showRecentTenants"
              formControl={formControl}
            />
          ),
        },
        {
          label: 'Disable Quick Help Button',
          value: (
            <CippFormComponent
              type="switch"
              name="disableQuickHelp"
              formControl={formControl}
            />
          ),
        },
      ],
      locked,
      orgMode,
      false
    )}
  />
)

export const CippPortalLinkPreferences = ({ formControl, locked = [] }) => {
  const isLocked = locked.includes('portalLinks')
  return (
    <CippLockedSetting locked={isLocked}>
      <CippPropertyListCard
        layout="two"
        showDivider={false}
        title={
          isLocked
            ? withAdminChip('Portal Links Configuration', false)
            : 'Portal Links Configuration'
        }
        propertyItems={portalLinksConfig.map((portal) => ({
          label: portal.label,
          value: (
            <CippFormComponent
              type="switch"
              name={portal.name}
              formControl={formControl}
            />
          ),
        }))}
      />
    </CippLockedSetting>
  )
}
