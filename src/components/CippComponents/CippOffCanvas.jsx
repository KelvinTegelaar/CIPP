import { Drawer, Box, Button, IconButton, Typography, Divider } from "@mui/material";
import { CippIcons } from "../../utils/icon-registry";
import { CippPropertyListCard } from "../CippCards/CippPropertyListCard";
import { getCippTranslation } from "../../utils/get-cipp-translation";
import { getCippFormatting } from "../../utils/get-cipp-formatting";
import { useMediaQuery, Grid } from "@mui/system";
import { renderUrlValue } from "../../utils/render-url-value";
import { useHistoryDismiss } from "../../hooks/use-history-dismiss";

export const CippOffCanvas = (props) => {
  const {
    title = "Extended Info",
    visible,
    extendedInfoFields = [],
    extendedData,
    actions,
    onClose,
    isFetching,
    children,
    size = "sm",
    footer,
    onNavigateUp,
    onNavigateDown,
    canNavigateUp = false,
    canNavigateDown = false,
    navigationPosition,
    contentPadding = 2,
    keepMounted = false,
    actionsPosition = "top",
    richFormatting = false,
    aboveModal = false,
  } = props;

  const mdDown = useMediaQuery((theme) => theme.breakpoints.down("md"));
  // Pages that hand-pick extendedInfoFields expect the flat text rendering. richFormatting
  // asks for the same nodes the table cells use — copy chips, links, status icons — which
  // is what the card view's generated fallback needs, since its fields ARE table columns.
  const formatField = (value, field, isArray) => {
    if (!richFormatting) {
      return getCippFormatting(value, field, isArray ? "array" : "text", "both");
    }
    return renderUrlValue(value, field) ?? getCippFormatting(value, field, undefined, "both");
  };

  const toInfoItem = (value, field, isArray) => {
    const display = formatField(value, field, isArray);
    return {
      label: getCippTranslation(field),
      value: display,
      // the display is often a rendered node; copy its link or the plain-text formatting
      copyValue: display?.props?.href ?? getCippFormatting(value, field, "text", false),
    };
  };

  const extendedInfo = extendedInfoFields.map((field) => {
    const value = field.split(".").reduce((acc, part) => acc && acc[part], extendedData);
    if (value !== undefined && value !== null) {
      return toInfoItem(value, field, Array.isArray(value));
    }
    if (extendedData?.[field] !== undefined && extendedData?.[field] !== null) {
      return toInfoItem(extendedData[field], field, false);
    }
    return { label: getCippTranslation(field), value: "N/A" };
  });

  const infoCard = (extendedInfo.length > 0 || actions?.length > 0) && (
    <Grid size={{ xs: 12 }}>
      <CippPropertyListCard
        isFetching={isFetching}
        align="vertical"
        propertyItems={extendedInfo}
        copyItems={true}
        actionItems={actions}
        data={extendedData}
      />
    </Grid>
  );

  const SIZE_WIDTHS = { sm: 400, md: 600, lg: 800, xl: 1000 };
  const drawerWidth = mdDown ? "100%" : (SIZE_WIDTHS[size] ?? 400);
  // Prev/next navigation exists on this drawer (row detail view); on phones the 24px
  // header arrows move to a 44px bottom bar in thumb reach.
  const hasRowNavigation = canNavigateUp || canNavigateDown;
  const showBottomNav = mdDown && hasRowNavigation;

  // Below md this drawer reads as a detail page, so the back gesture has to behave like the
  // header's back chevron. Without a history entry of its own, swiping back from a row's
  // details leaves the list page entirely — and takes the table's loaded state with it.
  useHistoryDismiss(visible, onClose, mdDown);

  return (
    <>
      <Drawer
        ModalProps={{
          keepMounted: keepMounted,
        }}
        // A stock Drawer sits at 1200 and a Dialog at 1300, so a drawer opened from inside a
        // dialog renders behind it. Same lift CippBottomSheet takes, for the same reason.
        sx={aboveModal ? { zIndex: (theme) => theme.zIndex.modal + 1 } : undefined}
        anchor={"right"}
        open={visible}
        onClose={onClose}
        slotProps={{
          paper: {
            sx: { width: drawerWidth },
          }
        }}
      >
        <Box
          sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", p: 1.5 }}
        >
          {/* Phone convention: back chevron on the left — the drawer reads as a detail page */}
          {mdDown ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, minWidth: 0 }}>
              <IconButton onClick={onClose} aria-label="Back" sx={{ ml: -0.5 }}>
                <CippIcons.ArrowBackIosNew fontSize="small" />
              </IconButton>
              <Typography variant="h6" noWrap>
                {title}
              </Typography>
            </Box>
          ) : (
            <Typography variant="h5">{title}</Typography>
          )}
          <Box sx={{ display: "flex", gap: 0.5 }}>
            {hasRowNavigation && !mdDown && (
              <>
                <IconButton
                  onClick={onNavigateUp}
                  disabled={!canNavigateUp}
                  size="small"
                  title="Previous row"
                >
                  <CippIcons.KeyboardArrowUp />
                </IconButton>
                <IconButton
                  onClick={onNavigateDown}
                  disabled={!canNavigateDown}
                  size="small"
                  title="Next row"
                >
                  <CippIcons.KeyboardArrowDown />
                </IconButton>
              </>
            )}
            {!mdDown && (
              <IconButton onClick={onClose} aria-label="Close" title="Close">
                <CippIcons.Close />
              </IconButton>
            )}
          </Box>
        </Box>
        <Divider />
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            flexGrow: 1, // The Drawer paper is a flex column; fill whatever the header leaves
            minHeight: 0,
          }}
        >
          <Box
            sx={{
              overflowY: "auto",
              flexGrow: 1,
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            <Grid
              container
              spacing={1}
              // stretched rows would split the spare height into a gap under the info card
              sx={{ flexGrow: 1, alignContent: infoCard && children ? "flex-start" : undefined }}
            >
              {actionsPosition !== "bottom" && infoCard}
              <Grid
                size={{ xs: 12 }}
                sx={{ flexGrow: 1, display: "flex", flexDirection: "column" }}
              >
                <Box
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    flexGrow: 1,
                    minHeight: 0,
                    p: contentPadding,
                  }}
                >
                  {/* Render children if provided, otherwise render default content */}
                  {typeof children === "function" ? children(extendedData) : children}
                </Box>
              </Grid>
              {actionsPosition === "bottom" && infoCard}
            </Grid>
          </Box>

          {/* Footer section */}
          {footer && (
            <Box
              sx={{
                borderTop: 1,
                borderColor: "divider",
                p: 2,
                flexShrink: 0,
                mt: "auto",
                maxHeight: "50vh",
                overflowY: "auto",
              }}
            >
              {footer}
            </Box>
          )}

          {/* Mobile prev/next bar — 44px targets in thumb reach */}
          {showBottomNav && (
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                borderTop: 1,
                borderColor: "divider",
                px: 1.5,
                pt: 1.25,
                pb: "calc(env(safe-area-inset-bottom) + 12px)",
                flexShrink: 0,
              }}
            >
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<CippIcons.KeyboardArrowUp />}
                onClick={onNavigateUp}
                disabled={!canNavigateUp}
                sx={{ flex: 1, minHeight: 44, borderColor: "divider" }}
              >
                Prev
              </Button>
              {navigationPosition?.total > 0 && (
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    whiteSpace: "nowrap"
                  }}>
                  {navigationPosition.index} of {navigationPosition.total}
                </Typography>
              )}
              <Button
                variant="outlined"
                color="inherit"
                endIcon={<CippIcons.KeyboardArrowDown />}
                onClick={onNavigateDown}
                disabled={!canNavigateDown}
                sx={{ flex: 1, minHeight: 44, borderColor: "divider" }}
              >
                Next
              </Button>
            </Box>
          )}
        </Box>
      </Drawer>
    </>
  );
};
