const POLICY_CONTROLLED_LEVELS = new Set([
  'controlled_by_this_extension',
  'controllable_by_this_extension',
])

export const getWebRtcPolicyStatus = async (): Promise<WebRtcPolicyStatus> => {
  const policy = chrome.privacy?.network?.webRTCIPHandlingPolicy
  if (policy == null) {
    return { available: false, controlled: false }
  }
  try {
    const details = await policy.get({})
    return {
      available: true,
      controlled: POLICY_CONTROLLED_LEVELS.has(details.levelOfControl),
      levelOfControl: details.levelOfControl,
      value: details.value,
    }
  } catch {
    return { available: false, controlled: false }
  }
}

export const syncWebRtcPolicy = async (enabled: boolean): Promise<WebRtcPolicyStatus> => {
  const policy = chrome.privacy?.network?.webRTCIPHandlingPolicy
  if (policy == null) {
    return { available: false, controlled: false }
  }
  try {
    if (enabled) {
      await policy.set({ value: 'disable_non_proxied_udp' })
    } else {
      await policy.clear({})
    }
  } catch {
    // Another extension or enterprise policy may control this setting.
  }
  return getWebRtcPolicyStatus()
}
