import { useEffect, useState } from "react";
import { Box, Typography } from "@mui/material";
import { resolveCoverImage } from "../CippPdf/resolveCoverImage";
import { createReportStyles } from "../CippPdf/reportPdfStyles";
import { applyFooterText, createReportTheme } from "../CippPdf/reportTheme";
import {
  SAMPLE_BEC,
  SAMPLE_LICENSING,
  SAMPLE_MAIL_FLOW,
  SAMPLE_NHI,
  SAMPLE_PERMISSIONS,
  SAMPLE_SHARING,
  SAMPLE_STORAGE,
  SAMPLE_TENANT_NAME,
} from "../CippPdf/previewSampleData";

// The people and figures shown on the mock are the headline values of the sample data the live
// preview renders server-side, not a second set invented here. They used to disagree — the mock
// named "Jane Doe" while the real preview of the same report named "Sample User" — which makes the
// two previews look like different reports rather than two views of one.
// Mirrors Format-CippReportDate (Long and DateTime styles) so the mock dates match the PDF.
export const DEFAULT_DATE_FORMAT = "D MMMM YYYY";
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const isValidDateFormat = (pattern) =>
  typeof pattern === "string" &&
  pattern.length <= 30 &&
  /^(?:(?:[Yy]{4}|[Yy]{2})(?![Yy])|M{1,4}(?!M)|[Dd]{1,2}(?![Dd])|[ ,./-])+$/.test(pattern) &&
  /y/i.test(pattern) &&
  /M/.test(pattern) &&
  /d/i.test(pattern);
export const formatPreviewDate = (value, dateFormat, withTime = false) => {
  const date = new Date(value);
  const long = isValidDateFormat(dateFormat) ? dateFormat : DEFAULT_DATE_FORMAT;
  const pad = (number) => String(number).padStart(2, "0");
  const pattern = withTime ? long.replace("MMMM", "MMM") : long;
  const text = pattern.replace(/[Yy]+|M+|[Dd]+/g, (token) => {
    if (token[0] === "M") {
      const month = date.getMonth();
      if (token.length > 2) return token.length === 3 ? MONTH_NAMES[month].slice(0, 3) : MONTH_NAMES[month];
      return token.length === 2 ? pad(month + 1) : String(month + 1);
    }
    if (token[0].toUpperCase() === "Y") {
      return token.length === 2 ? pad(date.getFullYear() % 100) : String(date.getFullYear());
    }
    return token.length === 2 ? pad(date.getDate()) : String(date.getDate());
  });
  if (!withTime) return text;
  const lower = long.toLowerCase();
  const monthFirst =
    long.indexOf("M") < lower.indexOf("d") && lower.indexOf("d") < lower.indexOf("y");
  const hours = date.getHours();
  const time = monthFirst
    ? `${pad(hours % 12 || 12)}:${pad(date.getMinutes())} ${hours < 12 ? "AM" : "PM"}`
    : `${pad(hours)}:${pad(date.getMinutes())}`;
  return `${text}${long.includes("MMM") ? "," : ""} ${time}`;
};
const becAnalysisDate = (dateFormat) =>
  `Analysis Date: ${formatPreviewDate(SAMPLE_BEC.becData.ExtractedAt, dateFormat, true)}`;
const nhiAnalysisDate = (dateFormat) =>
  `Analysis Date: ${formatPreviewDate(SAMPLE_NHI.extractedAt, dateFormat, true)}`;

const SAMPLE_MAIL_FLOW_TOTAL = Object.values(SAMPLE_MAIL_FLOW.totals).reduce((a, b) => a + b, 0);

// Whole units, as the licensing report quotes its headline figures.
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
}).format;

/**
 * Every report CIPP can produce, in the order they are offered everywhere: the built-in reports
 * first, and the report builder — which renders whatever an operator assembles — last.
 *
 * This is the single list. The preview picker, the per-report default presets and the sample data
 * are all keyed off it, so a report added here appears in all three rather than in whichever one
 * someone remembered to update.
 *
 * There is no `uppercaseTitle` flag any more: every PDF cover uppercases its title, and the mock
 * reads that off the shared stylesheet. The flag was a second copy of that decision and had already
 * gone stale, showing three covers in sentence case that the PDF sets in caps.
 */
