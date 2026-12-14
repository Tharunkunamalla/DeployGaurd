const { probe, resolveTarget } = require('../src/services/probe')

test.each([
  'ftp://example.org',
  'http://localhost',
  'http://[::1]',
  'http://127.1',
  'http://0x7f000001',
  'http://[::ffff:10.0.0.1]',
  'https://[fc00::1]',
  'http://169.254.169.254',
  'http://168.63.129.16',
  'http://100.64.0.1',
  'http://198.18.1.1',
  'https://192.168.0.1',
  'https://user:password@example.org',
  'https://example.org:8443',
  'https://[2002:7f00:1::]',
  'garbage',
])('blocks %s', async (value) => {
  await expect(resolveTarget(value)).rejects.toMatchObject({ publicStatus: 400 })
})

test('rejects mixed DNS answers and rechecks a changed address', async () => {
  const safe = { address: '93.184.216.34', family: 4 }
  const hidden = { address: '10.0.0.1', family: 4 }
  const lookup = jest.fn().mockResolvedValueOnce([safe]).mockResolvedValueOnce([safe, hidden])
  expect((await resolveTarget('https://example.org', lookup)).pinned).toEqual(safe)
  await expect(resolveTarget('https://example.org', lookup)).rejects.toThrow()
})

test('uses configured statuses and measures slow responses', async () => {
  const monitor = { expectedStatusCode: 404, latencyThreshold: 1000 }
  expect((await probe(monitor, async () => 404)).status).toBe('UP')
  expect((await probe(monitor, async () => 200)).status).toBe('DOWN')
  const slow = await probe(
    { ...monitor, latencyThreshold: 1 },
    () => new Promise((resolve) => setTimeout(() => resolve(404), 20)),
  )
  expect(slow.status).toBe('DEGRADED')
})

test.each([
  ['ENOTFOUND', 'DNS'],
  ['ETIMEDOUT', 'TIMEOUT'],
  ['CERT_HAS_EXPIRED', 'TLS'],
  ['ECONNREFUSED', 'REFUSED'],
])('sanitizes %s', async (code, errorType) => {
  const result = await probe({}, async () => {
    throw Object.assign(new Error('private'), { code })
  })
  expect(result).toMatchObject({ status: 'DOWN', errorType, errorMessage: errorType })
})
