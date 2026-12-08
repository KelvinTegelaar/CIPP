import { useMemo } from 'react'
import axios from 'axios'
import { ApiGetCall } from '../../api/ApiCall'
import { buildVersionedHeaders } from '../../utils/cippVersion'
import { impersonationCacheParams } from '../../utils/impersonation'
import { DEFAULT_COVER_STOCK } from './resolveCoverImage'

/**
 * Branding used before the fetch lands, or when it cannot be read at all. Reports render in
 * CIPP's own colours rather than waiting.
 */
export const DEFAULT_BRANDING = Object.freeze({
  colour: '#F77F00',
  secondaryColour: '',
  logoImageId: null,
  logoImageIds: [],
  coverImageId: null,
  coverImageIds: [],
  coverStock: DEFAULT_COVER_STOCK,
  logo: null,
  logoUploads: [],
  coverImage: null,
  coverUploads: [],
  // The gallery covers by id and name, for pickers that offer them (the report builder's Infographic).
  coverImages: [],
  footerText: '',
  coverFooterText: '',
  showFooter: true,
  showPageNumbers: true,
  watermarkText: '',
  watermarkEnabled: true,
  coverFade: true,
  // Which of the tenant's names a report prints: 'alias' (the name CIPP shows), 'name' or 'domain'.
  tenantLabel: 'alias',
  dateFormat: 'D MMMM YYYY',
  // Uploaded font families for headings and body text, by id; empty is the built-in Helvetica.
  headingFontId: '',
  bodyFontId: '',
  reportDefaults: {},
  roleColours: {},
})

/**
 * Cache keys for the two payloads: with and without the upload galleries. Invalidate both after a
 * branding write with `relatedQueryKeys: ['BrandingSettings*']`.
 */
export const BRANDING_QUERY_KEY = 'BrandingSettings'
export const BRANDING_GALLERY_QUERY_KEY = 'BrandingSettings-gallery'
// Just which preset each report type defaults to: all a report button reads, since the PDF is branded on the server.
export const BRANDING_DEFAULTS_QUERY_KEY = 'BrandingSettings-reportDefaults'

// Matches ApiGetCall's default, so the hook and the on-demand read agree on one cache entry.
const BRANDING_STALE_TIME = 300000

// The endpoint answers 200 with no body when branding cannot be read.
const normalizeBranding = (data) =>
  !data || typeof data !== 'object' || Array.isArray(data)
    ? DEFAULT_BRANDING
    : data

/**
 * Read the report branding, with `ready` once the read has settled, so a report can wait for its
 * preset instead of rendering with the defaults and again with the preset.
 */
export const useBrandingQuery = ({
  waiting = true,
  includeGallery = false,
  reportDefaultsOnly = false,
} = {}) => {
  const query = ApiGetCall({
    url: '/api/ListBrandingSettings',
    // Only the settings page needs the galleries; the selected logo and cover come back either way.
    data: includeGallery
      ? { includeGallery: true }
      : reportDefaultsOnly
        ? { reportDefaultsOnly: true }
        : undefined,
    queryKey: includeGallery
      ? BRANDING_GALLERY_QUERY_KEY
      : reportDefaultsOnly
        ? BRANDING_DEFAULTS_QUERY_KEY
        : BRANDING_QUERY_KEY,
    waiting,
  })
  const branding = useMemo(() => normalizeBranding(query.data), [query.data])
  // A failed read still settles: the report renders with the default branding rather than never.
  return { branding, ready: Boolean(query.isSuccess || query.isError) }
}

/**
 * Read the report branding. Replaces `useSettings().customBranding`, which carried inline images
 * on every page load and kept report and settings state in the same mutable blob.
 */
export const useBrandingSettings = (options) =>
  useBrandingQuery(options).branding

/**
 * Read the branding at the moment an export runs, for the table toolbar's PDF buttons: those sit on
 * every grid, so holding the hook there fetched branding - logo and cover images inline - on every
 * table mount. Shares the hook's cache entry, so a page that already read branding costs no request.
 */
export const fetchBrandingSettings = async (queryClient) => {
  try {
    const data = await queryClient.fetchQuery({
      queryKey: [BRANDING_QUERY_KEY],
      queryFn: async () => {
        const response = await axios.get('/api/ListBrandingSettings', {
          params: impersonationCacheParams(),
          headers: await buildVersionedHeaders(),
          cippQueryKey: BRANDING_QUERY_KEY,
        })
        return response.data
      },
      staleTime: BRANDING_STALE_TIME,
    })
    return normalizeBranding(data)
  } catch {
    // An export in CIPP's own colours beats no export at all.
    return DEFAULT_BRANDING
  }
}

export default useBrandingSettings
