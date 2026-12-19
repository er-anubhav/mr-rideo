import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Headphones, KeyRound,
  MapPin, Menu, Navigation, ShieldCheck, Wallet, X,
} from 'lucide-react';
import { COMPANY_INFO, FARES } from './landingData';
import './LandingPage.css';

const fleet: Record<string, { name: string; image: string; use: string; description: string }> = {
  auto: { name: 'Auto', image: 'auto', use: 'The everyday three-wheeler', description: 'For market runs, metro stops and everyday errands.' },
  cab: { name: 'Economy Cab', image: 'cab', use: 'An air-conditioned city ride', description: 'An air-conditioned cab for your daily commute.' },
  cab_premium: { name: 'Premium Cab', image: 'cabxl', use: 'A little more room', description: 'Stretch out on longer trips and airport runs.' },
  moto: { name: 'Moto', image: 'bike', use: 'The solo city ride', description: 'A bike taxi for quick trips across town.' },
};
const assets = (name: string) => `${process.env.PUBLIC_URL}/landing/${name}.webp`;
const fleetOrder = FARES.map(fare => fleet[fare.type]);
const navigation = [['Our rides', '#services'], ['Fare estimator', '#fares'], ['Safety', '#safety'], ['Drive with us', '#driver']];
const policies = [['Pricing policy', '/pricing'], ['Privacy policy', '/privacy'], ['Terms of service', '/terms'], ['Refunds & cancellations', '/refund-policy'], ['Contact & grievance', '/contact']];
const driverEmail = `mailto:${COMPANY_INFO.supportEmail}?subject=Driver%20Partner%20Onboarding`;

function FleetSpotlight() {
  const [index, setIndex] = useState(0);
  const ride = fleetOrder[index];
  const move = (direction: number) => setIndex(i => (i + direction + fleetOrder.length) % fleetOrder.length);
  return (
    <div className="rr-poster" role="region" aria-label="Fleet spotlight" aria-roledescription="carousel">
      <div className="rr-poster-grid" aria-hidden="true" />
      <div className="rr-road" aria-hidden="true"><i /></div>
      <span className="rr-poster-label"><Navigation size={14} fill="currentColor" /> Fleet spotlight</span>
      <div className="rr-poster-count" aria-hidden="true">{String(index + 1).padStart(2, '0')} / {String(fleetOrder.length).padStart(2, '0')}</div>
      <div className="rr-poster-vehicle"><img key={ride.image} src={assets(ride.image)} alt="" /></div>
      <div className="rr-poster-foot">
        <div aria-live="polite" aria-atomic="true"><p>{ride.use}</p><h2>{ride.name}</h2></div>
        <div className="rr-switches">
          <button type="button" onClick={() => move(-1)} aria-label="Previous vehicle"><ArrowLeft /></button>
          <button type="button" onClick={() => move(1)} aria-label="Next vehicle"><ArrowRight /></button>
        </div>
      </div>
    </div>
  );
}

