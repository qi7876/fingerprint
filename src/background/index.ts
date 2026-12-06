import { refreshIp } from './ip-info'
import { hasUserScripts, injectScript, syncRegisteredScript } from './script'
import { getStorage, initStorage, synchronizeStorage, updateSettings } from './storage'
import { getWebRtcPolicyStatus } from './webrtc'

const initializeExtension = async (): Promise<void> => {
  const storage = await initStorage()
  await synchronizeStorage(storage)
}

chrome.runtime.onInstalled.addListener(() => {
  void initializeExtension()
})

chrome.runtime.onStartup.addListener(() => {
  void initializeExtension()
})

chrome.runtime.onMessage.addListener(((message, _sender, sendResponse) => {
  switch (message.type) {
    case 'storage.get':
      void getStorage().then(sendResponse)
      return true
    case 'settings.set':
      void updateSettings(message.settings)
        .then((storage) => sendResponse({ ok: true, storage }))
        .catch((error: unknown) => sendResponse({
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        }))
      return true
    case 'ip.refresh':
      void refreshIp()
        .then((storage) => sendResponse({ ok: true, storage }))
        .catch((error: unknown) => sendResponse({
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        }))
      return true
    case 'api.check':
      void hasUserScripts().then(sendResponse)
      return true
    case 'webrtc.status':
      void getWebRtcPolicyStatus().then(sendResponse)
      return true
  }
}) as BackgroundMessage.Listener)

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return
  void getStorage().then((storage) => injectScript(tabId, storage))
})

chrome.permissions.onAdded.addListener((permissions) => {
  if (permissions.permissions?.includes('userScripts')) {
    void getStorage().then(syncRegisteredScript)
  }
})

chrome.permissions.onRemoved.addListener((permissions) => {
  if (!permissions.permissions?.includes('userScripts')) return
  void getStorage().then((storage) => (
    updateSettings({ ...storage.settings, fastInject: false })
  ))
})
