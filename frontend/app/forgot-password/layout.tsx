import type { Metadata } from 'next';
import { createPageMetadata } from '../../lib/metadata';

export const metadata: Metadata = createPageMetadata({
  title: 'Reset Password',
  description: 'Reset your FlowStudy account password to regain access to your gamified academic dashboard.',
  path: '/forgot-password',
});

export default function ForgotPasswordLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
