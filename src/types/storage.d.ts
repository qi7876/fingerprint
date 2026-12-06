type FingerprintSettings = {
  ipEnabled: boolean
  timezoneEnabled: boolean
  languagesEnabled: boolean
  timezone: string
  languages: string[]
  webrtcProtection: boolean
  fastInject: boolean
}

type IpInfo = {
  ip: string
  countryCode: string
  updatedAt: number
}

type ExtensionStorage = {
  schemaVersion: 3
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
