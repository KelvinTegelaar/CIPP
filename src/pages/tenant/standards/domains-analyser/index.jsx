import { useState } from 'react'
import { Button, Tooltip } from '@mui/material'
import { CippTablePage } from '../../../../components/CippComponents/CippTablePage.jsx'
import { Layout as DashboardLayout } from '../../../../layouts/index' // had to add an extra path here because I added an extra folder structure. We should switch to absolute pathing so we dont have to deal with relative.
import Link from 'next/link'
import { useSettings } from '../../../../hooks/use-settings'
import { CippQueueTracker } from '../../../../components/CippTable/CippQueueTracker'
import { CippDomainCards } from '../../../../components/CippCards/CippDomainCards'
import { CippIcons } from '../../../../utils/icon-registry'
import { DomainAnalyserDialog } from '../../../../components/CippComponents/DomainAnalyserDialog'
import { DomainReportDialog } from '../../../../components/CippPdf/DomainReportDialog'
import { useDialog } from '../../../../hooks/use-dialog'
import { isMultiTenant } from '../../../../utils/tenant-selection'

const Page = () => {
  const currentTenant = useSettings().currentTenant
  const pageTitle = 'Domains Analyser'
  const analyserDialog = useDialog()
  const [reportOpen, setReportOpen] = useState(false)
  // Both belong to the tenant view that started the run: another tenant's table must not follow it
  const [run, setRun] = useState(null)
  const [finished, setFinished] = useState(null)
  const queueId = run?.tenant === currentTenant ? run.queueId : null
  // Set when a run finishes, so the table reloads with the new results instead of cached ones
  const finishedQueueId = finished?.tenant === currentTenant ? finished.queueId : null
  const actions = [
    {
      label: 'Add/Modify DKIM Selectors',
      type: 'POST',
      icon: <CippIcons.Settings />,
      url: '/api/ExecDnsConfig',
      data: { Action: '!SetDkimConfig', Domain: 'Domain' },
      confirmText: 'Enter the DKIM selectors for [Domain] (comma-separated)',
      fields: [
        {
          type: 'textField',
          name: 'Selector',
          label: 'DKIM Selectors',
          placeholder: 'selector1, selector2, selector3',
          required: true,
        },
      ],
      multiPost: false,
    },
    {
      label: 'Delete from analyser',
      type: 'POST',
      icon: <CippIcons.Delete />,
      url: '/api/ExecDnsConfig',
      data: { Action: '!RemoveDomain', Domain: 'Domain' },
      confirmText: 'Are you sure you want to delete this domain from the analyser?',
      multiPost: false,
    },
  ]

  const offCanvas = {
    children: (extendedData) => <CippDomainCards domain={extendedData.Domain} fullwidth={true} />,
  }

  const filters = [
    {
      filterName: 'Mail Provider is not Microsoft 365',
      value: [{ id: 'MailProvider', value: 'Microsoft 365', filterFn: 'notEquals' }],
      type: 'column',
    },
    {
      filterName: 'onmicrosoft.com Domains',
      value: [{ id: 'Domain', value: 'onmicrosoft.com' }],
      type: 'column',
    },
    {
      filterName: 'All Except onmicrosoft.com Domains',
      value: [{ id: 'Domain', value: 'onmicrosoft.com', filterFn: 'notContains' }],
      type: 'column',
    },
  ]

  return (
    <>
      <CippTablePage
        title={pageTitle}
        apiUrl="/api/ListDomainAnalyser"
        cardButton={
          <>
            <Button
              component={Link}
              href="/tenant/tools/individual-domains"
              startIcon={<CippIcons.TravelExplore />}
            >
              Check Individual Domain
            </Button>
            <Button onClick={analyserDialog.handleOpen} startIcon={<CippIcons.Refresh />}>
              Run Analysis Now
            </Button>
            <CippQueueTracker
              queueId={queueId}
              queryKey={`DomainAnalyserQueue-${currentTenant}`}
              title="Domain Analyser"
              onQueueComplete={() => setFinished(run)}
            />
            <Tooltip
              title={
                isMultiTenant(currentTenant)
                  ? 'Select a single tenant to report on all of its domains'
                  : 'Generate a client-ready PDF covering every domain in this tenant'
              }
            >
              <span>
                <Button
                  onClick={() => setReportOpen(true)}
                  startIcon={<CippIcons.PictureAsPdf />}
                  disabled={!currentTenant || isMultiTenant(currentTenant)}
                >
                  Generate Report
                </Button>
              </span>
            </Tooltip>
          </>
        }
        apiData={finishedQueueId ? { InvalidateCIPPCache: true } : undefined}
        queryKey={`ListDomains-${currentTenant}${finishedQueueId ? `-${finishedQueueId}` : ''}`}
        filters={filters}
        simpleColumns={[
          'Domain',
          'ScorePercentage',
          'ScoreExplanation',
          'MailProvider',
          'SPFPassAll',
          'MXPassTest',
          'DMARCPresent',
          'DMARCActionPolicy',
          'DMARCSubdomainPolicy',
          'DMARCPercentagePass',
          'DNSSECPresent',
          'DKIMEnabled',
          'MTASTS',
          'EnterpriseEnrollment',
          'EnterpriseRegistration',
        ]}
        offCanvas={offCanvas}
        actions={actions}
      />
      <DomainAnalyserDialog
        createDialog={analyserDialog}
        onQueued={(id) => setRun({ tenant: currentTenant, queueId: id })}
      />
      <DomainReportDialog
        tenantFilter={currentTenant}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
      />
    </>
  )
}

Page.getLayout = (page) => <DashboardLayout tenantGroupSupport={true}>{page}</DashboardLayout>

export default Page
