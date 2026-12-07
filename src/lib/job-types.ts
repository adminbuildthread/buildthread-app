import { AWAABS_HAZARDS } from '@/lib/awaabs-hazards';

/**
 * Job types are the source of truth for creating a project and, later, for
 * location-card templates. Screens render this config; they do not define fields.
 *
 * Projects saved before job types existed have no `jobType`. Readers treat those
 * as passive fire. The location cards on those jobs already store Item ID,
 * Product, and Batch, which are fire-stopping fields. Nothing writes that
 * default back to Firestore.
 */

export const JOB_TYPE_IDS = ['passive-fire', 'fire-doors', 'awaabs-law', 'electrical', 'gas', 'quick-log'] as const;

export type JobTypeId = (typeof JOB_TYPE_IDS)[number];

export const DEFAULT_JOB_TYPE: JobTypeId = 'passive-fire';

export type CheckFrequency = 'quarterly' | 'annual' | 'not-required';

export type JobFieldOption = {
  value: string;
  label: string;
  subtitle?: string;
};

export type JobFieldKind = 'text' | 'multiline' | 'date' | 'time' | 'choice' | 'multi' | 'boolean' | 'decimal';

export type JobDetailValue = string | number | boolean | string[];

export type FieldCondition = {
  field: string;
  equals: string;
};

export type JobField = {
  id: string;
  label: string;
  kind: JobFieldKind;
  section: string;
  required?: boolean;
  requiredWhen?: FieldCondition;
  visibleWhen?: FieldCondition;
  requiredMessage?: string;
  placeholder?: string;
  helper?: string;
  options?: JobFieldOption[];
  optionsLayout?: 'chips' | 'stack';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  keyboard?: 'default' | 'number-pad' | 'decimal-pad';
  defaultValue?: string;
  /** UK postcode check. Used for compliance site addresses. */
  strictAddress?: boolean;
  prefill?: 'today' | 'now-time';
};

export type JobTypeDefinition = {
  id: JobTypeId;
  title: string;
  subtitle: string;
  /** Material Community icon name. */
  icon: string;
  detailsSection: string;
  fields: JobField[];
  /** Quick Log keeps the fast photo behaviour. Other types are compliance jobs. */
  projectMode?: 'compliance' | 'quick';
  /** Compliance types share the site and job fields. Quick Log uses only its own. */
  includeCoreFields?: boolean;
  /** Drawn as the fast option in the job-type panel. */
  express?: boolean;
  /**
   * Picker only. False keeps this type on the new-project list.
   * Every other type can be hidden and stays visible until the user turns it off.
   * A hidden type still opens, displays, and exports when a job already uses it.
   */
  hideable?: boolean;
};

export type DraftValues = Record<string, string>;

export type ProjectWrite = {
  name: string;
  clientName: string;
  siteName: string;
  siteAddress: string;
  jobReference: string;
  startDate: string;
  notes: string;
  projectMode: 'compliance' | 'quick';
  jobType: JobTypeId;
  jobDetails: Record<string, JobDetailValue>;
};

export type JobValidation =
  | { ok: true; project: ProjectWrite }
  | { ok: false; errors: Record<string, string> };

const SITE_SECTION = 'Site and job';

const BUILDING_TYPES: JobFieldOption[] = [
  { value: 'house', label: 'House' },
  { value: 'purpose-built-flat', label: 'Purpose-built flat' },
  { value: 'converted-flat', label: 'Converted flat' },
  { value: 'communal-residential', label: 'Communal residential' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'mixed-use', label: 'Mixed use' },
  { value: 'other', label: 'Other' },
];

