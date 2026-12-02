import { GetKeyPortal } from '@/components/get-key-portal';

export default async function GetKeySlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  return <GetKeyPortal slug={slug} />;
}