export const LandingPage: React.FC = () => {
  const [selectedRide, setSelectedRide] = useState(0);
  const [estKm, setEstKm] = useState(8);
  const [menuOpen, setMenuOpen] = useState(false);
  const currentCategory = FARES[selectedRide];
  // Preserve the existing public calculator's indicative base and distance rates.
  const baseRate = selectedRide === 0 ? 30 : selectedRide === 1 ? 50 : selectedRide === 2 ? 70 : 20;
  const kmRate = selectedRide === 0 ? 12 : selectedRide === 1 ? 15 : selectedRide === 2 ? 19 : 8;
  const computedFare = Math.round(baseRate + Math.max(0, estKm - 1.5) * kmRate);

  return (
    <div className="rr-site">
      <a className="rr-skip" href="#rr-main">Skip to content</a>
      <header className="rr-header">
        <div className="rr-wrap rr-header-inner">
          <a className="rr-brand" href="#rr-main" aria-label="Mr. Rideo home"><img src={assets('logo')} alt="Mr. Rideo" /></a>
          <nav className="rr-nav" aria-label="Main navigation">{navigation.map(([label, url]) => <a key={url} href={url}>{label}</a>)}</nav>
          <div className="rr-header-actions">
            <Link className="rr-header-support" to="/contact"><Headphones size={17} /> Support</Link>
            <a className="rr-btn rr-nav-cta" href="#fares">Estimate fare <ArrowUpRight size={16} /></a>
            <button type="button" className="rr-menu" aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen}
              aria-controls="rr-mobile-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
          </div>
        </div>
        {menuOpen && <nav id="rr-mobile-nav" className="rr-mobile-nav" aria-label="Mobile navigation"
          onKeyDown={e => { if (e.key === 'Escape') { setMenuOpen(false); document.querySelector<HTMLButtonElement>('.rr-menu')?.focus(); } }}>
          {navigation.map(([label, url]) => <a key={url} href={url} onClick={() => setMenuOpen(false)}>{label}<ArrowRight size={15} /></a>)}
          <Link to="/contact">Support <ArrowUpRight size={15} /></Link>
        </nav>}
      </header>
      <main id="rr-main">
        <section className="rr-wrap rr-hero" aria-labelledby="rr-title">
          <div className="rr-hero-copy">
            <div className="rr-eyebrow"><span className="rr-signal" aria-hidden="true" /> City rides with Mr. Rideo</div>
            <h1 id="rr-title">Your city,<br /><em>your ride.</em></h1>
            <p>From the first metro of the morning to the last ride home. Find an auto, bike or cab for wherever the day takes you.</p>
            <div className="rr-hero-actions">
              <a className="rr-btn rr-primary" href="#fares">Estimate my fare <ArrowRight size={18} /></a>
              <a className="rr-text-link" href="#services">Explore rides <ArrowDown size={16} /></a>
            </div>
          </div>
          <FleetSpotlight />
        </section>
        <div className="rr-proof"><ul className="rr-wrap">
          <li><ShieldCheck />Verified drivers</li><li><Wallet />Upfront fare estimates</li><li><Headphones />24/7 rider support</li>
        </ul></div>
        <section id="services" className="rr-wrap rr-section" aria-labelledby="rr-fleet-title">
          <div className="rr-section-head"><div><p className="rr-eyebrow">Our rides</p><h2 id="rr-fleet-title">Meet your fleet.</h2></div>
            <p>Four ways to get around. Pick a ride to see what your trip could cost.</p></div>
          <div className="rr-fleet">{FARES.map((fare, i) => {
            const ride = fleetOrder[i];
            return <a className="rr-ride" key={fare.type} href="#fares" onClick={() => setSelectedRide(i)} aria-label={`Estimate a fare for ${ride.name}`}>
              <div className="rr-ride-art"><img src={assets(ride.image)} alt="" loading="lazy" /><span className="rr-ride-arrow"><ArrowUpRight size={18} /></span></div>
              <div className="rr-ride-info"><h3>{ride.name}</h3><p>{ride.description}</p><strong>{fare.perKm}</strong></div>
            </a>;
          })}</div>
        </section>
        <section id="fares" className="rr-wrap rr-estimator" aria-labelledby="rr-estimate-title">
          <div className="rr-est-copy"><p className="rr-eyebrow">Fare estimator</p><h2 id="rr-estimate-title">Know before<br /><em>you go.</em></h2>
            <p>Choose your vehicle and trip distance for an estimate of your base and distance fare.</p>
            <Link className="rr-text-link" to="/pricing">See pricing policy <ArrowUpRight size={16} /></Link></div>
          <div className="rr-calculator">
            <fieldset><legend>Choose your ride</legend><div className="rr-choices">{fleetOrder.map((ride, i) => <label key={ride.name}>
              <input type="radio" name="rr-vehicle" checked={i === selectedRide} onChange={() => setSelectedRide(i)} /><span>{ride.name}</span>
            </label>)}</div></fieldset>
            <div className="rr-distance"><label htmlFor="rr-km">Trip distance</label><strong>{estKm} km</strong></div>
            <input id="rr-km" className="rr-range" type="range" min="1" max="50" value={estKm} aria-valuetext={`${estKm} kilometres`} onChange={e => setEstKm(Number(e.target.value))} />
            <div className="rr-limits"><span>1 km</span><span>50 km</span></div>
            <div className="rr-result"><div><p>Estimated fare</p><span>{fleetOrder[selectedRide].name} · {estKm} km</span></div>
              <output htmlFor="rr-km" aria-label="Estimated fare">₹{computedFare}</output></div>
            <p className="rr-fine">Base fare {currentCategory.baseFare}. Tolls, taxes and waiting charges may apply.</p>
          </div>
        </section>
        <section id="safety" className="rr-wrap rr-section" aria-labelledby="rr-safety-title">
          <div className="rr-section-head"><div><p className="rr-eyebrow">Rider safety</p><h2 id="rr-safety-title">Along for the ride.</h2></div>
            <Link className="rr-text-link" to="/contact">Get support <ArrowUpRight size={16} /></Link></div>
          <div className="rr-safety-grid">
            <article><KeyRound /><h3>Start with an OTP</h3><p>Match your driver and share your one-time code to start the right trip.</p></article>
            <article><MapPin /><h3>Share your trip</h3><p>Let someone you trust follow your live location while you’re on the move.</p></article>
            <article><Headphones /><h3>Reach out anytime</h3><p>Use in-app SOS for an emergency or contact our support team for ride assistance.</p></article>
          </div>
        </section>
        <section id="driver" className="rr-driver"><div className="rr-wrap rr-driver-inner">
          <div><p className="rr-eyebrow">Driver partners</p><h2>Take the wheel.</h2><p>Drive your auto, bike or cab on your schedule. Join with zero onboarding fees and get daily payouts.</p></div>
          <div className="rr-driver-links"><a className="rr-btn" href={driverEmail}>Apply to drive <ArrowUpRight size={18} /></a>
            <a className="rr-text-link" href={`tel:${COMPANY_INFO.phone}`}>Call driver support <ArrowUpRight size={15} /></a></div>
        </div></section>
      </main>
      <footer className="rr-footer"><div className="rr-wrap">
        <div className="rr-footer-top"><div><img alt="Mr. Rideo" src={assets('logo')} width="100" height="48" />
          <p>{COMPANY_INFO.legalName}</p><p>CIN {COMPANY_INFO.cin}</p></div>
          <div><h2>Get in touch</h2><a href={`mailto:${COMPANY_INFO.supportEmail}`}>{COMPANY_INFO.supportEmail}</a><a href={`tel:${COMPANY_INFO.phone}`}>{COMPANY_INFO.phone}</a>
            <p>{COMPANY_INFO.address.line2}<br />{COMPANY_INFO.address.state} {COMPANY_INFO.address.pincode}, {COMPANY_INFO.address.country}</p></div>
          <nav aria-label="Policies"><h2>Policies &amp; help</h2>{policies.map(([label, url]) => <Link key={url} to={url}>{label}</Link>)}</nav></div>
        <div className="rr-footer-bottom"><span>© {new Date().getFullYear()} Mr. Rideo</span><Link to="/admin">Admin portal <ArrowUpRight size={14} /></Link></div>
      </div></footer>
    </div>
  );
};

export default LandingPage;
