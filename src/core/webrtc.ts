type WebRtcWindow = Window & typeof globalThis & Record<string, unknown>

const WEBRTC_MARKER = '__fingerprint_webrtc_blocked__'

const WEBRTC_KEYS = [
  'RTCPeerConnection',
  'webkitRTCPeerConnection',
  'mozRTCPeerConnection',
  'RTCDataChannel',
  'RTCSessionDescription',
  'webkitRTCSessionDescription',
  'mozRTCSessionDescription',
  'RTCIceCandidate',
  'webkitRTCIceCandidate',
  'mozRTCIceCandidate',
  'RTCIceTransport',
] as const

const blockWebRtc = (targetWindow: WebRtcWindow): void => {
  try {
    if (targetWindow[WEBRTC_MARKER]) return
    Object.defineProperty(targetWindow, WEBRTC_MARKER, { value: true })
  } catch {
    return
  }

  for (const key of WEBRTC_KEYS) {
    if (!(key in targetWindow)) continue
    try {
      delete targetWindow[key]
    } catch {
      // Fall back to shadowing the property when delete fails.
    }
    if (!(key in targetWindow)) continue
    try {
      Object.defineProperty(targetWindow, key, {
        configurable: true,
        enumerable: false,
        value: undefined,
      })
    } catch {
      // Keep an individual native property when the host locks it down.
    }
  }

  try {
    const iframePrototype = targetWindow.HTMLIFrameElement?.prototype
    if (iframePrototype == null) return

    const contentWindowDescriptor = Object.getOwnPropertyDescriptor(
      iframePrototype,
      'contentWindow',
    )
    if (contentWindowDescriptor?.get != null) {
      Object.defineProperty(iframePrototype, 'contentWindow', {
        ...contentWindowDescriptor,
        get: new Proxy(contentWindowDescriptor.get, {
          apply(target, thisArg, callArgs) {
            const frameWindow = Reflect.apply(target, thisArg, callArgs) as WebRtcWindow | null
            if (frameWindow != null) blockWebRtc(frameWindow)
            return frameWindow
          },
        }),
      })
    }

    const contentDocumentDescriptor = Object.getOwnPropertyDescriptor(
      iframePrototype,
      'contentDocument',
    )
    if (contentDocumentDescriptor?.get != null) {
      Object.defineProperty(iframePrototype, 'contentDocument', {
        ...contentDocumentDescriptor,
        get: new Proxy(contentDocumentDescriptor.get, {
          apply(target, thisArg, callArgs) {
            const frameDocument = Reflect.apply(target, thisArg, callArgs) as Document | null
            const frameWindow = frameDocument?.defaultView as WebRtcWindow | null | undefined
            if (frameWindow != null) blockWebRtc(frameWindow)
            return frameDocument
          },
        }),
      })
    }
  } catch {
    // Keep native iframe accessors when the host locks down the prototype.
  }
}

if (typeof window !== 'undefined') {
  blockWebRtc(window as unknown as WebRtcWindow)
}
