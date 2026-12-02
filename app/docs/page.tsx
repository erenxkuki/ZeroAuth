import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { DocsClient } from '@/components/docs-client';

export default function DocsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#080808] text-white">
      <SiteHeader />
      <main className="flex-1">
        <DocsClient />
      </main>
      <SiteFooter />
    </div>
  );
}
