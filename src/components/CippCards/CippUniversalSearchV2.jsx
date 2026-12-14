import React, { useState, useRef, useEffect, useMemo } from "react";
import { CippIcons } from "../../utils/icon-registry";
import {
  TextField,
  Box,
  Typography,
  Skeleton,
  MenuItem,
  MenuList,
  ListItemText,
  Paper,
  CircularProgress,
  InputAdornment,
  Portal,
  Button,
  Chip,
  List,
  ListItemButton,
  ListItemIcon,
  ListSubheader,
  Stack,
} from "@mui/material";
import { ApiGetCall } from "../../api/ApiCall";
import { useRouter } from "next/router";
import { BulkActionsMenu } from "../bulk-actions-menu";
import { nativeMenuItems } from "../../layouts/config";
import { getHiddenPages } from "../../utils/filter-menu-items";
import { usePermissions } from "../../hooks/use-permissions";
import { useIsMobileLayout } from "../../hooks/use-breakpoint";
import { useUserBookmarks } from "../../hooks/use-user-bookmarks";
import { useSettings } from "../../hooks/use-settings";
import { useTenantPreferences } from "../../hooks/use-tenant-preferences";
import { searchLocalLicenseCatalog } from "../../utils/get-cipp-license-catalog";
import extensions from "../../data/Extensions.json";
import { isMultiTenant } from "../../utils/tenant-selection";

/**
 * The Actions scope's sources, found rather than listed: every components/**\/*Actions.jsx
 * that exports `actionSearch = { page, idParam, useActions, allTenants? }`, where `page` is the
 * detail page whose Actions menu shows those actions and whose title switcher sets `idParam`.
 * tests/lint/action-search-coverage.test.js fails when a detail page has no declaration.
 * Parent pages first, so an action shared with a tab (User and Mailbox) opens on the parent.
 */
const actionSearchContext = require.context("../../components", true, /Actions\.jsx$/);
const ACTION_SEARCH = [
  ...new Set(actionSearchContext.keys().map((key) => actionSearchContext(key).actionSearch)),
]
  .filter(Boolean)
  .sort((a, b) => a.page.length - b.page.length);

// Scopes that match in memory as the user types; the rest hit the API on Enter / Search.
const LOCAL_SCOPES = ["Pages", "Actions", "Licenses", "Tenants"];
// Group-driven tenant searches can match hundreds of tenants — cap what is rendered.
const MAX_TENANT_RESULTS = 50;

function getLeafItems(items = []) {
  let result = [];

  for (const item of items) {
    if (item.items && Array.isArray(item.items) && item.items.length > 0) {
      result = result.concat(getLeafItems(item.items));
    } else {
      result.push(item);
    }
  }

  return result;
}

/**
 * Load every tabOptions.json under pages/ at build time. Globbed rather than listed so a new
 * tabbed page is searchable without anyone remembering to register it here. The previous
 * hardcoded list had drifted to cover only half of the tabbed pages (issue #668).
 */
function loadTabOptions() {
  const context = require.context("../../pages", true, /tabOptions\.json$/);

  return context.keys().flatMap((key) => {
    const tabModule = context(key);
    const options = tabModule.default || tabModule;
    if (!Array.isArray(options)) return [];

    // './tenant/manage/tabOptions.json' -> '/tenant/manage'
    const basePath = key.replace(/^\./, "").replace(/\/tabOptions\.json$/, "");

    return options
      .filter((option) => option?.label && option?.path)
      .map((option) => ({
        title: option.label,
        path: option.path,
        type: "tab",
        basePath,
      }));
  });
}

function filterItemsByPermissionsAndRoles(items, userPermissions, userRoles) {
  return items.filter((item) => {
    if (item.permissions && item.permissions.length > 0) {
      const hasPermission = userPermissions?.some((userPerm) => {
        return item.permissions.some((requiredPerm) => {
          if (userPerm === requiredPerm) {
            return true;
          }

          if (requiredPerm.includes("*")) {
            const regexPattern = requiredPerm
              .replace(/\\/g, "\\\\")
              .replace(/\./g, "\\.")
              .replace(/\*/g, ".*");
            const regex = new RegExp(`^${regexPattern}$`);
            return regex.test(userPerm);
          }

          return false;
        });
      });
      if (!hasPermission) {
        return false;
      }
    }

    return true;
  });
}

