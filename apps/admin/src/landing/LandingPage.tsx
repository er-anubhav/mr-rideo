import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, Headphones, KeyRound,
  MapPin, Navigation, ShieldCheck,
} from 'lucide-react';
import { COMPANY_INFO, FARES } from './landingData';
import { PublicLayout, landingImage } from './PublicLayout';

const fleet: Record<string, { name: string; image: string; use: string; description: string }> = {
  auto: { name: 'Auto', image: 'auto', use: 'The everyday three-wheeler', description: 'For market runs, metro stops and everyday errands.' },
  cab: { name: 'Economy Cab', image: 'cab', use: 'An air-conditioned city ride', description: 'An air-conditioned cab for your daily commute.' },
  cab_premium: { name: 'Premium Cab', image: 'cabxl', use: 'A little more room', description: 'Stretch out on longer trips and airport runs.' },
  moto: { name: 'Moto', image: 'bike', use: 'The solo city ride', description: 'A bike taxi for quick trips across town.' },
};
const fleetOrder = FARES.map(fare => fleet[fare.type]);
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
      <div className="rr-poster-vehicle"><img key={ride.image} src={landingImage(ride.image)} alt="" /></div>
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
  return (
    <PublicLayout>
      <section className="rr-wrap rr-hero" aria-labelledby="rr-title">
        <div className="rr-hero-copy">
          <div className="rr-eyebrow"><span className="rr-signal" aria-hidden="true" /> City rides with Mr. Rideo</div>
          <h1 id="rr-title">Your city,<br /><em>your ride.</em></h1>
          <p>From the first metro of the morning to the last ride home. Find an auto, bike or cab for wherever the day takes you.</p>
          <div className="rr-hero-actions">
            <a className="rr-btn rr-primary" href="#services">Explore rides <ArrowRight size={18} /></a>
            <a className="rr-text-link" href="#driver">Drive with us <ArrowUpRight size={16} /></a>
          </div>
        </div>
        <FleetSpotlight />
      </section>
      <div className="rr-proof"><ul className="rr-wrap">
        <li><ShieldCheck />Verified drivers</li><li><MapPin />Live trip sharing</li><li><Headphones />24/7 rider support</li>
      </ul></div>
      <section id="services" className="rr-wrap rr-section" aria-labelledby="rr-fleet-title">
        <div className="rr-section-head"><div><p className="rr-eyebrow">Our rides</p><h2 id="rr-fleet-title">Meet your fleet.</h2></div>
          <Link className="rr-text-link" to="/pricing">See pricing policy <ArrowUpRight size={16} /></Link></div>
        <div className="rr-fleet">{FARES.map((fare, i) => {
          const ride = fleetOrder[i];
          return <article className="rr-ride" key={fare.type}>
            <div className="rr-ride-art"><img src={landingImage(ride.image)} alt="" loading="lazy" /></div>
            <div className="rr-ride-info"><h3>{ride.name}</h3><p>{ride.description}</p><span className="rr-rate">{fare.perKm}</span></div>
          </article>;
        })}</div>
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
    </PublicLayout>
  );
};

export default LandingPage;
