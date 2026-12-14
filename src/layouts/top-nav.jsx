import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CippIcons } from '../utils/icon-registry'
import NextLink from 'next/link'
import PropTypes from 'prop-types'
import {
  Box,
  Divider,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  SvgIcon,
  Tooltip,
  Popover,
  List,
  ListItem,
  ListItemText,
  ListSubheader,
  Typography,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { Logo } from '../components/logo'
import { useIsMobileLayout } from '../hooks/use-breakpoint'
import { useSettings } from '../hooks/use-settings'
import { useUserBookmarks } from '../hooks/use-user-bookmarks'
import { paths } from '../paths'
import { AccountPopover } from './account-popover'
import { CippTenantSelector } from '../components/CippComponents/CippTenantSelector'
import { CippMobileTenantPicker } from '../components/CippComponents/CippMobileTenantPicker'
import { NotificationsPopover } from './notifications-popover'
import { useDialog } from '../hooks/use-dialog'
import { CippUniversalSearchV2 } from '../components/CippCards/CippUniversalSearchV2'
import { CippOffCanvas } from '../components/CippComponents/CippOffCanvas'
import { CippLicenseDetailsDrawer } from '../components/CippComponents/CippLicenseDetailsDrawer'
import { CippBitlockerKeySearch } from '../components/CippComponents/CippBitlockerKeySearch'
import { BANNER_HEIGHT_VAR, SAFE_AREA_TOP_OFFSET, TOP_NAV_HEIGHT } from './constants'

export const TopNav = (props) => {
  const universalSearchDialog = useDialog()
  const { onNavOpen } = props
  const settings = useSettings()
  const { bookmarks, setBookmarks, orgBookmarkGroups } = useUserBookmarks()
  // same gate as the side nav in layouts/index.js, the hamburger below is the drawer's only opener
  const navCollapsed = useIsMobileLayout()
  const showPopoverBookmarks = settings.bookmarkPopover === true
  const reorderMode = settings.bookmarkReorderMode || 'arrows'
  const locked = settings.bookmarkLocked ?? true
  // Flip based on the RENDERED mode, not the stored value: the default
  // currentTheme is 'browser' (follows prefers-color-scheme), so the stored
  // value alone doesn't say which mode the user is actually looking at.
  // Toggling always stores an explicit light/dark choice.
  const theme = useTheme()
  const effectivePaletteMode = theme.palette.mode
  const handleThemeSwitch = useCallback(() => {
    const themeName = effectivePaletteMode === 'light' ? 'dark' : 'light'
    settings.handleUpdate({
      currentTheme: { value: themeName, label: themeName },
      paletteMode: themeName,
    })
  }, [settings, effectivePaletteMode])

  const [anchorEl, setAnchorEl] = useState(null)
  const [sortOrder, setSortOrder] = useState(settings.bookmarkSortOrder || 'custom')
  const [dragIndex, setDragIndex] = useState(null)
  const [dragOverIndex, setDragOverIndex] = useState(null)
  const [animatingPair, setAnimatingPair] = useState(null)
  const [flashSort, setFlashSort] = useState(false)
  const [flashLock, setFlashLock] = useState(false)
  const [universalSearchKey, setUniversalSearchKey] = useState(0)
  const [licenseDrawerVisible, setLicenseDrawerVisible] = useState(false)
  const [licenseDrawerData, setLicenseDrawerData] = useState(null)
  const [bitlockerDrawerVisible, setBitlockerDrawerVisible] = useState(false)
  const [bitlockerDrawerData, setBitlockerDrawerData] = useState({ searchTerm: '', searchType: 'keyId' })
  const [universalSearchDefaultType, setUniversalSearchDefaultType] = useState('Users')
  const itemRefs = useRef({})
  const touchDragRef = useRef({ startIdx: null, overIdx: null })
  const tenantSelectorRef = useRef(null)

  const handleBookmarkClick = (event) => {
    setAnchorEl(event.currentTarget)
  }

  const handleBookmarkClose = () => {
    setAnchorEl(null)
  }

  const handleDragStart = (index) => {
    setDragIndex(index)
  }

  const handleDragOver = (e, index) => {
    e.preventDefault()
    setDragOverIndex(index)
  }

  const handleDrop = (e, dropIndex) => {
    e.preventDefault()
    if (dragIndex === null || dragIndex === dropIndex) {
      setDragIndex(null)
      setDragOverIndex(null)
      return
    }
    const items = [...bookmarks]
    const [reordered] = items.splice(dragIndex, 1)
    items.splice(dropIndex, 0, reordered)
    setBookmarks(items)
    setDragIndex(null)
    setDragOverIndex(null)
  }

  const handleDragEnd = () => {
    setDragIndex(null)
    setDragOverIndex(null)
  }

  const moveBookmarkUp = (index) => {
    if (index <= 0) return
    const updatedBookmarks = [...bookmarks]
    const temp = updatedBookmarks[index]
    updatedBookmarks[index] = updatedBookmarks[index - 1]
    updatedBookmarks[index - 1] = temp
    setBookmarks(updatedBookmarks)
  }

  const moveBookmarkDown = (index) => {
    if (index >= bookmarks.length - 1) return
    const updatedBookmarks = [...bookmarks]
    const temp = updatedBookmarks[index]
    updatedBookmarks[index] = updatedBookmarks[index + 1]
    updatedBookmarks[index + 1] = temp
    setBookmarks(updatedBookmarks)
  }

  const removeBookmark = (path) => {
    const updatedBookmarks = [...bookmarks]
    const origIdx = updatedBookmarks.findIndex((b) => b.path === path)
    if (origIdx !== -1) {
      updatedBookmarks.splice(origIdx, 1)
      setBookmarks(updatedBookmarks)
    }
  }

  const triggerSortFlash = () => {
    setFlashSort(true)
    setTimeout(() => setFlashSort(false), 600)
  }

  const triggerLockFlash = () => {
    setFlashLock(true)
    setTimeout(() => setFlashLock(false), 600)
  }

  const handleToggleLock = () => {
    settings.handleUpdate({ bookmarkLocked: !locked })
  }

  const animatedMoveUp = (index) => {
    if (index <= 0 || animatingPair) return
    const el1 = itemRefs.current[index]
    const el2 = itemRefs.current[index - 1]
    if (!el1 || !el2) {
      moveBookmarkUp(index)
      return
    }
    const distance = el1.getBoundingClientRect().top - el2.getBoundingClientRect().top
    setAnimatingPair({ idx1: index, idx2: index - 1, offset1: -distance, offset2: distance })
    setTimeout(() => {
      moveBookmarkUp(index)
      setAnimatingPair(null)
    }, 250)
  }

  const animatedMoveDown = (index) => {
    if (index >= bookmarks.length - 1 || animatingPair) return
    const el1 = itemRefs.current[index]
    const el2 = itemRefs.current[index + 1]
    if (!el1 || !el2) {
      moveBookmarkDown(index)
      return
    }
    const distance = el2.getBoundingClientRect().top - el1.getBoundingClientRect().top
    setAnimatingPair({ idx1: index, idx2: index + 1, offset1: distance, offset2: -distance })
    setTimeout(() => {
      moveBookmarkDown(index)
      setAnimatingPair(null)
    }, 250)
  }

  const handleSortCycle = () => {
    const next = sortOrder === 'custom' ? 'asc' : sortOrder === 'asc' ? 'desc' : 'custom'
    setSortOrder(next)
    settings.handleUpdate({ bookmarkSortOrder: next })
  }

  const displayBookmarks = useMemo(() => {
    if (sortOrder === 'custom') return bookmarks
    return [...bookmarks].sort((a, b) => {
      const cmp = (a.label || '').localeCompare(b.label || '')
      return sortOrder === 'asc' ? cmp : -cmp
    })
  }, [bookmarks, sortOrder])
  const popoverOpen = Boolean(anchorEl)
  const popoverId = popoverOpen ? 'bookmark-popover' : undefined

  const openUniversalSearch = useCallback(
    (defaultType = 'Users') => {
      setUniversalSearchDefaultType(defaultType)
      universalSearchDialog.handleOpen()
    },
    [universalSearchDialog.handleOpen]
  )

  const closeUniversalSearch = useCallback(() => {
    universalSearchDialog.handleClose()
    setUniversalSearchKey((prev) => prev + 1)
  }, [universalSearchDialog.handleClose])

  useEffect(() => {
    const handleKeyDown = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.altKey && event.key === 'k') {
        event.preventDefault()
        tenantSelectorRef.current?.focus()
      } else if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key === 'F') {
        event.preventDefault()
        openUniversalSearch('Users')
      } else if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault()
        openUniversalSearch('Pages')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [openUniversalSearch])

  return (
    <Box
      component="header"
      sx={{
        backgroundColor: 'neutral.900',
        color: 'common.white',
        position: 'fixed',
        // Pushed down by the maintenance/impersonation banner when one is showing.
        // SAFE_AREA_TOP_OFFSET pads the notch when no banner covers it; banners fold
        // the inset into --cipp-banner-h themselves so we don't double-count.
        top: BANNER_HEIGHT_VAR,
        width: '100%',
        zIndex: (theme) => theme.zIndex.appBar,
      }}
    >
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          minHeight: TOP_NAV_HEIGHT,
          pt: SAFE_AREA_TOP_OFFSET,

          // Mobile: the 24px desktop inset pushed the hamburger far off the left edge —
          // an 8px inset puts the ☰ glyph on the content gutter line.
          px: { xs: 1, md: 3 }
        }}>
        <Stack
          direction="row"
          spacing={navCollapsed ? 1 : 3}
          divider={
            navCollapsed ? undefined : (
              <Divider
                orientation="vertical"
                sx={{
                  borderColor: 'neutral.500',
                  height: 36,
                }}
              />
            )
          }
          sx={{
            alignItems: "center",
            flex: 1,
            minWidth: 0,
            mr: navCollapsed ? 1 : 0
          }}>
          {/* On phones the logo gives way to the tenant chip — the app's primary scoping
              control earns the space a 24px decorative link was using. */}
          {!navCollapsed && (
            <Box
              component={NextLink}
              href={paths.index}
              sx={{
                display: 'inline-flex',
                height: 24,
                width: 24,
              }}
            >
              <Logo />
            </Box>
          )}
          {!navCollapsed && (
            <Box data-tutorial="tenant-selector">
              <CippTenantSelector
                ref={tenantSelectorRef}
                refreshButton={true}
                tenantButton={true}
              />
            </Box>
          )}
          {navCollapsed && (
            <IconButton
              color="inherit"
              onClick={onNavOpen}
              aria-label="Open navigation"
              sx={{ minWidth: 44, minHeight: 44 }}
            >
              <SvgIcon color="action" fontSize="small">
                <CippIcons.Bars3Icon />
              </SvgIcon>
            </IconButton>
          )}
          {navCollapsed && (
            <Box data-tutorial="tenant-selector" sx={{ flex: 1, minWidth: 0, display: 'flex' }}>
              <CippMobileTenantPicker />
            </Box>
          )}
        </Stack>
        {/* 0.5 left the notification dot and the account avatar sharing the same few pixels */}
        <Stack direction="row" spacing={navCollapsed ? 1 : 1.5} sx={{
          alignItems: "center"
        }}>
          {!navCollapsed && (
            <Tooltip title="Search users & entities (Ctrl/Cmd+Shift+F)">
              <IconButton
                color="inherit"
                onClick={() => openUniversalSearch('Users')}
                aria-label="Open universal search (Ctrl/Cmd+Shift+F)"
              >
                <CippIcons.TravelExplore color="action" fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {!navCollapsed && (
            <Tooltip
              title={
                effectivePaletteMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
              }
            >
              <IconButton
                color="inherit"
                onClick={handleThemeSwitch}
                aria-label={
                  effectivePaletteMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
                }
              >
                <SvgIcon color="action" fontSize="small">
                  {effectivePaletteMode === 'dark' ? <CippIcons.SunIcon /> : <CippIcons.MoonIcon />}
                </SvgIcon>
              </IconButton>
            </Tooltip>
          )}
          {!navCollapsed && (
            <Tooltip title="Search pages (Ctrl/Cmd+K)">
              <IconButton
                color="inherit"
                onClick={() => openUniversalSearch('Pages')}
                aria-label="Open page search (Ctrl/Cmd+K)"
              >
                <SvgIcon color="action" fontSize="small">
                  <CippIcons.MagnifyingGlassIcon />
                </SvgIcon>
              </IconButton>
            </Tooltip>
          )}
          {/* Mobile: no search icon in the bar — the tenant chip is the more important
              control and gets the width. Universal search lives in the account menu. */}
          {showPopoverBookmarks && (
            <>
              <Tooltip title="Bookmarks">
                <IconButton
                  color="inherit"
                  onClick={handleBookmarkClick}
                  aria-label="Bookmarks"
                >
                  <SvgIcon color="action" fontSize="small">
                    <CippIcons.Bookmark />
                  </SvgIcon>
                </IconButton>
              </Tooltip>
              <Popover
                id={popoverId}
                open={popoverOpen}
                anchorEl={anchorEl}
                onClose={handleBookmarkClose}
                disableScrollLock
                anchorOrigin={{
                  vertical: 'bottom',
                  horizontal: 'center',
                }}
                transformOrigin={{
                  vertical: 'top',
                  horizontal: 'center',
                }}
              >
                <List sx={{ minWidth: '220px' }}>
                  <ListItem sx={{ py: 0.5 }}>
                    <IconButton
                      size="small"
                      onClick={handleToggleLock}
                      sx={{
                        color: locked ? 'warning.main' : 'neutral.500',
                        ...(flashLock && {
                          animation: 'lockFlash 600ms ease-in-out',
                          '@keyframes lockFlash': {
                            '0%': { transform: 'scale(1)' },
                            '25%': { transform: 'scale(1.5)', color: '#ff9800' },
                            '50%': { transform: 'scale(1)' },
                            '75%': { transform: 'scale(1.3)', color: '#ff9800' },
                            '100%': { transform: 'scale(1)' },
                          },
                        }),
                      }}
                      title={locked ? 'Unlock bookmarks' : 'Lock bookmarks'}
                      aria-label={locked ? 'Unlock bookmarks' : 'Lock bookmarks'}
                    >
                      {locked ? <CippIcons.Lock fontSize="small" /> : <CippIcons.LockOpen fontSize="small" />}
                    </IconButton>
                    <IconButton
                      size="small"
                      onClick={handleSortCycle}
                      sx={{
                        color: sortOrder === 'custom' ? 'neutral.500' : 'primary.main',
                        ...(flashSort && {
                          animation: 'sortFlash 600ms ease-in-out',
                          '@keyframes sortFlash': {
                            '0%': { transform: 'scale(1)' },
                            '25%': { transform: 'scale(1.5)', color: '#ff9800' },
                            '50%': { transform: 'scale(1)' },
                            '75%': { transform: 'scale(1.3)', color: '#ff9800' },
                            '100%': { transform: 'scale(1)' },
                          },
                        }),
                      }}
                      title={
                        sortOrder === 'custom'
                          ? 'Custom order'
                          : sortOrder === 'asc'
                            ? 'A > Z'
                            : 'Z > A'
                      }
                      aria-label={
                        sortOrder === 'custom'
                          ? 'Bookmark sort: custom order'
                          : sortOrder === 'asc'
                            ? 'Bookmark sort: A to Z'
                            : 'Bookmark sort: Z to A'
                      }
                    >
                      {sortOrder === 'custom' && <CippIcons.SwapVert fontSize="small" />}
                      {sortOrder === 'asc' && <CippIcons.ArrowUpward fontSize="small" />}
                      {sortOrder === 'desc' && <CippIcons.ArrowDownward fontSize="small" />}
                    </IconButton>
                    <Typography
                      variant="body2"
                      sx={{ ml: 0.5, color: 'text.secondary', fontSize: 12 }}
                    >
                      {sortOrder === 'custom'
                        ? 'Custom order'
                        : sortOrder === 'asc'
                          ? 'A > Z'
                          : 'Z > A'}
                    </Typography>
                  </ListItem>
                  <Divider />
                  {orgBookmarkGroups.map((group) => (
                    <Box component="li" key={group.name} sx={{ listStyle: 'none' }}>
                      <List disablePadding subheader={<ListSubheader disableSticky sx={{ lineHeight: '32px' }}>{group.name}</ListSubheader>}>
                        {group.bookmarks.map((bookmark) => (
                          <ListItem key={bookmark.path} sx={{ color: 'text.primary' }}>
                            <Box
                              component={NextLink}
                              href={bookmark.path}
                              onClick={() => handleBookmarkClose()}
                              sx={{ textDecoration: 'none', color: 'inherit', flexGrow: 1 }}
                            >
                              <Typography variant="body2">{bookmark.label}</Typography>
                            </Box>
                          </ListItem>
                        ))}
                      </List>
                    </Box>
                  ))}
                  {orgBookmarkGroups.length > 0 && displayBookmarks.length > 0 && (
                    <ListSubheader disableSticky sx={{ lineHeight: '32px' }}>My bookmarks</ListSubheader>
                  )}
                  {displayBookmarks.length === 0 ? (
                    orgBookmarkGroups.length > 0 ? null : (
                    <ListItem>
                      <ListItemText
                        primary={<Typography variant="body2">No bookmarks added yet</Typography>}
                      />
                    </ListItem>
                    )
                  ) : (
                    displayBookmarks.map((bookmark, idx) => (
                      <ListItem
                        key={bookmark.path}
                        ref={(el) => {
                          itemRefs.current[idx] = el
                        }}
                        data-bookmark-index={idx}
                        draggable={reorderMode === 'drag' && sortOrder === 'custom' && !locked}
                        {...(reorderMode === 'drag'
                          ? {
                              onDragStart: (e) => {
                                if (locked) {
                                  e.preventDefault()
                                  triggerLockFlash()
                                  return
                                }
                                if (sortOrder !== 'custom') {
                                  e.preventDefault()
                                  triggerSortFlash()
                                  return
                                }
                                handleDragStart(idx)
                              },
                              onDragEnd: handleDragEnd,
                              ...(sortOrder === 'custom' && !locked
                                ? {
                                    onDragOver: (e) => handleDragOver(e, idx),
                                    onDrop: (e) => handleDrop(e, idx),
                                  }
                                : {}),
                            }
                          : {})}
                        sx={{
                          color: 'inherit',
                          display: 'flex',
                          justifyContent: 'space-between',
                          '&:hover .bookmark-controls': {
                            opacity: 1,
                          },
                          ...(sortOrder === 'custom' &&
                            reorderMode === 'drag' &&
                            dragIndex === idx && {
                              opacity: 0.4,
                            }),
                          ...(sortOrder === 'custom' &&
                            reorderMode === 'drag' &&
                            dragOverIndex === idx &&
                            dragIndex !== idx && {
                              borderTop: '2px solid',
                              borderColor: 'primary.main',
                            }),
                          ...(animatingPair &&
                            (animatingPair.idx1 === idx || animatingPair.idx2 === idx) && {
                              transform: `translateY(${animatingPair.idx1 === idx ? animatingPair.offset1 : animatingPair.offset2}px)`,
                              transition: 'transform 250ms ease-in-out',
                              position: 'relative',
                              zIndex: animatingPair.idx1 === idx ? 1 : 0,
                            }),
                        }}
                      >
                        {reorderMode === 'drag' && !locked && (
                          <Box
                            onTouchStart={() => {
                              if (sortOrder !== 'custom') {
                                triggerSortFlash()
                                return
                              }
                              touchDragRef.current.startIdx = idx
                              setDragIndex(idx)
                            }}
                            onTouchMove={(e) => {
                              if (touchDragRef.current.startIdx === null) return
                              const touch = e.touches[0]
                              const draggedLi = itemRefs.current[touchDragRef.current.startIdx]
                              if (draggedLi) draggedLi.style.pointerEvents = 'none'
                              const el = document.elementFromPoint(touch.clientX, touch.clientY)
                              if (draggedLi) draggedLi.style.pointerEvents = ''
                              const li = el?.closest('[data-bookmark-index]')
                              if (li) {
                                const overIdx = parseInt(li.dataset.bookmarkIndex, 10)
                                if (!isNaN(overIdx) && overIdx >= 0 && overIdx < bookmarks.length) {
                                  touchDragRef.current.overIdx = overIdx
                                  setDragOverIndex(overIdx)
                                }
                              }
                            }}
                            onTouchEnd={() => {
                              const { startIdx, overIdx } = touchDragRef.current
                              if (startIdx !== null && overIdx !== null && startIdx !== overIdx) {
                                const items = [...bookmarks]
                                const [reordered] = items.splice(startIdx, 1)
                                items.splice(overIdx, 0, reordered)
                                setBookmarks(items)
                              }
                              touchDragRef.current = { startIdx: null, overIdx: null }
                              setDragIndex(null)
                              setDragOverIndex(null)
                            }}
                            sx={{
                              touchAction: 'none',
                              display: 'flex',
                              alignItems: 'center',
                              color: 'neutral.500',
                              cursor: sortOrder === 'custom' ? 'grab' : 'default',
                              mr: 1,
                            }}
                          >
                            <CippIcons.DragIndicator fontSize="small" />
                          </Box>
                        )}
                        <Box
                          component={NextLink}
                          href={bookmark.path}
                          onClick={() => handleBookmarkClose()}
                          sx={{
                            textDecoration: 'none',
                            color: 'inherit',
                            flexGrow: 1,
                            marginRight: 2,
                          }}
                        >
                          <Typography variant="body2">{bookmark.label}</Typography>
                        </Box>
                        <Stack
                          className="bookmark-controls"
                          direction="row"
                          spacing={0}
                          sx={{
                            opacity: 0,
                            transition: 'opacity 150ms ease-in-out',
                            '@media (hover: none)': {
                              opacity: 1,
                            },
                          }}
                        >
                          {reorderMode === 'arrows' && (
                            <>
                              <IconButton
                                size="small"
                                onClick={(e) => {
                                  e.preventDefault()
                                  if (locked) {
                                    triggerLockFlash()
                                    return
                                  }
                                  sortOrder === 'custom' ? animatedMoveUp(idx) : triggerSortFlash()
                                }}
                                disabled={sortOrder === 'custom' && idx === 0}
                                sx={{ opacity: sortOrder !== 'custom' || locked ? 0.4 : 1 }}
                                aria-label="Move bookmark up"
                                title="Move bookmark up"
                              >
                                <CippIcons.KeyboardArrowUp fontSize="small" />
                              </IconButton>
                              <IconButton
                                size="small"
                                onClick={(e) => {
                                  e.preventDefault()
                                  if (locked) {
                                    triggerLockFlash()
                                    return
                                  }
                                  sortOrder === 'custom'
                                    ? animatedMoveDown(idx)
                                    : triggerSortFlash()
                                }}
                                disabled={
                                  sortOrder === 'custom' && idx === displayBookmarks.length - 1
                                }
                                sx={{ opacity: sortOrder !== 'custom' || locked ? 0.4 : 1 }}
                                aria-label="Move bookmark down"
                                title="Move bookmark down"
                              >
                                <CippIcons.KeyboardArrowDown fontSize="small" />
                              </IconButton>
                            </>
                          )}
                          {!locked && (
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.preventDefault()
                                removeBookmark(bookmark.path)
                              }}
                              aria-label="Remove bookmark"
                              title="Remove bookmark"
                            >
                              <CippIcons.Close fontSize="small" />
                            </IconButton>
                          )}
                        </Stack>
                      </ListItem>
                    ))
                  )}
                </List>
              </Popover>
            </>
          )}
          <Dialog
            open={universalSearchDialog.open}
            onClose={closeUniversalSearch}
            fullWidth
            fullScreen={navCollapsed}
            maxWidth="md"
            sx={{
              '& .MuiDialog-container': {
                alignItems: 'flex-start',
              },
              '& .MuiDialog-paper': {
                mt: navCollapsed ? 0 : 8,
              },
            }}
          >
            <DialogTitle sx={{ px: navCollapsed ? 2 : 3, pt: 2, pb: 1 }}>
              <Stack
                direction="row"
                useFlexGap
                spacing={1}
                sx={{
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap"
                }}>
                <Stack direction="row" spacing={0.5} sx={{
                  alignItems: "center"
                }}>
                  {/* Fullscreen on mobile leaves no backdrop to tap — provide a close button */}
                  {navCollapsed && (
                    <IconButton
                      onClick={closeUniversalSearch}
                      aria-label="Close search"
                      sx={{ ml: -1, minWidth: 44, minHeight: 44 }}
                    >
                      <CippIcons.Close />
                    </IconButton>
                  )}
                  <span>Universal Search</span>
                </Stack>
                {!navCollapsed && (
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    Pages: Ctrl/Cmd+K · Users: Ctrl/Cmd+Shift+F · Tenant: Ctrl/Cmd+Alt+K · Tab: switch scope
                  </Typography>
                )}
              </Stack>
            </DialogTitle>
            <DialogContent sx={{ px: 3, pt: 1, pb: 3 }}>
              <Box>
                <CippUniversalSearchV2
                  key={universalSearchKey}
                  maxResults={12}
                  autoFocus={true}
                  defaultSearchType={universalSearchDefaultType}
                  onConfirm={closeUniversalSearch}
                  onLicenseSelect={(licenseData) => {
                    setLicenseDrawerData(licenseData)
                    setLicenseDrawerVisible(true)
                  }}
                  onBitlockerSelect={(bitlockerData) => {
                    setBitlockerDrawerData(bitlockerData)
                    setBitlockerDrawerVisible(true)
                  }}
                />
              </Box>
            </DialogContent>
          </Dialog>
          <CippOffCanvas
            title="License Details"
            visible={licenseDrawerVisible}
            onClose={() => setLicenseDrawerVisible(false)}
            size="xl"
            contentPadding={0}
          >
            <CippLicenseDetailsDrawer data={licenseDrawerData} />
          </CippOffCanvas>
          <CippOffCanvas
            title="BitLocker Key Details"
            visible={bitlockerDrawerVisible}
            onClose={() => setBitlockerDrawerVisible(false)}
            size="xl"
            contentPadding={0}
          >
            <CippBitlockerKeySearch
              initialSearchTerm={bitlockerDrawerData.searchTerm}
              initialSearchType={bitlockerDrawerData.searchType}
              autoSearch={true}
            />
          </CippOffCanvas>
          <NotificationsPopover />
          <AccountPopover
            onThemeSwitch={handleThemeSwitch}
            onOpenSearch={() => openUniversalSearch('Pages')}
            paletteMode={effectivePaletteMode === 'light' ? 'dark' : 'light'}
          />
        </Stack>
      </Stack>
    </Box>
  );
}

TopNav.propTypes = {
  onNavOpen: PropTypes.func,
  openNav: PropTypes.bool,
}
