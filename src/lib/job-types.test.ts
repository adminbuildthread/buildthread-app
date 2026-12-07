import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEFAULT_JOB_TYPE,
  JOB_TYPES,
  checkFrequencyLabel,
  emptyDraft,
  fieldsForJobType,
  fireDoorCheckFrequency,
  newProjectRecord,
  parseUkDate,
  previewFireDoorFrequency,
  readJobType,
  resolveJobType,
  validateJobDraft,
  type DraftValues,
  type JobTypeId,
} from './job-types.ts';

function draft(jobType: JobTypeId, overrides: DraftValues): DraftValues {
  return { ...emptyDraft(jobType, new Date('2026-12-04T12:00:00.000Z')), ...overrides };
}

function validPassiveFire(overrides: DraftValues = {}): DraftValues {
  return draft('passive-fire', {
    name: 'Riser cupboard',
    clientName: 'North Housing',
    siteName: 'Block B',
    siteAddress: '1 High Street, London',
    postcode: 'SW1A 1AA',
    jobReference: 'PO-12',
    startDate: '04/12/2026',
    notes: 'Third floor',
    buildingType: 'communal-residential',
    higherRiskBuilding: 'yes',
    mainContractor: 'Build Co',
    certificationScheme: 'FIRAS',
    fireStrategyRef: 'FS-204',
    ...overrides,
  });
}

test('a missing job type resolves to passive fire and is not written back', () => {
  assert.equal(DEFAULT_JOB_TYPE, 'passive-fire');
  assert.equal(readJobType(undefined), null);
  assert.equal(readJobType(''), null);
  assert.equal(readJobType('kitchen'), null);
  assert.equal(readJobType('gas'), 'gas');
  assert.equal(resolveJobType(undefined), 'passive-fire');
  assert.equal(resolveJobType(null), 'passive-fire');
  assert.equal(resolveJobType('kitchen'), 'passive-fire');
  assert.equal(resolveJobType('fire-doors'), 'fire-doors');
  assert.equal(resolveJobType(undefined, 'quick'), 'quick-log');
  assert.equal(resolveJobType('gas', 'quick'), 'gas');
});

test('every job type is configured once, with the shared site fields', () => {
  assert.deepEqual(
    JOB_TYPES.map((item) => item.id),
    ['passive-fire', 'fire-doors', 'awaabs-law', 'electrical', 'gas', 'quick-log'],
  );
  assert.deepEqual(
    JOB_TYPES.map((item) => item.icon),
    ['fire', 'door', 'home-alert', 'flash', 'gas-cylinder', 'chevron-double-right'],
  );
  JOB_TYPES.forEach((item) => {
    assert.ok(item.title.length > 0);
    assert.ok(item.subtitle.length > 0);
    assert.ok(item.fields.length > 0);
    const fields = fieldsForJobType(item.id);
    const ids = fields.map((field) => field.id);
    assert.equal(new Set(ids).size, ids.length, item.id);
    if (item.includeCoreFields === false) {
      return;
    }
    assert.deepEqual(ids.slice(0, 8), [
      'name',
      'clientName',
      'siteName',
      'siteAddress',
      'postcode',
      'jobReference',
      'startDate',
      'notes',
    ]);
  });
  const requiredCore = fieldsForJobType('gas')
    .slice(0, 8)
    .filter((field) => field.required)
    .map((field) => field.id);
  assert.deepEqual(requiredCore, ['name', 'siteAddress', 'postcode', 'startDate']);
});

test('fire door checks are quarterly for communal doors and annual only above 11m', () => {
  assert.equal(fireDoorCheckFrequency('communal', 4), 'quarterly');
  assert.equal(fireDoorCheckFrequency('communal', 18), 'quarterly');
  assert.equal(fireDoorCheckFrequency('flat-entrance', 11), 'not-required');
  assert.equal(fireDoorCheckFrequency('flat-entrance', 11.1), 'annual');
  assert.equal(fireDoorCheckFrequency('flat-entrance', 6), 'not-required');
  assert.match(checkFrequencyLabel('quarterly'), /Quarterly/);
  assert.match(checkFrequencyLabel('annual'), /Annual/);
  assert.match(checkFrequencyLabel('not-required'), /11m/);
});

