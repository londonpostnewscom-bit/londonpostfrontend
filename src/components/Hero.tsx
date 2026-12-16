



import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { cld } from '../utils/Cloudinary';
import { articleUrl } from '../utils/articleUrl';
import { displayDate, newestFirst } from '../utils/articleTime';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const COUNT = 7; // 1 main + 6 side

type Slide = {
  id: string; title: string; subtitle: string; image: string;
  videoId: string; link: string; badge: string; meta: string;
};

const ytThumb = (id: string) => `https://img.youtube.com/vi/${id}/hqdefault.jpg`;

function mapArticle(a: any): Slide {
  return {
    id: a._id || '',
    title: a.title || '',
    subtitle: a.subtitle || '',
    image: a.imageUrl || '',
    videoId: a.videoId || '',
    link: a.section === 'video' ? `/video/${a._id}` : articleUrl({ _id: a._id, slug: a.slug }),
    badge: a.category || '',
    meta: [a.author, displayDate(a)].filter(Boolean).join(' · '),
  };
}

function dedupe(slides: Slide[]): Slide[] {
  const seen = new Set<string>();
  return slides.filter(s => {
    const key = s.id ? `id:${s.id}` : `t:${s.title.trim().toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function fetchWorldHeroes(): Promise<Slide[]> {
  try {
    const r = await fetch(`${API_URL}/section-articles/home/world?limit=20`);
    const data: any[] = r.ok ? await r.json() : [];
    return dedupe([...data].sort(newestFirst).map(mapArticle)).slice(0, COUNT);
  } catch { return []; }
}

async function fetchManualHeroes(): Promise<Slide[]> {
  try {
    const r = await fetch(`${API_URL}/hero`);
    if (!r.ok) return [];
    const raw = await r.json();
    const list: any[] = Array.isArray(raw) ? raw : [raw];
    return dedupe(list.filter(Boolean).map(h => ({
      id: h._id || '', title: h.title || '', subtitle: h.subtitle || '',
      image: h.mediaUrl || '', videoId: h.youtubeId || '',
      link: h.ctaLink || '#', badge: h.badgeText || '', meta: h.previewCaption || '',
    })));
  } catch { return []; }
}

const CSS = `
@keyframes lpKen{from{transform:scale(1)}to{transform:scale(1.08)}}
@keyframes lpUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
.lp-ken{animation:lpKen 16s ease-out forwards}
.lp-up{animation:lpUp .6s ease-out backwards}
@media (min-width:1024px){.lp-hero-h{height:clamp(400px,calc(100vh - 250px),560px)}}
@media (max-height:720px){.lp-sub,.lp-meta{display:none}}
@media (prefers-reduced-motion:reduce){.lp-ken,.lp-up{animation:none}}
`;

export function Hero({ worldArticles }: { worldArticles?: any[] } = {}) {
  const [slides, setSlides] = useState<Slide[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const world: Promise<Slide[]> = worldArticles
      ? Promise.resolve(dedupe([...worldArticles].sort(newestFirst).map(mapArticle)).slice(0, COUNT))
      : fetchWorldHeroes();
    Promise.all([world, fetchManualHeroes()]).then(([w, m]) => {
      setSlides(w.length ? w : m.slice(0, COUNT));
      setLoading(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) return <div className="h-[320px] animate-pulse bg-slate-900" />;
  if (!slides.length) return null;

  const [main, ...side] = slides;
  const mainImg = main.image || (main.videoId ? ytThumb(main.videoId) : '');

  return (
    <section className="relative overflow-hidden bg-[#0c1726]">
      <style>{CSS}</style>
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 top-0 h-72 w-72 rounded-full bg-blue-900/30 blur-[100px]" />
        <div className="absolute -right-40 bottom-0 h-72 w-72 rounded-full bg-indigo-900/20 blur-[100px]" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 py-4 lg:px-6 lg:py-5">
        <div className={`lp-hero-h grid gap-4 lg:gap-5 ${side.length ? 'lg:grid-cols-[1.55fr,1fr]' : ''}`}>

          {/* ── Latest story (big) ── */}
          <Link to={main.link}
            className="group relative block min-h-[340px] overflow-hidden rounded-2xl bg-slate-900 shadow-2xl shadow-black/50 ring-1 ring-white/10 sm:min-h-[400px] lg:h-full lg:min-h-0">
            {mainImg && (
              <img src={cld(mainImg, 1200)} alt={main.title} fetchpriority="high"
                className="lp-ken absolute inset-0 h-full w-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0c1726] via-[#0c1726]/55 to-transparent" />

            <div className="absolute left-4 top-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-3 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-white shadow-lg">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white/80" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                </span>
                Latest
              </span>
              {main.badge && (
                <span className="rounded-full border border-white/25 bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-300 backdrop-blur">
                  {main.badge}
                </span>
              )}
            </div>

            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 lg:p-8">
              <h1 dir="auto" className="lp-up line-clamp-3 text-[1.35rem] font-black leading-tight text-white sm:text-2xl lg:text-[clamp(1.4rem,2.1vw,2rem)] lg:leading-[1.15]">
                {main.title}
              </h1>
              {main.subtitle && (
                <p dir="auto" style={{ animationDelay: '120ms' }}
                  className="lp-up lp-sub mt-2 line-clamp-2 text-sm text-slate-200/90">
                  {main.subtitle}
                </p>
              )}
              <div style={{ animationDelay: '220ms' }} className="lp-up mt-4 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-2 text-xs font-black text-slate-900 transition group-hover:bg-amber-300 group-hover:shadow-lg group-hover:shadow-amber-400/30">
                  Read Story <span className="transition group-hover:translate-x-1">→</span>
                </span>
                {main.meta && <span className="text-[11px] font-medium text-white/70">{main.meta}</span>}
              </div>
            </div>
          </Link>

          {/* ── Next 6 stories (small) ── */}
          {side.length > 0 && (
            <div className="flex min-h-0 flex-col gap-1.5">
              <div className="flex items-center gap-2 px-1 pb-1">
                <span className="h-4 w-1 rounded-full bg-amber-400" />
                <p className="text-[11px] font-black uppercase tracking-[0.25em] text-slate-300">Top Stories</p>
              </div>
              {side.map((s, i) => {
                const img = s.image || (s.videoId ? ytThumb(s.videoId) : '');
                return (
                  <Link key={s.id || i} to={s.link} style={{ animationDelay: `${150 + i * 70}ms` }}
                    className="lp-up group flex min-h-0 flex-1 items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-2 transition hover:translate-x-0.5 hover:border-amber-400/40 hover:bg-white/[0.09]">
                    <div className="relative w-[84px] shrink-0 self-stretch overflow-hidden rounded-lg bg-slate-800">
                      {img && (
                        <img src={cld(img, 240)} alt="" loading="lazy"
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-110" />
                      )}
                      <span className="absolute left-0 top-0 rounded-br-md bg-black/70 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                        {String(i + 2).padStart(2, '0')}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 dir="auto" className="line-clamp-2 text-[12.5px] font-bold leading-snug text-white transition group-hover:text-amber-300">
                        {s.title}
                      </h3>
                      {s.meta && <p className="lp-meta mt-0.5 truncate text-[10.5px] text-slate-400">{s.meta}</p>}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
