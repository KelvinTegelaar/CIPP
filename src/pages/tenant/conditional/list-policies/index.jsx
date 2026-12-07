import { Layout as DashboardLayout } from "../../../../layouts/index";
import { CippIcons } from "../../../../utils/icon-registry"
import { CippTablePage } from "../../../../components/CippComponents/CippTablePage.jsx";
import { Box } from "@mui/material";
import CippJsonView from "../../../../components/CippFormPages/CippJSONView";
import { CippCADeployDrawer } from "../../../../components/CippComponents/CippCADeployDrawer";
import { CippApiLogsDrawer } from "../../../../components/CippComponents/CippApiLogsDrawer";
import { CippCAPolicyCoverageDrawer } from "../../../../components/CippComponents/CippCAPolicyCoverageDrawer";
import { CippCAPolicyImpactDrawer } from "../../../../components/CippComponents/CippCAPolicyImpactDrawer";
import { PermissionButton } from "../../../../utils/permissions";
import { useSettings } from "../../../../hooks/use-settings.js";
import { TEMPLATE_CAPTURE_FIELDS } from "../../../../components/CippComponents/CippIntunePolicyActions";
import { useCippReportDB } from "../../../../components/CippComponents/CippReportDBControls";

// Page Component
const Page = () => {
  const pageTitle = "Conditional Access";
  const cardButtonPermissions = ["Tenant.ConditionalAccess.ReadWrite"];
  const tenant = useSettings().currentTenant;

  const reportDB = useCippReportDB({
    apiUrl: "/api/ListConditionalAccessPolicies",
    queryKey: "Conditional Access Policies",
    cacheName: "ConditionalAccessPolicies",
    syncTitle: "Sync Conditional Access Policies Report",
    apiData: { manualPagination: true },
    allowToggle: true,
    defaultCached: false,
    allowAllTenantsLive: true,
    allowAllTenantSync: true,
    serverPagination: true,
    cacheColumns: [],
  });

  // Actions configuration
  const actions = [
    {
      label: "Edit Policy",
      link: "/tenant/conditional/list-policies/edit?id=[id]",
      pinned: true,
      icon: <CippIcons.Edit />,
      color: "info",
      hideBulk: true,
    },
    {
      label: "View identity coverage",
      icon: <CippIcons.People />,
      color: "info",
      hideBulk: true,
      multiPost: false,
      customComponent: (row, { drawerVisible, setDrawerVisible }) => {
        const policy = Array.isArray(row) ? row[0] : row;
        return (
          <CippCAPolicyCoverageDrawer
            policyId={policy?.id}
            policyName={policy?.displayName}
            tenantFilter={policy?.Tenant || tenant}
            visible={!!drawerVisible}
            onClose={() => setDrawerVisible(false)}
          />
        );
      },
    },
    {
      label: "See usage report",
      icon: <CippIcons.BarChart />,
      color: "info",
      hideBulk: true,
      multiPost: false,
      customComponent: (row, { drawerVisible, setDrawerVisible }) => {
        const policy = Array.isArray(row) ? row[0] : row;
        return (
          <CippCAPolicyImpactDrawer
            policyId={policy?.id}
            policyName={policy?.displayName}
            tenantFilter={policy?.Tenant || tenant}
            visible={!!drawerVisible}
            onClose={() => setDrawerVisible(false)}
          />
        );
      },
    },
    {
      label: "Create template based on policy",
      type: "POST",
      url: "/api/AddCATemplate",
      dataFunction: (data) => {
        if (Array.isArray(data)) {
          return data.map((item) => JSON.parse(item.rawjson));
        }
        return JSON.parse(data.rawjson);
      },
      hideBulk: true,
      confirmText: `Are you sure you want to create a template based on "[displayName]"?`,
      fields: TEMPLATE_CAPTURE_FIELDS,
      icon: <CippIcons.Book />,
      color: "info",
    },
    {
      label: "Duplicate Policy",
      type: "POST",
      url: "/api/AddCAPolicyClone",
      data: {
        ID: "id",
      },
      multiPost: false,
      hideBulk: true,
      icon: <CippIcons.DocumentDuplicateIcon />,
      color: "info",
      fields: [
        {
          type: "textField",
          name: "newDisplayName",
          label: "New Display Name",
          validators: { required: "Please enter a name for the duplicated policy" },
        },
        {
          type: "autoComplete",
          name: "state",
          label: "State",
          multiple: false,
          creatable: false,
          options: [
            { label: "Disabled", value: "disabled" },
            { label: "Report-only", value: "enabledForReportingButNotEnforced" },
            { label: "Enabled", value: "enabled" },
            { label: "Same as source", value: "sameAsSource" },
          ],
        },
      ],
      defaultvalues: (row) => ({
        newDisplayName: row?.displayName ? `${row.displayName} - Copy` : "",
        state: { label: "Disabled", value: "disabled" },
      }),
      confirmText:
        "Enter a name for the duplicated policy. The name must not match any existing policy in the tenant.",
    },
    {
      label: "Change Display Name",
      type: "POST",
      url: "/api/EditCAPolicy",
      data: {
        GUID: "id",
      },
      confirmText: `What do you want to change the display name of "[displayName]" to?`,
      icon: <CippIcons.Edit />,
      color: "info",
      hideBulk: true,
      fields: [
        {
          type: "textField",
          name: "newDisplayName",
          label: "New Display Name",
          required: true,
          validate: (value) => {
            if (!value) {
              return "Display name is required.";
            }
            return true;
          },
        },
      ],
    },
    {
      label: "Enable Policy",
      type: "POST",
      url: "/api/EditCAPolicy",
      data: {
        GUID: "id",
        State: "!Enabled",
      },
      confirmText: `Are you sure you want to enable "[displayName]"?`,
      condition: (row) => row.state !== "enabled",
      icon: <CippIcons.Check />,
      color: "info",
    },
    {
      label: "Disable Policy",
      type: "POST",
      url: "/api/EditCAPolicy",
      data: {
        GUID: "id",
        State: "!Disabled",
      },
      confirmText: `Are you sure you want to disable "[displayName]"?`,
      condition: (row) => row.state !== "disabled",
      icon: <CippIcons.Block />,
      color: "info",
    },
    {
      label: "Set policy to report only",
      type: "POST",
      url: "/api/EditCAPolicy",
      data: {
        GUID: "id",
        State: "!enabledForReportingButNotEnforced",
      },
      confirmText: `Are you sure you want to set "[displayName]" to report only?`,
      condition: (row) => row.state !== "enabledForReportingButNotEnforced",
      icon: <CippIcons.EyeIcon />,
      color: "info",
    },
    {
      label: "Add service provider exception to policy",
      type: "POST",
      url: "/api/ExecCAServiceExclusion",
      data: {
        GUID: "id",
      },
      confirmText: `Are you sure you want to add the service provider exception to "[displayName]"?`,
      icon: <CippIcons.VerifiedUser />,
      color: "warning",
    },
    {
      label: "Delete Policy",
      type: "POST",
      url: "/api/RemoveCAPolicy",
      data: {
        GUID: "id",
      },
      confirmText: `Are you sure you want to delete "[displayName]"?`,
      icon: <CippIcons.Delete />,
      color: "danger",
    },
  ];

  // Off-canvas configuration
  const offCanvas = {
    children: (row) => (
      <Box sx={{ pt: 4 }}>
        <CippJsonView object={JSON.parse(row?.rawjson ? row.rawjson : null)} defaultOpen={true} />
      </Box>
    ),
    size: "xl",
  };

  // Columns for CippTablePage
  const simpleColumns = [
    "Tenant",
    "displayName",
    "state",
    "modifiedDateTime",
    "clientAppTypes",
    "includePlatforms",
    "excludePlatforms",
    "includeLocations",
    "excludeLocations",
    "includeUsers",
    "excludeUsers",
    "includeGroups",
    "excludeGroups",
    "includeApplications",
    "excludeApplications",
    "grantControlsOperator",
    "builtInControls",
  ];

  return (
    <>
      <CippTablePage
        cardButton={
          <Box sx={{ display: "flex", gap: 1 }}>
            <CippCADeployDrawer requiredPermissions={cardButtonPermissions} />
            <CippApiLogsDrawer
              apiFilter="Conditional|CA Policy|CATemplate|CAPolicy"
              buttonText="View Logs"
              title="Conditional Access Logs"
              PermissionButton={PermissionButton}
              tenantFilter={tenant}
            />
          </Box>
        }
        title={pageTitle}
        dataSourceControls={reportDB.controls}
        apiUrl={reportDB.resolvedApiUrl}
        apiData={reportDB.resolvedApiData}
        apiDataKey="Results"
        queryKey={reportDB.resolvedQueryKey}
        actions={actions}
        offCanvas={offCanvas}
        simpleColumns={simpleColumns}
      />
      {reportDB.syncDialog}
    </>
  );
};

Page.getLayout = (page) => <DashboardLayout tenantGroupSupport={true} allTenantsSupport={true}>{page}</DashboardLayout>;
export default Page;