const CORE_FIELDS: JobField[] = [
  {
    id: 'name',
    label: 'Project or job name',
    kind: 'text',
    section: SITE_SECTION,
    required: true,
    requiredMessage: 'Enter a project or job name.',
    placeholder: 'Project or job name',
    autoCapitalize: 'words',
  },
  {
    id: 'clientName',
    label: 'Client',
    kind: 'text',
    section: SITE_SECTION,
    placeholder: 'Optional',
    autoCapitalize: 'words',
  },
  {
    id: 'siteName',
    label: 'Site name',
    kind: 'text',
    section: SITE_SECTION,
    placeholder: 'Block, estate, or site name',
    autoCapitalize: 'words',
  },
  {
    id: 'siteAddress',
    label: 'Address',
    kind: 'text',
    section: SITE_SECTION,
    required: true,
    requiredMessage: 'Enter the address.',
    placeholder: '12 High Street',
    autoCapitalize: 'characters',
  },
  {
    id: 'postcode',
    label: 'Postcode',
    kind: 'text',
    section: SITE_SECTION,
    required: true,
    requiredMessage: 'Enter the postcode.',
    placeholder: 'SW1A 1AA',
    autoCapitalize: 'characters',
  },
  {
    id: 'jobReference',
    label: 'Reference or PO number',
    kind: 'text',
    section: SITE_SECTION,
    placeholder: 'Optional',
    helper: 'A purchase order or your own job number.',
    autoCapitalize: 'characters',
  },
  {
    id: 'startDate',
    label: 'Start date',
    kind: 'date',
    section: SITE_SECTION,
    required: true,
    requiredMessage: 'Enter a start date.',
    placeholder: 'DD/MM/YY',
    autoCapitalize: 'none',
  },
  {
    id: 'notes',
    label: 'Notes',
    kind: 'multiline',
    section: SITE_SECTION,
    placeholder: 'Optional',
  },
];

const CORE_FIELD_IDS = new Set(CORE_FIELDS.map((field) => field.id));

function buildingTypeField(section: string, extras: JobFieldOption[] = []): JobField {
  const other = BUILDING_TYPES[BUILDING_TYPES.length - 1];
  return {
    id: 'buildingType',
    label: 'Building type',
    kind: 'choice',
    section,
    required: true,
    requiredMessage: 'Choose a building type.',
    options: [...BUILDING_TYPES.slice(0, -1), ...extras, other],
    optionsLayout: 'chips',
  };
}

function buildingTypeDetail(section: string): JobField {
  return {
    id: 'buildingTypeDetail',
    label: 'Building type details',
    kind: 'text',
    section,
    visibleWhen: { field: 'buildingType', equals: 'other' },
    placeholder: 'Describe the building',
    autoCapitalize: 'sentences',
  };
}

