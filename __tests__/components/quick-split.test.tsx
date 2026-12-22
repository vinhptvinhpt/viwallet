import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QuickSplit } from '@/components/split/QuickSplit'

jest.mock('next/navigation', () => ({ useRouter: () => ({ refresh: jest.fn() }) }))
const members = [{ id: 'a', displayName: 'An' }, { id: 'b', displayName: 'Binh' }, { id: 'c', displayName: 'Chi' }]
const wallets = [{ id: 'w', name: 'Cash', type: 'CASH', purpose: 'SPENDING' }]
const reply = (body: unknown) => ({ ok: true, json: async () => body })

beforeEach(() => { localStorage.clear(); global.fetch = jest.fn() })
const show = () => render(<QuickSplit groupId="g" currency="VND" members={members} currentMemberId="a" wallets={wallets} />)

test('splits the typed amount between the people tapped, and remembers them', async () => {
  ;(global.fetch as jest.Mock).mockResolvedValue(reply({ success: true, expense: { id: 'e' }, recorded: null }))
  const { unmount } = show()
  fireEvent.click(screen.getByRole('button', { name: 'Chi' }))
  fireEvent.change(screen.getByLabelText('Quick split'), { target: { value: '210k bún chả' } })
  expect(screen.getByText(/each · 2 people/)).toHaveTextContent('105,000')
  fireEvent.click(screen.getByRole('button', { name: 'Split' }))
  await waitFor(() => expect(screen.getByLabelText('Quick split')).toHaveValue(''))
  expect(JSON.parse((global.fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({
    amount: 21000000, description: 'bún chả', memberIds: ['a', 'b'], paidByMemberId: 'a', walletId: 'w', splitMode: 'EQUAL',
  })
  unmount()
  show()
  expect(screen.getByRole('button', { name: 'Chi' })).toHaveAttribute('aria-pressed', 'false')
})

test('no amount: nothing is sent; a failure keeps the text', async () => {
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Split' }))
  expect(await screen.findByText(/Type an amount/)).toBeInTheDocument()
  expect(global.fetch).not.toHaveBeenCalled()
  ;(global.fetch as jest.Mock).mockRejectedValue(new TypeError('x'))
  fireEvent.change(screen.getByLabelText('Quick split'), { target: { value: '50k phở' } })
  fireEvent.click(screen.getByRole('button', { name: 'Split' }))
  expect(await screen.findByText(/No connection/)).toBeInTheDocument()
  expect(screen.getByLabelText('Quick split')).toHaveValue('50k phở')
})

test('a new person is added and joins this split', async () => {
  ;(global.fetch as jest.Mock).mockResolvedValue(reply({ success: true, member: { id: 'd', displayName: 'Dung' } }))
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Person' }))
  const box = screen.getByLabelText("New person's name")
  fireEvent.change(box, { target: { value: 'Dung' } })
  fireEvent.keyDown(box, { key: 'Enter' })
  expect(await screen.findByRole('button', { name: 'Dung' })).toHaveAttribute('aria-pressed', 'true')
})
