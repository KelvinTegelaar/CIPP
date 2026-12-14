import {
  Alert,
  Button,
  Card,
  CardActions,
  CardContent,
  CardHeader,
  CircularProgress,
  Divider,
  Stack,
  Typography,
} from "@mui/material";
import CippFormComponent from "./CippFormComponent";
import { ApiPostCall } from "../../api/ApiCall";
import { getCippError } from "../../utils/get-cipp-error";
import { useFormState } from "react-hook-form";
import { useSettings } from "../../hooks/use-settings";

// orgMode saves the organisation defaults and the enforced list instead of the user's own row
export const CippSettingsSideBar = (props) => {
  const { formcontrol, orgMode = false } = props;
  const { isValid } = useFormState({ control: formcontrol.control });
  const settings = useSettings();

  const saveSettingsPost = ApiPostCall({
    url: "/api/ExecUserSettings",
    relatedQueryKeys: "userSettings",
  });

  const handleSaveChanges = () => {
    const formValues = formcontrol.getValues();

    // Only include the specific form fields from preferences.js to avoid unmapped data
    const currentSettings = {
      // General Settings
      usageLocation: formValues.usageLocation,
      tablePageSize: formValues.tablePageSize,
      defaultTestSuite: formValues.defaultTestSuite,
      userAttributes: formValues.userAttributes,

      // Table Filter Preferences
      persistFilters: formValues.persistFilters,
      showTenantNames: formValues.showTenantNames,
      absoluteDates: formValues.absoluteDates,

      // Navigation Settings
      bookmarkSidebar: formValues.bookmarkSidebar,
      bookmarkPopover: formValues.bookmarkPopover,
      bookmarkReorderMode: formValues.bookmarkReorderMode,
      compactNav: formValues.compactNav,
      showRecentTenants: formValues.showRecentTenants,
      disableQuickHelp: formValues.disableQuickHelp,

      // Portal Links Configuration
      portalLinks: {
        M365_Portal: formValues.portalLinks?.M365_Portal,
        Exchange_Portal: formValues.portalLinks?.Exchange_Portal,
        Entra_Portal: formValues.portalLinks?.Entra_Portal,
        Teams_Portal: formValues.portalLinks?.Teams_Portal,
        Azure_Portal: formValues.portalLinks?.Azure_Portal,
        Intune_Portal: formValues.portalLinks?.Intune_Portal,
        SharePoint_Admin: formValues.portalLinks?.SharePoint_Admin,
        Security_Portal: formValues.portalLinks?.Security_Portal,
        Compliance_Portal: formValues.portalLinks?.Compliance_Portal,
        Power_Platform_Portal: formValues.portalLinks?.Power_Platform_Portal,
        Power_BI_Portal: formValues.portalLinks?.Power_BI_Portal,
        Login_Hint: formValues.portalLinks?.Login_Hint,
      },

      // Offboarding Defaults
      offboardingDefaults: {
        ConvertToShared: formValues.offboardingDefaults?.ConvertToShared,
        RemoveGroups: formValues.offboardingDefaults?.RemoveGroups,
        RemoveGroupOwnership: formValues.offboardingDefaults?.RemoveGroupOwnership,
        RemoveRoles: formValues.offboardingDefaults?.RemoveRoles,
        HideFromGAL: formValues.offboardingDefaults?.HideFromGAL,
        RemoveLicenses: formValues.offboardingDefaults?.RemoveLicenses,
        removeCalendarInvites: formValues.offboardingDefaults?.removeCalendarInvites,
        RevokeSessions: formValues.offboardingDefaults?.RevokeSessions,
        removePermissions: formValues.offboardingDefaults?.removePermissions,
        RemoveRules: formValues.offboardingDefaults?.RemoveRules,
        ResetPass: formValues.offboardingDefaults?.ResetPass,
        KeepCopy: formValues.offboardingDefaults?.KeepCopy,
        DeleteUser: formValues.offboardingDefaults?.DeleteUser,
        RemoveMobile: formValues.offboardingDefaults?.RemoveMobile,
        WipeMobile: formValues.offboardingDefaults?.WipeMobile,
        DisableSignIn: formValues.offboardingDefaults?.DisableSignIn,
        RemoveMFADevices: formValues.offboardingDefaults?.RemoveMFADevices,
        RemoveTeamsPhoneDID: formValues.offboardingDefaults?.RemoveTeamsPhoneDID,
        ClearImmutableId: formValues.offboardingDefaults?.ClearImmutableId,
        removeCalendarPermissions: formValues.offboardingDefaults?.removeCalendarPermissions,
        DisableOneDriveSharing: formValues.offboardingDefaults?.DisableOneDriveSharing,
        OOO: formValues.offboardingDefaults?.OOO,
        postExecution: {
          psa: formValues.offboardingDefaults?.postExecution?.psa,
          email: formValues.offboardingDefaults?.postExecution?.email,
          webhook: formValues.offboardingDefaults?.postExecution?.webhook,
          push: formValues.offboardingDefaults?.postExecution?.push,
        },
      },
    };

    if (orgMode) {
      saveSettingsPost.mutate({
        url: "/api/ExecUserDefaults",
        data: {
          currentSettings,
          enforcedSettings: Object.keys(formValues.enforced ?? {}).filter(
            (name) => formValues.enforced[name]
          ),
        },
      });
      return;
    }
    // Table view is kept in this browser only
    settings.handleUpdate({ tableViewMode: formValues.tableViewMode });
    saveSettingsPost.mutate({ url: "/api/ExecUserSettings", data: { currentSettings } });
  };

  return (
    <>
      <Card>
        <CardHeader title="Actions" />
        <Divider />
        <CardContent sx={{ mb: 0, pb: 0 }}>
          <Stack spacing={2}>
            <Typography variant="body2">
              {orgMode
                ? "These are the defaults for everyone who uses CIPP. Users can change them in their own preferences, except the settings you choose to enforce."
                : "Changes are saved for your account only. Settings your administrator enforces cannot be changed here."}
            </Typography>

            {saveSettingsPost.isError && (
              <Alert severity="error">{getCippError(saveSettingsPost.error)}</Alert>
            )}
            {saveSettingsPost.isSuccess && (
              <Alert severity="success">Settings saved successfully</Alert>
            )}
          </Stack>
        </CardContent>
        <CardActions>
          <Button variant="contained" disabled={!isValid} onClick={() => handleSaveChanges()}>
            Save Changes
            {saveSettingsPost.isPending && <CircularProgress color="info" size={20} />}
          </Button>
        </CardActions>
        <Divider />
      </Card>
    </>
  );
};
