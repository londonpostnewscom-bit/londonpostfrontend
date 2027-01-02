

// import { useEffect, useState } from 'react';

// const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// export function AdBanner({ vertical = false, identifier }: { vertical?: boolean; identifier?: string }) {
//   const [banner, setBanner] = useState<any>(null);

//   useEffect(() => {
//     // FIXED: banner requests were coming back as HTTP 304 (Not Modified),
//     // which tells the browser to reuse whatever response it already has
//     // cached for this URL — including a cached response captured BEFORE
//     // an admin uploaded a new image or activated the banner. That's why
//     // the placeholder kept showing even after the backend genuinely had
//     // fresh data: the browser never actually re-requested the real JSON
//     // body. `cache: 'no-store'` forces every request to skip the HTTP
//     // cache entirely and always hit the network for a live response.
//     if (identifier) {
//       // Specific homepage/article banner
//       fetch(`${API_URL}/banners/${identifier}`, { cache: 'no-store' })
//         .then((r) => (r.ok ? r.json() : null))
//         .then(setBanner)
//         .catch(() => {});
//     } else if (vertical) {
//       // Global all-pages banner
//       fetch(`${API_URL}/page-banner`, { cache: 'no-store' })
//         .then((r) => (r.ok ? r.json() : null))
//         .then(setBanner)
//         .catch(() => {});
//     }
//   }, [identifier, vertical]);

//   const isVertical = banner?.isVertical ?? vertical;

//   if (banner?.imageUrl && banner.isActive) {
//     return (
//       <a
//         href={banner.linkUrl || '#'}
//         target={banner.linkUrl?.startsWith('http') ? '_blank' : undefined}
//         rel="noopener noreferrer"
//         className={`block overflow-hidden rounded-[2rem] relative ${isVertical ? 'min-h-[420px]' : 'min-h-[120px]'}`}
//       >
//         <img src={banner.imageUrl} alt={banner.title} className="h-full w-full object-cover" />
//         <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent flex items-end p-5">
//           <div>
//             <p className="text-xs font-semibold uppercase tracking-widest text-white/70">{banner.sponsorText}</p>
//             <h3 className="text-lg font-bold text-white">{banner.title}</h3>
//           </div>
//         </div>
//       </a>
//     );
//   }

//   return (
//     <div className={`rounded-[2rem] border border-dashed border-accent/40 bg-slate-50 ${isVertical ? 'min-h-[420px]' : 'min-h-[120px]'} grid place-items-center p-6 text-center`}>
//       <div>
//         <p className="text-xs font-semibold uppercase tracking-[0.4em] text-accent">{banner?.sponsorText || 'Sponsored Space'}</p>
//         <h3 className="mt-2 text-2xl font-bold text-ink">{banner?.title || 'Ad / Promotion Banner'}</h3>
//         <p className="mt-2 max-w-xs text-sm text-slate-500">{banner?.description || 'Keep this area for direct ads, partnership placements or campaign visuals.'}</p>
//       </div>
//     </div>
//   );
// }




import { useEffect, useState } from 'react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

type Trim = { fraction: number; ratio: number } | null;
const trimCache = new Map<string, Trim>();

// Looks at the picture and finds where the real artwork ends, so empty
// (white / transparent) canvas under it is never shown as a blank gap.
function measureArtwork(url: string): Promise<Trim> {
  if (trimCache.has(url)) return Promise.resolve(trimCache.get(url)!);
  return new Promise((resolve) => {
    const done = (v: Trim) => { trimCache.set(url, v); resolve(v); };
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const W = 240;
        const ratio = img.naturalHeight / img.naturalWidth;
        const H = Math.max(1, Math.round(ratio * W));
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, W, H);
        const { data } = ctx.getImageData(0, 0, W, H);

        let last = -1;
        for (let y = H - 1; y >= 0 && last < 0; y--) {
          let ink = 0;
          for (let x = 0; x < W; x++) {
            const i = (y * W + x) * 4;
            const blank = data[i + 3] < 20 || (data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235);
            if (!blank && ++ink >= 3) { last = y; break; }
          }
        }
        if (last < 0) return done(null);
        const fraction = (last + 1) / H;
        done(fraction < 0.96 ? { fraction, ratio } : null);
      } catch { done(null); } // e.g. image host without CORS: show the picture as-is
    };
    img.onerror = () => done(null);
    img.src = url;
  });
}

