import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: 'https://canarytoken.vercel.app/',
      lastModified: new Date('2026-12-15'),
      changeFrequency: 'weekly',
      priority: 1,
    },
  ];
}
