import { useEffect } from "react";
import CippFormPage from "../../../components/CippFormPages/CippFormPage";
import { CippIcons } from "../../../utils/icon-registry"
import { TabbedLayout } from "../../../layouts/TabbedLayout";
import { Layout as DashboardLayout } from "../../../layouts/index";
import tabOptions from "./tabOptions";
import { useForm, useWatch } from "react-hook-form";
import { CippFormComponent } from "../../../components/CippComponents/CippFormComponent";
import vendorTenantList from "../../../data/vendorTenantList";
import { Box, Grid, Stack } from "@mui/system";
import { Alert, Divider, Typography } from "@mui/material";
import { ApiGetCall, ApiGetCallWithPagination } from "../../../api/ApiCall";
import { CippInfoBar } from "../../../components/CippCards/CippInfoBar";
import { usePermissions } from "../../../hooks/use-permissions";

const Page = () => {
  const formControl = useForm({
    mode: "onChange",
  });

  const vendorFilter = vendorTenantList
    .filter((vendor) => vendor.removeOnOffboarding)
    .map((vendor) => {
      return vendor.vendorTenantId;
    })
    .join(",");
  const tenantId = useWatch({
    control: formControl.control,
    name: "tenantFilter",
  });

  const { checkRoles } = usePermissions();
  const featureFlags = ApiGetCall({
    url: "/api/ListFeatureFlags",
    queryKey: "featureFlags",
    staleTime: 600000,
  });
  const multiPartnerEnabled =
    Array.isArray(featureFlags.data) &&
    featureFlags.data.some((flag) => flag.Id === "MultiPartner" && flag.Enabled === true) &&
    checkRoles(["superadmin"]);

  const partnerTenants = ApiGetCall({
    url: "/api/ListPartnerTenants",
    queryKey: "partnerTenants",
    waiting: multiPartnerEnabled,
  });

  // Pre-fill the partner selector with the selected tenant's owning partner
  useEffect(() => {
    if (!multiPartnerEnabled || !tenantId?.value) return;
    const partners = partnerTenants.data?.Results || [];
    const owner =
      partners.find((partner) => partner.partnerTenantId === tenantId?.addedFields?.partnerTenantId) ??
      partners.find((partner) => partner.IsPrimary);
    if (owner) {
      formControl.setValue("partnerTenantId", {
        label: owner.displayName,
        value: owner.partnerTenantId,
      });
    }
  }, [tenantId?.value, multiPartnerEnabled, partnerTenants.data, formControl]);

  const gdapRelationships = ApiGetCall({
    url: "/api/ListGDAPRelationships",
    queryKey: "ListGDAPRelationship",
  });

  const cspContracts = ApiGetCall({
    url: "/api/ListGDAPContracts",
    queryKey: "ListContracts",
  });

  const mspApps = ApiGetCall({
    url: "/api/ListGDAPServicePrincipals",
    data: {
      tenantFilter: tenantId?.value,
      ownerType: "partner",
    },
    queryKey: "ListMSPApps-" + tenantId?.value,
    waiting: Boolean(tenantId?.value),
  });

  const vendorApps = ApiGetCallWithPagination({
    url: "/api/ListGDAPServicePrincipals",
    data: {
      tenantFilter: tenantId?.value,
      ownerType: "vendor",
      vendorTenantIds: vendorFilter,
    },
    queryKey: "ListVendorApps-" + tenantId?.value,
    waiting: Boolean(tenantId?.value),
  });

  return (
    <>
      <CippFormPage
        queryKey={["ListOffboardTenants", "TenantSelector"]}
        formControl={formControl}
        title="Tenant Offboarding"
        hideBackButton={true}
        hidePageType={true}
        postUrl="/api/ExecOffboardTenant"
        resetForm={true}
      >
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={12}>
            <Alert severity="info">
              This page is used to offboard a tenant. Please select the tenant and the actions to be
              performed. Please note that once an offboarding has been executed, it cannot be
              undone.
            </Alert>
          </Grid>
          <Grid size={12}>
            <CippFormComponent
              formControl={formControl}
              name="tenantFilter"
              label="Select Tenant to Offboard"
              type="autoComplete"
              api={{
                url: "/api/ListOffboardTenants",
                queryKey: "ListOffboardTenants",
                labelField: (tenant) => {
                  return `${tenant.displayName} (${tenant.defaultDomainName})`;
                },
                valueField: "customerId",
                addedField: { partnerTenantId: "partnerTenantId" },
              }}
              required={true}
              multiple={false}
              creatable={false}
              validators={{
                validate: (value) => {
                  if (!value) {
                    return "Tenant is required";
                  }
                  return true;
                },
              }}
            />
          </Grid>
          {tenantId && multiPartnerEnabled && (
            <Grid size={12}>
              <CippFormComponent
                formControl={formControl}
                name="partnerTenantId"
                label="Offboard from Partner Tenant (defaults to the tenant's owning partner)"
                type="autoComplete"
                api={{
                  url: "/api/ListPartnerTenants",
                  dataKey: "Results",
                  queryKey: "partnerTenants",
                  labelField: "displayName",
                  valueField: "partnerTenantId",
                }}
                multiple={false}
                creatable={false}
              />
            </Grid>
          )}
          {tenantId && (
            <>
              <Grid size={12}>
                <Divider />
              </Grid>
              <Grid size={12}>
                <CippInfoBar
                  isFetching={gdapRelationships.isFetching || cspContracts.isFetching}
                  data={[
                    {
                      name: "GDAP Relationships",
                      data:
                        gdapRelationships.data?.Results?.filter(
                          (relationship) => relationship?.customer?.tenantId === tenantId.value
                        )?.length ?? 0,
                      icon: <CippIcons.ShieldCheckIcon />,
                      offcanvas: {
                        title: "GDAP Relationships",
                        propertyItems: gdapRelationships.data?.Results?.filter(
                          (relationship) => relationship?.customer?.tenantId === tenantId.value
                        )?.map((relationship) => ({
                          label: `Relationship: ${relationship?.displayName}`,
                          value: `Id: ${relationship?.id}`,
                        })),
                      },
                    },
                    {
                      name: "CSP Contract",
                      data:
                        cspContracts.data?.Results?.filter(
                          (contract) => contract?.customerId === tenantId.value
                        )?.length === 1
                          ? "Yes"
                          : "No",
                      icon: <CippIcons.Description />,
                    },
                    {
                      name: "MSP Applications",
                      data: mspApps.data?.Results?.length ?? 0,
                      icon: <CippIcons.Widgets />,
                      offcanvas: {
                        title: "MSP Applications",
                        propertyItems: mspApps.data?.Results?.map((app) => ({
                          label: app?.displayName,
                          value: app?.appId,
                        })),
                      },
                    },
                    {
                      name: "Vendor Applications",
                      data:
                        vendorApps.data?.pages?.reduce(
                          (sum, page) => sum + (page?.Results?.length ?? 0),
                          0
                        ) ?? 0,
                      icon: <CippIcons.Apps />,
                      offcanvas: {
                        title: "Vendor Applications",
                        propertyItems: vendorApps.data?.pages
                          ?.reduce((sum, page) => sum.concat(page?.Results ?? []), [])
                          .map((app) => ({
                            label: app?.displayName,
                            value: app?.appId,
                          })),
                      },
                    },
                  ]}
                />
              </Grid>
              <Grid size={12}>
                <Typography variant="h6">Offboarding actions to perform</Typography>
                <Typography variant="subtitle2" sx={{
                  color: "text.secondary"
                }}>
                  The tenant will not be fully offboarded unless all the relationships/contracts are
                  terminated.
                </Typography>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Stack spacing={0.5}>
                  <CippFormComponent
                    formControl={formControl}
                    name="vendorApplications"
                    label="Vendor Applications to Remove"
                    type="autoComplete"
                    api={{
                      url: "/api/ListGDAPServicePrincipals",
                      data: {
                        tenantFilter: tenantId.value,
                        ownerType: "vendor",
                        vendorTenantIds: vendorFilter,
                      },
                      dataKey: "Results",
                      queryKey: "ListVendorApps-" + tenantId.value,
                      labelField: (app) => {
                        const vendor = vendorTenantList.find(
                          (v) => v?.vendorTenantId === app?.appOwnerOrganizationId
                        );
                        return `${vendor?.vendorName} - ${app?.displayName}`;
                      },
                      valueField: "appId",
                    }}
                    disabled={vendorApps?.data?.pages?.[0]?.Results?.length > 0 ? false : true}
                  />
                  <CippFormComponent
                    formControl={formControl}
                    name="RemoveCSPGuestUsers"
                    label="Remove all guest users originating from the CSP tenant."
                    type="switch"
                    disabled={mspApps?.data?.Results?.length > 0 ? false : true}
                  />
                  <CippFormComponent
                    formControl={formControl}
                    name="RemoveCSPnotificationContacts"
                    label="Remove all notification contacts originating from the CSP tenant (technical, security, marketing notifications)."
                    type="switch"
                    disabled={mspApps?.data?.Results?.length > 0 ? false : true}
                  />
                  <CippFormComponent
                    formControl={formControl}
                    name="RemoveDomainAnalyserData"
                    label="Remove all Domain Analyser results for this tenant."
                    type="switch"
                  />
                  <CippFormComponent
                    formControl={formControl}
                    name="RemoveQuarantineAlert"
                    label="Remove the quarantine release request alert created by the CIPP standard."
                    type="switch"
                  />
                  <CippFormComponent
                    formControl={formControl}
                    name="RemoveCrossTenantPartner"
                    label="Remove your partner tenant from the customer's Cross-Tenant Access settings."
                    helperText="Deletes the partner organisation entry in the customer tenant, including any trust, B2B and user sync settings for your tenant."
                    type="switch"
                  />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Alert severity="error" sx={{ p: 2 }}>
                  These actions will terminate all delegated access to the customer tenant!
                  <Divider sx={{ my: 2 }} />
                  <Box sx={{ pl: 1 }}>
                    <Stack spacing={0.5}>
                      <CippFormComponent
                        formControl={formControl}
                        name="RemoveMultitenantCSPApps"
                        label="Remove all multitenant applications originating from CSP tenant (including CIPP-SAM)."
                        type="switch"
                        disabled={mspApps?.data?.Results?.length > 0 ? false : true}
                      />
                      <CippFormComponent
                        formControl={formControl}
                        name="TerminateGDAP"
                        label="Terminate all active GDAP relationships (will send email to tenant admins and contacts)."
                        type="switch"
                        disabled={
                          gdapRelationships?.data?.Results?.find(
                            (relationship) => relationship?.customer?.tenantId === tenantId.value
                          )
                            ? false
                            : true
                        }
                      />
                      <CippFormComponent
                        formControl={formControl}
                        name="TerminateContract"
                        label="Terminate contract relationship (reseller, etc)."
                        type="switch"
                        disabled={
                          cspContracts?.data?.Results?.find(
                            (contact) => contact.customerId === tenantId.value
                          )
                            ? false
                            : true
                        }
                      />
                    </Stack>
                  </Box>
                </Alert>
              </Grid>
            </>
          )}
        </Grid>
      </CippFormPage>
    </>
  );
};

Page.getLayout = (page) => (
  <DashboardLayout usesTenant={false}>
    <TabbedLayout tabOptions={tabOptions}>{page}</TabbedLayout>
  </DashboardLayout>
);

export default Page;
