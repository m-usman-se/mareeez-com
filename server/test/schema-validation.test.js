import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { Appointment, Patient, Prescription, StockItem } from '../src/models/index.js';

const objectId = () => new mongoose.Types.ObjectId();

test('patient schema rejects invalid names, phones, ages, and missing gender', async () => {
  const patient = new Patient({
    clinicId: objectId(),
    patientId: 'PAT-2026-0001',
    name: 'Patient7',
    age: 131,
    gender: 'Unknown',
    phone: '030012345678',
  });
  await assert.rejects(patient.validate(), (error) => (
    error.name === 'ValidationError'
    && Boolean(error.errors.name)
    && Boolean(error.errors.age)
    && Boolean(error.errors.gender)
    && Boolean(error.errors.phone)
  ));
});

test('minimal check-in and visit-completion values validate without optional demographics', async () => {
  const patient = new Patient({
    clinicId: objectId(),
    patientId: 'PAT-2026-0002',
    name: 'Aisha Khan',
    phone: '03001234567',
  });
  await assert.doesNotReject(patient.validate());

  const appointment = new Appointment({
    clinicId: objectId(),
    patientName: 'Aisha Khan',
    patientPhone: '03001234567',
    doctorId: objectId(),
    doctorName: 'Dr. Ahmed',
    startsAt: new Date(),
    tokenDate: '2026-06-25',
    tokenNumber: 1,
  });
  await assert.doesNotReject(appointment.validate());
  appointment.status = 'In Consultation';
  await assert.doesNotReject(appointment.validate());
  appointment.status = 'Completed';
  appointment.disposal = 'Admitted';
  await assert.doesNotReject(appointment.validate());
  appointment.disposal = 'Medication Given';
  await assert.rejects(appointment.validate());
});

test('inventory and prescription schemas reject fractional stock and out-of-range vitals', async () => {
  const stockItem = new StockItem({
    clinicId: objectId(),
    itemCode: 'MED-1',
    name: 'Medicine',
    category: 'Medicine',
    unit: 'Tablet',
    quantity: 1.5,
  });
  await assert.rejects(stockItem.validate(), (error) => (
    error.name === 'ValidationError' && Boolean(error.errors.quantity)
  ));

  const prescription = new Prescription({
    clinicId: objectId(),
    doctorId: objectId(),
    createdBy: objectId(),
    vitals: { temperatureF: 111 },
  });
  await assert.rejects(prescription.validate(), (error) => (
    error.name === 'ValidationError' && Boolean(error.errors['vitals.temperatureF'])
  ));
});
