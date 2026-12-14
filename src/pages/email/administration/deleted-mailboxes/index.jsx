import { Layout as DashboardLayout } from "../../../../layouts/index";
import { CippTablePage } from "../../../../components/CippComponents/CippTablePage.jsx";
import { CippTimeAgo } from "../../../../components/CippComponents/CippTimeAgo.jsx";

const Page = () => {
  const pageTitle = "Deleted Mailboxes";

  const simpleColumns = [
    "displayName",
    "WhenSoftDeleted",
    "UPN",
    "primarySmtpAddress",
    "recipientTypeDetails",
    "ArchiveEnabled",
    "RetentionPolicy",
    "InPlaceHolds",
    "LitigationHoldEnabled",
    "ComplianceTagHoldApplied",
  ];

  return (
    <CippTablePage
      title={pageTitle}
      apiUrl="/api/ListMailboxes?SoftDeletedMailbox=true"
      simpleColumns={simpleColumns}
      defaultSorting={[{ id: "WhenSoftDeleted", desc: true }]}
      cellRenderers={{ WhenSoftDeleted: (row) => <CippTimeAgo data={row.WhenSoftDeleted} /> }}
    />
  );
};

Page.getLayout = (page) => <DashboardLayout allTenantsSupport={false}>{page}</DashboardLayout>;
export default Page;
