import { useState, useEffect, useMemo } from "react";
import { Alert, Box, Button, Divider, Stack, Tab, Tabs } from "@mui/material";
import { CippIcons } from "../../utils/icon-registry";
import { Grid } from "@mui/system";
import { useForm, useFormState, useWatch } from "react-hook-form";
import { CippOffCanvas } from "./CippOffCanvas";
import CippFormComponent from "./CippFormComponent";
import { CippFormTenantSelector } from "./CippFormTenantSelector";
import { CippApiResults } from "./CippApiResults";
import { ApiPostCall } from "../../api/ApiCall";
import { PropertyListItem } from "../property-list-item";
import { getCippFormatting } from "../../utils/get-cipp-formatting";
import { getCippTranslation } from "../../utils/get-cipp-translation";

const previewLabels = { name: "Name", cippconnectortype: "Direction" };

// Turns the parameters JSON into rows for the preview; empty settings are left out.
export const toPreviewItems = (json) => {
  if (!json?.trim()) return { items: [] };
  let params;
  try {
    params = JSON.parse(json);
  } catch {
    return { items: [], invalid: true };
  }
  if (!params || typeof params !== "object" || Array.isArray(params)) {
    return { items: [], invalid: true };
  }
  const items = Object.keys(params)
    .filter((key) => key !== "GUID")
    .filter((key) => {
      const value = params[key];
      return value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);
    })
    .map((key) => ({
      label: previewLabels[key] ?? getCippTranslation(key),
      value: getCippFormatting(params[key], key),
    }));
  return { items };
};

export const CippAddConnectorDrawer = ({
  buttonText = "Deploy Connector",
  requiredPermissions = [],
  PermissionButton = Button,
}) => {
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [tab, setTab] = useState("preview");

  const formControl = useForm({
    mode: "onChange",
    defaultValues: {
      selectedTenants: [],
      TemplateList: null,
      PowerShellCommand: "",
    },
  });

  const { isValid } = useFormState({ control: formControl.control });
  const templateListVal = useWatch({ control: formControl.control, name: "TemplateList" });
  const parametersVal = useWatch({ control: formControl.control, name: "PowerShellCommand" });
  const preview = useMemo(() => toPreviewItems(parametersVal), [parametersVal]);

  const addConnector = ApiPostCall({
    urlFromData: true,
  });

  // Update PowerShellCommand when template is selected
  useEffect(() => {
    if (templateListVal?.value) {
      formControl.setValue("PowerShellCommand", JSON.stringify(templateListVal?.value));
    }
  }, [templateListVal, formControl]);

  // Reset form fields on successful creation
  useEffect(() => {
    if (addConnector.isSuccess) {
      const currentTenants = formControl.getValues("selectedTenants");
      formControl.reset({
        selectedTenants: currentTenants,
        TemplateList: null,
        PowerShellCommand: "",
      });
    }
  }, [addConnector.isSuccess, formControl]);

  const handleSubmit = () => {
    formControl.trigger();
    // Check if the form is valid before proceeding
    if (!isValid) {
      return;
    }

    const formData = formControl.getValues();

    addConnector.mutate({
      url: "/api/AddExConnector",
      data: formData,
    });
  };

  const handleCloseDrawer = () => {
    setDrawerVisible(false);
    setTab("preview");
    formControl.reset({
      selectedTenants: [],
      TemplateList: null,
      PowerShellCommand: "",
    });
  };

  return (
    <>
      <PermissionButton
        {...(PermissionButton !== Button ? { requiredPermissions } : {})}
        onClick={() => setDrawerVisible(true)}
        startIcon={<CippIcons.RocketLaunch />}
      >
        {buttonText}
      </PermissionButton>
      <CippOffCanvas
        title="Deploy Connector"
        visible={drawerVisible}
        onClose={handleCloseDrawer}
        size="lg"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={addConnector} />
            <div style={{ display: "flex", gap: "8px", justifyContent: "flex-start" }}>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSubmit}
                disabled={addConnector.isPending || !isValid}
              >
                {addConnector.isPending
                  ? "Deploying..."
                  : addConnector.isSuccess
                  ? "Deploy Another"
                  : "Deploy Connector"}
              </Button>
              <Button variant="outlined" onClick={handleCloseDrawer}>
                Close
              </Button>
            </div>
          </Stack>
        }
      >
        <Grid container spacing={1}>
          {/* Tenant Selector */}
          <Grid size={{ xs: 12 }}>
            <CippFormTenantSelector
              label="Select Tenants"
              formControl={formControl}
              name="selectedTenants"
              type="multiple"
              allTenants={true}
              preselectedEnabled={true}
              validators={{ required: "At least one tenant must be selected" }}
            />
          </Grid>

          <Divider sx={{ my: 1, width: "100%" }} />

          {/* Template List */}
          <Grid size={{ md: 12, xs: 12 }}>
            <CippFormComponent
              type="autoComplete"
              label="Select a template"
              name="TemplateList"
              formControl={formControl}
              multiple={false}
              api={{
                queryKey: `TemplateListConnectors`,
                labelField: "name",
                valueField: (option) => option,
                url: "/api/ListExconnectorTemplates",
              }}
              placeholder="Select a template"
            />
          </Grid>

          <Divider sx={{ mt: 1, width: "100%" }} />

          {/* Preview of the connector the deployment creates, or the raw parameters */}
          <Grid size={{ xs: 12 }}>
            <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }}>
              <Tab value="preview" label="Preview" />
              <Tab value="json" label="JSON" />
            </Tabs>
            {tab === "preview" &&
              (preview.invalid ? (
                <Alert severity="error">The parameters are not valid JSON.</Alert>
              ) : preview.items.length > 0 ? (
                <Grid container columnSpacing={2}>
                  {preview.items.map((item) => (
                    <Grid size={{ xs: 12, md: 6 }} key={item.label}>
                      <PropertyListItem component="div" sx={{ px: 0, py: 0.5 }} {...item} />
                    </Grid>
                  ))}
                </Grid>
              ) : (
                <Alert severity="info">
                  Select a template to see the connector that will be created in each tenant.
                </Alert>
              ))}
            {/* Stays mounted so its validation still applies on the Preview tab. */}
            <Box sx={{ display: tab === "json" ? "block" : "none" }}>
              <CippFormComponent
                type="textField"
                label="Parameters (JSON)"
                name="PowerShellCommand"
                formControl={formControl}
                multiline
                rows={10}
                validators={{ required: "Please enter the PowerShell parameters as JSON." }}
              />
            </Box>
          </Grid>
        </Grid>
      </CippOffCanvas>
    </>
  );
};
