import { Layout as DashboardLayout } from "../../../../layouts/index";
import { TabbedLayout } from "../../../../layouts/TabbedLayout";
import tabOptions from "./tabOptions.json";
import { CippIcons } from "../../../../utils/icon-registry"
import { CippTablePage } from "../../../../components/CippComponents/CippTablePage.jsx";
import { CippAddTransportRuleDrawer } from "../../../../components/CippComponents/CippAddTransportRuleDrawer";
import { CippTransportRuleDrawer } from "../../../../components/CippComponents/CippTransportRuleDrawer";
import { useCippReportDB } from "../../../../components/CippComponents/CippReportDBControls";
import { useRef } from "react";

const Page = () => {
  const pageTitle = "Transport Rules";
  const cardButtonPermissions = ["Exchange.TransportRule.ReadWrite"];
  const tableRef = useRef();

  const reportDB = useCippReportDB({
    apiUrl: "/api/ListTransportRules",
    queryKey: "Transport Rules",
    cacheName: "ExoTransportRules",
    syncTitle: "Sync Transport Rules",
    allowToggle: true,
    defaultCached: false,
    allowAllTenantSync: true,
    serverPagination: true,
    cacheColumns: [],
  });

  const handleRuleSuccess = () => {
    // Refresh the table after successful create/edit
    if (tableRef.current) {
      tableRef.current.refreshData();
    }
  };

  const actions = [
    {
      label: "Create template based on rule",
      type: "POST",
      url: "/api/AddTransportTemplate",
      postEntireRow: true,
      // The bulk menu nests each row under a numeric key, which loses the row's properties.
      hideBulk: true,
      confirmText: "Are you sure you want to create a template based on this rule?",
      icon: <CippIcons.Book />,
    },
    {
      label: "Enable Rule",
      type: "POST",
      url: "/api/AddEditTransportRule",
      data: {
        Enabled: "!Enabled",
        ruleId: "Guid",
        Name: "Name",
      },
      condition: (row) => row.State === "Disabled",
      confirmText: "Are you sure you want to enable this rule?",
      icon: <CippIcons.Done />,
    },
    {
      label: "Edit Rule",
      customComponent: (row, { drawerVisible, setDrawerVisible }) => (
        <CippTransportRuleDrawer
          isEditMode={true}
          ruleId={row.Guid}
          requiredPermissions={cardButtonPermissions}
          onSuccess={handleRuleSuccess}
          drawerVisible={drawerVisible}
          setDrawerVisible={setDrawerVisible}
        />
      ),
      icon: <CippIcons.Edit />,
      multiPost: false,
    },
    {
      label: "Disable Rule",
      type: "POST",
      url: "/api/AddEditTransportRule",
      data: {
        Enabled: "!Disabled",
        ruleId: "Guid",
        Name: "Name",
      },
      condition: (row) => row.State === "Enabled",
      confirmText: "Are you sure you want to disable this rule?",
      icon: <CippIcons.DoDisturb />,
    },
    {
      label: "Delete Rule",
      type: "POST",
      url: "/api/RemoveTransportRule",
      data: {
        GUID: "Guid",
      },
      confirmText: "Are you sure you want to delete this rule?",
      color: "danger",
      icon: <CippIcons.Delete />,
    },
  ];

  const offCanvas = {
    extendedInfoFields: [
      "Guid",
      "CreatedBy",
      "LastModifiedBy",
      "WhenChanged",
      "Name",
      "Comments",
      "Description",
    ],
    actions: actions,
  };

  const simpleColumns = [
    "Name",
    "State",
    "Mode",
    "RuleErrorAction",
    "WhenChanged",
    "Comments",
    ...reportDB.cacheColumns,
  ];

  const filters = [
    {
      filterName: "Enabled Rules",
      value: [{ id: "State", value: "Enabled" }],
      type: "column",
    },
    {
      filterName: "Disabled Rules",
      value: [{ id: "State", value: "Disabled" }],
      type: "column",
    },
  ];

  return (
    <>
    <CippTablePage
      ref={tableRef}
      title={pageTitle}
      apiUrl={reportDB.resolvedApiUrl}
      apiData={reportDB.resolvedApiData}
      apiDataKey="Results"
      queryKey={reportDB.resolvedQueryKey}
      actions={actions}
      offCanvas={offCanvas}
      simpleColumns={simpleColumns}
      filters={filters}
      cardButton={
        <>
          <CippAddTransportRuleDrawer requiredPermissions={cardButtonPermissions} />
          <CippTransportRuleDrawer
            buttonText="New Transport Rule"
            isEditMode={false}
            requiredPermissions={cardButtonPermissions}
            onSuccess={handleRuleSuccess}
          />
        </>
      }
      dataSourceControls={reportDB.controls}
    />
    {reportDB.syncDialog}
    </>
  );
};

Page.getLayout = (page) => (
  <DashboardLayout tenantGroupSupport={true} allTenantsSupport={true}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
);
export default Page;
