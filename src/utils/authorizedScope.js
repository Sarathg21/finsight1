/**
 * Authorized Scope Detection Helper
 * ---------------------------------
 * Derives whether an authenticated user's backend /api/access/me payload
 * restricts data access across any of the five supported dimensions:
 *   - Legal Entity
 *   - Parent Division
 *   - Sub-Division
 *   - Business Unit
 *   - Salesperson
 *
 * Users with unrestricted group-wide access (empty scopes, legal-group-only
 * scopes, wildcard "All" scopes, explicit unrestricted flags, or full-group
 * scope enumeration) evaluate as unrestricted so the "Your Authorized Scope"
 * banner remains hidden.
 */

const WILDCARD_OR_EMPTY_VALUES = new Set([
  '',
  '-',
  '—',
  '*',
  'null',
  'undefined',
  'none',
  'n/a',
  'na',
  'all',
  'global',
  'unrestricted',
  'full',
  'full access',
  'full_group',
  'full group',
  'all entities',
  'all legal entities',
  'all entity',
  'all legal entity',
  'all divisions',
  'all parent divisions',
  'all division',
  'all parent division',
  'all subdivisions',
  'all sub-divisions',
  'all sub divisions',
  'all subdivision',
  'all sub-division',
  'all business units',
  'all business unit',
  'all bu',
  'all bus',
  'all salesman',
  'all salesmen',
  'all salesperson',
  'all salespersons',
  'all salespeople',
  'all sales',
]);

const UNRESTRICTED_SCOPE_TYPES = new Set([
  'all',
  'unrestricted',
  'global',
  'group_wide',
  'full_group',
]);

const SCOPE_COLLECTION_KEYS = [
  'access_scopes',
  'accessScopes',
  'scopes',
  'scope_assignments',
  'scopeAssignments',
];

