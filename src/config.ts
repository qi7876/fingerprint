export const STORAGE_SCHEMA_VERSION = 3 as const

export const createDefaultSettings = (): FingerprintSettings => ({
  ipEnabled: false,
  timezoneEnabled: true,
  languagesEnabled: true,
  timezone: '',
  languages: [],
  webrtcProtection: false,
  fastInject: false,
})

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string }

export const parseTimezone = (input: string): ParseResult<string> => {
  const trimmed = input.trim()
  if (trimmed === '') return { ok: true, value: '' }
  try {
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
      .resolvedOptions()
      .timeZone
    return { ok: true, value: resolved }
  } catch {
    return { ok: false, message: `Invalid timezone: "${trimmed}".` }
  }
}

export const parseLanguages = (input: string | readonly string[]): ParseResult<string[]> => {
  const parts = (typeof input === 'string' ? input.split(/[,，]/) : input)
    .map((part) => part.trim())
    .filter((part) => part !== '')

  const result: string[] = []
  const seen = new Set<string>()
  for (const part of parts) {
    let canonical: string | undefined
    try {
      [canonical] = Intl.getCanonicalLocales(part)
    } catch {
      return { ok: false, message: `Invalid language tag: "${part}".` }
    }
    if (canonical == null) {
      return { ok: false, message: `Invalid language tag: "${part}".` }
    }
    if (!seen.has(canonical)) {
      seen.add(canonical)
      result.push(canonical)
    }
  }
  return { ok: true, value: result }
}

export const normalizeSettings = (
  input: Partial<FingerprintSettings>,
): ParseResult<FingerprintSettings> => {
  const defaults = createDefaultSettings()
  const timezone = parseTimezone(typeof input.timezone === 'string' ? input.timezone : defaults.timezone)
  if (!timezone.ok) return timezone

  const languages = parseLanguages(Array.isArray(input.languages) ? input.languages : defaults.languages)
  if (!languages.ok) return languages

  return {
    ok: true,
    value: {
      ipEnabled: input.ipEnabled ?? defaults.ipEnabled,
      timezoneEnabled: input.timezoneEnabled ?? defaults.timezoneEnabled,
      languagesEnabled: input.languagesEnabled ?? defaults.languagesEnabled,
      timezone: timezone.value,
      languages: languages.value,
      webrtcProtection: input.webrtcProtection ?? defaults.webrtcProtection,
      fastInject: input.fastInject ?? defaults.fastInject,
    },
  }
}

type RawIpInfo = {
  ip?: unknown
  countryCode?: unknown
  timezone?: unknown
  languages?: unknown
  updatedAt?: unknown
}

type RawSettings = Partial<FingerprintSettings> & {
  autoTimezone?: boolean
  autoLanguages?: boolean
  webrtcEnabled?: boolean
}

type RawStorage = {
  schemaVersion?: number
  settings?: RawSettings
  ipInfo?: RawIpInfo
}

const migrateIpInfo = (raw?: RawIpInfo): IpInfo | undefined => {
  if (
    raw == null
    || typeof raw.ip !== 'string'
    || typeof raw.countryCode !== 'string'
    || typeof raw.updatedAt !== 'number'
  ) {
    return undefined
  }
  return {
    ip: raw.ip,
    countryCode: raw.countryCode,
    updatedAt: raw.updatedAt,
  }
}

const safeTimezone = (value: unknown): string => {
  if (typeof value !== 'string') return ''
  const parsed = parseTimezone(value)
  return parsed.ok ? parsed.value : ''
}

const safeLanguages = (value: unknown): string[] => {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === 'string')) {
    return []
  }
  const parsed = parseLanguages(value)
  return parsed.ok ? parsed.value : []
}

export const migrateStorage = (raw: RawStorage): ExtensionStorage | undefined => {
  if (raw.settings == null) return undefined
  const defaults = createDefaultSettings()
  const ipInfo = migrateIpInfo(raw.ipInfo)

  if (raw.schemaVersion === STORAGE_SCHEMA_VERSION) {
    return {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      settings: {
        ipEnabled: raw.settings.ipEnabled ?? defaults.ipEnabled,
        timezoneEnabled: raw.settings.timezoneEnabled ?? defaults.timezoneEnabled,
        languagesEnabled: raw.settings.languagesEnabled ?? defaults.languagesEnabled,
        timezone: safeTimezone(raw.settings.timezone),
        languages: safeLanguages(raw.settings.languages),
        webrtcProtection: raw.settings.webrtcProtection ?? defaults.webrtcProtection,
        fastInject: raw.settings.fastInject ?? defaults.fastInject,
      },
      ipInfo,
    }
  }

  if (raw.schemaVersion === 2 || raw.schemaVersion === 1) {
    const webrtcProtection = raw.schemaVersion === 1
      ? raw.settings.webrtcProtection ?? (
        raw.settings.webrtcEnabled === undefined
          ? defaults.webrtcProtection
          : !raw.settings.webrtcEnabled
      )
      : raw.settings.webrtcProtection ?? defaults.webrtcProtection

    return {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      settings: {
        ipEnabled: raw.settings.ipEnabled ?? defaults.ipEnabled,
        timezoneEnabled: raw.settings.timezoneEnabled ?? raw.settings.autoTimezone ?? defaults.timezoneEnabled,
        languagesEnabled: raw.settings.languagesEnabled ?? raw.settings.autoLanguages ?? defaults.languagesEnabled,
        timezone: safeTimezone(raw.settings.timezone ?? raw.ipInfo?.timezone),
        languages: safeLanguages(raw.settings.languages ?? raw.ipInfo?.languages),
        webrtcProtection,
        fastInject: raw.settings.fastInject ?? defaults.fastInject,
      },
      ipInfo,
    }
  }

  return undefined
}

export const formatAcceptLanguage = (languages: readonly string[]): string => {
  const [primary, ...remaining] = languages
  if (primary == null) return ''
  return [primary, ...remaining.map((language, index) => (
    `${language};q=${Math.max(0.1, 0.9 - index * 0.1).toFixed(1)}`
  ))].join(',')
}

export const createInjectionConfig = ({ settings }: ExtensionStorage): InjectionConfig => ({
  disableWebRtc: settings.webrtcProtection,
  languages: settings.ipEnabled && settings.languagesEnabled && settings.languages.length > 0
    ? settings.languages
    : undefined,
  timezone: settings.ipEnabled && settings.timezoneEnabled && settings.timezone !== ''
    ? settings.timezone
    : undefined,
})

export const injectionConfigsEqual = (left: InjectionConfig, right: InjectionConfig): boolean => (
  left.disableWebRtc === right.disableWebRtc
  && left.timezone === right.timezone
  && left.languages?.length === right.languages?.length
  && left.languages?.every((language, index) => language === right.languages?.[index]) !== false
)
