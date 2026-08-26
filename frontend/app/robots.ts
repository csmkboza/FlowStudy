import { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '../lib/metadata';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard',
        '/timetable',
        '/assignments',
        '/challenge',
        '/focus',
        '/feedback',
        '/onboarding',
      ],
    },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
    host: SITE_ORIGIN,
  };
}
