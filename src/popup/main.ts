import './index.css'

import { parseLanguages, parseTimezone } from '@/config'
import { requestPermission } from '@/utils/browser'
import { sendToBackground } from '@/utils/message'

const element = <T extends HTMLElement>(id: string): T => {
  const value = document.getElementById(id)
  if (value == null) throw new Error(`Missing popup element: #${id}`)
  return value as T
}

const app = element<HTMLElement>('app')
const status = element<HTMLDivElement>('status')

const ipEnabled = element<HTMLInputElement>('ip-enabled')
const ipBody = element<HTMLElement>('ip-body')
const ipForm = element<HTMLFormElement>('ip-form')
const timezoneEnabled = element<HTMLInputElement>('timezone-enabled')
const timezoneInput = element<HTMLInputElement>('timezone-input')
const timezoneList = element<HTMLDataListElement>('timezone-list')
const languagesEnabled = element<HTMLInputElement>('languages-enabled')
const languagesInput = element<HTMLInputElement>('languages-input')
const refreshButton = element<HTMLButtonElement>('refresh-ip')
const saveButton = element<HTMLButtonElement>('save-ip')

const webrtcProtection = element<HTMLInputElement>('webrtc-protection')
const webrtcNotice = element<HTMLDivElement>('webrtc-notice')

const fastInjectEnabled = element<HTMLInputElement>('fast-inject-enabled')

const infoFields = {
  ip: element<HTMLElement>('ip-value'),
  country: element<HTMLElement>('country-value'),
  updated: element<HTMLElement>('updated-value'),
}

let storage: ExtensionStorage | undefined
let webrtcPolicyStatus: WebRtcPolicyStatus | undefined
let isFetching = false

const formatLanguages = (languages: readonly string[]): string => languages.join(', ')

const populateTimezoneList = (): void => {
  if (typeof Intl.supportedValuesOf !== 'function') return
  const supported = Intl.supportedValuesOf('timeZone')
  const values = supported.includes('UTC') ? supported : ['UTC', ...supported]
  const fragment = document.createDocumentFragment()
  for (const value of values) {
    const option = document.createElement('option')
    option.value = value
    fragment.append(option)
  }
  timezoneList.append(fragment)
}

const setStatus = (message?: string, kind: 'error' | 'warning' = 'error'): void => {
  status.hidden = message == null
  status.textContent = message ?? ''
  status.classList.toggle('warning', kind === 'warning')
}

const renderWebRtcNotice = (enabled: boolean): void => {
  if (!enabled || webrtcPolicyStatus == null || !webrtcPolicyStatus.available || webrtcPolicyStatus.controlled) {
    webrtcNotice.hidden = true
    webrtcNotice.textContent = ''
    return
  }
  webrtcNotice.hidden = false
  webrtcNotice.textContent = webrtcPolicyStatus.levelOfControl === 'controlled_by_other_extensions'
    ? 'Another extension controls Chrome\'s WebRTC network policy. Page API blocking is still active.'
    : 'Browser policy restricts Chrome\'s WebRTC network setting. Page API blocking is still active.'
}

const hasUnsavedInputs = (): boolean => {
  if (storage == null) return false
  return (
    timezoneInput.value !== storage.settings.timezone
    || languagesInput.value !== formatLanguages(storage.settings.languages)
  )
}

const updateActionButtons = (): void => {
  const enabled = storage?.settings.ipEnabled === true
  refreshButton.disabled = !enabled || isFetching
  saveButton.disabled = !enabled || isFetching || !hasUnsavedInputs()
}

const render = (next: ExtensionStorage, syncInputs = false): void => {
  storage = next
  const { settings, ipInfo } = next

  ipEnabled.checked = settings.ipEnabled
  timezoneEnabled.checked = settings.timezoneEnabled
  languagesEnabled.checked = settings.languagesEnabled
  webrtcProtection.checked = settings.webrtcProtection
  fastInjectEnabled.checked = settings.fastInject

  ipBody.dataset.disabled = String(!settings.ipEnabled)
  timezoneEnabled.disabled = !settings.ipEnabled
  timezoneInput.disabled = !settings.ipEnabled || !settings.timezoneEnabled
  languagesEnabled.disabled = !settings.ipEnabled
  languagesInput.disabled = !settings.ipEnabled || !settings.languagesEnabled

  if (syncInputs) {
    timezoneInput.value = settings.timezone
    languagesInput.value = formatLanguages(settings.languages)
  }

  renderWebRtcNotice(settings.webrtcProtection)

  infoFields.ip.textContent = ipInfo?.ip || '--'
  infoFields.country.textContent = ipInfo?.countryCode || '--'
  infoFields.updated.textContent = ipInfo == null
    ? '--'
    : new Date(ipInfo.updatedAt).toLocaleString('en-US')

  updateActionButtons()
  app.setAttribute('aria-busy', 'false')
}

