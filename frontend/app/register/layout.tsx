import type { Metadata } from 'next';
import { createPageMetadata } from '../../lib/metadata';

export const metadata: Metadata = createPageMetadata({
  title: 'Sign Up',
  description: 'Create your free FlowStudy account. Gamify your academic workflow, sync your university timetable, and start earning XP today.',
  path: '/register',
});

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