const DIMENSION_SPECS = [
  {
    key: 'legalEntity',
    label: 'Legal Entity',
    optionKey: 'legalEntities',
    scopeTypes: ['legal_entity', 'legalentity', 'entity', 'legal_entities', 'legalentities'],
    objectLabelFields: [
      'legal_entity_name', 'legalEntityName', 'entity_name', 'entityName',
      'name', 'label', 'legal_entity_code', 'legalEntityCode',
      'legal_entity_id', 'legalEntityId', 'entity_id', 'entityId', 'value', 'id',
    ],
    rowAliases: [
      'legal_entity_name', 'legalEntityName', 'entity_name', 'entityName',
      'legal_entities', 'legalEntities', 'legal_entity', 'legalEntity',
      'legal_entity_code', 'legalEntityCode',
      'legal_entity_id', 'legalEntityId', 'legal_entity_ids', 'legalEntityIds',
      'entity_id', 'entityId',
    ],
    topLevelAliases: [
      'legal_entity_name', 'legalEntityName', 'entity_name', 'entityName',
      'legal_entities', 'legalEntities', 'legal_entity', 'legalEntity',
      'legal_entity_code', 'legalEntityCode',
      'legal_entity_id', 'legalEntityId', 'legal_entity_ids', 'legalEntityIds',
    ],
  },
  {
    key: 'parentDivision',
    label: 'Parent Division',
    optionKey: 'parentDivs',
    scopeTypes: ['parent_division', 'parentdivision', 'division', 'parent_divisions', 'parentdivisions'],
    objectLabelFields: [
      'parent_division_name', 'parentDivisionName', 'division_name', 'divisionName',
      'name', 'label', 'parent_division_code', 'parentDivisionCode',
      'parent_division_id', 'parentDivisionId', 'division_id', 'divisionId', 'value', 'id',
    ],
    rowAliases: [
      'parent_division_name', 'parentDivisionName', 'division_name', 'divisionName',
      'parent_divisions', 'parentDivisions', 'parent_division', 'parentDivision',
      'parent_division_code', 'parentDivisionCode',
      'parent_division_id', 'parentDivisionId', 'parent_division_ids', 'parentDivisionIds',
      'division_id', 'divisionId',
    ],
    topLevelAliases: [
      'parent_division_name', 'parentDivisionName', 'division_name', 'divisionName',
      'parent_divisions', 'parentDivisions', 'parent_division', 'parentDivision',
      'parent_division_code', 'parentDivisionCode',
      'parent_division_id', 'parentDivisionId', 'parent_division_ids', 'parentDivisionIds',
    ],
  },
  {
    key: 'subDivision',
    label: 'Sub-Division',
    optionKey: 'subDivs',
    scopeTypes: ['subdivision', 'sub_division', 'subdivisions', 'sub_divisions'],
    objectLabelFields: [
      'subdivision_name', 'subdivisionName', 'sub_division_name', 'subDivisionName',
      'name', 'label', 'subdivision_code', 'subdivisionCode',
      'subdivision_id', 'subdivisionId', 'sub_division_id', 'subDivisionId', 'value', 'id',
    ],
    rowAliases: [
      'subdivision_name', 'subdivisionName', 'sub_division_name', 'subDivisionName',
      'subdivisions', 'sub_divisions', 'subdivision', 'sub_division',
      'subdivision_code', 'subdivisionCode',
      'subdivision_id', 'subdivisionId', 'subdivision_ids', 'subdivisionIds',
      'sub_division_id', 'subDivisionId',
    ],
    topLevelAliases: [
      'subdivision_name', 'subdivisionName', 'sub_division_name', 'subDivisionName',
      'subdivisions', 'sub_divisions', 'subdivision', 'sub_division',
      'subdivision_code', 'subdivisionCode',
      'subdivision_id', 'subdivisionId', 'subdivision_ids', 'subdivisionIds',
    ],
  },
  {
    key: 'businessUnit',
    label: 'Business Unit',
    optionKey: null,
    scopeTypes: ['business_unit', 'businessunit', 'bu', 'business_units', 'businessunits'],
    objectLabelFields: [
      'business_unit_name', 'businessUnitName', 'bu_name', 'buName',
      'name', 'label', 'business_unit_code', 'businessUnitCode',
      'business_unit_id', 'businessUnitId', 'bu_id', 'buId', 'value', 'id',
    ],
    rowAliases: [
      'business_unit_name', 'businessUnitName', 'bu_name', 'buName',
      'business_units', 'businessUnits', 'business_unit', 'businessUnit',
      'business_unit_code', 'businessUnitCode',
      'business_unit_id', 'businessUnitId', 'business_unit_ids', 'businessUnitIds',
      'bu_id', 'buId',
    ],
    topLevelAliases: [
      'business_unit_name', 'businessUnitName', 'bu_name', 'buName',
      'business_units', 'businessUnits', 'business_unit', 'businessUnit',
      'business_unit_code', 'businessUnitCode',
      'business_unit_id', 'businessUnitId', 'business_unit_ids', 'businessUnitIds',
    ],
  },
  {
    key: 'salesperson',
    label: 'Salesperson',
    optionKey: 'salesmen',
    scopeTypes: ['salesperson', 'salesman', 'sales_person', 'salespersons', 'salesmen'],
    objectLabelFields: [
      'salesman_name', 'salesmanName', 'salesperson_name', 'salespersonName',
      'salesman', 'salesperson', 'sales_person', 'name', 'label',
      'salesman_emp_code', 'salesmanEmpCode', 'salesman_code', 'salesmanCode',
      'salesman_id', 'salesmanId', 'employee_id', 'employeeId', 'value', 'id',
    ],
    rowAliases: [
      'salesman_name', 'salesmanName', 'salesperson_name', 'salespersonName',
      'salesman', 'salesperson', 'sales_person',
      'salesmen', 'salespeople',
      'salesman_emp_code', 'salesmanEmpCode', 'salesman_code', 'salesmanCode',
      'salesman_id', 'salesmanId', 'employee_id', 'employeeId',
    ],
    // Top-level omits employee_id/employee_code/employee_name because those identify the signed-in user profile.
    topLevelAliases: [
      'salesman_name', 'salesmanName', 'salesperson_name', 'salespersonName',
      'salesman', 'salesperson', 'sales_person',
      'salesmen', 'salespeople',
      'salesman_emp_code', 'salesmanEmpCode', 'salesman_code', 'salesmanCode',
      'salesman_id', 'salesmanId',
    ],
  },
];

