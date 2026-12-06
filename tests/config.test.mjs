import test from 'node:test'
import assert from 'node:assert/strict'

import {
  STORAGE_SCHEMA_VERSION,
  createDefaultSettings,
  createInjectionConfig,
  formatAcceptLanguage,
  injectionConfigsEqual,
  migrateStorage,
  normalizeSettings,
  parseLanguages,
  parseTimezone,
} from '../src/config.ts'

test('the schema starts with all top-level modules off by default', () => {
  assert.equal(STORAGE_SCHEMA_VERSION, 3)
  assert.deepEqual(createDefaultSettings(), {
    ipEnabled: false,
    timezoneEnabled: true,
    languagesEnabled: true,
    timezone: '',
    languages: [],
    webrtcProtection: false,
    fastInject: false,
  })
})

test('storage migration upgrades v1 and v2 storage into v3 manual-editable settings', () => {
  const legacyIpInfo = {
    ip: '203.0.113.1',
    countryCode: 'US',
    timezone: 'America/New_York',
    languages: ['en-US', 'en'],
    updatedAt: 1,
  }

  assert.deepEqual(
    migrateStorage({
      schemaVersion: 1,
      settings: {
        ipEnabled: true,
        autoTimezone: true,
        autoLanguages: false,
        webrtcEnabled: false,
        fastInject: true,
      },
      ipInfo: legacyIpInfo,
    }),
    {
      schemaVersion: 3,
      settings: {
        ipEnabled: true,
        timezoneEnabled: true,
        languagesEnabled: false,
        timezone: 'America/New_York',
        languages: ['en-US', 'en'],
        webrtcProtection: true,
        fastInject: true,
      },
      ipInfo: {
        ip: '203.0.113.1',
        countryCode: 'US',
        updatedAt: 1,
      },
    },
  )

  assert.deepEqual(
    migrateStorage({
      schemaVersion: 2,
      settings: {
        ipEnabled: true,
        autoTimezone: false,
        autoLanguages: true,
        webrtcProtection: true,
        fastInject: false,
      },
      ipInfo: legacyIpInfo,
    }),
    {
      schemaVersion: 3,
      settings: {
        ipEnabled: true,
        timezoneEnabled: false,
        languagesEnabled: true,
        timezone: 'America/New_York',
        languages: ['en-US', 'en'],
        webrtcProtection: true,
        fastInject: false,
      },
      ipInfo: {
        ip: '203.0.113.1',
        countryCode: 'US',
        updatedAt: 1,
      },
    },
  )

  assert.deepEqual(
    migrateStorage({
      schemaVersion: 3,
      settings: {
        ipEnabled: true,
        timezoneEnabled: true,
        languagesEnabled: true,
        timezone: 'Asia/Tokyo',
        languages: ['ja-JP', 'ja'],
        webrtcProtection: false,
        fastInject: false,
      },
    }),
    {
      schemaVersion: 3,
      settings: {
        ipEnabled: true,
        timezoneEnabled: true,
        languagesEnabled: true,
        timezone: 'Asia/Tokyo',
        languages: ['ja-JP', 'ja'],
        webrtcProtection: false,
        fastInject: false,
      },
      ipInfo: undefined,
    },
  )

  assert.equal(
    migrateStorage({
      schemaVersion: 1,
      settings: { webrtcEnabled: true },
    })?.settings.webrtcProtection,
    false,
  )

  assert.equal(migrateStorage({ schemaVersion: 99, settings: {} }), undefined)
})

test('timezone and language parsers validate and canonicalize manual input', () => {
  assert.deepEqual(parseTimezone(''), { ok: true, value: '' })
  assert.deepEqual(parseTimezone('   '), { ok: true, value: '' })
  assert.deepEqual(parseTimezone(' america/new_york '), { ok: true, value: 'America/New_York' })
  assert.deepEqual(parseTimezone('UTC'), { ok: true, value: 'UTC' })
  assert.equal(parseTimezone('Invalid/Zone').ok, false)

  assert.deepEqual(parseLanguages(''), { ok: true, value: [] })
  assert.deepEqual(parseLanguages('  '), { ok: true, value: [] })
  assert.deepEqual(
    parseLanguages('zh-cn, zh， en-us, ZH-CN, '),
    { ok: true, value: ['zh-CN', 'zh', 'en-US'] },
  )
  assert.equal(parseLanguages('en_US').ok, false)
  assert.equal(parseLanguages('en-US;q=0.9').ok, false)
  assert.equal(parseLanguages('123').ok, false)

  const normalized = normalizeSettings({
    ipEnabled: true,
    timezone: 'asia/shanghai',
    languages: ['zh-cn', 'zh'],
  })
  assert.equal(normalized.ok, true)
  if (normalized.ok) {
    assert.equal(normalized.value.timezone, 'Asia/Shanghai')
    assert.deepEqual(normalized.value.languages, ['zh-CN', 'zh'])
  }
  assert.equal(normalizeSettings({ timezone: 'Not/A_Zone' }).ok, false)
  assert.equal(normalizeSettings({ languages: ['bad_tag'] }).ok, false)
})

test('Accept-Language uses descending quality values with a safe floor', () => {
  assert.equal(formatAcceptLanguage([]), '')
  assert.equal(formatAcceptLanguage(['zh-CN', 'zh', 'en-US']), 'zh-CN,zh;q=0.9,en-US;q=0.8')
  assert.match(
    formatAcceptLanguage(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']),
    /l;q=0\.1$/,
  )
})

test('injection config uses active manual or fetched overrides without requiring ipInfo', () => {
  const storage = {
    schemaVersion: 3,
    settings: {
      ...createDefaultSettings(),
      ipEnabled: true,
      timezone: 'America/New_York',
      languages: ['en-US', 'en'],
      webrtcProtection: true,
    },
  }
  const config = createInjectionConfig(storage)

  assert.deepEqual(config, {
    disableWebRtc: true,
    languages: ['en-US', 'en'],
    timezone: 'America/New_York',
  })
  assert.equal(injectionConfigsEqual(config, { ...config }), true)
  assert.equal(injectionConfigsEqual(config, { ...config, timezone: 'UTC' }), false)

  assert.deepEqual(
    createInjectionConfig({
      schemaVersion: 3,
      settings: {
        ...storage.settings,
        timezoneEnabled: false,
        languages: [],
      },
    }),
    {
      disableWebRtc: true,
      languages: undefined,
      timezone: undefined,
    },
  )

  assert.deepEqual(
    createInjectionConfig({
      schemaVersion: 3,
      settings: {
        ...storage.settings,
        ipEnabled: false,
      },
    }),
    {
      disableWebRtc: true,
      languages: undefined,
      timezone: undefined,
    },
  )
})
