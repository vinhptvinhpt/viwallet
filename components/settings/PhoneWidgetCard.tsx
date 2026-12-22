'use client'
import { useCallback, useEffect, useState } from 'react'
import { format } from 'date-fns'
import { Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Device { id: string; name: string; createdAt: string; lastUsedAt: string | null }

/** Connects the Android widget app with a token that can only add transactions and read a few totals. */
export function PhoneWidgetCard() {
  const [devices, setDevices] = useState<Device[]>([])
  const [token, setToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const res = await fetch('/api/device-tokens').catch(() => null)
    if (res?.ok) setDevices(await res.json())
  }, [])
  useEffect(() => { void load() }, [load])

  async function connect() {
    setError('')
    setCopied(false)
    const res = await fetch('/api/device-tokens', { method: 'POST' }).catch(() => null)
    const data = await res?.json().catch(() => null)
    if (!res?.ok) return setError(data?.error ?? 'Could not create a code')
    setToken(data.token)
    void load()
  }

  async function disconnect(d: Device) {
    if (!confirm('Disconnect this phone? Its widget stops working at once.')) return
    const res = await fetch(`/api/device-tokens?id=${d.id}`, { method: 'DELETE' }).catch(() => null)
    if (!res?.ok) return setError('Could not disconnect')
    setToken(null)
    void load()
  }

  return (
    <div className="mb-4 rounded-[var(--radius-lg)] border border-hairline bg-surface p-4">
      <div className="flex items-center gap-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10">
          <Smartphone size={16} className="text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-text-primary">Android widget</p>
          <p className="text-xs text-text-secondary">Add expenses from your Home screen. The code can only add transactions and read a few totals.</p>
        </div>
        <Button variant="outline" size="sm" onClick={connect}>Connect</Button>
      </div>

      {token && (
        <div className="mt-3 rounded-[var(--radius-md)] bg-surface-2 p-3 text-sm">
          <p className="mb-2 text-xs text-text-secondary">Shown once. On your phone, open it in the ViWallet Widget app; from a computer, copy it into the app.</p>
          <div className="flex flex-wrap gap-2">
            <a
              href={`intent://pair#Intent;scheme=viwallet;package=xyz.vichanwallet.widget;S.token=${token};end`}
              className="rounded-[var(--radius-md)] bg-primary px-3 py-1.5 text-sm font-medium text-white"
            >
              Open in the app
            </a>
            <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(token).then(() => setCopied(true)).catch(() => setError('Could not copy'))}>
              {copied ? 'Copied' : 'Copy code'}
            </Button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}

      {devices.length > 0 && (
        <ul className="mt-3 divide-y divide-hairline border-t border-hairline">
          {devices.map(d => (
            <li key={d.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 text-text-primary">
                {d.name}
                <span className="block text-xs text-text-secondary">
                  Connected {format(new Date(d.createdAt), 'dd/MM/yyyy')} · {d.lastUsedAt ? `used ${format(new Date(d.lastUsedAt), 'dd/MM HH:mm')}` : 'not used yet'}
                </span>
              </span>
              <button type="button" onClick={() => disconnect(d)} className="shrink-0 text-sm font-medium text-danger">Disconnect</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
