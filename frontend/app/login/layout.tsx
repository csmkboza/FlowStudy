import type { Metadata } from 'next';
import { createPageMetadata } from '../../lib/metadata';

export const metadata: Metadata = createPageMetadata({
  title: 'Sign In',
  description: 'Access your FlowStudy dashboard to track assignments, view your timetable, and enter the AI Arena.',
  path: '/login',
});

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
