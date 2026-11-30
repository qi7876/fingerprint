export const STORAGE_SCHEMA_VERSION = 2 as const

export const createDefaultSettings = (): FingerprintSettings => ({
  ipEnabled: false,
  autoTimezone: true,
  autoLanguages: true,
  webrtcProtection: false,
  fastInject: false,
})

type RawStorage = {
  schemaVersion?: number
  settings?: Partial<FingerprintSettings> & { webrtcEnabled?: boolean }
  ipInfo?: IpInfo
}

export const migrateStorage = (raw: RawStorage): ExtensionStorage | undefined => {
  if (raw.settings == null) return undefined
  const defaults = createDefaultSettings()

  if (raw.schemaVersion === STORAGE_SCHEMA_VERSION) {
    return {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      settings: {
        ipEnabled: raw.settings.ipEnabled ?? defaults.ipEnabled,
        autoTimezone: raw.settings.autoTimezone ?? defaults.autoTimezone,
        autoLanguages: raw.settings.autoLanguages ?? defaults.autoLanguages,
        webrtcProtection: raw.settings.webrtcProtection ?? defaults.webrtcProtection,
        fastInject: raw.settings.fastInject ?? defaults.fastInject,
      },
      ipInfo: raw.ipInfo,
    }
  }

  if (raw.schemaVersion === 1) {
    const webrtcProtection = raw.settings.webrtcProtection ?? (
      raw.settings.webrtcEnabled === undefined
        ? defaults.webrtcProtection
        : !raw.settings.webrtcEnabled
    )
    return {
      schemaVersion: STORAGE_SCHEMA_VERSION,
      settings: {
        ipEnabled: raw.settings.ipEnabled ?? defaults.ipEnabled,
        autoTimezone: raw.settings.autoTimezone ?? defaults.autoTimezone,
        autoLanguages: raw.settings.autoLanguages ?? defaults.autoLanguages,
        webrtcProtection,
        fastInject: raw.settings.fastInject ?? defaults.fastInject,
      },
      ipInfo: raw.ipInfo,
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

export const createInjectionConfig = ({ settings, ipInfo }: ExtensionStorage): InjectionConfig => ({
  disableWebRtc: settings.webrtcProtection,
  languages: settings.ipEnabled && settings.autoLanguages && ipInfo?.languages.length
    ? ipInfo.languages
    : undefined,
  timezone: settings.ipEnabled && settings.autoTimezone
    ? ipInfo?.timezone
    : undefined,
})

export const injectionConfigsEqual = (left: InjectionConfig, right: InjectionConfig): boolean => (
  left.disableWebRtc === right.disableWebRtc
  && left.timezone === right.timezone
  && left.languages?.length === right.languages?.length
  && left.languages?.every((language, index) => language === right.languages?.[index]) !== false
)
