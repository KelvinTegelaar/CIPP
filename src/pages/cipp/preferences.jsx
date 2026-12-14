import Head from "next/head";
import { Alert, Box, Button, Container, Stack, Tooltip } from "@mui/material";
import { Grid } from "@mui/system";
import { Layout as DashboardLayout } from "../../layouts/index";
import { CippPropertyListCard } from "../../components/CippCards/CippPropertyListCard";
import { useForm } from "react-hook-form";
import { useSettings } from "../../hooks/use-settings";
import {
  CippGeneralPreferences,
  CippLockedSetting,
  CippNavigationPreferences,
  CippPortalLinkPreferences,
  builtInDefaults,
  defaultPortalLinks,
} from "../../components/CippSettings/CippUserSettingsFields";
import { CippSettingsSideBar } from "../../components/CippComponents/CippSettingsSideBar";
import CippDevOptions from "../../components/CippComponents/CippDevOptions";
import { CippOffboardingDefaultSettings } from "../../components/CippComponents/CippOffboardingDefaultSettings";
import { ApiGetCall } from "../../api/ApiCall";
import { getCippFormatting } from "../../utils/get-cipp-formatting";
import { useCallback, useEffect, useState } from "react";
import { CippApiResults } from "../../components/CippComponents/CippApiResults";
import { usePushDevices, usePushSubscription } from "../../hooks/use-push-subscription";
import { CippDataTable } from "../../components/CippTable/CippDataTable";
import { CippIcons } from "../../utils/icon-registry";

// Web Push devices for the signed-in user. Deliberately outside the settings form: the
// settings blob is saved wholesale from the sidebar, while devices are a collection with
// their own endpoints.
const PushDevicesCard = () => {
  // Same paginated query the table runs, so the VAPID public key costs no extra request.
  const push = usePushSubscription({ publicKey: usePushDevices().publicKey });
  // CippDataTable re-maps its rows whenever dataMap changes identity, so keep it stable or the
  // table flickers on every render of this card.
  const currentEndpoint = push.currentEndpoint;
  const markThisDevice = useCallback(
    (d) => ({
      ...d,
      DeviceName: d.Endpoint === currentEndpoint ? `${d.DeviceName} (this device)` : d.DeviceName,
    }),
    [currentEndpoint],
  );
  const [enableStatus, setEnableStatus] = useState(null);

  const enableButton = (
    <Button
      size="small"
      variant="contained"
      disabled={!!push.blockedReason || push.register.isPending}
      onClick={() => {
        setEnableStatus({
          severity: "info",
          text: "Waiting for the browser's notification permission. If no prompt appears, check for a bell icon in the address bar.",
        });
        push
          .subscribe()
          .then(() => setEnableStatus(null))
          .catch((e) => setEnableStatus({ severity: "error", text: e?.message || String(e) }));
      }}
    >
      Enable on this device
    </Button>
  );

  return (
    <Stack spacing={1}>
      <CippDataTable
        title="Push Notification Devices"
        queryKey="ListPushSubscriptions"
        api={{ url: "/api/ListPushSubscriptions", dataKey: "Devices" }}
        dataMap={markThisDevice}
        simpleColumns={["DeviceName", "Created"]}
        exportEnabled={false}
        showBulkExportAction={false}
        cardButton={[
          push.blockedReason ? (
            <Tooltip key="enable" title={push.blockedReason}>
              <span>{enableButton}</span>
            </Tooltip>
          ) : (
            enableButton
          ),
          {
            label: "Send test notification",
            url: "/api/ExecPushSubscription",
            data: { Action: "Test" },
            confirmText: "Send a test notification to every device registered to you?",
          },
        ]}
        actions={[
          {
            label: "Remove device",
            icon: <CippIcons.TrashIcon />,
            color: "danger",
            url: "/api/ExecPushSubscription",
            type: "POST",
            data: { Action: "Unsubscribe", RowKey: "RowKey" },
            relatedQueryKeys: ["ListPushSubscriptions"],
            confirmText: "Stop sending push notifications to [DeviceName]?",
          },
        ]}
      />
      {enableStatus && <Alert severity={enableStatus.severity}>{enableStatus.text}</Alert>}
      <CippApiResults apiObject={push.register} />
    </Stack>
  );
};

const Page = () => {
  const settings = useSettings();

  const auth = ApiGetCall({
    url: "/api/me",
    queryKey: "authmecipp",
  });

  const userSettings = ApiGetCall({
    url: "/api/ListUserSettings",
    queryKey: "userSettings",
  });
  const locked = userSettings.data?.enforcedSettings ?? [];

  const formcontrol = useForm({
    mode: "onChange",
    defaultValues: { ...settings, portalLinks: { ...defaultPortalLinks, ...settings.portalLinks } },
  });

  // The server decides the effective values: reload the form whenever it answers
  useEffect(() => {
    if (!userSettings.data) return;
    const { offboardingDefaults, ...serverSettings } = userSettings.data;
    const { keepCopy: _keepCopy, user: _user, ...cleanOffboarding } = offboardingDefaults ?? {};
    formcontrol.reset({
      tableViewMode: settings.tableViewMode,
      ...builtInDefaults,
      ...serverSettings,
      offboardingDefaults: cleanOffboarding,
      portalLinks: { Login_Hint: false, ...defaultPortalLinks, ...serverSettings.portalLinks },
    });
  }, [userSettings.dataUpdatedAt]);

  if (!userSettings.data || !auth.data?.clientPrincipal?.userDetails) {
    return <div>Loading...</div>;
  }

  return (
    <>
      <Head>
        <title>Preferences</title>
      </Head>
      <Box
        sx={{
          flexGrow: 1,
          py: 2,
        }}
      >
        <Container maxWidth="xl" sx={{ height: "100%" }}>
          <Stack spacing={4}>
            <div>
              <Grid container spacing={3}>
                <Grid size={{ xs: 12, lg: 8 }}>
                  <Stack spacing={3}>
                    <CippGeneralPreferences formControl={formcontrol} locked={locked} />
                    <CippNavigationPreferences formControl={formcontrol} locked={locked} />
                    <CippLockedSetting locked={locked.includes("offboardingDefaults")}>
                      <CippOffboardingDefaultSettings
                        formControl={formcontrol}
                        defaultsSource={
                          locked.includes("offboardingDefaults")
                            ? "enforced"
                            : userSettings.data.offboardingDefaultsSource
                        }
                      />
                    </CippLockedSetting>
                    <PushDevicesCard />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, lg: 4 }}>
                  <Stack spacing={3}>
                    <CippPropertyListCard
                      title={`CIPP Roles for ${auth?.data?.clientPrincipal?.userDetails}`}
                      propertyItems={(auth?.data?.clientPrincipal?.userRoles ?? [])
                        .filter((role) => !["anonymous", "authenticated"].includes(role))
                        .map((role) => ({
                          label: "",
                          value: getCippFormatting(role, "role"),
                        }))}
                      showDivider={false}
                    />

                    <CippSettingsSideBar formcontrol={formcontrol} />
                    <CippDevOptions />
                    <CippPortalLinkPreferences formControl={formcontrol} locked={locked} />
                  </Stack>
                </Grid>
              </Grid>
            </div>
          </Stack>
        </Container>
      </Box>
    </>
  );
};

Page.getLayout = (page) => <DashboardLayout usesTenant={false}>{page}</DashboardLayout>;

export default Page;
