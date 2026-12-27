import { Link } from 'react-router-dom';
import { footerLinks } from '../data/siteData';
import { SocialLinks } from './SocialLinks';
import footerLogo from '../assets/londonpost.png';

export function Footer() {
  return (
    <footer className="mt-10 bg-[linear-gradient(180deg,#f6b1b1_0%,#ef9a9a_28%,#2550c8_62%,#1e3a8a_100%)] lg:bg-[linear-gradient(90deg,#f6b1b1_0%,#ef9a9a_32%,#2550c8_32%,#1e3a8a_100%)]">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-7 sm:px-6 lg:grid-cols-[0.9fr,2.1fr] lg:items-center lg:gap-8 lg:px-6 lg:py-8">
        {/* Brand */}
        <div className="text-center lg:pr-4 lg:text-left">
          <img
            src={footerLogo}
            alt="LondonPost"
            className="mx-auto h-11 w-auto object-contain sm:h-12 lg:mx-0"
          />

          <p className="mx-auto mt-3 max-w-[360px] text-[13px] leading-6 text-slate-900/80 lg:mx-0">
            London Post is a modern editorial platform focused on analysis,
            diplomacy, strategic communication, media research and region-based reporting.
          </p>

          <div className="mt-4 flex justify-center lg:justify-start [&_a]:!h-9 [&_a]:!w-9 [&_button]:!h-9 [&_button]:!w-9 [&_svg]:!h-4 [&_svg]:!w-4">
            <SocialLinks />
          </div>
        </div>

        {/* Links */}
        <div className="rounded-2xl border border-white/15 bg-white/8 p-4 backdrop-blur-[2px] sm:p-5 lg:ml-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
            {Object.entries(footerLinks).map(([title, items]) => (
              <div key={title} className="text-left">
                <h4 className="text-[11px] font-bold uppercase tracking-widest text-white">
                  {title}
                </h4>

                <div className="mt-2.5 grid gap-1.5">
                  {items.map((item) => (
                    <Link
                      key={item.label}
                      to={item.to}
                      className="text-[13px] text-blue-50/90 transition hover:text-white hover:underline"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-white/10 bg-slate-950/12 px-4 py-3 text-center text-xs text-white/80">
        © {new Date().getFullYear()} LondonPost. All rights reserved (Absoltix Solutions).
      </div>
    </footer>
  );
}
