import { useEffect } from 'react'
import {
  Box,
  Button,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material'
import { Grid } from '@mui/system'
import { useFieldArray, useForm } from 'react-hook-form'
import { ApiGetCall, ApiPostCall } from '../../api/ApiCall'
import { CippIcons } from '../../utils/icon-registry'
import { menuPages, menuPageByPath } from '../../utils/menu-pages'
import CippButtonCard from '../CippCards/CippButtonCard'
import CippFormComponent from '../CippComponents/CippFormComponent'
import { CippApiResults } from '../CippComponents/CippApiResults'

export const CippOrgBookmarkSettings = () => {
  const savedGroups = ApiGetCall({
    url: '/api/ExecOrgBookmarks',
    queryKey: 'orgBookmarkGroups',
  })
  const saveGroups = ApiPostCall({
    relatedQueryKeys: ['orgBookmarkGroups', 'userSettings'],
  })
  const formControl = useForm({
    mode: 'onChange',
    defaultValues: { groups: [] },
  })
  const { fields, append, remove, swap } = useFieldArray({
    control: formControl.control,
    name: 'groups',
  })

  useEffect(() => {
    if (!savedGroups.data) return
    formControl.reset({
      groups: (savedGroups.data.Results ?? []).map((group) => ({
        name: group.name,
        roles: (group.roles ?? []).map((role) => ({
          label: role,
          value: role,
        })),
        pages: (group.bookmarks ?? []).map(
          (bookmark) =>
            menuPageByPath.get(bookmark.path) ?? {
              label: bookmark.label,
              value: bookmark.path,
            }
        ),
      })),
    })
  }, [savedGroups.dataUpdatedAt])

  const handleSave = formControl.handleSubmit((values) => {
    saveGroups.mutate({
      url: '/api/ExecOrgBookmarks',
      data: {
        groups: values.groups.map((group) => ({
          name: group.name,
          roles: (group.roles ?? []).map((role) => role.value),
          bookmarks: (group.pages ?? []).map((page) => ({
            path: page.value,
            label: menuPageByPath.get(page.value)?.title ?? page.label,
            category: menuPageByPath.get(page.value)?.category ?? '',
          })),
        })),
      },
    })
  })

  return (
    <CippButtonCard
      title="Organisation Bookmarks"
      isFetching={savedGroups.isLoading}
      CardButton={
        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            size="small"
            onClick={handleSave}
            disabled={saveGroups.isPending}
          >
            Save Bookmarks
          </Button>
          <Button
            size="small"
            disabled={fields.length >= 10}
            startIcon={<CippIcons.Add fontSize="small" />}
            onClick={() => append({ name: '', roles: [], pages: [] })}
          >
            Add Group
          </Button>
        </Stack>
      }
    >
      <Stack spacing={2} divider={<Divider />}>
        <Typography variant="body2">
          Groups of pages shown inside Bookmarks, above each user&apos;s own. A
          group with no roles is shown to everyone.
        </Typography>
        {fields.map((field, index) => (
          <Grid
            container
            spacing={2}
            key={field.id}
            sx={{ alignItems: 'center' }}
          >
            <Grid size={{ xs: 12, md: 6 }}>
              <Stack
                direction="row"
                spacing={0.5}
                sx={{ alignItems: 'center' }}
              >
                <Box sx={{ flexGrow: 1 }}>
                  <CippFormComponent
                    type="textField"
                    name={`groups.${index}.name`}
                    label="Group name"
                    formControl={formControl}
                    validators={{ required: 'A group needs a name' }}
                  />
                </Box>
                <IconButton
                  size="small"
                  aria-label="Move group up"
                  title="Move group up"
                  disabled={index === 0}
                  onClick={() => swap(index, index - 1)}
                >
                  <CippIcons.KeyboardArrowUp fontSize="small" />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label="Move group down"
                  title="Move group down"
                  disabled={index === fields.length - 1}
                  onClick={() => swap(index, index + 1)}
                >
                  <CippIcons.KeyboardArrowDown fontSize="small" />
                </IconButton>
                <IconButton
                  size="small"
                  aria-label="Remove group"
                  title="Remove group"
                  onClick={() => remove(index)}
                >
                  <CippIcons.Delete fontSize="small" />
                </IconButton>
              </Stack>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <CippFormComponent
                type="autoComplete"
                name={`groups.${index}.roles`}
                label="Shown to roles"
                placeholder="All users"
                api={{
                  url: '/api/ListCustomRole',
                  queryKey: 'CustomRoleList',
                  labelField: 'RoleName',
                  valueField: 'RoleName',
                }}
                multiple={true}
                creatable={false}
                formControl={formControl}
              />
            </Grid>
            <Grid size={12}>
              <CippFormComponent
                type="autoComplete"
                name={`groups.${index}.pages`}
                label="Pages, in the order they are picked"
                options={menuPages}
                multiple={true}
                creatable={false}
                formControl={formControl}
              />
            </Grid>
          </Grid>
        ))}
        <CippApiResults apiObject={saveGroups} />
      </Stack>
    </CippButtonCard>
  )
}

export default CippOrgBookmarkSettings