export const REPORT_COVER_PRESETS = [
  {
    id: "executive",
    label: "Executive Report",
    // Must match the name ExecPreviewBrandingReportPdf renders — cover-mock `%reportname%` uses this.
    reportName: "Executive Summary",
    coverLabel: "Security Assessment",
    title: "Executive",
    accent: "Summary",
    subtitle: `Security & Compliance Assessment for ${SAMPLE_TENANT_NAME}`,
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: null,
    footer: "Confidential & Proprietary",
  },
  {
    id: "shadowAI",
    label: "Shadow AI Report",
    reportName: "Shadow AI Report",
    coverLabel: "AI Risk Assessment",
    title: "Shadow AI",
    accent: "Report",
    subtitle:
      "Discovery and risk assessment of AI tools in use across managed devices and cloud applications",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: null,
    footer: "Confidential & Proprietary",
  },
  {
    // The full BEC report - every page. The C-suite summary of the same investigation is `becSummary`
    // below; both render from the same builder, so branding applied here should be checked on both.
    id: "bec",
    label: "BEC Full Report",
    reportName: "BEC Analysis Report",
    coverLabel: "Security Incident Report",
    title: "BEC Compromise",
    accent: "Analysis",
    subtitle: `Business Email Compromise Investigation Report for ${SAMPLE_TENANT_NAME}`,
    // This cover names the compromised user rather than the tenant, and carries a third line the
    // others do not.
    metaPrimary: SAMPLE_BEC.userData.displayName,
    metaSecondary: SAMPLE_BEC.userData.userPrincipalName,
    metaTertiary: becAnalysisDate,
    footer: "Confidential & Proprietary - For Internal Use Only",
  },
  {
    // The C-suite summary variant of the BEC report: the executive pages only (cover + Executive
    // Summary). It renders from the same builder as `bec` with -Variant summary, off the same sample
    // data, so its cover matches the full report but the body is the boardroom read.
    id: "becSummary",
    label: "BEC C-Suite Summary",
    reportName: "BEC Executive Summary",
    coverLabel: "Security Incident Summary",
    title: "BEC Compromise",
    accent: "Summary",
    subtitle: `Executive summary of the Business Email Compromise investigation for ${SAMPLE_TENANT_NAME}`,
    metaPrimary: SAMPLE_BEC.userData.displayName,
    metaSecondary: SAMPLE_BEC.userData.userPrincipalName,
    metaTertiary: becAnalysisDate,
    footer: "Confidential & Proprietary - For Internal Use Only",
  },
  {
    // The NHI compromise report: one app or managed identity, named on the cover in place of the tenant.
    id: "nhi",
    label: "NHI Compromise Report",
    reportName: "NHI Compromise Report",
    coverLabel: "Security Incident Report",
    title: "App Compromise",
    accent: "Analysis",
    subtitle: `Non-Human Identity Investigation Report for ${SAMPLE_TENANT_NAME}`,
    metaPrimary: SAMPLE_NHI.displayName,
    metaSecondary: `Application ID ${SAMPLE_NHI.appId}`,
    metaTertiary: nhiAnalysisDate,
    footer: "Confidential & Proprietary - For Internal Use Only",
  },
  {
    // The C-suite summary of the same NHI case: the cover and executive summary only.
    id: "nhiSummary",
    label: "NHI C-Suite Summary",
    reportName: "NHI Executive Summary",
    coverLabel: "Security Incident Report",
    title: "App Compromise",
    accent: "Summary",
    subtitle: `Executive summary of the non-human identity investigation for ${SAMPLE_TENANT_NAME}`,
    metaPrimary: SAMPLE_NHI.displayName,
    metaSecondary: `Application ID ${SAMPLE_NHI.appId}`,
    metaTertiary: nhiAnalysisDate,
    footer: "Confidential & Proprietary - For Internal Use Only",
  },
  {
    id: "sharing",
    label: "Sharing Report",
    reportName: "Sharing Report",
    coverLabel: "Data Sharing Review",
    title: "Sharing",
    accent: "Report",
    subtitle:
      "What has been shared out of SharePoint and OneDrive, who it reaches, and which shares are worth acting on.",
    metaPrimary: SAMPLE_TENANT_NAME,
    // Counted from the sample data rather than written out, so the mock cannot quote figures the
    // full preview of the same report contradicts.
    metaSecondary: `${SAMPLE_SHARING.summary.totalLinks} sharing links · ${SAMPLE_SHARING.summary.itemsShared} items · ${SAMPLE_SHARING.summary.externalRecipients} external recipients`,
    footer: "Confidential — For Internal Use Only",
  },
  {
    id: "permissions",
    label: "Permissions Report",
    reportName: "Permissions Report",
    coverLabel: "Access Review",
    title: "Permissions",
    accent: "Report",
    subtitle:
      "Who is structurally allowed into SharePoint sites and document libraries, and where that access reaches further than intended.",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: `${SAMPLE_PERMISSIONS.summary.sitesScanned} sites · ${SAMPLE_PERMISSIONS.summary.librariesScanned} libraries · ${SAMPLE_PERMISSIONS.summary.totalAssignments} permission assignments`,
    footer: "Confidential — For Internal Use Only",
  },
  {
    id: "mailFlow",
    label: "Mail Flow Report",
    reportName: "Mail Flow Report",
    coverLabel: "Email Traffic Review",
    title: "Mail Flow",
    accent: "Report",
    subtitle:
      "Where email came from, how much of it was delivered, and what was stopped before it reached a mailbox.",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: `${SAMPLE_MAIL_FLOW_TOTAL.toLocaleString()} messages · ${SAMPLE_MAIL_FLOW.days} days · ${(
      SAMPLE_MAIL_FLOW.totals.EmailPhish + SAMPLE_MAIL_FLOW.totals.EmailMalware
    ).toLocaleString()} threats caught`,
    footer: "Confidential — For Internal Use Only",
  },
  {
    id: "storage",
    label: "Storage Report",
    reportName: "Storage Report",
    coverLabel: "Storage Review",
    title: "Storage",
    accent: "Report",
    subtitle:
      "Where SharePoint and OneDrive storage is used, how much of it is old file versions, and what can be reclaimed.",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: `${SAMPLE_STORAGE.sharePointGb}.00 GB SharePoint · ${SAMPLE_STORAGE.teamsGb}.00 GB Teams · ${SAMPLE_STORAGE.oneDriveGb}.00 GB OneDrive`,
    footer: "Confidential — For Internal Use Only",
  },
  {
    id: "licensing",
    label: "Licensing Report",
    reportName: "Licensing Report",
    coverLabel: "Microsoft 365 Licensing Review",
    title: "Licensing",
    accent: "Report",
    subtitle: `What ${SAMPLE_TENANT_NAME} pays Microsoft for each month, which of it is used, and where the same work could be done for less.`,
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: `${SAMPLE_LICENSING.licensedUsers} people licensed · ${SAMPLE_LICENSING.plans} plans · ${usd(
      SAMPLE_LICENSING.monthlySpend
    )} per month`,
    metaTertiary: `Potential saving: ${usd(SAMPLE_LICENSING.potentialAnnual)} per year`,
    footer: "Confidential — Prepared for the leadership team",
  },
  {
    id: "baseline",
    label: "Security Baseline Report",
    reportName: "Security Baseline Report",
    coverLabel: "Security Baseline",
    title: "Baseline",
    accent: "Report",
    subtitle:
      "The security protections in place today, the improvements rolling out next, and the reasons behind each choice.",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: null,
    footer: "Confidential & Proprietary",
  },
  {
    id: "domain",
    label: "Domain Security Report",
    reportName: "Domain Security Assessment",
    coverLabel: "Domain Security Assessment",
    title: "Domain Security",
    accent: "Assessment",
    subtitle: "Email security and DNS health across every domain.",
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: null,
    footer: "Point-in-time assessment of public DNS records",
  },
  {
    // Last: this one has no fixed content of its own — it renders whatever an operator assembles in
    // the report builder, so it belongs after the reports that are the same every time.
    id: "reportBuilder",
    label: "Report Builder",
    // Matches the sample template name used by CippBrandingReportPreview for this report type.
    reportName: "Quarterly Security Review",
    coverLabel: "Assessment Report",
    title: "Custom",
    accent: "Report",
    subtitle: `Generated assessment report for ${SAMPLE_TENANT_NAME}`,
    metaPrimary: SAMPLE_TENANT_NAME,
    metaSecondary: null,
    footer: "Confidential & Proprietary",
  },
];

