import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import { FirebaseProvider } from '@/components/auth-context';
import { AppErrorBoundary } from '@/components/error-boundary';
import { MotionRoot } from '@/components/motion/motion-root';
import './globals.css';

export const metadata: Metadata = {
  title: 'ZeroAuth — Roblox Key Systems, Luau Obfuscation & Script Hosting',
  description:
    'Protect, monetize, and deliver Roblox Luau scripts with checkpoint key systems, customizable in-game Roblox UI, ZeroLua VM obfuscation, and HWID locking.',
  icons: {
    icon: [
      {
        url: '/assets/aistudio/Futuristic_terminal_icon_on_black_2b9e05af.png',
        type: 'image/png',
      },
    ],
    shortcut: '/assets/aistudio/Futuristic_terminal_icon_on_black_2b9e05af.png',
    apple: '/assets/aistudio/Futuristic_terminal_icon_on_black_2b9e05af.png',
  },
  openGraph: {
    title: 'ZeroAuth — Roblox Key Systems, Luau Obfuscation & Script Hosting',
    description:
      'Protect, monetize, and deliver Roblox Luau scripts with checkpoint key systems, customizable in-game Roblox UI, ZeroLua VM obfuscation, and HWID locking.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZeroAuth — Roblox Key Systems, Luau Obfuscation & Script Hosting',
    description:
      'Protect, monetize, and deliver Roblox Luau scripts with checkpoint key systems, customizable in-game Roblox UI, ZeroLua VM obfuscation, and HWID locking.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#080808] text-white antialiased selection:bg-[#8B5CF6]/30 selection:text-white"
      >
        <FirebaseProvider>
          <AppErrorBoundary>
            <MotionRoot>{children}</MotionRoot>
          </AppErrorBoundary>
          <Toaster
            theme="dark"
            position="bottom-right"
            toastOptions={{
              style: {
                background: '#15151B',
                border: '1px solid #23232D',
                color: '#FFFFFF',
              },
            }}
          />
        </FirebaseProvider>
      </body>
    </html>
  );
}