test('uk dates reject impossible days', () => {
  assert.deepEqual(parseUkDate('04/12/2026'), { day: 4, month: 12, year: 2026 });
  assert.deepEqual(parseUkDate('04/12/26'), { day: 4, month: 12, year: 2026 });
  assert.deepEqual(parseUkDate('04/12/99'), { day: 4, month: 12, year: 1999 });
  assert.equal(parseUkDate('31/02/26'), null);
  assert.equal(parseUkDate('31/02/2026'), null);
  assert.equal(parseUkDate('2026-12-04'), null);
  assert.equal(parseUkDate(''), null);
});

test('passive fire requires the fire-stopping answers and saves the job type', () => {
  const missing = validateJobDraft({ jobType: 'passive-fire', values: draft('passive-fire', { name: 'Riser' }) });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.errors.name, undefined);
    assert.match(missing.errors.siteAddress, /address/i);
    assert.match(missing.errors.postcode, /postcode/i);
    assert.match(missing.errors.buildingType, /building type/i);
    assert.match(missing.errors.higherRiskBuilding, /higher-risk/i);
    assert.match(missing.errors.certificationScheme, /scheme/i);
  }

  const addressOnly = validateJobDraft({
    jobType: 'passive-fire',
    values: validPassiveFire({ siteAddress: 'SW1A 1AA' }),
  });
  assert.equal(addressOnly.ok, false);
  if (!addressOnly.ok) {
    assert.match(addressOnly.errors.siteAddress, /address/i);
  }

  const noPostcode = validateJobDraft({
    jobType: 'passive-fire',
    values: validPassiveFire({ postcode: '' }),
  });
  assert.equal(noPostcode.ok, false);
  if (!noPostcode.ok) {
    assert.match(noPostcode.errors.postcode, /postcode/i);
  }

  const saved = validateJobDraft({
    jobType: 'passive-fire',
    values: validPassiveFire({ certificationSchemeName: 'leftover', higherRiskBuilding: 'no' }),
  });
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.project.jobType, 'passive-fire');
    assert.equal(saved.project.projectMode, 'compliance');
    assert.equal(saved.project.siteName, 'Block B');
    assert.equal(saved.project.siteAddress, '1 High Street, London, SW1A 1AA');
    const shortDate = validateJobDraft({
      jobType: 'passive-fire',
      values: validPassiveFire({ startDate: '04/12/26' }),
    });
    assert.equal(shortDate.ok, true);
    if (shortDate.ok) {
      assert.equal(shortDate.project.startDate, '04/12/2026');
    }
    assert.equal(saved.project.jobDetails.higherRiskBuilding, false);
    assert.equal(saved.project.jobDetails.certificationScheme, 'FIRAS');
    assert.equal(saved.project.jobDetails.certificationSchemeName, undefined);
    assert.equal('endDate' in saved.project, false);
    const record = newProjectRecord(saved.project, 'user-1');
    assert.equal(record.userId, 'user-1');
    assert.equal(record.status, 'active');
    assert.equal(record.jobType, 'passive-fire');
  }
});

test('another certification scheme needs a name', () => {
  const missing = validateJobDraft({
    jobType: 'passive-fire',
    values: validPassiveFire({ certificationScheme: 'other', certificationSchemeName: '' }),
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.match(missing.errors.certificationSchemeName, /scheme name/i);
  }

  const saved = validateJobDraft({
    jobType: 'passive-fire',
    values: validPassiveFire({ certificationScheme: 'other', certificationSchemeName: 'BM TRADA' }),
  });
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.project.jobDetails.certificationScheme, 'other');
    assert.equal(saved.project.jobDetails.certificationSchemeName, 'BM TRADA');
  }
});

