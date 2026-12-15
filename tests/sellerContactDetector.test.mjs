import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePhoneDigits,
  isSellerEmail,
  isSellerPhone,
  detectSellerContactInClient,
} from '../src/features/clients/utils/sellerContactDetector.js';

test('normalizes Peru mobile formats with spaces or +51 prefix', () => {
  assert.equal(normalizePhoneDigits('963 108 726'), '963108726');
  assert.equal(normalizePhoneDigits('+51 963 108 726'), '963108726');
  assert.equal(normalizePhoneDigits('51923936357'), '923936357');
});

test('detects internal @autopartes.pe and personal seller emails', () => {
  assert.equal(isSellerEmail('ventas541@autopartes.pe'), true);
  assert.equal(isSellerEmail('AJERI@AUTOPARTES.PE'), true);
  assert.equal(isSellerEmail('galcas1944@hotmail.com'), true);
  assert.equal(isSellerEmail('wilsonramirezvillanueva@hotmail.com'), true);
  assert.equal(isSellerEmail('cliente.real@gmail.com'), false);
  assert.equal(isSellerEmail(''), false);
});

test('detects repeated seller phones and ignores real customer phones', () => {
  assert.equal(isSellerPhone('963 108 726'), true);
  assert.equal(isSellerPhone('979568074'), true);
  assert.equal(isSellerPhone('933222343'), true);
  assert.equal(isSellerPhone('987654321'), false);
});

test('flags client with seller email or phone across root or raw fields', () => {
  const res = detectSellerContactInClient({
    CardCode: 'CL20601234567',
    raw: {
      CardCode: 'CL20601234567',
      EmailAddress: 'ventas541@autopartes.pe',
      Cellular: '963 108 726',
    },
  });
  assert.equal(res.hasSellerData, true);
  assert.equal(res.hasSellerEmail, true);
  assert.equal(res.hasSellerPhone, true);
  assert.deepEqual(res.matchedPhones.map((p) => p.normalized), ['963108726']);
});

test('flags client when seller phone is stored in Phone1 instead of Cellular', () => {
  const res = detectSellerContactInClient({
    CardCode: 'CL20609999999',
    Phone1: '923936357',
    Cellular: '',
    EmailAddress: 'compras@tallercliente.pe',
  });
  assert.equal(res.hasSellerData, true);
  assert.equal(res.hasSellerEmail, false);
  assert.equal(res.hasSellerPhone, true);
});

test('does not flag personal BP records of the sellers themselves or temporary clients', () => {
  assert.equal(
    detectSellerContactInClient({
      CardCode: 'CL47711046',
      Cellular: '963 108 726',
      EmailAddress: 'manuel.azm@hotmail.com',
    }).hasSellerData,
    false
  );
  assert.equal(
    detectSellerContactInClient({
      CardCode: 'CL-TEMP-12',
      EmailAddress: 'ventas541@autopartes.pe',
    }).hasSellerData,
    false
  );
});

test('does not flag clean client contact records', () => {
  const res = detectSellerContactInClient({
    CardCode: 'CL20555555555',
    EmailAddress: 'contacto@repuestoslima.com',
    Cellular: '987654321',
    Phone1: '014445555',
  });
  assert.equal(res.hasSellerData, false);
});
