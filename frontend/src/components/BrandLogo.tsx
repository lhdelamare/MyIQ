import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

interface BrandInfo {
  siteName: string;
  siteLogo: string;
}

const DEFAULT_BRAND: BrandInfo = {
  siteName: 'IQ Test',
  siteLogo: '/logo.png',
};

let cachedBrand: BrandInfo | null = null;
let brandPromise: Promise<BrandInfo> | null = null;

function fetchBrand(): Promise<BrandInfo> {
  if (cachedBrand) return Promise.resolve(cachedBrand);
  if (!brandPromise) {
    brandPromise = fetch('/api/public/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        cachedBrand = {
          siteName: d?.siteName || DEFAULT_BRAND.siteName,
          siteLogo: d?.siteLogo || DEFAULT_BRAND.siteLogo,
        };
        return cachedBrand;
      })
      .catch(() => DEFAULT_BRAND);
  }
  return brandPromise;
}

export function invalidateBrandCache(): void {
  cachedBrand = null;
  brandPromise = null;
}

export function BrandLogo({
  dark = false,
  className,
}: {
  dark?: boolean;
  className?: string;
}) {
  const [brand, setBrand] = useState<BrandInfo>(cachedBrand || DEFAULT_BRAND);

  useEffect(() => {
    fetchBrand().then(setBrand);
  }, []);

  if (brand.siteLogo) {
    return (
      <span
        className={cn(
          'inline-flex items-center select-none',
          dark && 'rounded-xl bg-white px-2.5 py-1 shadow-sm',
          className
        )}
      >
        <img
          src={brand.siteLogo}
          alt={brand.siteName}
          className={cn('w-auto object-contain', dark ? 'h-9' : 'h-11')}
        />
      </span>
    );
  }

  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-indigo-700 shadow-sm shadow-violet-600/30">
        <svg viewBox="0 0 32 32" className="h-5 w-5 text-white" fill="none">
          <rect x="4" y="4" width="10" height="10" rx="3" fill="currentColor" fillOpacity="0.95" />
          <rect x="18" y="4" width="10" height="10" rx="5" stroke="currentColor" strokeWidth="2.5" />
          <rect x="4" y="18" width="10" height="10" rx="5" stroke="currentColor" strokeWidth="2.5" />
          <path d="M19 23L23 19L27 23L23 27L19 23Z" fill="#DDD6FE" />
        </svg>
      </span>
      <span
        className={cn(
          'font-display text-xl font-extrabold tracking-tight',
          dark ? 'text-white' : 'text-navy-900'
        )}
      >
        {brand.siteName}
      </span>
    </span>
  );
}
