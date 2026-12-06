import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createContext, runInContext } from 'node:vm'

import { transformWithOxc } from 'vite'

const coreUrl = new URL('../src/core/index.ts', import.meta.url)
const webrtcUrl = new URL('../src/core/webrtc.ts', import.meta.url)

const createBrowserContext = (extraGlobals = {}) => {
  const context = createContext(extraGlobals)
  runInContext(`
    class Navigator {
      get language() {
        if (!(this instanceof Navigator)) throw new TypeError('Illegal invocation')
        return 'en-US'
      }
      get languages() {
        if (!(this instanceof Navigator)) throw new TypeError('Illegal invocation')
        return Object.freeze(['en-US', 'en'])
      }
    }
    class HTMLIFrameElement {
      constructor(frameWindow) {
        this._frameWindow = frameWindow
      }
      get contentWindow() {
        if (!(this instanceof HTMLIFrameElement)) throw new TypeError('Illegal invocation')
        return this._frameWindow
      }
      get contentDocument() {
        if (!(this instanceof HTMLIFrameElement)) throw new TypeError('Illegal invocation')
        return this._frameWindow ? { defaultView: this._frameWindow } : null
      }
    }
    globalThis.Navigator = Navigator
    globalThis.navigator = new Navigator()
    globalThis.HTMLIFrameElement = HTMLIFrameElement
    globalThis.window = globalThis
    globalThis.RTCPeerConnection = function RTCPeerConnection() {}
    globalThis.webkitRTCPeerConnection = function webkitRTCPeerConnection() {}
    globalThis.mozRTCPeerConnection = function mozRTCPeerConnection() {}
    globalThis.RTCDataChannel = function RTCDataChannel() {}
    globalThis.RTCSessionDescription = function RTCSessionDescription() {}
    globalThis.RTCIceCandidate = function RTCIceCandidate() {}
    globalThis.RTCIceTransport = function RTCIceTransport() {}
    globalThis.MediaStreamTrack = function MediaStreamTrack() {}
    globalThis.navigator.mediaDevices = {}
    globalThis.navigator.getUserMedia = function getUserMedia() {}
    globalThis.__native = {
      Date,
      functionToString: Function.prototype.toString,
      getFullYear: Date.prototype.getFullYear,
      dateToString: Date.prototype.toString,
      mediaDevices: navigator.mediaDevices,
      getUserMedia: navigator.getUserMedia,
      MediaStreamTrack,
    }
  `, context)
  return context
}

const createCoreContext = async (config) => {
  const source = await readFile(coreUrl, 'utf8')
  const { code } = await transformWithOxc(source, coreUrl.pathname, { lang: 'ts' })
  const context = createBrowserContext({ _args: { config } })
  runInContext(code, context)
  return context
}

const createWebRtcContext = async () => {
  const source = await readFile(webrtcUrl, 'utf8')
  const { code } = await transformWithOxc(source, webrtcUrl.pathname, { lang: 'ts' })
  const context = createBrowserContext()
  runInContext(code, context)
  return context
}

test('background startup and tab injection avoid repeated initialization checks', async () => {
  const [background, script, storage, webrtc, manifest] = await Promise.all([
    readFile(new URL('../src/background/index.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/background/script.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/background/storage.ts', import.meta.url), 'utf8'),
    readFile(new URL('../src/background/webrtc.ts', import.meta.url), 'utf8'),
    readFile(new URL('../manifest.ts', import.meta.url), 'utf8'),
  ])

  assert.doesNotMatch(background, /void initialize\(\)\s*$/m)
  assert.doesNotMatch(background, /const initializeExtension[^}]*refreshIp/)
  assert.doesNotMatch(background, /onStartup\.addListener\([^}]*refreshIp/)
  assert.doesNotMatch(script, /injectScript[\s\S]*ensureFastInject/)
  assert.match(script, /storage\.settings\.fastInject\) return/)
  assert.match(script, /matchOriginAsFallback:\s*true/)
  assert.match(script, /js:\s*\['webrtc-protect\.js'\]/)
  assert.match(storage, /let storagePromise:/)
  assert.match(storage, /syncWebRtcPolicy/)
  assert.match(storage, /syncWebRtcContentScript/)
  assert.match(webrtc, /disable_non_proxied_udp/)
  assert.match(webrtc, /policy\.clear\(\{\}\)/)
  assert.match(manifest, /'privacy'/)
})

