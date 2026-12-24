import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Toaster } from '@/components/ui/sonner'
import ThemeProvider from '@/components/theme/ThemeProvider'
import PwaComponents from '@/components/pwa/PwaComponents'

export const metadata: Metadata = {
  title: 'ViWallet',
  description: 'Personal finance manager',
  manifest: '/manifest.json',
  icons: {
    icon: { url: '/icons/favicon-v2.svg', type: 'image/svg+xml' },
    apple: '/icons/apple-180-v2.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#7C6FE8',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {children}
          <Toaster />
          <PwaComponents />
        </ThemeProvider>
        <script dangerouslySetInnerHTML={{ __html: `if ('serviceWorker' in navigator) { navigator.serviceWorker.register('/sw.js') }` }} />
      </body>
    </html>
  )
}
