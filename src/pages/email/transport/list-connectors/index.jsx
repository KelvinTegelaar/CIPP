import { Layout as DashboardLayout } from "../../../../layouts/index";
import { TabbedLayout } from "../../../../layouts/TabbedLayout";
import tabOptions from "./tabOptions.json";
import { CippIcons } from "../../../../utils/icon-registry"
import { CippTablePage } from "../../../../components/CippComponents/CippTablePage.jsx";
import { CippAddConnectorDrawer } from "../../../../components/CippComponents/CippAddConnectorDrawer";
import { CippConnectorDrawer } from "../../../../components/CippComponents/CippConnectorDrawer";
import { useCippReportDB } from "../../../../components/CippComponents/CippReportDBControls";

const Page = () => {
  const pageTitle = "Connector List";
  const cardButtonPermissions = ["Exchange.Connector.ReadWrite"];

  const reportDB = useCippReportDB({
    apiUrl: "/api/ListExchangeConnectors",
    queryKey: "Connector List",
    cacheName: ["ExoInboundConnector", "ExoOutboundConnector"],
    syncTitle: "Sync Connectors",
    allowToggle: true,
    defaultCached: false,
    allowAllTenantSync: true,
    serverPagination: true,
    cacheColumns: [],
  });

  const actions = [
    {
      label: "Edit Connector",
      icon: <CippIcons.Edit />,
      multiPost: false,
      hideBulk: true,
      customComponent: (row, { drawerVisible, setDrawerVisible }) => (
        <CippConnectorDrawer
          rowAction
          connector={row}
          drawerVisible={drawerVisible}
          setDrawerVisible={setDrawerVisible}
        />
      ),
    },
    {
      label: "Create template based on connector",
      type: "POST",
      url: "/api/AddExConnectorTemplate",
      icon: <CippIcons.Book />,
      postEntireRow: true,
      // The bulk menu nests each row under a numeric key, which loses the row's properties.
      hideBulk: true,
      confirmText: "Are you sure you want to create a template based on this connector?",
      color: "info",
    },
    {
      label: "Enable Connector",
      type: "POST",
      url: "/api/EditExConnector",
      icon: <CippIcons.Check />,
      condition: (row) => !row.Enabled,
      data: {
        State: "!Enable",
        GUID: "Guid",
        Type: "cippconnectortype",
      },
      confirmText: "Are you sure you want to enable this connector?",
      color: "info",
    },
    {
      label: "Disable Connector",
      type: "POST",
      url: "/api/EditExConnector",
      icon: <CippIcons.Block />,
      condition: (row) => row.Enabled,
      data: {
        State: "!Disable",
        GUID: "Guid",
        Type: "cippconnectortype",
      },
      confirmText: "Are you sure you want to disable this connector?",
      color: "info",
    },
    {
      label: "Delete Connector",
      type: "POST",
      url: "/api/RemoveExConnector",
      icon: <CippIcons.Delete />,
      data: {
        GUID: "Guid",
        Type: "cippconnectortype",
      },
      confirmText: "Are you sure you want to delete this connector?",
      color: "danger",
    },
  ];

  const simpleColumns = [
    "Name",
    "Enabled",
    "Comment",
    "cippconnectortype",
    "TlsSenderCertificateName",
    "SenderIPAddresses",
    "IsTransportRuleScoped",
    "SmartHosts",
    "TlsSettings",
    "TlsDomain",
    ...reportDB.cacheColumns,
  ];

  const filters = [
    {
      filterName: "Inbound Connectors",
      value: [{ id: "cippconnectortype", value: "Inbound" }],
      type: "column",
    },
    {
      filterName: "Outbound Connectors",
      value: [{ id: "cippconnectortype", value: "Outbound" }],
      type: "column",
    },
  ];

  const offCanvas = {
    extendedInfoFields: simpleColumns,
    actions: actions,
  };

  return (
    <>
      <CippTablePage
        title={pageTitle}
        apiUrl={reportDB.resolvedApiUrl}
        apiData={reportDB.resolvedApiData}
        apiDataKey={reportDB.apiDataKey}
        queryKey={reportDB.resolvedQueryKey}
        actions={actions}
        offCanvas={offCanvas}
        filters={filters}
        simpleColumns={simpleColumns}
        cardButton={
          <>
            <CippConnectorDrawer
              requiredPermissions={cardButtonPermissions}
              disabled={reportDB.isAllTenants}
            />
            <CippAddConnectorDrawer
              buttonText="Deploy Template"
              requiredPermissions={cardButtonPermissions}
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