export const JOB_TYPES: JobTypeDefinition[] = [
  {
    id: 'passive-fire',
    title: 'Passive fire',
    subtitle: 'Fire-stopping and compartmentation',
    icon: 'fire',
    detailsSection: 'Fire-stopping',
    fields: [
      buildingTypeField('Fire-stopping'),
      buildingTypeDetail('Fire-stopping'),
      {
        id: 'higherRiskBuilding',
        label: 'Higher-risk building',
        kind: 'boolean',
        section: 'Fire-stopping',
        required: true,
        requiredMessage: 'Say whether this is a higher-risk building.',
        helper: '18m or taller, or 7 or more storeys.',
      },
      {
        id: 'mainContractor',
        label: 'Main contractor',
        kind: 'text',
        section: 'Fire-stopping',
        placeholder: 'Optional',
        autoCapitalize: 'words',
      },
      {
        id: 'certificationScheme',
        label: 'Installer certification scheme',
        kind: 'choice',
        section: 'Fire-stopping',
        required: true,
        requiredMessage: 'Choose the installer certification scheme.',
        helper: 'Such as FIRAS or IFC.',
        options: [
          { value: 'FIRAS', label: 'FIRAS' },
          { value: 'IFC', label: 'IFC' },
          { value: 'other', label: 'Other' },
        ],
        optionsLayout: 'chips',
      },
      {
        id: 'certificationSchemeName',
        label: 'Scheme name',
        kind: 'text',
        section: 'Fire-stopping',
        requiredWhen: { field: 'certificationScheme', equals: 'other' },
        visibleWhen: { field: 'certificationScheme', equals: 'other' },
        requiredMessage: 'Enter the certification scheme name.',
        placeholder: 'Name of the scheme',
        autoCapitalize: 'words',
      },
      {
        id: 'fireStrategyRef',
        label: 'Specification or fire strategy reference',
        kind: 'text',
        section: 'Fire-stopping',
        placeholder: 'Optional',
        autoCapitalize: 'characters',
      },
    ],
  },
  {
    id: 'fire-doors',
    title: 'Fire doors',
    subtitle: 'Communal, flat entrance, and other doors',
    icon: 'door',
    detailsSection: 'Fire doors',
    fields: [
      buildingTypeField('Fire doors', [{ value: 'hmo', label: 'HMO' }]),
      buildingTypeDetail('Fire doors'),
      {
        id: 'buildingHeightMetres',
        label: 'Building height',
        kind: 'decimal',
        section: 'Fire doors',
        requiredMessage: 'Enter the building height in metres.',
        placeholder: 'Metres',
        helper: 'Needed for communal and flat entrance doors. Leave it blank for Other.',
        keyboard: 'decimal-pad',
      },
      {
        id: 'doorLocation',
        label: 'Door type',
        kind: 'choice',
        section: 'Fire doors',
        required: true,
        requiredMessage: 'Choose the door type.',
        optionsLayout: 'stack',
        options: [
          { value: 'communal', label: 'Communal doors', subtitle: 'Checked quarterly' },
          {
            value: 'flat-entrance',
            label: 'Flat entrance doors',
            subtitle: 'Annual when the building is over 11m',
          },
          {
            value: 'other',
            label: 'Other',
            subtitle: 'Loft conversion, kitchen door, or another door',
          },
        ],
      },
      {
        id: 'doorLocationDetail',
        label: 'Which door',
        kind: 'text',
        section: 'Fire doors',
        visibleWhen: { field: 'doorLocation', equals: 'other' },
        requiredWhen: { field: 'doorLocation', equals: 'other' },
        requiredMessage: 'Say which door this is, such as a loft conversion or kitchen door.',
        placeholder: 'Loft conversion or kitchen door',
        autoCapitalize: 'sentences',
      },
      {
        id: 'responsiblePerson',
        label: 'Responsible person',
        kind: 'text',
        section: 'Fire doors',
        placeholder: 'Optional',
        autoCapitalize: 'words',
      },
      {
        id: 'inspectionType',
        label: 'Inspection type',
        kind: 'choice',
        section: 'Fire doors',
        required: true,
        requiredMessage: 'Choose the inspection type.',
        optionsLayout: 'chips',
        options: [
          { value: 'new-install', label: 'New install' },
          { value: 'inspection', label: 'Inspection' },
          { value: 'remedial', label: 'Remedial' },
        ],
      },
    ],
  },
  {
    id: 'awaabs-law',
    title: "Awaab's Law",
    subtitle: 'Social housing hazards and deadlines',
    icon: 'home-alert',
    detailsSection: "Awaab's Law",
    fields: [
      {
        id: 'landlord',
        label: 'Landlord or housing provider',
        kind: 'text',
        section: "Awaab's Law",
        required: true,
        requiredMessage: 'Enter the landlord or housing provider.',
        placeholder: 'Landlord or housing provider',
        autoCapitalize: 'words',
      },
      {
        id: 'propertyReference',
        label: 'Tenant or property reference',
        kind: 'text',
        section: "Awaab's Law",
        placeholder: 'UPRN, if you know it',
        helper: 'A UPRN or the tenant reference.',
        autoCapitalize: 'characters',
      },
      {
        id: 'awarenessDate',
        label: 'Date the landlord became aware',
        kind: 'date',
        section: "Awaab's Law",
        required: true,
        requiredMessage: 'Enter the date the landlord became aware.',
        placeholder: 'DD/MM/YY',
        helper: 'Filled with today. For a significant hazard, day 1 is the next working day.',
        autoCapitalize: 'none',
        prefill: 'today',
      },
      {
        id: 'awarenessTime',
        label: 'Time the landlord became aware',
        kind: 'time',
        section: "Awaab's Law",
        placeholder: 'HH:MM',
        helper: 'Filled with the current time. The 24-hour emergency clock uses this time.',
        autoCapitalize: 'none',
        prefill: 'now-time',
      },
      {
        id: 'hazards',
        label: 'Hazard categories',
        kind: 'multi',
        section: "Awaab's Law",
        required: true,
        requiredMessage: 'Choose at least one hazard.',
        helper: 'Pick every hazard on this job. Phase 2 added the categories after damp and mould.',
        optionsLayout: 'stack',
        options: AWAABS_HAZARDS.map((hazard) => ({
          value: hazard.id,
          label: hazard.label,
          subtitle: hazard.subtitle,
        })),
      },
      {
        id: 'hazard',
        label: 'How urgent is it?',
        kind: 'choice',
        section: "Awaab's Law",
        required: true,
        requiredMessage: 'Choose emergency or significant hazard.',
        optionsLayout: 'stack',
        options: [
          {
            value: 'emergency',
            label: 'Emergency hazard',
            subtitle: 'Imminent risk. Investigate and make safe within 24 hours.',
          },
          {
            value: 'significant',
            label: 'Significant hazard',
            subtitle: 'Investigate within 10 working days, then make safe within 5.',
          },
        ],
      },
      {
        id: 'vulnerableOccupants',
        label: 'Vulnerable occupants',
        kind: 'boolean',
        section: "Awaab's Law",
        helper: 'Someone in the home is more at risk. This can change how urgent the hazard is.',
        defaultValue: 'no',
      },
    ],
  },
  {
    id: 'electrical',
    title: 'Electrical',
    subtitle: 'Safety checks, minor works, and installs',
    icon: 'flash',
    detailsSection: 'Electrical',
    fields: [
      {
        id: 'electricalJobType',
        label: 'Electrical job',
        kind: 'choice',
        section: 'Electrical',
        required: true,
        requiredMessage: 'Choose the electrical job.',
        optionsLayout: 'stack',
        options: [
          { value: 'eicr', label: 'Electrical safety inspection', subtitle: 'EICR' },
          { value: 'minor-works', label: 'Minor works' },
          { value: 'new-installation', label: 'New installation' },
        ],
      },
      {
        id: 'propertyType',
        label: 'Property type',
        kind: 'choice',
        section: 'Electrical',
        required: true,
        requiredMessage: 'Choose the property type.',
        optionsLayout: 'chips',
        options: [
          { value: 'house', label: 'House' },
          { value: 'flat', label: 'Flat' },
          { value: 'hmo', label: 'HMO' },
          { value: 'commercial', label: 'Commercial' },
          { value: 'other', label: 'Other' },
        ],
      },
      {
        id: 'propertyTypeDetail',
        label: 'Property type details',
        kind: 'text',
        section: 'Electrical',
        visibleWhen: { field: 'propertyType', equals: 'other' },
        placeholder: 'Describe the property',
        autoCapitalize: 'sentences',
      },
      {
        id: 'certificationBody',
        label: 'Certification body',
        kind: 'text',
        section: 'Electrical',
        placeholder: 'NICEIC, NAPIT, or another scheme',
        autoCapitalize: 'characters',
      },
    ],
  },
  {
    id: 'gas',
    title: 'Gas',
    subtitle: 'Landlord checks, servicing, and installs',
    icon: 'gas-cylinder',
    detailsSection: 'Gas',
    fields: [
      {
        id: 'gasJobType',
        label: 'Gas job',
        kind: 'choice',
        section: 'Gas',
        required: true,
        requiredMessage: 'Choose the gas job.',
        optionsLayout: 'stack',
        options: [
          { value: 'landlord-check', label: 'Landlord gas safety check' },
          { value: 'service', label: 'Service' },
          { value: 'install', label: 'Install' },
        ],
      },
      {
        id: 'gasSafeNumber',
        label: 'Gas Safe registration number',
        kind: 'text',
        section: 'Gas',
        required: true,
        requiredMessage: 'Enter the Gas Safe registration number.',
        placeholder: 'Registration number',
        keyboard: 'number-pad',
        autoCapitalize: 'none',
      },
      {
        id: 'landlord',
        label: 'Landlord',
        kind: 'text',
        section: 'Gas',
        requiredWhen: { field: 'gasJobType', equals: 'landlord-check' },
        requiredMessage: 'Enter the landlord for a landlord gas safety check.',
        placeholder: 'Landlord or housing provider',
        helper: 'Required for a landlord gas safety check.',
        autoCapitalize: 'words',
      },
    ],
  },
  {
    id: 'quick-log',
    title: 'Quick Log',
    subtitle: 'Any stages, in any order. GPS is optional.',
    icon: 'chevron-double-right',
    detailsSection: 'Quick Log',
    projectMode: 'quick',
    includeCoreFields: false,
    express: true,
    hideable: false,
    fields: [
      {
        id: 'siteAddress',
        label: 'Site address',
        kind: 'text',
        section: 'Quick Log',
        placeholder: 'Optional',
        autoCapitalize: 'words',
      },
      {
        id: 'jobReference',
        label: 'Job reference',
        kind: 'text',
        section: 'Quick Log',
        placeholder: 'Optional',
        autoCapitalize: 'characters',
      },
      {
        id: 'startDate',
        label: 'Date',
        kind: 'date',
        section: 'Quick Log',
        placeholder: 'DD/MM/YY',
        helper: 'Filled with today. Clear it if you do not want a date.',
        autoCapitalize: 'none',
        prefill: 'today',
      },
      {
        id: 'loggedTime',
        label: 'Time',
        kind: 'time',
        section: 'Quick Log',
        placeholder: 'HH:MM',
        helper: 'Filled with the current time. Clear it if you do not want a time.',
        autoCapitalize: 'none',
        prefill: 'now-time',
      },
    ],
  },
];

