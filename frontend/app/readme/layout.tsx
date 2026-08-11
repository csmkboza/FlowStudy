import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Documentation',
  description: 'Read the documentation and technical details behind the FlowStudy gamified engine.',
};

export default function ReadmeLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}