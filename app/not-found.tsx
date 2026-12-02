import Link from 'next/link';
import { ArrowLeft, Terminal } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#080808] px-6 text-white">
      <div className="w-full max-w-md rounded-xl border border-[#23232D] bg-[#15151B] p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#23232D] bg-[#101014]">
          <Terminal className="h-5 w-5 text-[#8B5CF6]" />
        </div>
        <p className="mt-4 font-mono text-xs font-medium text-[#A855F7]">HTTP 404</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
          Page Not Found
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#92929D]">
          The requested ZeroAuth route or portal resource could not be found.
        </p>
        <div className="mt-6 flex items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-5 text-sm font-medium text-white transition-colors hover:bg-[#7C3AED]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to ZeroAuth
          </Link>
        </div>
      </div>
    </div>
  );
}
