import React, { useEffect, useState } from "react";
import { CippIcons } from "../../utils/icon-registry";
import { Alert, Button, Divider, Stack } from "@mui/material";
import { Grid } from "@mui/system";
import { useForm, useFormState, useWatch } from "react-hook-form";
import { CippOffCanvas } from "./CippOffCanvas";
import CippFormComponent from "./CippFormComponent";
import { CippFormCondition } from "./CippFormCondition";
import { CippFormTenantSelector } from "./CippFormTenantSelector";
import { CippApiResults } from "./CippApiResults";
import { ApiPostCall } from "../../api/ApiCall";

const MODE_CONFIG = {
  DlpCompliancePolicy: {
    title: "Deploy DLP Compliance Policy",
    buttonLabel: "Deploy DLP Policy",
    postUrl: "/api/AddDlpCompliancePolicy",
    listTemplatesUrl: "/api/ListDlpCompliancePolicyTemplates",
    templateQueryKey: "TemplateListDlpCompliancePolicy",
    relatedQueryKeys: ["ListDlpCompliancePolicy", "ListDlpCompliancePolicyTemplates"],
    placeholder: `{
  "Name": "Block Credit Card data",
  "Comment": "Blocks documents containing credit card numbers",
  "Mode": "Enable",
  "ExchangeLocation": "All",
  "SharePointLocation": "All",
  "OneDriveLocation": "All",
  "RuleParams": {
    "Name": "Block Credit Card data Rule",
    "ContentContainsSensitiveInformation": [{ "name": "Credit Card Number", "minCount": "1" }],
    "BlockAccess": true
  }
}`,
  },
  RetentionCompliancePolicy: {
    title: "Deploy Retention Compliance Policy",
    buttonLabel: "Deploy Retention Policy",
    postUrl: "/api/AddRetentionCompliancePolicy",
    listTemplatesUrl: "/api/ListRetentionCompliancePolicyTemplates",
    templateQueryKey: "TemplateListRetentionCompliancePolicy",
    relatedQueryKeys: [
      "ListRetentionCompliancePolicy",
      "ListRetentionCompliancePolicyTemplates",
    ],
    supportsPreservationLock: true,
    placeholder: `{
  "Name": "7-year Email Retention",
  "Comment": "Retain Exchange mail for 7 years",
  "ExchangeLocation": "All",
  "Enabled": true,
  "RuleParams": {
    "Name": "7-year Email Retention Rule",
    "RetentionDuration": 2555,
    "RetentionComplianceAction": "Keep",
    "ExpirationDateOption": "ModificationAgeInDays"
  }
}`,
  },
  SensitivityLabel: {
    title: "Deploy Sensitivity Label",
    buttonLabel: "Deploy Sensitivity Label",
    postUrl: "/api/AddSensitivityLabel",
    listTemplatesUrl: "/api/ListSensitivityLabelTemplates",
    templateQueryKey: "TemplateListSensitivityLabel",
    relatedQueryKeys: ["ListSensitivityLabel", "ListSensitivityLabelTemplates"],
    supportsLabelColor: true,
    // Sensitivity label templates store DisplayName/Name (Purview casing); the other template
    // types store a lowercase 'name', which is the default label field below.
    templateLabelField: (option) => option.DisplayName ?? option.Name ?? option.name,
    placeholder: `{
  "Name": "Confidential",
  "DisplayName": "Confidential",
  "Tooltip": "Confidential data, do not share externally",
  "Comment": "Internal-only confidential classification",
  "ContentType": "File, Email",
  "AdvancedSettings": { "color": "#40E0D0" },
  "ApplyContentMarkingHeaderEnabled": true,
  "ApplyContentMarkingHeaderText": "Confidential - Internal Use Only",
  "ApplyContentMarkingHeaderFontColor": "#FF0000",
  "EncryptionEnabled": true,
  "EncryptionProtectionType": "UserDefined",
  "EncryptionPromptUser": true,
  "EncryptionDoNotForward": true,
  "PolicyParams": {
    "Name": "Confidential Label Policy",
    "ExchangeLocation": "All",
    "Settings": [
      ["mandatory", "false"],
      ["disablemandatoryinoutlook", "true"]
    ]
  }
}`,
  },
  SensitiveInfoType: {
    title: "Deploy Sensitive Information Type",
    buttonLabel: "Deploy SIT",
    postUrl: "/api/AddSensitiveInfoType",
    listTemplatesUrl: "/api/ListSensitiveInfoTypeTemplates",
    templateQueryKey: "TemplateListSensitiveInfoType",
    relatedQueryKeys: ["ListSensitiveInfoType", "ListSensitiveInfoTypeTemplates"],
    placeholder: `// Simple mode — backend wraps the regex in a rule pack for you
{
  "Name": "Acme Employee ID",
  "Description": "Matches Acme employee IDs in the format EMP-NNNNN",
  "Pattern": "EMP-\\\\d{5}",
  "Confidence": 85,
  "PatternsProximity": 300,
  "PublisherName": "Acme Corp"
}

// Advanced mode — provide your own rule pack XML, base64-encoded
// {
//   "Name": "Acme Custom Rule Pack",
//   "Description": "Multi-pattern rule pack",
//   "FileDataBase64": "<base64 of the rule pack XML>"
// }`,
  },
};

