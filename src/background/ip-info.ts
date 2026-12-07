import { fetchIpData } from '@/api/ip'
import countryLanguages from '@/data/country_languages.json'
import { getStorage, replaceAndSynchronizeStorage } from './storage'

export const refreshIp = async (): Promise<ExtensionStorage> => {
  const current = await getStorage()
  if (!current.settings.ipEnabled) return current

  const data = await fetchIpData()
  const languages = (countryLanguages as Record<string, string[]>)[data.countryCode] ?? []
  const next: ExtensionStorage = {
    ...current,
    settings: {
      ...current.settings,
      timezone: data.timezone,
      languages,
    },
    ipInfo: {
      ip: data.query,
      countryCode: data.countryCode,
      updatedAt: Date.now(),
    },
  }
  return replaceAndSynchronizeStorage(current, next)
}
