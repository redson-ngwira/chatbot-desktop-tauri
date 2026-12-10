// Settings persistence adapter: pure reads/writes over a fake storage,
// honest fallback for missing/corrupt values, and no host claims.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SETTINGS_STORAGE_PREFIX, browserSettingStorage, readSetting, resolveSettingValue,
  settingKey, writeSetting,
} from './storedSetting.ts';
import type { SettingStorage } from './storedSetting.ts';

function fakeStorage(): SettingStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem(key) { return map.get(key) ?? null; },
    setItem(key, value) { map.set(key, value); },
  };
}

describe('storedSetting adapter', () => {
  it('names keys under one versioned prefix', () => {
    assert.equal(settingKey('appearance.wordWrap'), `${SETTINGS_STORAGE_PREFIX}appearance.wordWrap`);
  });

  it('falls back for absent, corrupt and nullish values', () => {
    const storage = fakeStorage();
    assert.equal(readSetting(storage, 'a', true), true);
    storage.map.set(settingKey('a'), '{not json');
    assert.equal(readSetting(storage, 'a', true), true);
    storage.map.set(settingKey('a'), 'null');
    assert.equal(readSetting(storage, 'a', true), true);
    assert.equal(readSetting(null, 'a', 25), 25);
  });

  it('round-trips booleans, numbers, strings, arrays and records', () => {
    const storage = fakeStorage();
    writeSetting(storage, 'bool', false);
    writeSetting(storage, 'num', 0);
    writeSetting(storage, 'str', 'Dark');
    writeSetting(storage, 'arr', ['submit', 'send']);
    writeSetting(storage, 'rec', { sent: true, error: false });
    assert.equal(readSetting(storage, 'bool', true), false);
    assert.equal(readSetting(storage, 'num', 100), 0);
    assert.equal(readSetting(storage, 'str', 'System'), 'Dark');
    assert.deepEqual(readSetting(storage, 'arr', []), ['submit', 'send']);
    assert.deepEqual(readSetting(storage, 'rec', {}), { sent: true, error: false });
  });

  it('keeps ids isolated', () => {
    const storage = fakeStorage();
    writeSetting(storage, 'one', 1);
    writeSetting(storage, 'two', 2);
    assert.equal(readSetting(storage, 'one', 0), 1);
    assert.equal(readSetting(storage, 'two', 0), 2);
  });

  it('ignores storage that throws on read or write', () => {
    const broken: SettingStorage = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('quota'); },
    };
    assert.equal(readSetting(broken, 'a', 'fallback'), 'fallback');
    assert.doesNotThrow(() => writeSetting(broken, 'a', 'value'));
  });

  it('has no DOM storage in a node test environment', () => {
    assert.equal(browserSettingStorage(), null);
  });

  it('setter accepts a plain value or an updater function', () => {
    assert.equal(resolveSettingValue(true, false), false);
    assert.equal(resolveSettingValue(true, (prev) => !prev), false);
    assert.deepEqual(resolveSettingValue(['a'], (prev) => [...prev, 'b']), ['a', 'b']);
    assert.deepEqual(
      resolveSettingValue<Record<string, boolean>>({ a: true }, (prev) => ({ ...prev, b: false })),
      { a: true, b: false },
    );
    assert.equal(resolveSettingValue(25, (prev) => prev + 1), 26);
  });
});
