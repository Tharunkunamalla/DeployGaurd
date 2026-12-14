import React from 'react'
import { afterEach, test, expect, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Session, api, Load, List, MonitorRow } from './ui'
import { Auth, Editor } from './forms'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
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