export function AdBanner({ vertical = false, identifier }: { vertical?: boolean; identifier?: string }) {
  const [banner, setBanner] = useState<any>(null);
  const [trim, setTrim] = useState<Trim>(null);

  useEffect(() => {
    // cache: 'no-store' so a freshly uploaded/activated banner is never
    // masked by a stale cached (304) response.
    if (identifier) {
      fetch(`${API_URL}/banners/${identifier}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then(setBanner)
        .catch(() => {});
    } else if (vertical) {
      fetch(`${API_URL}/page-banner`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then(setBanner)
        .catch(() => {});
    }
  }, [identifier, vertical]);

 const isVertical = identifier ? vertical : (banner?.isVertical ?? vertical);

  useEffect(() => {
    const url = banner?.imageUrl;
    if (!url || isVertical) { setTrim(null); return; }
    let cancelled = false;
    measureArtwork(url).then((t) => { if (!cancelled) setTrim(t); });
    return () => { cancelled = true; };
  }, [banner?.imageUrl, isVertical]);

  if (banner?.imageUrl && banner.isActive) {
    const linkProps = {
      href: banner.linkUrl || '#',
      target: banner.linkUrl?.startsWith('http') ? '_blank' : undefined,
      rel: 'noopener noreferrer',
    };

    // Sidebar banner: unchanged.
    if (isVertical) {
      return (
        <a {...linkProps} className="relative block min-h-[420px] overflow-hidden rounded-[2rem]">
          <img src={banner.imageUrl} alt={banner.title} className="h-full w-full object-cover" />
          <div className="absolute inset-0 flex items-end bg-gradient-to-t from-black/50 to-transparent p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-white/70">{banner.sponsorText}</p>
              <h3 className="text-lg font-bold text-white">{banner.title}</h3>
            </div>
          </div>
        </a>
      );
    }

    // Horizontal banner: exactly as tall as its artwork. No overlay, no blank space.
    return (
      <a
        {...linkProps}
        className="group relative mx-auto block w-full max-w-[970px] self-start overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200 transition hover:shadow-md"
      >
        {trim ? (
          <div className="relative w-full" style={{ aspectRatio: `1 / ${trim.ratio * trim.fraction}` }}>
            <img
              src={banner.imageUrl}
              alt={banner.title || 'Advertisement'}
              decoding="async"
              className="absolute inset-0 h-full w-full object-cover object-top"
            />
          </div>
        ) : (
          <img
            src={banner.imageUrl}
            alt={banner.title || 'Advertisement'}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full"
          />
        )}
        {banner.sponsorText && (
          <span className="absolute right-2 top-2 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/90 backdrop-blur-sm">
            {banner.sponsorText}
          </span>
        )}
      </a>
    );
  }

  // Placeholder when no active banner has been uploaded.
  const box = isVertical
    ? 'min-h-[420px] rounded-[2rem] p-6'
    : 'mx-auto w-full max-w-[970px] min-h-[90px] self-start rounded-xl p-4';

  return (
    <div className={`grid place-items-center border border-dashed border-accent/40 bg-slate-50 text-center ${box}`}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.4em] text-accent">{banner?.sponsorText || 'Sponsored Space'}</p>
        <h3 className={`mt-1.5 font-bold text-ink ${isVertical ? 'text-2xl' : 'text-lg'}`}>{banner?.title || 'Ad / Promotion Banner'}</h3>
        <p className="mt-1.5 max-w-xs text-sm text-slate-500">{banner?.description || 'Keep this area for direct ads, partnership placements or campaign visuals.'}</p>
      </div>
    </div>
  );
}
