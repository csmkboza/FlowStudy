import type { Metadata } from 'next';
import { createPageMetadata } from '../../lib/metadata';

export const metadata: Metadata = createPageMetadata({
  title: 'Documentation',
  description: 'Read the documentation and technical details behind the FlowStudy gamified engine.',
  path: '/readme',
  publicPage: true,
});

export default function ReadmeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
