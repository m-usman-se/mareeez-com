import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ageSexError, dateError, emailError, normalizePakistaniCnic, normalizePakistaniPhone,
  numberError, passwordError, personNameError, validateMedicineRows, validateVitals,
} from '../src/utils/validation.js';
import { rejectMongoOperators } from '../src/middleware/sanitize.js';

test('person names allow only the supported characters and require two letters', () => {
  assert.equal(personNameError('Aisha Khan'), '');
  assert.notEqual(personNameError('A'), '');
  assert.notEqual(personNameError('Aisha2'), '');
  assert.notEqual(personNameError('Aisha@Khan'), '');
});

test('Pakistani phone and CNIC values are exact length and normalized', () => {
  assert.equal(normalizePakistaniPhone('0300-1234567'), '03001234567');
  assert.equal(normalizePakistaniPhone('030012345678'), null);
  assert.equal(normalizePakistaniPhone('+923001234567'), null);
  assert.equal(normalizePakistaniCnic('35202-1234567-1'), '3520212345671');
  assert.equal(normalizePakistaniCnic('35202123456712'), null);
});

test('email, password, number, and date validators reject invalid boundaries', () => {
  assert.equal(emailError('doctor@example.pk'), '');
  assert.notEqual(emailError('doctor@@example.pk'), '');
  assert.equal(passwordError('strong-pass-1'), '');
  assert.notEqual(passwordError('   '), '');
  assert.notEqual(passwordError('short'), '');
  assert.equal(numberError('130', { min: 0, max: 130, integer: true }), '');
  assert.notEqual(numberError('-1'), '');
  assert.notEqual(numberError('1.5', { integer: true }), '');
  assert.notEqual(numberError('9007199254740992', { integer: true }), '');
  assert.notEqual(numberError('   '), '');
  assert.notEqual(numberError('0x10'), '');
  assert.equal(dateError('2024-02-29'), '');
  assert.notEqual(dateError('2024-02-31'), '');
});

test('vital and medicine validation enforces medical ranges and required rows', () => {
  assert.equal(ageSexError('34Y 4M / M'), '');
  assert.notEqual(ageSexError('131Y / M'), '');
  assert.equal(Object.keys(validateVitals({
    bloodPressure: '120/80', temperatureF: 98.6, pulse: 70, weightKg: 60, bloodSugar: 100,
  }).fieldErrors).length, 0);
  assert.ok(validateVitals({ bloodPressure: '20/300', temperatureF: 111 }).fieldErrors.bloodPressure);
  assert.ok(validateVitals({ temperatureF: 111 }).fieldErrors.temperatureF);
  assert.equal(Object.keys(validateMedicineRows([
    { name: 'Medicine', dosage: '1+0+1', timing: 'After Meal', duration: '5 Days' },
  ])).length, 0);
  assert.ok(validateMedicineRows([{ name: '', dosage: '', timing: 'Invalid', duration: '' }])['medicines.0']);
});

test('request sanitizer rejects nested Mongo operators and permits safe input', () => {
  const invoke = (body) => {
    let statusCode;
    let responseBody;
    let continued = false;
    const response = {
      status(code) { statusCode = code; return this; },
      json(value) { responseBody = value; return this; },
    };
    rejectMongoOperators({ body, query: {}, params: {} }, response, () => { continued = true; });
    return { statusCode, responseBody, continued };
  };
  assert.equal(invoke({ patient: { name: 'Aisha' } }).continued, true);
  const rejected = invoke({ filter: { $ne: null } });
  assert.equal(rejected.statusCode, 400);
  assert.equal(rejected.continued, false);
});
