import test from 'node:test'
import assert from 'node:assert/strict'

import {
  STORAGE_SCHEMA_VERSION,
  createDefaultSettings,
  createInjectionConfig,
  formatAcceptLanguage,
  injectionConfigsEqual,
  migrateStorage,
} from '../src/config.ts'

test('the schema starts with all top-level modules off by default', () => {
  assert.equal(STORAGE_SCHEMA_VERSION, 2)
  assert.deepEqual(createDefaultSettings(), {
    ipEnabled: false,
    autoTimezone: true,
    autoLanguages: true,
    webrtcProtection: false,
    fastInject: false,
  })
})

test('storage migration converts v1 inverted webrtcEnabled into v2 webrtcProtection', () => {
  const ipInfo = {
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
      ipInfo,
    }),
    {
      schemaVersion: 2,
      settings: {
        ipEnabled: true,
        autoTimezone: true,
        autoLanguages: false,
        webrtcProtection: true,
        fastInject: true,
      },
      ipInfo,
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

test('Accept-Language uses descending quality values with a safe floor', () => {
  assert.equal(formatAcceptLanguage([]), '')
  assert.equal(formatAcceptLanguage(['zh-CN', 'zh', 'en-US']), 'zh-CN,zh;q=0.9,en-US;q=0.8')
  assert.match(
    formatAcceptLanguage(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l']),
    /l;q=0\.1$/,
  )
})

test('injection config contains only active page overrides', () => {
  const storage = {
    schemaVersion: 2,
    settings: {
      ...createDefaultSettings(),
      ipEnabled: true,
      webrtcProtection: true,
    },
    ipInfo: {
      ip: '203.0.113.1',
      countryCode: 'US',
      timezone: 'America/New_York',
      languages: ['en-US', 'en'],
      updatedAt: 1,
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
})
