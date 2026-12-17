import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { McpGuide } from '../../../src/components/mcp-guide.tsx';
import { isLanguage } from '../../../src/language.ts';
import { buildMcpGuide, resolveMcpEndpoint } from '../../../src/mcp-guide.ts';
import './mcp-guide.css';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  const guide = buildMcpGuide(lang, resolveMcpEndpoint(await headers()));
  return { title: guide.title, description: guide.description };
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const endpoint = resolveMcpEndpoint(await headers());
  return <McpGuide endpoint={endpoint} />;
}
