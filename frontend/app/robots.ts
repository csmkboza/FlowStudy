import { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/dashboard/', 
        '/timetable/', 
        '/assignments/',
        '/challenge/',
        '/focus/',
        '/feedback/',
        '/onboarding/'
      ],
    },
    sitemap: 'https://flowstudy.co.uk/sitemap.xml',
  };
}