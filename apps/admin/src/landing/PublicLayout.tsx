import React, { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Headphones, Menu, X } from 'lucide-react';
import { COMPANY_INFO } from './landingData';
import '@fontsource/source-serif-pro/400.css';
import '@fontsource/source-serif-pro/400-italic.css';
import './LandingPage.css';

export const policyLinks = [
  { id: 'terms', label: 'Terms of service', path: '/terms' },
  { id: 'privacy', label: 'Privacy policy', path: '/privacy' },
  { id: 'refund', label: 'Refunds & cancellations', path: '/refund-policy' },
  { id: 'pricing', label: 'Pricing policy', path: '/pricing' },
  { id: 'contact', label: 'Contact & grievance', path: '/contact' },
] as const;

const navigation = [
  { label: 'Our rides', path: '/#services' },
  { label: 'Safety', path: '/#safety' },
  { label: 'Drive with us', path: '/#driver' },
];
export const landingImage = (name: string) => `${process.env.PUBLIC_URL}/landing/${name}.webp`;

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const location = useLocation();

  useLayoutEffect(() => {
    setMenuOpen(false);
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [location.pathname, location.hash, location.key]);

  return (
    <div className="rr-site">
      <a className="rr-skip" href="#rr-main">Skip to content</a>
      <header className="rr-header" onKeyDown={event => {
        if (menuOpen && event.key === 'Escape') {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}>
        <div className="rr-wrap rr-header-inner">
          <Link className="rr-brand" to="/" aria-label="Mr. Rideo home"><img src={landingImage('logo')} alt="Mr. Rideo" /></Link>
          <nav className="rr-nav" aria-label="Main navigation">
            {navigation.map(link => <Link key={link.path} to={link.path}>{link.label}</Link>)}
          </nav>
          <div className="rr-header-actions">
            <Link className="rr-btn rr-nav-cta" to="/contact"><Headphones size={16} /> Rider support</Link>
            <button type="button" ref={menuButton} className="rr-menu"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen}
              aria-controls="rr-mobile-nav" onClick={() => setMenuOpen(open => !open)}>
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        <nav id="rr-mobile-nav" hidden={!menuOpen} className="rr-mobile-nav" aria-label="Mobile navigation">
          {navigation.map(link => <Link key={link.path} to={link.path}>{link.label}<ArrowRight size={16} /></Link>)}
        </nav>
      </header>
      <main id="rr-main" tabIndex={-1}>{children}</main>
      <footer className="rr-footer"><div className="rr-wrap">
        <div className="rr-footer-top">
          <div><img alt="Mr. Rideo" src={landingImage('logo')} width="100" height="48" />
            <p>{COMPANY_INFO.legalName}</p><p>CIN {COMPANY_INFO.cin}</p></div>
          <div><h2>Get in touch</h2>
            <a href={`mailto:${COMPANY_INFO.supportEmail}`}>{COMPANY_INFO.supportEmail}</a>
            <a href={`tel:${COMPANY_INFO.phone}`}>{COMPANY_INFO.phone}</a>
            <p>{COMPANY_INFO.address.line2}<br />{COMPANY_INFO.address.state} {COMPANY_INFO.address.pincode}, {COMPANY_INFO.address.country}</p>
          </div>
          <nav aria-label="Policies"><h2>Policies &amp; help</h2>
            {policyLinks.map(link => <Link key={link.id} to={link.path}>{link.label}</Link>)}
          </nav>
        </div>
        <div className="rr-footer-bottom"><span>© {new Date().getFullYear()} Mr. Rideo</span><Link to="/admin">Admin portal <ArrowUpRight size={14} /></Link></div>
      </div></footer>
    </div>
  );
}