test('page injection avoids invasive browser API hooks', async () => {
  const [core, webrtc] = await Promise.all([
    readFile(coreUrl, 'utf8'),
    readFile(webrtcUrl, 'utf8'),
  ])

  assert.match(core, /const stableLanguages = Object\.freeze/)
  assert.match(core, /get: wrap\(languageDescriptor\.get/)
  assert.doesNotMatch(core, /MutationObserver|createObjectURL|SharedWorker|Function\.prototype\.toString/)
  assert.doesNotMatch(webrtc, /MutationObserver|createObjectURL|SharedWorker|Function\.prototype\.toString/)
})

test('timezone injection preserves invalid Date and native local Date methods', async () => {
  const context = await createCoreContext({
    disableWebRtc: false,
    languages: ['en-US', 'en'],
    timezone: 'America/New_York',
  })
  const result = runInContext(`(() => {
    const invalid = new Date(NaN)
    const invalidMethods = [
      'toString', 'toDateString', 'toTimeString', 'toLocaleString',
      'getFullYear', 'getMonth', 'getDate', 'getDay',
      'getHours', 'getMinutes', 'getSeconds', 'getTimezoneOffset',
    ]
    return {
      invalid: Object.fromEntries(invalidMethods.map((name) => {
        try { return [name, String(invalid[name]())] }
        catch (error) { return [name, error.name + ': ' + error.message] }
      })),
      nativeDate: Date === __native.Date,
      nativeGetFullYear: Date.prototype.getFullYear === __native.getFullYear,
      nativeToString: Date.prototype.toString === __native.dateToString,
      nativeFunctionToString: Function.prototype.toString === __native.functionToString,
      timezone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
      offset: new Date('2024-01-15T12:00:00Z').getTimezoneOffset(),
      stableLanguages: navigator.languages === navigator.languages,
      illegalLanguageReceiver: (() => {
        try {
          Object.getOwnPropertyDescriptor(Navigator.prototype, 'language').get.call({})
          return 'accepted'
        } catch (error) {
          return error.name
        }
      })(),
      nullOptions: (() => {
        try {
          new Intl.DateTimeFormat(undefined, null)
          return 'accepted'
        } catch (error) {
          return error.name
        }
      })(),
      constructorIdentity: Intl.DateTimeFormat.prototype.constructor === Intl.DateTimeFormat,
      ignoresUnknownOption: (() => {
        const options = {}
        Object.defineProperty(options, 'unexpected', {
          enumerable: true,
          get() { throw new Error('unexpected option was read') },
        })
        try {
          new Intl.DateTimeFormat('en-US', options)
          return true
        } catch {
          return false
        }
      })(),
    }
  })()`, context)

  assert.deepEqual({ ...result.invalid }, {
    toString: 'Invalid Date',
    toDateString: 'Invalid Date',
    toTimeString: 'Invalid Date',
    toLocaleString: 'Invalid Date',
    getFullYear: 'NaN',
    getMonth: 'NaN',
    getDate: 'NaN',
    getDay: 'NaN',
    getHours: 'NaN',
    getMinutes: 'NaN',
    getSeconds: 'NaN',
    getTimezoneOffset: 'NaN',
  })
  assert.equal(result.nativeDate, true)
  assert.equal(result.nativeGetFullYear, true)
  assert.equal(result.nativeToString, true)
  assert.equal(result.nativeFunctionToString, true)
  assert.equal(result.timezone, 'America/New_York')
  assert.equal(result.offset, 300)
  assert.equal(result.stableLanguages, true)
  assert.equal(result.illegalLanguageReceiver, 'TypeError')
  assert.equal(result.nullOptions, 'TypeError')
  assert.equal(result.constructorIdentity, true)
  assert.equal(result.ignoresUnknownOption, true)
})

test('a blocked language patch does not prevent timezone injection', async () => {
  const source = await readFile(coreUrl, 'utf8')
  const { code } = await transformWithOxc(source, coreUrl.pathname, { lang: 'ts' })
  const context = createContext({
    _args: {
      config: {
        disableWebRtc: false,
        languages: ['en-US', 'en'],
        timezone: 'America/New_York',
      },
    },
  })
  runInContext(`
    class Navigator {
      get language() { return 'native' }
      get languages() { return ['native'] }
    }
    globalThis.Navigator = Navigator
    globalThis.navigator = new Navigator()
    Object.freeze(Navigator.prototype)
  `, context)

  assert.doesNotThrow(() => runInContext(code, context))
  assert.equal(
    runInContext('new Intl.DateTimeFormat().resolvedOptions().timeZone', context),
    'America/New_York',
  )
})

for (const [label, create] of [
  ['core injection', () => createCoreContext({ disableWebRtc: true })],
  ['standalone WebRTC content script', () => createWebRtcContext()],
]) {
  test(`${label} removes WebRTC APIs, scrubs iframes, and preserves ordinary media APIs`, async () => {
    const context = await create()
    const result = runInContext(`(() => {
      const sameOriginFrame = new HTMLIFrameElement({
        RTCPeerConnection: function RTCPeerConnection() {},
        RTCDataChannel: function RTCDataChannel() {},
        RTCIceCandidate: function RTCIceCandidate() {},
      })
      const sameOriginWindow = sameOriginFrame.contentWindow

      const docFrame = new HTMLIFrameElement({
        RTCPeerConnection: function RTCPeerConnection() {},
      })
      const docWindow = docFrame.contentDocument.defaultView

      const crossOriginWindow = new Proxy({}, {
        get() { throw new Error('SecurityError') },
        has() { throw new Error('SecurityError') },
      })
      const crossOriginFrame = new HTMLIFrameElement(crossOriginWindow)
      const returnedCrossOrigin = crossOriginFrame.contentWindow === crossOriginWindow

      let illegalIframeReceiver = 'accepted'
      try {
        Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'contentWindow').get.call({})
      } catch (error) {
        illegalIframeReceiver = error.name
      }

      return {
        peerConnection: typeof globalThis.RTCPeerConnection,
        hasPeerConnection: 'RTCPeerConnection' in globalThis,
        prefixedPeerConnection: typeof globalThis.webkitRTCPeerConnection,
        dataChannel: typeof globalThis.RTCDataChannel,
        sessionDescription: typeof globalThis.RTCSessionDescription,
        iceCandidate: typeof globalThis.RTCIceCandidate,
        iceTransport: typeof globalThis.RTCIceTransport,
        iframePeerConnection: 'RTCPeerConnection' in sameOriginWindow,
        iframeDataChannel: 'RTCDataChannel' in sameOriginWindow,
        docIframePeerConnection: 'RTCPeerConnection' in docWindow,
        returnedCrossOrigin,
        illegalIframeReceiver,
        mediaDevices: navigator.mediaDevices === __native.mediaDevices,
        getUserMedia: navigator.getUserMedia === __native.getUserMedia,
        mediaStreamTrack: MediaStreamTrack === __native.MediaStreamTrack,
      }
    })()`, context)

    assert.equal(result.peerConnection, 'undefined')
    assert.equal(result.hasPeerConnection, false)
    assert.equal(result.prefixedPeerConnection, 'undefined')
    assert.equal(result.dataChannel, 'undefined')
    assert.equal(result.sessionDescription, 'undefined')
    assert.equal(result.iceCandidate, 'undefined')
    assert.equal(result.iceTransport, 'undefined')
    assert.equal(result.iframePeerConnection, false)
    assert.equal(result.iframeDataChannel, false)
    assert.equal(result.docIframePeerConnection, false)
    assert.equal(result.returnedCrossOrigin, true)
    assert.equal(result.illegalIframeReceiver, 'TypeError')
    assert.equal(result.mediaDevices, true)
    assert.equal(result.getUserMedia, true)
    assert.equal(result.mediaStreamTrack, true)
  })
}