test('fire door frequency is saved from the door type and height', () => {
  const base = {
    name: 'Door 4',
    siteAddress: '4 Oak Street, Manchester',
    postcode: 'M1 1AE',
    startDate: '01/03/2026',
    buildingType: 'purpose-built-flat',
    responsiblePerson: 'Alex Morgan',
    inspectionType: 'inspection',
  };
  const communal = validateJobDraft({
    jobType: 'fire-doors',
    values: draft('fire-doors', { ...base, buildingHeightMetres: '6', doorLocation: 'communal' }),
  });
  assert.equal(communal.ok, true);
  if (communal.ok) {
    assert.equal(communal.project.jobType, 'fire-doors');
    assert.equal(communal.project.jobDetails.buildingHeightMetres, 6);
    assert.equal(communal.project.jobDetails.checkFrequency, 'quarterly');
    assert.equal(communal.project.jobDetails.responsiblePerson, 'Alex Morgan');
  }

  const atThreshold = validateJobDraft({
    jobType: 'fire-doors',
    values: draft('fire-doors', { ...base, buildingHeightMetres: '11', doorLocation: 'flat-entrance' }),
  });
  assert.equal(atThreshold.ok, true);
  if (atThreshold.ok) {
    assert.equal(atThreshold.project.jobDetails.checkFrequency, 'not-required');
  }

  const above = validateJobDraft({
    jobType: 'fire-doors',
    values: draft('fire-doors', { ...base, buildingHeightMetres: '11,5', doorLocation: 'flat-entrance' }),
  });
  assert.equal(above.ok, true);
  if (above.ok) {
    assert.equal(above.project.jobDetails.buildingHeightMetres, 11.5);
    assert.equal(above.project.jobDetails.checkFrequency, 'annual');
  }
  assert.equal(
    previewFireDoorFrequency({ buildingHeightMetres: '12', doorLocation: 'flat-entrance' }),
    'annual',
  );

  const otherDoor = validateJobDraft({
    jobType: 'fire-doors',
    values: draft('fire-doors', {
      ...base,
      buildingHeightMetres: '',
      doorLocation: 'other',
      doorLocationDetail: 'Kitchen door',
    }),
  });
  assert.equal(otherDoor.ok, true);
  if (otherDoor.ok) {
    assert.equal(otherDoor.project.jobDetails.doorLocation, 'other');
    assert.equal(otherDoor.project.jobDetails.doorLocationDetail, 'Kitchen door');
    assert.equal(otherDoor.project.jobDetails.checkFrequency, 'not-required');
    assert.equal(otherDoor.project.jobDetails.buildingHeightMetres, undefined);
  }
  const otherMissing = validateJobDraft({
    jobType: 'fire-doors',
    values: draft('fire-doors', { ...base, doorLocation: 'other', doorLocationDetail: '' }),
  });
  assert.equal(otherMissing.ok, false);
  if (!otherMissing.ok) {
    assert.match(otherMissing.errors.doorLocationDetail, /door/i);
  }
});

test("Awaab's Law stores the hazards, the urgency, and when the landlord became aware", () => {
  const missing = validateJobDraft({
    jobType: 'awaabs-law',
    values: draft('awaabs-law', {
      name: 'Flat 2 damp',
      siteAddress: '2 River Court, Leeds',
      postcode: 'LS1 4AP',
      startDate: '02/11/2026',
      landlord: 'River Housing',
      awarenessDate: '',
      awarenessTime: '',
    }),
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.match(missing.errors.awarenessDate, /aware/i);
    assert.match(missing.errors.hazard, /hazard/i);
    assert.match(missing.errors.hazards, /hazard/i);
  }

  const saved = validateJobDraft({
    jobType: 'awaabs-law',
    values: draft('awaabs-law', {
      name: 'Flat 2 damp',
      siteAddress: '2 River Court, Leeds',
      postcode: 'LS1 4AP',
      startDate: '02/11/2026',
      landlord: 'River Housing',
      propertyReference: '100023456789',
      awarenessDate: '28/10/2026',
      hazards: 'excess-cold,damp-mould,damp-mould',
      hazard: 'emergency',
      vulnerableOccupants: 'yes',
    }),
  });
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.project.jobType, 'awaabs-law');
    assert.equal(saved.project.jobDetails.landlord, 'River Housing');
    assert.equal(saved.project.jobDetails.hazard, 'emergency');
    assert.equal(saved.project.jobDetails.vulnerableOccupants, true);
    assert.equal(saved.project.jobDetails.awarenessDate, '28/10/2026');
    assert.equal(saved.project.jobDetails.awarenessTime, '12:00');
    assert.deepEqual(saved.project.jobDetails.hazards, ['excess-cold', 'damp-mould']);
  }
});