const UK_DATE = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/;

export function isJobTypeId(value: string): value is JobTypeId {
  return (JOB_TYPE_IDS as readonly string[]).includes(value);
}

/** The stored value when the project has a job type, or null when it does not. */
export function readJobType(value: unknown): JobTypeId | null {
  return typeof value === 'string' && isJobTypeId(value) ? value : null;
}

/**
 * Template key. A stored type wins. An older Quick Log, saved before job types
 * existed, stays Quick Log. Anything else with no type is passive fire.
 */
export function resolveJobType(value: unknown, projectMode?: unknown): JobTypeId {
  const stored = readJobType(value);
  if (stored) {
    return stored;
  }
  if (projectMode === 'quick') {
    return 'quick-log';
  }
  return DEFAULT_JOB_TYPE;
}

export function jobTypeById(id: JobTypeId): JobTypeDefinition {
  const found = JOB_TYPES.find((item) => item.id === id);
  if (!found) {
    return JOB_TYPES[0];
  }
  return found;
}

export function fieldsForJobType(id: JobTypeId): JobField[] {
  const definition = jobTypeById(id);
  if (definition.includeCoreFields === false) {
    return definition.fields;
  }
  return [...CORE_FIELDS, ...definition.fields];
}

export function projectModeFor(id: JobTypeId): 'compliance' | 'quick' {
  return jobTypeById(id).projectMode ?? 'compliance';
}

