const dns = require('node:dns').promises
const { Agent, fetch } = require('undici')
const ip = require('ipaddr.js')
const { fail } = require('../http')

function publicAddress(address) {
  const parsed = ip.parse(address)
  if (parsed.range() !== 'unicast') return false
  if (parsed.kind() === 'ipv6') {
    return (
      parsed.match(ip.parse('2000::'), 3) &&
      !parsed.match(ip.parse('2001::'), 23) &&
      !parsed.match(ip.parse('3fff::'), 20)
    )
  }
  return !parsed.match(ip.parse('198.18.0.0'), 15) && address !== '168.63.129.16'
}

async function resolveTarget(value, lookup = dns.lookup) {
  let url
  try {
    url = new URL(value)
  } catch {
    fail(400, 'Invalid endpoint')
  }
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    /(^|\.)(localhost|local|internal|home|lan|arpa)\.?$/i.test(host) ||
    (!ip.isValid(host) && !host.includes('.'))
  )
    fail(400, 'Public HTTP endpoints only')
  const addresses = ip.isValid(host)
    ? [{ address: host, family: ip.parse(host).kind() === 'ipv4' ? 4 : 6 }]
    : await lookup(host, { all: true })
  if (!addresses.length || !addresses.every((item) => publicAddress(item.address))) {
    fail(400, 'Public addresses only')
  }
  return { url, pinned: addresses.find((item) => item.family === 4) || addresses[0] }
}

function deadline(promise, signal) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }),
  ])
}

async function validateTarget(value) {
  try {
    await deadline(resolveTarget(value), AbortSignal.timeout(5000))
  } catch {
    fail(400, 'Use a resolvable public HTTP or HTTPS endpoint on its default port')
  }
}

async function requestStatus({ url, method, timeout }) {
  const signal = AbortSignal.timeout(timeout)
  const { url: target, pinned } = await deadline(resolveTarget(url), signal)
  // A fresh dispatcher prevents connection reuse after DNS changes. Keep TLS and Host tied to the URL.
  const dispatcher = new Agent({
    maxHeaderSize: 16384,
    maxResponseSize: 65536,
    connect: {
      family: pinned.family,
      lookup: (_, options, cb) =>
        options.all ? cb(null, [pinned]) : cb(null, pinned.address, pinned.family),
    },
  })
  try {
    const response = await fetch(target, {
      method,
      dispatcher,
      signal,
      redirect: 'manual',
      headers: { 'accept-encoding': 'identity' },
    })
    await response.body?.cancel()
    return response.status
  } finally {
    await dispatcher.destroy()
  }
}

function category(error) {
  const code = error.cause?.code || error.code || ''
  if (error.publicStatus) return 'BLOCKED'
  if (error.name === 'TimeoutError' || /TIMEOUT|TIMEDOUT/.test(code)) return 'TIMEOUT'
  if (/ENOTFOUND|EAI_AGAIN|ENODATA/.test(code)) return 'DNS'
  if (/CERT|SSL|TLS|SELF_SIGNED/.test(code)) return 'TLS'
  return code === 'ECONNREFUSED' ? 'REFUSED' : 'NETWORK'
}

async function probe(monitor, send = requestStatus) {
  const start = performance.now()
  let statusCode, errorType
  try {
    statusCode = await send(monitor)
    if (statusCode !== monitor.expectedStatusCode) errorType = 'HTTP ' + statusCode
  } catch (error) {
    errorType = category(error)
  }
  const responseTime = Math.round(performance.now() - start)
  const status = errorType ? 'DOWN' : responseTime > monitor.latencyThreshold ? 'DEGRADED' : 'UP'
  const errorMessage = errorType?.startsWith('HTTP')
    ? errorType + ', expected ' + monitor.expectedStatusCode
    : errorType
  return { status, statusCode, responseTime, errorType, errorMessage }
}

module.exports = { probe, validateTarget, resolveTarget }