export const CippUniversalSearchV2 = React.forwardRef(
  (
    {
      onConfirm = () => {},
      onChange = () => {},
      onLicenseSelect,
      onBitlockerSelect,
      maxResults = 10,
      value = "",
      autoFocus = false,
      defaultSearchType = "Users",
    },
    ref,
  ) => {
    const [searchValue, setSearchValue] = useState(value);
    const [searchType, setSearchType] = useState(defaultSearchType);
    const [bitlockerLookupType, setBitlockerLookupType] = useState("keyId");
    const [tabOptions] = useState(loadTabOptions);
    const [showDropdown, setShowDropdown] = useState(false);
    const [highlightedIndex, setHighlightedIndex] = useState(-1);
    const [dropdownPosition, setDropdownPosition] = useState({ top: 0, left: 0, width: 0 });
    const [dropdownMaxHeight, setDropdownMaxHeight] = useState(400);
    const containerRef = useRef(null);
    const textFieldRef = useRef(null);
    const dropdownRef = useRef(null);
    const router = useRouter();
    const { userPermissions, userRoles, checkPermissions } = usePermissions();
    const isMobile = useIsMobileLayout();
    const { bookmarks: ownBookmarks, orgBookmarkGroups } = useUserBookmarks();
    const bookmarks = [...(orgBookmarkGroups ?? []).flatMap((group) => group.bookmarks), ...ownBookmarks];
    const settings = useSettings();
    const { trackRecent } = useTenantPreferences();

    // Same url/data/queryKey as the top-nav tenant selector and the form group selector, so
    // both are served from the cache those already filled rather than fetched again.
    const tenantList = ApiGetCall({
      url: "/api/listTenants",
      data: { AllTenantSelector: true },
      queryKey: "TenantSelector",
      waiting: searchType === "Tenants",
      refetchOnMount: false,
      refetchOnReconnect: false,
    });
    const tenantGroupList = ApiGetCall({
      url: "/api/ListTenantGroups",
      data: { AllTenantSelector: true },
      queryKey: "TenantGroupSelector",
      waiting: searchType === "Tenants",
    });

    const universalSearch = ApiGetCall({
      url: `/api/ExecUniversalSearchV2`,
      data: {
        searchTerms: searchValue,
        limit: maxResults,
        type: searchType,
      },
      queryKey: `searchV2-${searchType}-${searchValue}`,
      waiting: false,
    });

    // Local-first license lookup. The frontend ships the full Microsoft SKU
    // catalog in M365Licenses.json, so for the Licenses type we match locally
    // and only fall back to the API when the catalog has no hit.
    const localLicenseResults = useMemo(() => {
      if (searchType !== "Licenses") return [];
      return searchLocalLicenseCatalog(searchValue, maxResults);
    }, [searchType, searchValue, maxResults]);

    const bitlockerSearch = ApiGetCall({
      url: "/api/ExecBitlockerSearch",
      data: {
        [bitlockerLookupType]: searchValue,
      },
      queryKey: `bitlocker-universal-${bitlockerLookupType}-${searchValue}`,
      waiting: false,
    });

    const activeSearch =
      searchType === "BitLocker"
        ? bitlockerSearch
        : searchType === "Pages" || searchType === "Actions"
          ? null
          : universalSearch;

    // Same flags the side nav and tab layouts filter by, so a page switched off by a feature
    // flag doesn't resurface as a search result (issue #760).
    const featureFlags = ApiGetCall({
      url: "/api/ListFeatureFlags",
      queryKey: "featureFlags",
      staleTime: 600000,
    });
    const hiddenPages = useMemo(
      () =>
        featureFlags.isSuccess
          ? getHiddenPages(featureFlags.data).map((page) => page.replace(/\/$/, ""))
          : [],
      [featureFlags.isSuccess, featureFlags.data],
    );

    const flattenedMenuItems = useMemo(() => {
      const isHidden = (path) => !!path && hiddenPages.includes(path.replace(/\/$/, ""));
      const allLeafItems = getLeafItems(nativeMenuItems).filter((item) => !isHidden(item.path));

      const buildBreadcrumbPath = (items, targetPath) => {
        const searchRecursive = (nestedItems, currentPath = []) => {
          for (const item of nestedItems) {
            const shouldAddToPath = item.title !== "Dashboard" || item.path !== "/";
            const newPath = shouldAddToPath ? [...currentPath, item.title] : currentPath;

            if (item.path) {
              const normalizedItemPath = item.path.replace(/\/$/, "");
              const normalizedTargetPath = targetPath.replace(/\/$/, "");

              if (normalizedItemPath !== "/" && normalizedItemPath.startsWith(normalizedTargetPath)) {
                return newPath;
              }
            }

            if (item.items && item.items.length > 0) {
              const childResult = searchRecursive(item.items, newPath);
              if (childResult.length > 0) {
                return childResult;
              }
            }
          }
          return [];
        };

        return searchRecursive(items);
      };

      const filteredMainMenu = filterItemsByPermissionsAndRoles(
        allLeafItems,
        userPermissions,
        userRoles,
      ).map((item) => {
        const rawBreadcrumbs = buildBreadcrumbPath(nativeMenuItems, item.path) || [];
        const trimmedBreadcrumbs =
          rawBreadcrumbs.length > 0 && rawBreadcrumbs[rawBreadcrumbs.length - 1] === item.title
            ? rawBreadcrumbs.slice(0, -1)
            : rawBreadcrumbs;
        return {
          ...item,
          breadcrumbs: trimmedBreadcrumbs,
        };
      });

      const leafItemIndex = allLeafItems.reduce((acc, item) => {
        if (item.path) {
          acc[item.path.replace(/\/$/, "")] = item;
        }
        return acc;
      }, {});

      const filteredTabOptions = tabOptions
        .map((tab) => {
          const normalizedTabPath = tab.path.replace(/\/$/, "");
          const normalizedBasePath = tab.basePath?.replace(/\/$/, "");

          let pageItem = leafItemIndex[normalizedTabPath];

          if (!pageItem && normalizedBasePath) {
            pageItem = allLeafItems.find((item) => {
              const normalizedItemPath = item.path?.replace(/\/$/, "");
              return normalizedItemPath && normalizedItemPath.startsWith(normalizedBasePath);
            });
          }

          // A tab of a flag-hidden page resolves to no pageItem above; the tab's own path can
          // also be listed on a flag directly.
          if (!pageItem || isHidden(tab.path)) return null;

          const hasAccessToPage =
            filterItemsByPermissionsAndRoles([pageItem], userPermissions, userRoles).length > 0;
          if (!hasAccessToPage) return null;

          const breadcrumbs = buildBreadcrumbPath(nativeMenuItems, pageItem.path) || [];
          const trimmedBreadcrumbs =
            breadcrumbs.length > 0 && breadcrumbs[breadcrumbs.length - 1] === tab.title
              ? breadcrumbs.slice(0, -1)
              : breadcrumbs;

          return {
            ...tab,
            breadcrumbs: trimmedBreadcrumbs,
          };
        })
        .filter(Boolean);

      // Each integration is a query-string page under /cipp/integrations, so it has no menu entry.
      const integrationsPage = filteredMainMenu.find((item) => item.path === "/cipp/integrations");
      const integrationItems = integrationsPage
        ? [
            { title: "Sync Jobs", path: "/cipp/integrations/sync" },
            ...extensions
              .filter((extension) => !extension.comingSoon && !extension.hidden)
              .map((extension) => ({
                title: extension.name,
                path: `/cipp/integrations/configure?id=${extension.id}`,
              })),
          ].map((item) => ({
            ...item,
            scope: "global",
            breadcrumbs: [...integrationsPage.breadcrumbs, integrationsPage.title],
          }))
        : [];

      return [...filteredMainMenu, ...integrationItems, ...filteredTabOptions];
    }, [userPermissions, userRoles, tabOptions, hiddenPages]);

    // Every *Actions.jsx module that exports `actionSearch` (see ACTION_SEARCH) — its actions,
    // as its detail page's Actions menu filters them. A page whose nearest menu entry this role
    // cannot see drops out, and so does an action gated only on a permission (a condition that
    // takes no row) this role lacks.
    const actionSets = [];
    for (const declaration of ACTION_SEARCH) {
      // ACTION_SEARCH is fixed at module load, so the hook order never changes.
      actionSets.push(declaration.useActions());
    }
    const normalizedSearch = searchValue.trim().toLowerCase();
    const multiTenant = isMultiTenant(settings?.currentTenant);
    const actionResults = useMemo(() => {
      if (searchType !== "Actions" || !normalizedSearch) return [];
      const leaves = getLeafItems(nativeMenuItems);
      const visible = new Set(flattenedMenuItems.map((item) => item.path));
      // User and Mailbox share some actions; the parent page (shorter path) copy wins.
      const seen = new Set();
      const results = [];
      ACTION_SEARCH.forEach((declaration, index) => {
        const { page, idParam } = declaration;
        // Nearest menu entry: the closest ancestor path that is, or prefixes, a menu leaf.
        let menuLeaf;
        for (let p = page; !menuLeaf && p.includes("/"); p = p.slice(0, p.lastIndexOf("/"))) {
          menuLeaf =
            leaves.find((leaf) => leaf.path === p) ??
            leaves.find((leaf) => leaf.path?.startsWith(`${p}/`));
        }
        if (!menuLeaf || !visible.has(menuLeaf.path)) return;
        const tab = tabOptions.find((option) => option.path === page);
        const siblings = tab ? tabOptions.filter((option) => option.basePath === tab.basePath) : [];
        const onRecord =
          !!router.query[idParam] && siblings.some((option) => option.path === router.pathname);
        // The record pickers list one tenant's records.
        if (multiTenant && !declaration.allTenants && !onRecord) return;
        const breadcrumbs = [menuLeaf.title, tab?.title].filter(Boolean);
        for (const action of actionSets[index]) {
          if (!action.label || (action.link && !action.showInActionsMenu)) continue;
          if (action.condition?.length === 0 && !action.condition()) continue;
          const key = `${idParam}:${action.label}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const haystack = [action.label, ...breadcrumbs].join(" ").toLowerCase();
          if (!haystack.includes(normalizedSearch)) continue;
          results.push({
            title: action.label,
            path: page,
            type: "action",
            breadcrumbs,
            idParam: onRecord ? idParam : null,
          });
        }
      });
      return results;
      // actionSets is rebuilt every render; what it contains only changes with these.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [searchType, normalizedSearch, flattenedMenuItems, tabOptions, multiTenant, router.pathname, router.query]);
    const actionsNeedTenant = searchType === "Actions" && multiTenant;

    const pageResults = flattenedMenuItems.filter((leaf) => {
      const inTitle = leaf.title?.toLowerCase().includes(normalizedSearch);
      const inPath = leaf.path?.toLowerCase().includes(normalizedSearch);
      const inBreadcrumbs = leaf.breadcrumbs?.some((crumb) =>
        crumb?.toLowerCase().includes(normalizedSearch),
      );
      const inScope = (leaf.scope === "global" ? "global" : "tenant").includes(normalizedSearch);

      return normalizedSearch ? inTitle || inPath || inBreadcrumbs || inScope : false;
    });

    // Tenants match on their own fields or on the name of any group they belong to, so
    // "All Tenants (Excluding Partner)" lists every member and "cyberdrain04" shows which
    // groups that one tenant is in. Direct hits sort ahead of group-only hits.
    const tenantResults = useMemo(() => {
      if (searchType !== "Tenants" || !normalizedSearch) return [];
      const tenants = Array.isArray(tenantList.data) ? tenantList.data : [];
      const groups = Array.isArray(tenantGroupList.data?.Results)
        ? tenantGroupList.data.Results
        : [];

      const groupsByCustomerId = new Map();
      for (const group of groups) {
        for (const member of group.Members ?? []) {
          if (!member?.customerId) continue;
          if (!groupsByCustomerId.has(member.customerId)) {
            groupsByCustomerId.set(member.customerId, []);
          }
          groupsByCustomerId.get(member.customerId).push({
            Id: group.Id,
            Name: group.Name,
            GroupType: group.GroupType,
          });
        }
      }

      const matches = [];
      for (const tenant of tenants) {
        const tenantGroups = groupsByCustomerId.get(tenant.customerId) ?? [];
        const ownFields = [
          tenant.displayName,
          tenant.defaultDomainName,
          tenant.initialDomainName,
          tenant.customerId,
        ];
        const directHit = ownFields.some((field) =>
          field?.toLowerCase().includes(normalizedSearch),
        );
        const matchedGroups = tenantGroups.filter((group) =>
          group.Name?.toLowerCase().includes(normalizedSearch),
        );
        if (!directHit && matchedGroups.length === 0) continue;
        matches.push({
          Type: "Tenant",
          displayName: tenant.displayName,
          defaultDomainName: tenant.defaultDomainName,
          initialDomainName: tenant.initialDomainName,
          customerId: tenant.customerId,
          groups: tenantGroups,
          matchedGroupIds: matchedGroups.map((group) => group.Id),
          directHit,
        });
      }

      matches.sort((a, b) => {
        if (a.directHit !== b.directHit) return a.directHit ? -1 : 1;
        return (a.displayName ?? "").localeCompare(b.displayName ?? "");
      });
      return matches;
    }, [searchType, normalizedSearch, tenantList.data, tenantGroupList.data]);
    const tenantResultsTruncated = tenantResults.length > MAX_TENANT_RESULTS;
    const visibleTenantResults = tenantResultsTruncated
      ? tenantResults.slice(0, MAX_TENANT_RESULTS)
      : tenantResults;
    const tenantsLoading =
      searchType === "Tenants" &&
      ((tenantList.isFetching && !tenantList.data) ||
        (tenantGroupList.isFetching && !tenantGroupList.data));

    const handleChange = (event) => {
      const newValue = event.target.value;
      setSearchValue(newValue);
      onChange(newValue);

      if (newValue.length === 0) {
        setShowDropdown(false);
      } else if (LOCAL_SCOPES.includes(searchType)) {
        // These scopes match in memory, so reveal results as the user types. The Licenses
        // API fallback still requires the Search button (handleSearch).
        updateDropdownPosition();
        setShowDropdown(true);
      }
    };

    const updateDropdownPosition = () => {
      // Anchored to the whole joined control, not the field inset within it: results then
      // span the full search width instead of starting past the scope button, which is
      // what was clipping every email, UPN and route path.
      const anchor = containerRef.current ?? textFieldRef.current;
      if (anchor) {
        const rect = anchor.getBoundingClientRect();
        const availableHeight = Math.max(220, window.innerHeight - rect.bottom - 16);
        setDropdownPosition({
          top: rect.bottom + window.scrollY + 4,
          left: rect.left + window.scrollX,
          width: rect.width,
        });
        setDropdownMaxHeight(availableHeight);
      }
    };

    // Tab cycles the scope (Users -> Groups -> ... -> Pages) while the field has focus, the
    // way the omnibox and command palettes do. The typed text is kept so "john" can be
    // re-scoped from Users to Groups without retyping; Escape still leaves the dialog.
    const cycleSearchType = (direction) => {
      const labels = typeMenuActions.map((action) => action.label);
      const currentIndex = Math.max(0, labels.indexOf(searchType));
      const nextType = labels[(currentIndex + direction + labels.length) % labels.length];
      handleTypeChange(nextType);
      const hasValue = searchValue.trim().length > 0;
      if (hasValue && LOCAL_SCOPES.includes(nextType)) {
        // These scopes match locally as you type, so the results can reappear straight away
        updateDropdownPosition();
        setShowDropdown(true);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Tab") {
        event.preventDefault();
        cycleSearchType(event.shiftKey ? -1 : 1);
        return;
      }

      if (event.key === "Escape" && showDropdown) {
        event.preventDefault();
        setShowDropdown(false);
        setHighlightedIndex(-1);
        return;
      }

      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && showDropdown && hasResults) {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        const total = activeResults.length;
        setHighlightedIndex((prev) => {
          if (prev < 0) {
            return direction === 1 ? 0 : total - 1;
          }
          return (prev + direction + total) % total;
        });
        return;
      }

      // Enter opens the highlighted row, or the only row when the search produced exactly one
      // hit, so a single result never needs an arrow-down before it can be selected.
      const enterTargetIndex =
        highlightedIndex >= 0 ? highlightedIndex : activeResults.length === 1 ? 0 : -1;
      if (event.key === "Enter" && showDropdown && hasResults && enterTargetIndex >= 0) {
        event.preventDefault();
        const selectedItem = activeResults[enterTargetIndex];
        if (!selectedItem) {
          return;
        }
        if (searchType === "BitLocker") {
          handleBitlockerResultClick(selectedItem);
        } else {
          handleResultClick(selectedItem);
        }
        return;
      }

      if (event.key === "Enter" && searchValue.length > 0) {
        handleSearch();
      }
    };

    const handleSearch = () => {
      if (searchValue.length > 0) {
        updateDropdownPosition();
        if (searchType === "Licenses") {
          // Only hit the API when the local catalog produced nothing.
          if (localLicenseResults.length === 0) {
            activeSearch?.refetch();
          }
        } else if (!LOCAL_SCOPES.includes(searchType)) {
          activeSearch?.refetch();
        }
        setShowDropdown(true);
      }
    };

    const handleResultClick = (match) => {
      const itemData = match.Data || {};
      const tenantDomain = match.Tenant || "";
      if (searchType === "Users") {
        router.push(
          `/identity/administration/users/user?tenantFilter=${tenantDomain}&userId=${itemData.id}`,
        );
      } else if (searchType === "Groups") {
        router.push(
          `/identity/administration/groups/group?groupId=${itemData.id}&tenantFilter=${tenantDomain}`,
        );
      } else if (searchType === "Applications") {
        if (match.Type === "Apps") {
          router.push(
            `/tenant/administration/applications/app-registration?appId=${itemData.appId || itemData.id}&tenantFilter=${tenantDomain}`,
          );
        } else {
          router.push(
            `/tenant/administration/applications/enterprise-app?spId=${itemData.id}&tenantFilter=${tenantDomain}`,
          );
        }
      } else if (searchType === "Pages") {
        router.push(match.path, undefined, { shallow: true });
      } else if (searchType === "Actions") {
        // Already on that record: run it against the record. Otherwise the page's picker asks.
        const { tenantFilter } = router.query;
        router.push({
          pathname: match.path,
          query: {
            action: match.title,
            ...(match.idParam && { [match.idParam]: router.query[match.idParam] }),
            ...(match.idParam && tenantFilter && { tenantFilter }),
          },
        });
      } else if (searchType === "Tenants") {
        // The URL is the tenant selector's source of truth: its watcher picks the new
        // tenantFilter up and syncs its own state. Settings are updated here too so the
        // switch sticks when the selector is not mounted (mobile drawer closed).
        const domain = match.defaultDomainName;
        router.replace(
          { pathname: router.pathname, query: { ...router.query, tenantFilter: domain } },
          undefined,
          { shallow: true },
        );
        settings?.handleUpdate?.({ currentTenant: domain });
        if (domain !== "AllTenants") {
          trackRecent({
            value: domain,
            label: `${match.displayName} (${domain})`,
            addedFields: {
              defaultDomainName: domain,
              displayName: match.displayName,
              customerId: match.customerId,
              initialDomainName: match.initialDomainName,
            },
          });
        }
      } else if (searchType === "Licenses") {
        if (typeof onLicenseSelect === "function") {
          onLicenseSelect(itemData);
        }
      }
      setSearchValue("");
      setShowDropdown(false);
      onConfirm(match);
    };

    const handleTypeChange = (type) => {
      setSearchType(type);
      if (type === "BitLocker") {
        setBitlockerLookupType("keyId");
      }
      setShowDropdown(false);
    };

    const handleBitlockerResultClick = (match) => {
      // The drawer lives in the parent: onConfirm closes the search dialog and would unmount it here.
      onBitlockerSelect?.({
        searchTerm:
          bitlockerLookupType === "deviceId"
            ? match?.deviceId || searchValue
            : match?.keyId || searchValue,
        searchType: bitlockerLookupType,
      });
      setSearchValue("");
      setShowDropdown(false);
      onConfirm(match);
    };

    const typeMenuActions = [
      {
        label: "Tenants",
        icon: "Business",
        onClick: () => handleTypeChange("Tenants"),
      },
      {
        label: "Users",
        icon: "Groups",
        onClick: () => handleTypeChange("Users"),
      },
      {
        label: "Groups",
        icon: "Group",
        onClick: () => handleTypeChange("Groups"),
      },
      {
        label: "Applications",
        icon: "Apps",
        onClick: () => handleTypeChange("Applications"),
      },
      {
        label: "Licenses",
        icon: "VpnKey",
        onClick: () => handleTypeChange("Licenses"),
      },
      {
        label: "BitLocker",
        icon: "FilePresent",
        onClick: () => handleTypeChange("BitLocker"),
      },
      {
        label: "Pages",
        icon: "Public",
        onClick: () => handleTypeChange("Pages"),
      },
      {
        label: "Actions",
        icon: "Bolt",
        onClick: () => handleTypeChange("Actions"),
      },
    ];

    const bitlockerLookupActions = [
      {
        label: "Key ID",
        icon: "FilePresent",
        onClick: () => setBitlockerLookupType("keyId"),
      },
      {
        label: "Device ID",
        icon: "Laptop",
        onClick: () => setBitlockerLookupType("deviceId"),
      },
    ];

    // Close dropdown when clicking outside
    useEffect(() => {
      const handleClickOutside = (event) => {
        if (
          containerRef.current &&
          !containerRef.current.contains(event.target) &&
          !event.target.closest("[data-dropdown-portal]") &&
          // the in-flow mobile results are outside the joined control — this ran on
          // mousedown and unmounted a row before its click could navigate
          !event.target.closest("[data-search-results]")
        ) {
          setShowDropdown(false);
        }
      };

      if (showDropdown) {
        document.addEventListener("mousedown", handleClickOutside);
        return () => {
          document.removeEventListener("mousedown", handleClickOutside);
        };
      }
    }, [showDropdown]);

    // Update position on scroll/resize
    useEffect(() => {
      if (showDropdown) {
        updateDropdownPosition();
        const handleScroll = () => updateDropdownPosition();
        const handleResize = () => updateDropdownPosition();
        window.addEventListener("scroll", handleScroll, true);
        window.addEventListener("resize", handleResize);
        return () => {
          window.removeEventListener("scroll", handleScroll, true);
          window.removeEventListener("resize", handleResize);
        };
      }
      // isMobile changes the search button's width, so the anchor's box changes with it
    }, [showDropdown, isMobile]);

    useEffect(() => {
      setHighlightedIndex(-1);
    }, [searchType, searchValue, showDropdown]);

    useEffect(() => {
      if (!showDropdown || highlightedIndex < 0 || !dropdownRef.current) {
        return;
      }

      const activeRow = dropdownRef.current.querySelector(
        `[data-result-index="${highlightedIndex}"]`,
      );

      if (activeRow && typeof activeRow.scrollIntoView === "function") {
        activeRow.scrollIntoView({ block: "nearest" });
      }
    }, [highlightedIndex, showDropdown]);

    useEffect(() => {
      setSearchType(defaultSearchType);
      if (defaultSearchType === "BitLocker") {
        setBitlockerLookupType("keyId");
      }
    }, [defaultSearchType]);

    const bitlockerResults = Array.isArray(bitlockerSearch?.data?.Results)
      ? bitlockerSearch.data.Results
      : [];
    const universalResults = Array.isArray(universalSearch?.data) ? universalSearch.data : [];
    const licenseResults =
      searchType === "Licenses"
        ? localLicenseResults.length > 0
          ? localLicenseResults
          : universalResults
        : universalResults;
    const activeResults =
      searchType === "BitLocker"
        ? bitlockerResults
        : searchType === "Pages"
          ? pageResults
          : searchType === "Actions"
            ? actionResults
          : searchType === "Tenants"
            ? visibleTenantResults
            : searchType === "Licenses"
              ? licenseResults
              : universalResults;
    const hasResults = activeResults.length > 0;
    const shouldShowDropdown = showDropdown && searchValue.length > 0;

    const getLabel = () => {
      if (searchType === "Users") {
        return "Search users by UPN or Display Name";
      } else if (searchType === "Groups") {
        return "Search groups by Display Name";
      } else if (searchType === "BitLocker") {
        return bitlockerLookupType === "deviceId"
          ? "Search BitLocker by Device ID"
          : "Search BitLocker by Recovery Key ID";
      } else if (searchType === "Pages") {
        return "Search pages, tabs, paths, or scope";
      } else if (searchType === "Actions") {
        return "Search actions, e.g. reset password or sync device";
      } else if (searchType === "Tenants") {
        return "Search tenants by name, domain, ID, or tenant group";
      } else if (searchType === "Licenses") {
        return "Search licenses by SKU ID, part number, name, or service plan";
      }
      return "Search";
    };

    // One results body, two surfaces: desktop anchors it under the joined control as a
    // floating panel; the phone dialog IS the surface, so it renders in flow.
    const resultsBody = (
      <>
              {activeSearch?.isFetching || tenantsLoading ? (
                <Box sx={{ p: 2 }}>
                  <Skeleton height={60} sx={{ mb: 1 }} />
                  <Skeleton height={60} />
                </Box>
              ) : hasResults ? (
                // MenuItem requires a MenuList ancestor in MUI v9 — this list provides the
                // context on both surfaces (desktop floating panel and phone in-flow dialog).
                <MenuList disablePadding sx={{ py: 0 }}>
                  {searchType === "BitLocker" ? (
                    <BitlockerResults
                      items={bitlockerResults}
                      onResultClick={handleBitlockerResultClick}
                      highlightedIndex={highlightedIndex}
                      setHighlightedIndex={setHighlightedIndex}
                    />
                  ) : searchType === "Tenants" ? (
                    <TenantResults
                      items={visibleTenantResults}
                      totalCount={tenantResults.length}
                      searchValue={searchValue}
                      currentTenant={settings?.currentTenant}
                      onResultClick={handleResultClick}
                      highlightedIndex={highlightedIndex}
                      setHighlightedIndex={setHighlightedIndex}
                    />
                  ) : searchType === "Pages" || searchType === "Actions" ? (
                    <PageResults
                      items={activeResults}
                      searchValue={searchValue}
                      onResultClick={handleResultClick}
                      highlightedIndex={highlightedIndex}
                      setHighlightedIndex={setHighlightedIndex}
                    />
                  ) : (
                    <Results
                      items={searchType === "Licenses" ? licenseResults : universalResults}
                      searchValue={searchValue}
                      onResultClick={handleResultClick}
                      searchType={searchType}
                      highlightedIndex={highlightedIndex}
                      setHighlightedIndex={setHighlightedIndex}
                    />
                  )}
                </MenuList>
              ) : (
                <Box sx={{ p: 3, textAlign: "center" }}>
                  <Typography variant="body2" sx={{
                    color: "text.secondary"
                  }}>
                    {actionsNeedTenant
                      ? "No matching actions for all tenants. Select a single tenant to find user, mailbox, device and app actions."
                      : "No results found."}
                  </Typography>
                </Box>
              )}
      </>
    );

    return (
      <>
        {/* One joined control: the scope button, the field and the search button share a
            single bordered row, so they line up by construction and the results panel can
            anchor to the whole row rather than to the field inset within it. */}
        <Box
          ref={containerRef}
          sx={{
            width: "100%",
            display: "flex",
            alignItems: "stretch",
            "& > *": { flexShrink: 0 },
            // Collapse the doubled borders where the controls meet
            "& > * + *": { ml: "-1px" },
            "& .MuiButton-root": { borderRadius: 0, whiteSpace: "nowrap" },
            "& > :first-of-type .MuiButton-root, & > :first-of-type": {
              borderTopLeftRadius: (theme) => theme.shape.borderRadius,
              borderBottomLeftRadius: (theme) => theme.shape.borderRadius,
            },
            "& > :last-child .MuiButton-root, & > :last-child": {
              borderTopRightRadius: (theme) => theme.shape.borderRadius,
              borderBottomRightRadius: (theme) => theme.shape.borderRadius,
            },
            "& .MuiOutlinedInput-root": { borderRadius: 0, height: "100%" },
            // The field is the only part that should absorb the leftover width
            "& > .MuiFormControl-root": { flex: "1 1 auto", minWidth: 0 },
            // Keep the focused field's outline on top of the adjacent borders
            "& .MuiOutlinedInput-root.Mui-focused": { zIndex: 1 },
          }}
        >
          {!isMobile && (
            <BulkActionsMenu buttonName={searchType} actions={typeMenuActions} />
          )}
          {!isMobile && searchType === "BitLocker" && (
            <BulkActionsMenu
              buttonName={bitlockerLookupType === "deviceId" ? "Device ID" : "Key ID"}
              actions={bitlockerLookupActions}
            />
          )}
          <TextField
            // The theme defaults TextField to the filled variant, whose own rounded border
            // ignores every join rule above (they target .MuiOutlinedInput-root) — which is
            // why the scope button and the field rendered as two separate boxes.
            variant="outlined"
            ref={(node) => {
              textFieldRef.current = node;
              if (typeof ref === "function") {
                ref(node);
              } else if (ref) {
                ref.current = node;
              }
            }}
            fullWidth
            type="text"
            placeholder={getLabel()}
            autoFocus={autoFocus}
            onKeyDown={handleKeyDown}
            onChange={handleChange}
            value={searchValue}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment
                    position="start"
                    sx={{ display: "flex", alignItems: "center", mb: 0, mt: "12px" }}
                  >
                    <CippIcons.Search color="action" sx={{ fontSize: 20 }} />
                  </InputAdornment>
                ),
                endAdornment: activeSearch?.isFetching ? (
                  <InputAdornment position="end">
                    <CircularProgress size={20} />
                  </InputAdornment>
                ) : null,
                sx: {
                  "& .MuiInputAdornment-root": {
                    marginTop: "0 !important",
                    alignSelf: "center",
                  },
                },
              }
            }}
          />
          {searchType !== "Pages" && searchType !== "Tenants" && searchType !== "Actions" && (
            <Button
              variant="contained"
              onClick={handleSearch}
              disabled={searchValue.length === 0 || activeSearch?.isFetching}
              startIcon={isMobile ? undefined : <CippIcons.Search />}
              aria-label="Search"
              // Icon-only on phones: the label costs the field width it needs more
              sx={{ flexShrink: 0, minWidth: isMobile ? 48 : undefined, px: isMobile ? 0 : undefined }}
            >
              {isMobile ? <CippIcons.Search /> : "Search"}
            </Button>
          )}
        </Box>

        {/* One tap to any scope — the desktop dropdown cost two, and the recorded mobile
            gap was that entity search had no direct entry point at all. */}
        {isMobile && (
          <Stack
            direction="row"
            useFlexGap
            spacing={1}
            sx={{
              flexWrap: "wrap",
              mt: 1.5
            }}>
            {typeMenuActions.map((action) => {
              const active = action.label === searchType;
              return (
                <Chip
                  key={action.label}
                  label={action.label}
                  color={active ? "primary" : "default"}
                  variant={active ? "filled" : "outlined"}
                  onClick={action.onClick}
                  sx={{ height: 36, borderRadius: 999 }}
                />
              );
            })}
          </Stack>
        )}
        {isMobile && searchType === "BitLocker" && (
          <Stack
            direction="row"
            useFlexGap
            spacing={1}
            sx={{
              flexWrap: "wrap",
              mt: 1
            }}>
            {bitlockerLookupActions.map((action) => {
              const active =
                (action.label === "Device ID") === (bitlockerLookupType === "deviceId");
              return (
                <Chip
                  key={action.label}
                  label={action.label}
                  color={active ? "primary" : "default"}
                  variant={active ? "filled" : "outlined"}
                  onClick={action.onClick}
                  sx={{ height: 36, borderRadius: 999 }}
                />
              );
            })}
          </Stack>
        )}
        {/* The phone dialog is the surface: results render in flow, and the dead space
            before a query becomes the user's bookmarks. */}
        {isMobile && shouldShowDropdown && (
          <Box
            data-search-results
            sx={{
              mt: 1.5,
              overflowX: "hidden",
              overflowWrap: "anywhere",
              borderTop: 1,
              borderColor: "divider",
            }}
          >
            {resultsBody}
          </Box>
        )}
        {isMobile && !shouldShowDropdown && (bookmarks?.length ?? 0) > 0 && (
          <List
            sx={{ mt: 1.5, py: 0, borderTop: 1, borderColor: "divider" }}
            subheader={
              <ListSubheader disableSticky sx={{ bgcolor: "transparent", px: 0 }}>
                Bookmarks
              </ListSubheader>
            }
          >
            {bookmarks.map((bookmark) => (
              <ListItemButton
                key={bookmark.path}
                sx={{ minHeight: 48, px: 0.5 }}
                onClick={() => {
                  router.push(bookmark.path);
                  onConfirm(bookmark);
                }}
              >
                <ListItemIcon sx={{ minWidth: 40 }}>
                  <CippIcons.Star fontSize="small" color="primary" />
                </ListItemIcon>
                <ListItemText
                  primary={bookmark.label}
                  secondary={bookmark.category || undefined}
                  slotProps={{
                    primary: { noWrap: true }
                  }}
                />
              </ListItemButton>
            ))}
          </List>
        )}
        {!isMobile && shouldShowDropdown && (
          <Portal>
            <Paper
              data-dropdown-portal
              ref={dropdownRef}
              elevation={8}
              sx={{
                position: "absolute",
                top: `${dropdownPosition.top}px`,
                left: `${dropdownPosition.left}px`,
                width: `${dropdownPosition.width}px`,
                maxHeight: `${dropdownMaxHeight}px`,
                overflowY: "auto",
                // Emails, UPNs and route paths are single unbreakable tokens: whiteSpace
                // normal can't wrap them, so without this they widen the panel and the
                // result text runs off the right edge.
                overflowX: "hidden",
                overflowWrap: "anywhere",
                zIndex: 9999,
                boxShadow: 3,
                border: "1px solid",
                borderColor: "divider",
              }}
            >
              {resultsBody}
            </Paper>
          </Portal>
        )}
      </>
    );
  },
);

CippUniversalSearchV2.displayName = "CippUniversalSearchV2";

const Results = ({
  items = [],
  searchValue,
  onResultClick,
  searchType = "Users",
  highlightedIndex = -1,
  setHighlightedIndex = () => {},
}) => {
  const highlightMatch = (text) => {
    if (!text || !searchValue) return text;
    const escapedSearch = searchValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text?.split(new RegExp(`(${escapedSearch})`, "gi"));
    return parts?.map((part, index) =>
      part.toLowerCase() === searchValue.toLowerCase() ? (
        <Box component="span" key={index} sx={{
          fontWeight: "bold"
        }}>
          {part}
        </Box>
      ) : (
        part
      ),
    );
  };

  return (
    <>
      {items.map((match, index) => {
        const itemData = match.Data || {};
        const tenantDomain = match.Tenant || "";

        if (searchType === "Licenses") {
          const servicePlans = Array.isArray(itemData.servicePlans) ? itemData.servicePlans : [];
          const planNames = servicePlans
            .map((p) => p?.servicePlanName)
            .filter(Boolean)
            .join(", ");
          return (
            <MenuItem
              key={match.RowKey || index}
              data-result-index={index}
              onClick={() => onResultClick(match)}
              onMouseEnter={() => setHighlightedIndex(index)}
              selected={highlightedIndex === index}
              sx={{
                py: 1.5,
                px: 2,
                borderBottom: index < items.length - 1 ? "1px solid" : "none",
                borderColor: "divider",
                alignItems: "flex-start",
                whiteSpace: "normal",
                backgroundColor: highlightedIndex === index ? "action.selected" : "transparent",
                "&:hover": { backgroundColor: "action.hover" },
              }}
            >
              <ListItemText
                primary={
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                    <Typography variant="body1" sx={{
                      fontWeight: "medium"
                    }}>
                      {highlightMatch(itemData.displayName || itemData.skuPartNumber || "Unknown SKU")}
                    </Typography>
                    {itemData.skuPartNumber && (
                      <Typography
                        variant="caption"
                        sx={{ fontFamily: "monospace", color: "text.secondary" }}
                      >
                        {highlightMatch(itemData.skuPartNumber)}
                      </Typography>
                    )}
                  </Box>
                }
                secondary={
                  <Box>
                    {itemData.skuId && (
                      <Typography
                        variant="body2"
                        sx={{ fontFamily: "monospace", color: "text.secondary" }}
                      >
                        {highlightMatch(itemData.skuId)}
                      </Typography>
                    )}
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        display: "block",
                        mt: 0.5
                      }}>
                      {itemData.tenantCount || 0} tenant{itemData.tenantCount === 1 ? "" : "s"}
                      {" · "}
                      {itemData.totalAssigned || 0}/{itemData.totalAvailable || 0} assigned
                      {servicePlans.length > 0 && ` · ${servicePlans.length} service plan${servicePlans.length === 1 ? "" : "s"}`}
                    </Typography>
                    {planNames && (
                      <Typography
                        variant="caption"
                        sx={{
                          color: "text.secondary",
                          display: "-webkit-box",
                          mt: 0.5,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical"
                        }}>
                        {highlightMatch(planNames)}
                      </Typography>
                    )}
                  </Box>
                }
              />
            </MenuItem>
          );
        }

        return (
          <MenuItem
            key={match.RowKey || index}
            data-result-index={index}
            onClick={() => onResultClick(match)}
            onMouseEnter={() => setHighlightedIndex(index)}
            selected={highlightedIndex === index}
            sx={{
              py: 1.5,
              px: 2,
              borderBottom: index < items.length - 1 ? "1px solid" : "none",
              borderColor: "divider",
              backgroundColor: highlightedIndex === index ? "action.selected" : "transparent",
              "&:hover": {
                backgroundColor: "action.hover",
              },
            }}
          >
            <ListItemText
              primary={
                <Typography variant="body1" sx={{
                  fontWeight: "medium"
                }}>
                  {highlightMatch(itemData.displayName || "")}
                </Typography>
              }
              secondary={
                <Box>
                  {searchType === "Users" && (
                    <Typography variant="body2" sx={{
                      color: "text.secondary"
                    }}>
                      {highlightMatch(itemData.userPrincipalName || "")}
                    </Typography>
                  )}
                  {searchType === "Groups" && (
                    <>
                      {itemData.mail && (
                        <Typography variant="body2" sx={{
                          color: "text.secondary"
                        }}>
                          {highlightMatch(itemData.mail || "")}
                        </Typography>
                      )}
                      {itemData.description && (
                        <Typography
                          variant="body2"
                          sx={{
                            color: "text.secondary",
                            mt: 0.5
                          }}>
                          {highlightMatch(itemData.description || "")}
                        </Typography>
                      )}
                    </>
                  )}
                  {searchType === "Applications" && (
                    <>
                      {itemData.appId && (
                        <Typography variant="body2" sx={{
                          color: "text.secondary"
                        }}>
                          {highlightMatch(itemData.appId || "")}
                        </Typography>
                      )}
                      {itemData.publisherName && (
                        <Typography
                          variant="body2"
                          sx={{
                            color: "text.secondary",
                            mt: 0.5
                          }}>
                          {highlightMatch(itemData.publisherName || "")}
                        </Typography>
                      )}
                    </>
                  )}
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: "block",
                      mt: 0.5
                    }}>
                    Tenant: {tenantDomain}
                  </Typography>
                </Box>
              }
            />
          </MenuItem>
        );
      })}
    </>
  );
};

const PageResults = ({
  items = [],
  searchValue,
  onResultClick,
  highlightedIndex = -1,
  setHighlightedIndex = () => {},
}) => {
  const highlightMatch = (text = "") => {
    if (!text || !searchValue) return text;
    const escapedSearch = searchValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp(`(${escapedSearch})`, "gi"));
    return parts.map((part, index) =>
      part.toLowerCase() === searchValue.toLowerCase() ? (
        <Box component="span" key={index} sx={{
          fontWeight: "bold"
        }}>
          {part}
        </Box>
      ) : (
        part
      ),
    );
  };

  return (
    <>
      {items.map((item, index) => {
        const isGlobal = item.scope === "global";
        const itemType = item.type === "tab" ? "Tab" : item.type === "action" ? "Action" : "Page";

        return (
          <MenuItem
            key={`${item.path}-${index}`}
            data-result-index={index}
            onClick={() => onResultClick(item)}
            onMouseEnter={() => setHighlightedIndex(index)}
            selected={highlightedIndex === index}
            sx={{
              py: 1.5,
              px: 2,
              borderBottom: index < items.length - 1 ? "1px solid" : "none",
              borderColor: "divider",
              alignItems: "flex-start",
              backgroundColor: highlightedIndex === index ? "action.selected" : "transparent",
              "&:hover": {
                backgroundColor: "action.hover",
              },
            }}
          >
            <ListItemText
              primary={
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                  <Typography variant="body1" sx={{
                    fontWeight: "medium"
                  }}>
                    {highlightMatch(item.title || "")}
                  </Typography>
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    {itemType}
                  </Typography>
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    {isGlobal ? "Global" : "Tenant"}
                  </Typography>
                </Box>
              }
              secondary={
                <Box>
                  {item.breadcrumbs && item.breadcrumbs.length > 0 && (
                    <Typography variant="body2" sx={{
                      color: "text.secondary"
                    }}>
                      {item.breadcrumbs.map((crumb, idx) => (
                        <React.Fragment key={idx}>
                          {highlightMatch(crumb)}
                          {idx < item.breadcrumbs.length - 1 && " > "}
                        </React.Fragment>
                      ))}
                      {" > "}
                      {highlightMatch(item.title || "")}
                    </Typography>
                  )}
                  <Typography
                    variant="caption"
                    sx={{
                      color: "text.secondary",
                      display: "block",
                      mt: 0.5
                    }}>
                    Path: {highlightMatch(item.path || "")}
                  </Typography>
                </Box>
              }
            />
          </MenuItem>
        );
      })}
    </>
  );
};

const TenantResults = ({
  items = [],
  totalCount = 0,
  searchValue = "",
  currentTenant,
  onResultClick,
  highlightedIndex = -1,
  setHighlightedIndex = () => {},
}) => {
  const highlightMatch = (text) => {
    if (!searchValue || !text) return text;
    const escapedSearch = searchValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const parts = text.split(new RegExp(`(${escapedSearch})`, "gi"));
    return parts.map((part, index) =>
      part.toLowerCase() === searchValue.toLowerCase() ? (
        <Box component="span" key={index} sx={{ fontWeight: "bold" }}>
          {part}
        </Box>
      ) : (
        part
      ),
    );
  };

  return (
    <>
      {items.map((tenant, index) => {
        const isAllTenants = tenant.defaultDomainName === "AllTenants";
        const isCurrent = tenant.defaultDomainName === currentTenant;
        return (
          <MenuItem
            key={tenant.customerId || tenant.defaultDomainName || index}
            data-result-index={index}
            onClick={() => onResultClick(tenant)}
            onMouseEnter={() => setHighlightedIndex(index)}
            selected={highlightedIndex === index}
            sx={{
              py: 1.5,
              px: 2,
              borderBottom: index < items.length - 1 ? "1px solid" : "none",
              borderColor: "divider",
              alignItems: "flex-start",
              whiteSpace: "normal",
              backgroundColor: highlightedIndex === index ? "action.selected" : "transparent",
              "&:hover": { backgroundColor: "action.hover" },
            }}
          >
            <ListItemText
              primary={
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                  <Typography variant="body1" sx={{ fontWeight: "medium" }}>
                    {highlightMatch(tenant.displayName || tenant.defaultDomainName || "")}
                  </Typography>
                  {!isAllTenants && (
                    <Typography variant="caption" sx={{ color: "text.secondary" }}>
                      {highlightMatch(tenant.defaultDomainName || "")}
                    </Typography>
                  )}
                  {isCurrent && (
                    <Chip
                      label="Current"
                      size="small"
                      variant="outlined"
                      sx={{ height: 20, color: "text.secondary" }}
                    />
                  )}
                </Box>
              }
              secondary={
                tenant.groups?.length > 0 ? (
                  // The groups this tenant belongs to; the ones the query matched are filled
                  <Stack
                    direction="row"
                    useFlexGap
                    spacing={0.5}
                    component="span"
                    sx={{ flexWrap: "wrap", mt: 0.75 }}
                  >
                    {tenant.groups.map((group) => {
                      const matched = tenant.matchedGroupIds?.includes(group.Id);
                      return (
                        <Chip
                          key={group.Id || group.Name}
                          label={group.Name}
                          size="small"
                          color={matched ? "primary" : "default"}
                          variant={matched ? "filled" : "outlined"}
                          sx={{ height: 22 }}
                        />
                      );
                    })}
                  </Stack>
                ) : null
              }
              slotProps={{ secondary: { component: "div" } }}
            />
          </MenuItem>
        );
      })}
      {totalCount > items.length && (
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
            Showing {items.length} of {totalCount} tenants. Keep typing to narrow the list.
          </Typography>
        </Box>
      )}
    </>
  );
};

const BitlockerResults = ({
  items = [],
  onResultClick,
  highlightedIndex = -1,
  setHighlightedIndex = () => {},
}) => {
  return (
    <>
      {items.map((result, index) => (
        <MenuItem
          key={result.keyId || index}
          data-result-index={index}
          onClick={() => onResultClick(result)}
          onMouseEnter={() => setHighlightedIndex(index)}
          selected={highlightedIndex === index}
          sx={{
            py: 1.5,
            px: 2,
            borderBottom: index < items.length - 1 ? "1px solid" : "none",
            borderColor: "divider",
            backgroundColor: highlightedIndex === index ? "action.selected" : "transparent",
            "&:hover": {
              backgroundColor: "action.hover",
            },
          }}
        >
          <ListItemText
            primary={
              <Typography variant="body1" sx={{
                fontWeight: "medium"
              }}>
                {result.deviceName || "Unknown Device"}
              </Typography>
            }
            secondary={
              <Box>
                <Typography variant="body2" sx={{
                  color: "text.secondary"
                }}>
                  Key ID: {result.keyId || "N/A"}
                </Typography>
                <Typography variant="body2" sx={{
                  color: "text.secondary"
                }}>
                  Device ID: {result.deviceId || "N/A"}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color: "text.secondary",
                    display: "block",
                    mt: 0.5
                  }}>
                  Tenant: {result.tenant || "N/A"}
                </Typography>
              </Box>
            }
          />
        </MenuItem>
      ))}
    </>
  );
};
