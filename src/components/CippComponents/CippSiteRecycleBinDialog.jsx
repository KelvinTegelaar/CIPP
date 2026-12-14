import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material'
import { CippIcons } from '../../utils/icon-registry'
import { CippDataTable } from '../CippTable/CippDataTable'
import { usePermissions } from '../../hooks/use-permissions'
import { tenantScope } from '../../utils/tenant-selection'

// Custom-component action dialog: lists a site's recycle bin (first + second stage) and
// restores or permanently deletes selected items.
export const CippSiteRecycleBinDialog = ({
  row,
  tenantFilter,
  drawerVisible,
  setDrawerVisible,
}) => {
  const siteRow = Array.isArray(row) ? row[0] : row
  const siteUrl = siteRow?.webUrl
  const tenant = siteRow?.Tenant ?? tenantFilter
  const { checkPermissions } = usePermissions()
  const canRestore = checkPermissions(['Sharepoint.SiteRecycleBin.ReadWrite'])

  const actions = [
    {
      label: 'Restore Item',
      type: 'POST',
      icon: <CippIcons.RestoreFromTrash />,
      url: '/api/ExecRestoreRecycleBinItems',
      data: {
        Ids: 'Id',
        ItemNames: 'LeafName',
        // Literal values: these keys do not exist on the recycle bin rows, so the
        // action data mapper passes them through as-is.
        SiteUrl: siteUrl,
        ...tenantScope(tenant),
      },
      confirmText: 'Restore [LeafName] from the recycle bin?',
      condition: () => canRestore,
      multiPost: false,
    },
    {
      label: 'Delete Permanently',
      type: 'POST',
      icon: <CippIcons.DeleteForever />,
      url: '/api/ExecDeleteRecycleBinItems',
      data: {
        Ids: 'Id',
        SiteUrl: siteUrl,
        ...tenantScope(tenant),
      },
      confirmText:
        'Permanently delete [LeafName] from the recycle bin? It cannot be restored afterwards.',
      condition: () => canRestore,
      multiPost: false,
    },
  ]

  return (
    <Dialog fullWidth maxWidth="lg" open={!!drawerVisible} onClose={() => setDrawerVisible(false)}>
      <DialogTitle>
        Recycle Bin{siteRow?.displayName ? ` — ${siteRow.displayName}` : ''}
      </DialogTitle>
      <DialogContent dividers>
        <CippDataTable
          noCard={true}
          title="Deleted Items"
          queryKey={`SiteRecycleBin-${siteUrl}`}
          api={{
            url: '/api/ListSiteRecycleBin',
            data: {
              SiteUrl: siteUrl,
              ...tenantScope(tenant),
            },
            dataKey: 'Results',
          }}
          actions={actions}
          simpleColumns={[
            'LeafName',
            'DirName',
            'ItemType',
            'ItemState',
            'Size',
            'DeletedByName',
            'DeletedDate',
          ]}
        />
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={() => setDrawerVisible(false)}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  )
}
