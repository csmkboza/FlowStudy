import { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '../lib/metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_ORIGIN,
      changeFrequency: 'weekly',
      priority: 1.0,
    },
    {
      url: `${SITE_ORIGIN}/about`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${SITE_ORIGIN}/readme`,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
  ];
}