/**
 * Live DOM mock of a report cover page (not a PDF render).
 *
 * It is a mock for speed — it updates as you drag a colour picker, where a PDF relayout cannot — so
 * it will never be pixel-identical to the real thing. What it must not do is disagree about a
 * *branding decision*, because that is the one thing it exists to show. So every such decision is
 * read from the same theme and stylesheet the PDF uses rather than restated here: the colours, the
 * text colour placed on the brand colour, and how the cover image resolves.
 *
 * `CippBrandingCoverPreview.test.jsx` compares the two and fails if they drift.
 */
// Loads an uploaded font family ({ id, version, faces }) into the page and returns the CSS family
// to draw with, or undefined while it loads, when it cannot be loaded or when none is chosen: the
// text then stays in the font it already had.
const useReportFont = (font) => {
  const [family, setFamily] = useState();
  const id = font?.id;
  const version = font?.version;
  const hasBold = Boolean(font?.faces?.includes("bold"));
  useEffect(() => {
    setFamily(undefined);
    if (!id || typeof FontFace === "undefined") return undefined;
    let current = true;
    const name = `cipp-report-font-${id}-${version}`;
    const faces = [
      { face: "regular", weight: "normal" },
      ...(hasBold ? [{ face: "bold", weight: "bold" }] : []),
    ];
    Promise.all(
      faces.map(({ face, weight }) =>
        new FontFace(
          name,
          `url(/api/ListReportFonts?familyId=${encodeURIComponent(id)}&face=${face}&v=${encodeURIComponent(version)})`,
          { weight }
        ).load()
      )
    )
      .then((loaded) => {
        if (!current) return;
        loaded.forEach((face) => document.fonts.add(face));
        setFamily(`"${name}"`);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [id, version, hasBold]);
  return family;
};

const CippBrandingCoverPreview = ({
  colour,
  secondaryColour,
  coverFooterText,
  logo,
  coverImage,
  coverImageId,
  coverStock,
  coverFade = true,
  reportType = "executive",
  dateFormat = DEFAULT_DATE_FORMAT,
  headingFont = null,
  bodyFont = null,
}) => {
  const headingFamily = useReportFont(headingFont);
  const bodyFamily = useReportFont(bodyFont);
  const theme = createReportTheme({
    colour,
    secondaryColour,
    coverFooterText,
  });
  const styles = createReportStyles(theme);
  const preset =
    REPORT_COVER_PRESETS.find((item) => item.id === reportType) || REPORT_COVER_PRESETS[0];
  const coverSrc = resolveCoverImage({ coverImage, coverImageId, coverStock });
  const showCoverImage = Boolean(coverSrc);
  const currentDate = formatPreviewDate(new Date(), dateFormat);
  const metaTertiary =
    typeof preset.metaTertiary === "function" ? preset.metaTertiary(dateFormat) : preset.metaTertiary;
  // Same substitution + length ceiling the PDF applies — without it, typing %tenantname% in
  // branding shows the token literally in this mock while real reports resolve it.
  const previewVariables = {
    tenantname: SAMPLE_TENANT_NAME,
    reportname: preset.reportName,
    reportdate: currentDate,
  };
  const coverFooterLabel = applyFooterText(
    theme.coverFooterText || preset.footer,
    previewVariables
  );

  return (
    <Box
      sx={{
        width: "100%",
        // Cap width so height never exceeds maxHeight while keeping A4 (210×297).
        maxWidth: "min(100%, calc(min(70vh, 820px) * 210 / 297))",
        aspectRatio: "210 / 297",
        maxHeight: "min(70vh, 820px)",
        mx: "auto",
        border: "1px solid",
        borderColor: "divider",
        borderRadius: 1,
        boxShadow: 3,
        overflow: "hidden",
        position: "relative",
        bgcolor: "#FFFFFF",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        p: { xs: 3, md: 4 },
        // The title is drawn in the heading font; everything else on the cover in the body font.
        ...(bodyFamily && {
          "& .MuiTypography-root:not([data-testid='cover-title'])": { fontFamily: bodyFamily },
        }),
      }}
    >
      {showCoverImage && (
        <Box
          component="img"
          src={coverSrc}
          alt=""
          sx={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: coverFade ? 0.5 : 1,
            pointerEvents: "none",
          }}
        />
      )}

      <Box
        sx={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <Box sx={{ minHeight: 48, display: "flex", alignItems: "center" }}>
          {logo ? (
            <Box
              component="img"
              src={logo}
              alt="Logo"
              sx={{ maxHeight: 56, maxWidth: 140, objectFit: "contain" }}
            />
          ) : null}
        </Box>
        <Typography
          variant="caption"
          sx={{
            textTransform: "uppercase",
            letterSpacing: 0.5,
            color: styles.dateStamp.color,
            fontSize: 11,
          }}
        >
          {currentDate}
        </Typography>
      </Box>

      <Box sx={{ position: "relative", zIndex: 1, flex: 1, pt: 6 }}>
        <Box
          data-testid="cover-label"
          sx={{
            display: "inline-block",
            bgcolor: styles.coverLabel.backgroundColor,
            // Not hardcoded white: the PDF picks this by contrast, so a pale brand colour gets dark
            // text there. Hardcoding it here showed an unreadable cover the report never produces.
            color: styles.coverLabel.color,
            px: 2,
            py: 0.75,
            borderRadius: 5,
            mb: 3,
            fontSize: 11,
            fontWeight: "bold",
            textTransform: "uppercase",
            letterSpacing: 1,
            fontFamily: bodyFamily,
          }}
        >
          {preset.coverLabel}
        </Box>
        <Typography
          data-testid="cover-title"
          sx={{
            fontSize: { xs: 28, md: 36 },
            fontWeight: "bold",
            fontFamily: headingFamily,
            color: styles.mainTitle.color,
            lineHeight: 1.1,
            letterSpacing: -0.5,
            mb: 2,
            whiteSpace: "pre-line",
            // Read off the shared sheet rather than a per-report flag. Every PDF cover uppercases
            // its title now, and a flag repeating that decision is a copy that can go stale — it
            // already had, showing three covers in sentence case that the PDF sets in caps.
            textTransform: styles.mainTitle.textTransform,
          }}
        >
          {preset.title}
          {"\n"}
          <Box component="span" sx={{ color: styles.titleAccent.color }}>
            {preset.accent}
          </Box>
        </Typography>
        <Typography
          sx={{ fontSize: 13, color: styles.subtitle.color, mb: 4, maxWidth: 280, lineHeight: 1.5 }}
        >
          {preset.subtitle}
        </Typography>
        <Typography
          sx={{ fontSize: 16, fontWeight: "bold", color: styles.coverMetaLabel.color, mb: 0.5 }}
        >
          {preset.metaPrimary}
        </Typography>
        {preset.metaSecondary && (
          <Typography sx={{ fontSize: 12, color: styles.coverMetavalue.color }}>
          {preset.metaSecondary}
        </Typography>
        )}
        {metaTertiary && (
          <Typography
            sx={{
              fontSize: 11,
              color: styles.coverMetaNote.color,
              textTransform: "uppercase",
              letterSpacing: 0.5,
              mt: 1,
            }}
          >
            {metaTertiary}
          </Typography>
        )}
      </Box>

      <Box sx={{ position: "relative", zIndex: 1, textAlign: "center", mt: 2 }}>
        <Typography
          sx={{
            fontSize: 10,
            color: styles.confidential.color,
            textTransform: "uppercase",
            letterSpacing: 1,
          }}
        >
          {/* A configured cover note replaces the report's own wording, exactly as the PDF does. */}
          {coverFooterLabel}
        </Typography>
      </Box>
    </Box>
  );
};

export default CippBrandingCoverPreview;