function isWildcardOrEmpty(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return true;
  const normalized = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
  return WILDCARD_OR_EMPTY_VALUES.has(normalized);
}

function isRowInactive(row) {
  return !row || typeof row !== 'object' || row.active === false || row.is_active === false;
}

function resolveOptionLabel(rawLabel, optionList) {
  const text = String(rawLabel).trim();
  if (!Array.isArray(optionList) || optionList.length === 0) return text;
  const match = optionList.find((opt) => {
    if (!opt || typeof opt !== 'object') return false;
    const optId = opt.id ?? opt.value ?? opt.employee_id;
    return optId !== undefined && optId !== null && String(optId) === text;
  });
  if (!match) return text;
  return String(
    match.name || match.label || match.salesman_name || match.sales_person || text
  ).trim();
}

function extractLabelsFromValue(value, objectLabelFields, optionList) {
  if (value === null || value === undefined || typeof value === 'boolean') return [];

  if (Array.isArray(value)) {
    return value.flatMap((item) => extractLabelsFromValue(item, objectLabelFields, optionList));
  }

  if (typeof value === 'object') {
    if (isRowInactive(value)) return [];
    const nested =
      value.scope_value ?? value.scopeValue ?? value.values ?? value.names ?? value.ids;
    if (nested !== undefined && nested !== null) {
      return extractLabelsFromValue(nested, objectLabelFields, optionList);
    }
    for (const field of objectLabelFields) {
      if (Object.prototype.hasOwnProperty.call(value, field) && !isWildcardOrEmpty(value[field])) {
        return [resolveOptionLabel(value[field], optionList)];
      }
    }
    return [];
  }

  if (isWildcardOrEmpty(value)) return [];
  return [resolveOptionLabel(value, optionList)];
}

function collectScopeRows(accessData) {
  const rows = [];
  const visited = new Set();
  const queue = [accessData];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);

    if (Array.isArray(current)) {
      current.forEach((item) => queue.push(item));
      continue;
    }

    for (const key of SCOPE_COLLECTION_KEYS) {
      const collection = current[key];
      if (Array.isArray(collection)) {
        collection.forEach((row) => {
          if (!isRowInactive(row)) rows.push(row);
        });
      } else if (collection && typeof collection === 'object') {
        Object.values(collection).forEach((row) => {
          if (!isRowInactive(row)) rows.push(row);
        });
      }
    }

    for (const containerKey of ['data', 'profile', 'user']) {
      const nested = current[containerKey];
      if (nested && typeof nested === 'object') queue.push(nested);
    }
  }

  return rows;
}

function hasExplicitUnrestrictedFlag(accessData) {
  if (
    accessData.is_unrestricted === true ||
    accessData.unrestricted === true ||
    accessData.has_unrestricted_access === true ||
    accessData.is_group_wide === true ||
    accessData.all_access === true
  ) {
    return true;
  }

  const rawType =
    accessData.scope_type ??
    accessData.scopeType ??
    accessData.scope_level ??
    accessData.scopeLevel ??
    accessData.data_scope ??
    accessData.dataScope;
  if (rawType !== undefined && rawType !== null) {
    const normalized = String(rawType).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (UNRESTRICTED_SCOPE_TYPES.has(normalized)) return true;
  }

  return false;
}

