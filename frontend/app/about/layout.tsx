import type { Metadata } from 'next';
import { createPageMetadata } from '../../lib/metadata';

export const metadata: Metadata = createPageMetadata({
  title: 'About',
  description: 'Learn about FlowStudy, the gamified academic command center designed to help university students master their modules and unify their workflow.',
  path: '/about',
  publicPage: true,
});

export default function AboutLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