// A sensitivity label's custom color lives in the 'color' advanced setting. On stored templates it is
// either an explicit AdvancedSettings object or, for templates captured from Get-Label, an entry in the
// read-only Settings array ({Key, Value} object or the serialized string '[color, #RRGGBB]').
const extractLabelColor = (template) => {
  if (!template) return "";
  if (template.AdvancedSettings?.color) return template.AdvancedSettings.color;
  for (const entry of template.Settings || []) {
    if (entry?.Key?.toLowerCase?.() === "color") return entry.Value || "";
    if (typeof entry === "string") {
      const match = entry.match(/^\[\s*color\s*,\s*(.*?)\s*\]$/i);
      if (match) return match[1];
    }
  }
  return "";
};

export const CippDeployCompliancePolicyDrawer = ({
  mode,
  buttonText,
  requiredPermissions = [],
  PermissionButton = Button,
}) => {
  const config = MODE_CONFIG[mode];

  const [drawerVisible, setDrawerVisible] = useState(false);

  const formControl = useForm({
    mode: "onChange",
    defaultValues: {
      selectedTenants: [],
      TemplateList: null,
      PowerShellCommand: "",
      labelColor: "",
      PreservationLock: false,
      PreservationLockConfirmed: false,
    },
  });

  const { isValid } = useFormState({ control: formControl.control });

  const templateListVal = useWatch({ control: formControl.control, name: "TemplateList" });
  const [policyJson, selectedTenants] = useWatch({
    control: formControl.control,
    name: ["PowerShellCommand", "selectedTenants"],
    disabled: !config?.supportsPreservationLock,
  });
  const preservationLock = useWatch({ control: formControl.control, name: "PreservationLock" });
  const preservationLockConfirmed = useWatch({
    control: formControl.control,
    name: "PreservationLockConfirmed",
  });
  const lockNotConfirmed = Boolean(
    config?.supportsPreservationLock && preservationLock && !preservationLockConfirmed
  );
  const templateHoldsLock =
    String(templateListVal?.value?.RestrictiveRetention).toLowerCase() === "true";

  useEffect(() => {
    if (templateListVal?.value) {
      formControl.setValue("PowerShellCommand", JSON.stringify(templateListVal.value));
      if (config?.supportsLabelColor) {
        formControl.setValue("labelColor", extractLabelColor(templateListVal.value));
      }
    }
  }, [templateListVal, formControl, config?.supportsLabelColor]);

  useEffect(() => {
    if (config?.supportsPreservationLock) {
      formControl.setValue("PreservationLockConfirmed", false);
    }
  }, [
    config?.supportsPreservationLock,
    formControl,
    policyJson,
    preservationLock,
    selectedTenants,
    templateListVal,
  ]);

  const deployPolicy = ApiPostCall({
    urlFromData: true,
    relatedQueryKeys: config?.relatedQueryKeys ?? [],
  });

  useEffect(() => {
    if (deployPolicy.isSuccess) {
      formControl.reset({
        selectedTenants: [],
        TemplateList: null,
        PowerShellCommand: "",
        labelColor: "",
        PreservationLock: false,
        PreservationLockConfirmed: false,
      });
    }
  }, [deployPolicy.isSuccess, formControl]);

  if (!config) {
    return null;
  }

  const handleSubmit = () => {
    if (deployPolicy.isPending) return;
    formControl.trigger();
    if (!isValid) return;
    const { labelColor, PreservationLock, PreservationLockConfirmed, ...values } =
      formControl.getValues();
    if (config.supportsPreservationLock) {
      if (PreservationLock === true && PreservationLockConfirmed !== true) return;
      values.PreservationLock = PreservationLock === true;
      if (values.PreservationLock) formControl.setValue("PreservationLockConfirmed", false);
    }
    if (config.supportsLabelColor && labelColor) {
      // Merge the picked color into the JSON as the 'color' advanced setting; an explicit color
      // already typed into the JSON is overridden by the picker since it is the visible control.
      try {
        const parsed = JSON.parse(values.PowerShellCommand);
        parsed.AdvancedSettings = { ...(parsed.AdvancedSettings || {}), color: labelColor };
        values.PowerShellCommand = JSON.stringify(parsed, null, 2);
      } catch {
        // Invalid JSON in the textarea - submit unchanged and let the backend report the parse error.
      }
    }
    deployPolicy.mutate({
      url: config.postUrl,
      data: values,
    });
  };

  const handleCloseDrawer = () => {
    setDrawerVisible(false);
    formControl.reset({
      selectedTenants: [],
      TemplateList: null,
      PowerShellCommand: "",
      labelColor: "",
      PreservationLock: false,
      PreservationLockConfirmed: false,
    });
  };

  return (
    <>
      <PermissionButton
        {...(PermissionButton !== Button ? { requiredPermissions } : {})}
        onClick={() => setDrawerVisible(true)}
        startIcon={<CippIcons.RocketLaunch />}
      >
        {buttonText ?? config.buttonLabel}
      </PermissionButton>
      <CippOffCanvas
        title={config.title}
        visible={drawerVisible}
        onClose={handleCloseDrawer}
        size="lg"
        footer={
          <Stack spacing={2}>
            <CippApiResults apiObject={deployPolicy} />
            <Stack direction="row" spacing={2} sx={{
              justifyContent: "flex-start"
            }}>
              <Button
                variant="contained"
                color="primary"
                onClick={handleSubmit}
                disabled={deployPolicy.isPending || !isValid || lockNotConfirmed}
              >
                {deployPolicy.isPending
                  ? "Deploying..."
                  : deployPolicy.isSuccess
                  ? "Deploy Another"
                  : "Deploy"}
              </Button>
              <Button variant="outlined" onClick={handleCloseDrawer}>
                Close
              </Button>
            </Stack>
          </Stack>
        }
      >
        <Grid container spacing={2} sx={{ mb: 2 }}>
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

          <Grid size={{ xs: 12 }}>
            <CippFormComponent
              type="autoComplete"
              label="Select a template (optional)"
              name="TemplateList"
              formControl={formControl}
              multiple={false}
              api={{
                queryKey: config.templateQueryKey,
                labelField: config.templateLabelField ?? "name",
                valueField: (option) => option,
                url: config.listTemplatesUrl,
              }}
              placeholder="Select a template or enter PowerShell JSON manually"
            />
          </Grid>

          <Divider sx={{ my: 1, width: "100%" }} />

          {config.supportsLabelColor && (
            <Grid size={{ xs: 12 }}>
              <CippFormComponent
                type="colorPicker"
                label="Label Color (optional)"
                name="labelColor"
                formControl={formControl}
                helperText="Custom label color, applied via the 'color' advanced setting. The Purview portal only offers preset colors; this supports any hex color. Leave empty to keep the color from the JSON below."
              />
            </Grid>
          )}

          <Grid size={{ xs: 12 }}>
            <CippFormComponent
              type="textField"
              label="Parameters (JSON)"
              name="PowerShellCommand"
              formControl={formControl}
              multiline
              rows={12}
              validators={{ required: "Please enter the PowerShell parameters as JSON." }}
              placeholder={config.placeholder}
            />
          </Grid>

          {config.supportsPreservationLock && (
            <Grid size={{ xs: 12 }}>
              {templateHoldsLock && (
                <Alert severity="info" sx={{ mb: 1 }}>
                  This template was captured from a policy with Preservation Lock. The lock is
                  applied only if you turn on Apply Preservation Lock (permanent).
                </Alert>
              )}
              <CippFormComponent
                type="switch"
                label="Apply Preservation Lock (permanent)"
                name="PreservationLock"
                formControl={formControl}
              />
              <CippFormCondition
                field="PreservationLock"
                compareType="is"
                compareValue={true}
                formControl={formControl}
              >
                <Alert severity="error" sx={{ my: 1 }}>
                  Preservation Lock cannot be undone. Once it is set, nobody, including a Global
                  Administrator, can disable or delete this policy, remove locations from it, or
                  shorten its retention period, in any of the tenants selected above. On a new
                  policy, Microsoft applies the lock only after the policy has finished
                  distributing, so a second deploy with this switch on may be needed. On an existing
                  policy, CIPP checks the enabled setting and retention rule settings in the
                  template before locking the policy with its existing locations.
                </Alert>
                <CippFormComponent
                  type="switch"
                  label="I understand this cannot be undone"
                  name="PreservationLockConfirmed"
                  formControl={formControl}
                  disabled={deployPolicy.isPending}
                />
              </CippFormCondition>
            </Grid>
          )}
        </Grid>
      </CippOffCanvas>
    </>
  );
};