export function todayUkDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(now);
  const day = parts.find((part) => part.type === 'day')?.value ?? '01';
  const month = parts.find((part) => part.type === 'month')?.value ?? '01';
  const year = parts.find((part) => part.type === 'year')?.value ?? '2026';
  return `${day}/${month}/${year}`;
}

export function todayUkTime(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return `${hour}:${minute}`;
}

export function emptyDraft(id: JobTypeId, now = new Date()): DraftValues {
  const values: DraftValues = {};
  fieldsForJobType(id).forEach((field) => {
    if (field.prefill === 'now-time') {
      values[field.id] = todayUkTime(now);
      return;
    }
    if (field.prefill === 'today' || field.id === 'startDate') {
      values[field.id] = todayUkDate(now);
      return;
    }
    values[field.id] = field.defaultValue ?? '';
  });
  return values;
}

export function isFieldVisible(field: JobField, values: DraftValues): boolean {
  if (!field.visibleWhen) {
    return true;
  }
  return values[field.visibleWhen.field] === field.visibleWhen.equals;
}

export function isFieldRequired(field: JobField, values: DraftValues): boolean {
  if (!isFieldVisible(field, values)) {
    return false;
  }
  if (field.required) {
    return true;
  }
  if (field.requiredWhen) {
    return values[field.requiredWhen.field] === field.requiredWhen.equals;
  }
  return false;
}