test('electrical and gas jobs save their own fields', () => {
  const electrical = validateJobDraft({
    jobType: 'electrical',
    values: draft('electrical', {
      name: 'Consumer unit',
      siteAddress: '8 Mill Lane, Bristol',
      postcode: 'BS1 4QA',
      startDate: '04/12/2026',
      electricalJobType: 'eicr',
      propertyType: 'hmo',
      certificationBody: 'NICEIC',
    }),
  });
  assert.equal(electrical.ok, true);
  if (electrical.ok) {
    assert.equal(electrical.project.jobType, 'electrical');
    assert.equal(electrical.project.jobDetails.electricalJobType, 'eicr');
    assert.equal(electrical.project.jobDetails.propertyType, 'hmo');
    assert.equal(electrical.project.jobDetails.certificationBody, 'NICEIC');
    assert.equal(electrical.project.projectMode, 'compliance');
  }

  const gasMissingLandlord = validateJobDraft({
    jobType: 'gas',
    values: draft('gas', {
      name: 'Boiler',
      siteAddress: '9 Gas Street, Birmingham',
      postcode: 'B1 1LT',
      startDate: '04/12/2026',
      gasJobType: 'landlord-check',
      gasSafeNumber: '123456',
    }),
  });
  assert.equal(gasMissingLandlord.ok, false);
  if (!gasMissingLandlord.ok) {
    assert.match(gasMissingLandlord.errors.landlord, /landlord/i);
  }

  const gasBadNumber = validateJobDraft({
    jobType: 'gas',
    values: draft('gas', {
      name: 'Boiler',
      siteAddress: '9 Gas Street, Birmingham',
      postcode: 'B1 1LT',
      startDate: '04/12/2026',
      gasJobType: 'service',
      gasSafeNumber: '12',
    }),
  });
  assert.equal(gasBadNumber.ok, false);
  if (!gasBadNumber.ok) {
    assert.match(gasBadNumber.errors.gasSafeNumber, /Gas Safe/);
  }

  const gasService = validateJobDraft({
    jobType: 'gas',
    values: draft('gas', {
      name: 'Boiler',
      siteAddress: '9 Gas Street, Birmingham',
      postcode: 'B1 1LT',
      startDate: '04/12/2026',
      gasJobType: 'service',
      gasSafeNumber: '123 456',
    }),
  });
  assert.equal(gasService.ok, true);
  if (gasService.ok) {
    assert.equal(gasService.project.jobType, 'gas');
    assert.equal(gasService.project.jobDetails.gasJobType, 'service');
    assert.equal(gasService.project.jobDetails.gasSafeNumber, '123456');
    assert.equal(gasService.project.jobDetails.landlord, undefined);
  }
});

test('Quick Log can be saved with nothing filled in', () => {
  const blank = validateJobDraft({
    jobType: 'quick-log',
    values: draft('quick-log', { siteAddress: '', jobReference: '', startDate: '', loggedTime: '' }),
  });
  assert.equal(blank.ok, true);
  if (blank.ok) {
    assert.equal(blank.project.jobType, 'quick-log');
    assert.equal(blank.project.projectMode, 'quick');
    assert.equal(blank.project.name, 'Quick Log');
    assert.equal(blank.project.startDate, '');
    assert.equal(blank.project.jobDetails.loggedTime, undefined);
  }

  const noted = validateJobDraft({
    jobType: 'quick-log',
    values: draft('quick-log', {
      siteAddress: 'Side gate',
      jobReference: 'QL-4',
      startDate: '04/12/2026',
      loggedTime: '18:05',
    }),
  });
  assert.equal(noted.ok, true);
  if (noted.ok) {
    assert.equal(noted.project.name, 'Side gate');
    assert.equal(noted.project.siteAddress, 'Side gate');
    assert.equal(noted.project.jobReference, 'QL-4');
    assert.equal(noted.project.startDate, '04/12/2026');
    assert.equal(noted.project.jobDetails.loggedTime, '18:05');
    assert.equal(noted.project.projectMode, 'quick');
  }

  const badTime = validateJobDraft({
    jobType: 'quick-log',
    values: draft('quick-log', { loggedTime: '25:00' }),
  });
  assert.equal(badTime.ok, false);
  if (!badTime.ok) {
    assert.match(badTime.errors.loggedTime, /HH:MM/);
  }
});