function extractDimensionValues(spec, accessData, scopeRows, filterOptions) {
  const optionList = spec.optionKey ? filterOptions?.[spec.optionKey] : null;
  const collected = [];
  const seen = new Set();

  const addLabels = (labels) => {
    for (const label of labels) {
      const clean = String(label || '').trim();
      const dedupeKey = clean.toLowerCase();
      if (clean && !seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        collected.push(clean);
      }
    }
  };

  for (const alias of spec.topLevelAliases) {
    if (Object.prototype.hasOwnProperty.call(accessData, alias)) {
      addLabels(extractLabelsFromValue(accessData[alias], spec.objectLabelFields, optionList));
    }
  }

  for (const row of scopeRows) {
    let matchedInRow = false;
    for (const alias of spec.rowAliases) {
      if (Object.prototype.hasOwnProperty.call(row, alias)) {
        const labels = extractLabelsFromValue(row[alias], spec.objectLabelFields, optionList);
        if (labels.length > 0) {
          addLabels(labels);
          matchedInRow = true;
          break;
        }
      }
    }
    if (matchedInRow) continue;

    const rawKind =
      row.scope_type ?? row.scopeType ?? row.scope_level ?? row.scopeLevel ??
      row.resource_type ?? row.resourceType ?? row.entity_type ?? row.entityType ??
      row.type ?? '';
    const kind = String(rawKind).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (kind && spec.scopeTypes.includes(kind)) {
      const candidate =
        row.scope_value ?? row.scopeValue ?? row.values ?? row.value ?? row.names ?? row.ids;
      addLabels(extractLabelsFromValue(candidate, spec.objectLabelFields, optionList));
    }
  }

  return collected;
}

/**
 * Inspects the authenticated user's /api/access/me response and determines
 * whether the user has restricted data-level access and which dimensions
 * are restricted.
 *
 * @param {object|null} accessData - Raw /api/access/me payload (or AuthContext user fallback).
 * @param {object} [filterOptions] - Loaded filter options for ID-to-name lookup.
 * @param {object|null} [unfilteredCounts] - Baseline unfiltered counts ({ legalEntities, parentDivs, subDivs }).
 * @returns {{ isRestricted: boolean, dimensions: Array<{ key: string, label: string, values: string[] }> }}
 */
export function analyzeAuthorizedScope(accessData, filterOptions = {}, unfilteredCounts = null) {
  if (!accessData || typeof accessData !== 'object') {
    return { isRestricted: false, dimensions: [] };
  }

  if (hasExplicitUnrestrictedFlag(accessData)) {
    return { isRestricted: false, dimensions: [] };
  }

  const scopeRows = collectScopeRows(accessData);
  const byKey = {};
  const dimensions = [];

  for (const spec of DIMENSION_SPECS) {
    const values = extractDimensionValues(spec, accessData, scopeRows, filterOptions);
    byKey[spec.key] = values;
    if (values.length > 0) {
      dimensions.push({ key: spec.key, label: spec.label, values });
    }
  }

  if (dimensions.length === 0) {
    return { isRestricted: false, dimensions: [] };
  }

  // Some deployments populate finsight_user_access_scope with every entity/division/subdivision
  // row in the group for executives rather than leaving access_scopes empty.
  // When no salesperson restriction exists and the scope enumerates every available
  // Legal Entity, Parent Division, and Sub-Division in the group, treat access as unrestricted.
  if (
    unfilteredCounts &&
    byKey.salesperson.length === 0 &&
    unfilteredCounts.legalEntities > 5 &&
    unfilteredCounts.parentDivs > 5 &&
    unfilteredCounts.subDivs > 5 &&
    byKey.legalEntity.length >= unfilteredCounts.legalEntities &&
    byKey.parentDivision.length >= unfilteredCounts.parentDivs &&
    byKey.subDivision.length >= unfilteredCounts.subDivs
  ) {
    return { isRestricted: false, dimensions: [] };
  }

  return { isRestricted: true, dimensions };
}