export function parseUkDate(value: string): { day: number; month: number; year: number } | null {
  const match = UK_DATE.exec(value.trim());
  if (!match) {
    return null;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  let year = Number(match[3]);
  if (match[3].length === 2) {
    year += year >= 70 ? 1900 : 2000;
  }
  if (year < 1970 || year > 2100) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return { day, month, year };
}

export function formatUkDate(date: { day: number; month: number; year: number }): string {
  const day = String(date.day).padStart(2, '0');
  const month = String(date.month).padStart(2, '0');
  return `${day}/${month}/${date.year}`;
}

function normaliseUkDate(value: string): string {
  const parsed = parseUkDate(value.trim());
  return parsed ? formatUkDate(parsed) : value.trim();
}

export function parseBuildingHeight(value: string): number | null {
  const normalised = value.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalised)) {
    return null;
  }
  const height = Number(normalised);
  if (!Number.isFinite(height) || height <= 0 || height > 600) {
    return null;
  }
  return height;
}

/**
 * Communal doors are checked quarterly.
 * Flat entrance doors are checked annually only when the building is over 11m.
 * A building of exactly 11m does not meet that threshold.
 */
export function fireDoorCheckFrequency(doorLocation: string, heightMetres?: number): CheckFrequency {
  if (doorLocation === 'communal') {
    return 'quarterly';
  }
  if (doorLocation === 'flat-entrance' && (heightMetres ?? 0) > 11) {
    return 'annual';
  }
  return 'not-required';
}

export function checkFrequencyLabel(frequency: CheckFrequency, doorLocation?: string): string {
  if (frequency === 'quarterly') {
    return 'Quarterly checks. Communal doors are checked every three months.';
  }
  if (frequency === 'annual') {
    return 'Annual checks. Flat entrance doors in a building over 11m are checked once a year.';
  }
  if (doorLocation === 'other') {
    return 'No set check frequency. Use this for a loft conversion, a kitchen door, or another door that is not a communal or flat entrance door.';
  }
  return 'No statutory check under this rule. Flat entrance doors are on an annual check only when the building is over 11m.';
}

export function previewFireDoorFrequency(values: DraftValues): CheckFrequency | null {
  const doorLocation = values.doorLocation;
  if (doorLocation === 'other') {
    return 'not-required';
  }
  const height = parseBuildingHeight(values.buildingHeightMetres ?? '');
  if (height == null || (doorLocation !== 'communal' && doorLocation !== 'flat-entrance')) {
    return null;
  }
  return fireDoorCheckFrequency(doorLocation, height);
}

