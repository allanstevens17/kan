import type { GetServerSideProps } from "next";

import { env } from "@kan/shared/env";

const HOSTED_PATHS = [
  "/",
  "/pricing",
  "/templates",
  "/kan/roadmap",
  "/oss-friends",
  "/terms",
  "/privacy",
  "/login",
  "/signup",
];
/** The rest is about the hosted service, or only for who signed in. */
const OWN_PATHS = ["/login"];

export const getServerSideProps: GetServerSideProps = ({ req, res }) => {
  const baseUrl = env("NEXT_PUBLIC_BASE_URL") || `https://${req.headers.host}`;

  const paths =
    env("NEXT_PUBLIC_KAN_ENV") === "cloud" ? HOSTED_PATHS : OWN_PATHS;

  const urls = paths
    .map((path) => `  <url><loc>${baseUrl}${path}</loc></url>`)
    .join("\n");

  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  res.setHeader("Content-Type", "application/xml");
  res.write(body);
  res.end();

  return Promise.resolve({ props: {} });
};

export default function Sitemap() {
  return null;
}
