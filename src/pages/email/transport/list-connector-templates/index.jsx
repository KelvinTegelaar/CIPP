import { Layout as DashboardLayout } from "../../../../layouts/index";
import { TabbedLayout } from "../../../../layouts/TabbedLayout";
import tabOptions from "../list-connectors/tabOptions.json";
import { CippIcons } from "../../../../utils/icon-registry"
import { CippTablePage } from "../../../../components/CippComponents/CippTablePage.jsx";
import ConnectorTemplateDetails from "../../../../components/CippComponents/ConnectorTemplateDetails";
import { CippAddConnectorDrawer } from "../../../../components/CippComponents/CippAddConnectorDrawer";
import { CippConnectorDrawer } from "../../../../components/CippComponents/CippConnectorDrawer";
import { ApiGetCall } from "../../../../api/ApiCall";

const Page = () => {
  const pageTitle = "Exchange Connector Templates";
  const cardButtonPermissions = ["Exchange.Connector.ReadWrite"];
  const integrations = ApiGetCall({
    url: "/api/ListExtensionsConfig",
    queryKey: "Integrations",
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
  const actions = [
    {
      label: "Edit Template",
      icon: <CippIcons.Edit />,
      multiPost: false,
      hideBulk: true,
      customComponent: (row, { drawerVisible, setDrawerVisible }) => (
        <CippConnectorDrawer
          rowAction
          templateMode
          template={row}
          drawerVisible={drawerVisible}
          setDrawerVisible={setDrawerVisible}
        />
      ),
    },
    {
      label: "Save to GitHub",
      type: "POST",
      url: "/api/ExecCommunityRepo",
      icon: <CippIcons.GitHub />,
      data: {
        Action: "UploadTemplate",
        GUID: "GUID",
      },
      fields: [
        {
          label: "Repository",
          name: "FullName",
          type: "select",
          api: {
            url: "/api/ListCommunityRepos",
            data: {
              WriteAccess: true,
            },
            queryKey: "CommunityRepos-Write",
            dataKey: "Results",
            valueField: "FullName",
            labelField: "FullName",
          },
          multiple: false,
          creatable: false,
          required: true,
          validators: {
            required: { value: true, message: "This field is required" },
          },
        },
        {
          label: "Commit Message",
          placeholder: "Enter a commit message for adding this file to GitHub",
          name: "Message",
          type: "textField",
          multiline: true,
          required: true,
          rows: 4,
        },
      ],
      confirmText: "Are you sure you want to save this template to the selected repository?",
      condition: () => integrations.isSuccess && integrations?.data?.GitHub?.Enabled,
    },
    {
      label: "Delete Template",
      type: "POST",
      url: "/api/RemoveExConnectorTemplate",
      data: {
        ID: "GUID",
      },
      confirmText: "Do you want to delete the template?",
      icon: <CippIcons.Delete />,
      color: "danger",
    },
  ];

  const offCanvas = {
    children: (data) => <ConnectorTemplateDetails data={data} />,
    actions: actions,
    size: "lg",
  };

  const simpleColumns = ["name", "cippconnectortype", "GUID"];

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl="/api/ListExconnectorTemplates"
      actions={actions}
      offCanvas={offCanvas}
      simpleColumns={simpleColumns}
      cardButton={
        <>
          <CippConnectorDrawer
            templateMode
            buttonText="Add Template"
            requiredPermissions={cardButtonPermissions}
          />
          <CippAddConnectorDrawer
            buttonText="Deploy Template"
            requiredPermissions={cardButtonPermissions}
          />
        </>
      }
    />
  );
};

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
);
export default Page;