export function validateJobDraft(draft: { jobType: JobTypeId; values: DraftValues }): JobValidation {
  const fields = fieldsForJobType(draft.jobType);
  const errors: Record<string, string> = {};
  fields.forEach((field) => {
    const message = fieldError(field, draft.values);
    if (message) {
      errors[field.id] = message;
    }
  });
  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  const jobDetails: Record<string, JobDetailValue> = {};
  fields.forEach((field) => {
    if (CORE_FIELD_IDS.has(field.id) || !isFieldVisible(field, draft.values)) {
      return;
    }
    const stored = storedDetail(field, draft.values[field.id] ?? '');
    if (stored !== undefined) {
      jobDetails[field.id] = stored;
    }
  });

  if (draft.jobType === 'fire-doors') {
    const frequency = previewFireDoorFrequency(draft.values);
    if (!frequency) {
      return { ok: false, errors: { doorLocation: 'Choose communal or flat entrance doors.' } };
    }
    jobDetails.checkFrequency = frequency;
  }

  const projectMode = projectModeFor(draft.jobType);
  const typedName = (draft.values.name ?? '').trim();
  const street = (draft.values.siteAddress ?? '').trim().replace(/\s+/g, ' ');
  const postcode = (draft.values.postcode ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  return {
    ok: true,
    project: {
      name: typedName || (projectMode === 'quick' ? quickLogName(draft.values) : ''),
      clientName: (draft.values.clientName ?? '').trim(),
      siteName: (draft.values.siteName ?? '').trim(),
      siteAddress: postcode ? `${street}, ${postcode}` : street,
      jobReference: (draft.values.jobReference ?? '').trim(),
      startDate: normaliseUkDate(draft.values.startDate ?? ''),
      notes: (draft.values.notes ?? '').trim(),
      projectMode,
      jobType: draft.jobType,
      jobDetails,
    },
  };
}

function quickLogName(values: DraftValues): string {
  const address = (values.siteAddress ?? '').trim().replace(/\s+/g, ' ');
  const when = [(values.startDate ?? '').trim(), (values.loggedTime ?? '').trim()].filter(Boolean).join(' ');
  if (address) {
    return address.length > 80 ? `${address.slice(0, 77)}...` : address;
  }
  if (when) {
    return `Quick Log ${when}`;
  }
  return 'Quick Log';
}

export function newProjectRecord(project: ProjectWrite, userId: string) {
  return {
    ...project,
    userId,
    status: 'active' as const,
  };
}

function fieldError(field: JobField, values: DraftValues): string | null {
  if (!isFieldVisible(field, values)) {
    return null;
  }
  const value = (values[field.id] ?? '').trim();
  if (field.id === 'buildingHeightMetres') {
    if (!value) {
      return values.doorLocation === 'other' ? null : 'Enter the building height in metres.';
    }
    return parseBuildingHeight(value) ? null : 'Enter the height in metres, such as 12.5.';
  }
  if (!value) {
    if (!isFieldRequired(field, values)) {
      return null;
    }
    return field.requiredMessage ?? `${field.label} is required.`;
  }
  if (field.kind === 'choice') {
    if (!field.options?.some((option) => option.value === value)) {
      return field.requiredMessage ?? `Choose a ${field.label.toLowerCase()}.`;
    }
    return null;
  }
  if (field.kind === 'multi') {
    const selected = splitMulti(value);
    if (selected.length === 0) {
      return isFieldRequired(field, values) ? field.requiredMessage ?? `Choose a ${field.label.toLowerCase()}.` : null;
    }
    const allowed = new Set(field.options?.map((option) => option.value) ?? []);
    if (selected.some((item) => !allowed.has(item))) {
      return field.requiredMessage ?? `Choose a ${field.label.toLowerCase()}.`;
    }
    return null;
  }
  if (field.kind === 'boolean') {
    return value === 'yes' || value === 'no' ? null : 'Choose yes or no.';
  }
  if (field.id === 'siteAddress' && field.required && isUkPostcode(value)) {
    return 'Enter the address, not just the postcode.';
  }
  if (field.id === 'postcode') {
    return postcodeError(value);
  }
  if (field.kind === 'date') {
    return parseUkDate(value) ? null : 'Use DD/MM/YY or DD/MM/YYYY.';
  }
  if (field.kind === 'time') {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? null : 'Use the time format HH:MM.';
  }
  if (field.kind === 'decimal') {
    return parseBuildingHeight(value) ? null : 'Enter the height in metres, such as 12.5.';
  }
  if (field.id === 'gasSafeNumber') {
    return normaliseGasSafe(value) ? null : 'Enter the 5 to 7 digit Gas Safe registration number.';
  }
  return null;
}

function isUkPostcode(value: string): boolean {
  return /^(GIR0AA|[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2})$/i.test(value.toUpperCase().replace(/\s+/g, ''));
}

function postcodeError(value: string): string | null {
  if (!value) {
    return 'Enter the postcode.';
  }
  return isUkPostcode(value) ? null : 'Enter a UK postcode, such as SW1A 1AA.';
}

function normaliseGasSafe(value: string): string | null {
  const digits = value.replace(/\s+/g, '');
  return /^\d{5,7}$/.test(digits) ? digits : null;
}

function splitMulti(value: string): string[] {
  const seen = new Set<string>();
  const selected: string[] = [];
  value.split(',').forEach((item) => {
    const id = item.trim();
    if (!id || seen.has(id)) {
      return;
    }
    seen.add(id);
    selected.push(id);
  });
  return selected;
}

function storedDetail(field: JobField, raw: string): string | number | boolean | string[] | undefined {
  const value = raw.trim();
  if (!value) {
    return undefined;
  }
  if (field.kind === 'multi') {
    const allowed = new Set(field.options?.map((option) => option.value) ?? []);
    const selected = splitMulti(value).filter((item) => allowed.has(item));
    return selected.length > 0 ? selected : undefined;
  }
  if (field.kind === 'date') {
    return normaliseUkDate(value);
  }
  if (field.kind === 'boolean') {
    return value === 'yes';
  }
  if (field.kind === 'decimal') {
    return parseBuildingHeight(value) ?? undefined;
  }
  if (field.id === 'gasSafeNumber') {
    return normaliseGasSafe(value) ?? undefined;
  }
  return value;
}