const refreshWebRtcStatus = async (): Promise<void> => {
  try {
    webrtcPolicyStatus = await sendToBackground({ type: 'webrtc.status' })
    if (storage != null) renderWebRtcNotice(storage.settings.webrtcProtection)
  } catch {
    // Keep the popup usable even if status lookup fails.
  }
}

const saveSettings = async (
  patch: Partial<FingerprintSettings>,
  syncInputs = false,
): Promise<boolean> => {
  if (storage == null) return false
  setStatus()
  try {
    const settings = { ...storage.settings, ...patch }
    const result = await sendToBackground({ type: 'settings.set', settings })
    if (result.ok) {
      render(result.storage, syncInputs)
      return true
    }
    render(storage)
    setStatus(result.message)
    return false
  } catch (error) {
    render(storage)
    setStatus(error instanceof Error ? error.message : String(error))
    return false
  }
}

const refreshIp = async (): Promise<void> => {
  isFetching = true
  refreshButton.textContent = 'Fetching…'
  updateActionButtons()
  setStatus()
  try {
    const result = await sendToBackground({ type: 'ip.refresh' })
    if (result.ok) {
      render(result.storage, true)
    } else {
      setStatus(`IP fetch failed: ${result.message}`)
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error))
  } finally {
    isFetching = false
    refreshButton.textContent = 'Fetch from IP'
    updateActionButtons()
  }
}

const saveManualValues = async (): Promise<void> => {
  if (storage == null || !storage.settings.ipEnabled) return

  const parsedTimezone = parseTimezone(timezoneInput.value)
  if (!parsedTimezone.ok) {
    setStatus(parsedTimezone.message)
    timezoneInput.focus()
    return
  }

  const parsedLanguages = parseLanguages(languagesInput.value)
  if (!parsedLanguages.ok) {
    setStatus(parsedLanguages.message)
    languagesInput.focus()
    return
  }

  await saveSettings(
    {
      timezone: parsedTimezone.value,
      languages: parsedLanguages.value,
    },
    true,
  )
}

ipEnabled.addEventListener('change', () => {
  const nextEnabled = ipEnabled.checked
  void saveSettings({ ipEnabled: nextEnabled }).then((saved) => {
    if (
      saved
      && storage?.settings.ipEnabled
      && storage.settings.timezone === ''
      && storage.settings.languages.length === 0
    ) {
      void refreshIp()
    }
  })
})

timezoneEnabled.addEventListener('change', () => {
  void saveSettings({ timezoneEnabled: timezoneEnabled.checked })
})

languagesEnabled.addEventListener('change', () => {
  void saveSettings({ languagesEnabled: languagesEnabled.checked })
})

timezoneInput.addEventListener('input', () => {
  setStatus()
  updateActionButtons()
})

languagesInput.addEventListener('input', () => {
  setStatus()
  updateActionButtons()
})

ipForm.addEventListener('submit', (event) => {
  event.preventDefault()
  void saveManualValues()
})

webrtcProtection.addEventListener('change', () => {
  void saveSettings({ webrtcProtection: webrtcProtection.checked }).then(() => {
    void refreshWebRtcStatus()
  })
})

fastInjectEnabled.addEventListener('change', () => {
  void (async () => {
    try {
      const enabled = fastInjectEnabled.checked
      if (enabled) {
        const granted = await requestPermission('userScripts')
        const available = granted
          && await sendToBackground({ type: 'api.check', api: 'userScripts' })
        if (!available) {
          fastInjectEnabled.checked = false
          setStatus('Fast Injection is unavailable or permission was denied.', 'warning')
          return
        }
      }
      await saveSettings({ fastInject: enabled })
    } catch (error) {
      fastInjectEnabled.checked = storage?.settings.fastInject === true
      setStatus(error instanceof Error ? error.message : String(error))
    }
  })()
})

refreshButton.addEventListener('click', () => {
  void refreshIp()
})

populateTimezoneList()

void Promise.all([
  sendToBackground({ type: 'storage.get' }),
  sendToBackground({ type: 'webrtc.status' }).catch(() => undefined),
])
  .then(([loadedStorage, policyStatus]) => {
    webrtcPolicyStatus = policyStatus
    render(loadedStorage, true)
  })
  .catch((error: unknown) => {
    app.setAttribute('aria-busy', 'false')
    setStatus(error instanceof Error ? error.message : String(error))
  })
