import React from 'react'
import { afterEach, test, expect, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { act, render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { Startup } from './Client'
import { MemoryRouter } from 'react-router-dom'
import { Session, api, Load, List, MonitorRow } from './ui'
import { Auth, Editor } from './forms'
import { Checks, StatusBreakdown, Range, useTimeRange } from './dashboard'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  localStorage.clear()
  vi.restoreAllMocks()
})
test('a sleeping server retries the session without signing the user out', async () => {
  vi.useFakeTimers()
  const ready = vi.fn()
  const get = vi
    .spyOn(api, 'get')
    .mockRejectedValueOnce({ response: { status: 503 } })
    .mockResolvedValueOnce({ data: { data: { _id: 'owner' } } })
  show(<Startup onReady={ready} />)
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(screen.getByText('Waking up the server')).toBeVisible()
  expect(ready).not.toHaveBeenCalled()
  await act(() => vi.advanceTimersByTimeAsync(3000))
  expect(ready).toHaveBeenCalledWith({ _id: 'owner' })
  expect(get).toHaveBeenCalledTimes(2)
})
test('startup times out and allows a visitor to retry without a session', async () => {
  vi.useFakeTimers()
  const ready = vi.fn()
  const get = vi.spyOn(api, 'get').mockRejectedValue(new Error('offline'))
  show(<Startup onReady={ready} />)
  await act(() => vi.advanceTimersByTimeAsync(91000))
  expect(screen.getByText('Server unavailable')).toBeVisible()
  get.mockRejectedValueOnce({ response: { status: 401 } })
  await act(async () => {
    fireEvent.click(screen.getByText('Try again'))
  })
  expect(ready).toHaveBeenCalledWith(null)
})
function RangeFixture({ id }) {
  const preference = useTimeRange(id)
  return (
    <Session.Provider value={preference}>
      <Range />
    </Session.Provider>
  )
}
test('the selected time window survives remounts and stays private to each account', () => {
  const picker = () => screen.getByLabelText('Time range')
  const view = render(<RangeFixture id="first" />)
  expect(picker()).toHaveValue('24h')
  fireEvent.change(picker(), { target: { value: '1h' } })
  view.unmount()
  const other = render(<RangeFixture id="second" />)
  expect(picker()).toHaveValue('24h')
  other.unmount()
  const returning = render(<RangeFixture id="first" />)
  expect(picker()).toHaveValue('1h')
  fireEvent.change(picker(), { target: { value: '7d' } })
  returning.unmount()
  render(<RangeFixture id="first" />)
  expect(picker()).toHaveValue('7d')
})
function show(content) {
  return render(
    <MemoryRouter>
      <Session.Provider value={{ projects: [{ name: 'Shop', _id: 'abc' }], refresh: vi.fn() }}>
        {content}
      </Session.Provider>
    </MemoryRouter>,
  )
}
test('invalid credentials never leave the browser', () => {
  const post = vi.spyOn(api, 'post')
  show(<Auth />)
  fireEvent.click(screen.getByText('Sign in'))
  expect(screen.getByRole('alert')).toHaveTextContent('valid email')
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'dev@example.org' } })
  fireEvent.click(screen.getByText('Sign in'))
  expect(screen.getByRole('alert')).toHaveTextContent('10 characters')
  expect(post).not.toHaveBeenCalled()
})
test('monitor settings use numeric units and the selected project', async () => {
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { data: { _id: '123' } } })
  show(<Editor monitor />)
  fireEvent.change(screen.getByLabelText('Project'), { target: { value: 'abc' } })
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Cart' } })
  fireEvent.change(screen.getByLabelText('Endpoint URL'), {
    target: { value: 'https://example.org' },
  })
  fireEvent.click(screen.getByText('Save monitor'))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/monitors',
      expect.objectContaining({
        projectId: 'abc',
        interval: 60,
        expectedStatusCode: 200,
        enabled: true,
        timeout: 10000,
      }),
    ),
  )
})
test('shows progress until the first response', () => {
  show(<Load request={{}} />)
  expect(screen.getByRole('status')).toBeInTheDocument()
})
test('status chart uses live counts and omits empty segments', () => {
  show(<StatusBreakdown statuses={{ UP: 3, DOWN: 1, PAUSED: 0 }} />)
  expect(screen.getByRole('img', { name: 'UP 3, DOWN 1, PAUSED 0' }).children).toHaveLength(2)
})
test('each recent check links to its source monitor', () => {
  show(
    <Checks
      items={[
        {
          _id: 'a',
          monitorId: 'xyz',
          monitorName: 'Store',
          responseTime: 42,
          status: 'UP',
          statusCode: 200,
        },
      ]}
    />,
  )
  expect(screen.getByRole('link', { name: 'Store' })).toHaveAttribute('href', '/monitors/xyz')
  expect(screen.getByRole('table')).toHaveTextContent('42 ms')
})
test('failed lists can be retried and render an empty state', async () => {
  vi.spyOn(api, 'get')
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce({ data: { data: [] } })
  show(<List url="/monitors" empty="No monitors" />)
  fireEvent.click(await screen.findByText('Retry'))
  expect(await screen.findByText('No monitors')).toBeVisible()
})
test.each(['UP', 'DEGRADED', 'DOWN', 'PAUSED', 'PENDING'])(
  'renders %s as text',
  (currentStatus) => {
    show(<MonitorRow item={{ name: 'API', currentStatus, _id: 'abc' }} />)
    expect(screen.getByText(currentStatus)).toBeVisible()
  },
)
