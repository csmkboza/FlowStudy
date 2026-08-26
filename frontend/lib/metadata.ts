import type { Metadata } from "next";

export const SITE_NAME = "FlowStudy";
export const SITE_ORIGIN = "https://flowstudy.co.uk";
export const SITE_URL = new URL(SITE_ORIGIN);

const SOCIAL_IMAGE = {
  url: "/og-image.png",
  width: 1200,
  height: 630,
  alt: "FlowStudy academic command center",
};

type PageMetadataOptions = {
  title: string;
  description: string;
  path: `/${string}` | "/";
  publicPage?: boolean;
};

export function createPageMetadata({
  title,
  description,
  path,
  publicPage = false,
}: PageMetadataOptions): Metadata {
  const canonicalUrl = new URL(path, SITE_URL).toString();
  const socialTitle = path === "/" ? `${SITE_NAME} | ${title}` : `${title} | ${SITE_NAME}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: socialTitle,
      description,
      url: canonicalUrl,
      siteName: SITE_NAME,
      images: [SOCIAL_IMAGE],
      locale: "en_GB",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: socialTitle,
      description,
      images: [SOCIAL_IMAGE.url],
    },
    robots: {
      index: publicPage,
      follow: publicPage,
      ...(!publicPage ? { nocache: true } : {}),
    },
  };
}
