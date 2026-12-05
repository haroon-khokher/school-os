'use strict';

const { getDatabaseName, normalizeDatabaseName } = require('../src/config/db');

describe('MongoDB database URI normalization', () => {
  test('normalizes Atlas database names to lowercase', () => {
    const uri = 'mongodb+srv://user:pass@SchoolOS.s2cbed7.mongodb.net/SchoolOS_db?retryWrites=true&w=majority';
    expect(getDatabaseName(uri)).toBe('schoolos_db');
    expect(normalizeDatabaseName(uri)).toBe('mongodb+srv://user:pass@SchoolOS.s2cbed7.mongodb.net/schoolos_db?retryWrites=true&w=majority');
  });

  test('handles already-lowercase local database names', () => {
    const uri = 'mongodb://127.0.0.1:27017/schoolos';
    expect(getDatabaseName(uri)).toBe('schoolos');
    expect(normalizeDatabaseName(uri)).toBe(uri);
  });

  test('supports URIs without a database name', () => {
    expect(getDatabaseName('mongodb+srv://user:pass@cluster.mongodb.net/?retryWrites=true')).toBeNull();
  });
});
