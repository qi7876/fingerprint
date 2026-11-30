type FingerprintSettings = {
  ipEnabled: boolean
  autoTimezone: boolean
  autoLanguages: boolean
  webrtcProtection: boolean
  fastInject: boolean
}

type IpInfo = {
  ip: string
  countryCode: string
  timezone: string
  languages: string[]
  updatedAt: number
}

type ExtensionStorage = {
  schemaVersion: 2
  settings: FingerprintSettings
  ipInfo?: IpInfo
}

type InjectionConfig = {
  disableWebRtc: boolean
  languages?: readonly string[]
  timezone?: string
}

type WebRtcPolicyStatus = {
  available: boolean
  controlled: boolean
  levelOfControl?: string
  value?: string
}
