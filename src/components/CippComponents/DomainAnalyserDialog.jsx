import { CippIcons } from "../../utils/icon-registry"
import { Dialog, DialogContent, DialogTitle, Button, DialogActions } from "@mui/material";
import { useForm, FormProvider } from "react-hook-form";
import { CippFormTenantSelector } from "./CippFormTenantSelector";
import { ApiPostCall } from "../../api/ApiCall";
import { CippApiResults } from "./CippApiResults";

export const DomainAnalyserDialog = ({ createDialog, onQueued }) => {
  const methods = useForm({
    defaultValues: {
      tenantFilter: {
        value: "AllTenants",
        label: "*All Tenants",
      },
    },
  });

  // Use methods for form handling and control
  const { handleSubmit, control } = methods;

  const domainAnalyserResults = ApiPostCall({
    urlFromData: true,
    // A queue id means the run can be followed on the page, so the dialog gets out of the way
    onResult: (result) => {
      if (result?.QueueId) {
        onQueued?.(result.QueueId);
        createDialog.handleClose();
      }
    },
  });

  const handleForm = (values) => {
    domainAnalyserResults.mutate({
      url: "/api/ExecDomainAnalyser",
      queryKey: `domain-analyser-${values.tenantFilter}`,
      data: values.tenantFilter ? { TenantFilter: values.tenantFilter } : {},
    });
  };

  const handleClose = () => {
    createDialog.handleClose();
  };

  return (
    <Dialog open={createDialog.open} onClose={handleClose} maxWidth="sm" fullWidth>
      <FormProvider {...methods}>
        <form onSubmit={handleSubmit(handleForm)}>
          <DialogTitle>Run Domain Analysis</DialogTitle>
          <DialogContent>
            <div className="mb-3">
              <p>
                This will run a Domain Analysis to check for DNS configuration issues. Select a
                tenant (or all tenants) below.
              </p>
              <CippFormTenantSelector
                formControl={control}
                name="tenantFilter"
                required={false}
                disableClearable={false}
                allTenants={true}
                type="single"
              />
            </div>
            <CippApiResults apiObject={domainAnalyserResults} alertSx={{ mt: 2 }} />
          </DialogContent>
          <DialogActions>
            <Button onClick={handleClose}>Cancel</Button>
            <Button
              type="submit"
              variant="contained"
              disabled={domainAnalyserResults.isPending}
              startIcon={<CippIcons.Refresh />}
            >
              Run Analysis
            </Button>
          </DialogActions>
        </form>
      </FormProvider>
    </Dialog>
  );
};
