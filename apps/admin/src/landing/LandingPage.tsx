import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Car,
  Bike,
  Shield,
  ShieldCheck,
  MapPin,
  Clock,
  CreditCard,
  Phone,
  Mail,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Sparkles,
  FileText,
} from 'lucide-react';
import { COMPANY_INFO, FARES } from './landingData';

export const LandingPage: React.FC = () => {
  const [selectedRide, setSelectedRide] = useState<number>(0);
  const [estKm, setEstKm] = useState<number>(8);

  // Compute live estimate based on selected category and km
  const currentCategory = FARES[selectedRide];
  const baseRate = selectedRide === 0 ? 30 : selectedRide === 1 ? 50 : selectedRide === 2 ? 70 : 20;
  const kmRate = selectedRide === 0 ? 12 : selectedRide === 1 ? 15 : selectedRide === 2 ? 19 : 8;
  const computedFare = Math.round(baseRate + (Math.max(0, estKm - 1.5) * kmRate));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased selection:bg-orange-500 selection:text-white">
      {/* Corporate Compliance Top Bar */}
      <div className="bg-slate-900 text-slate-300 text-xs py-2 px-4 border-b border-slate-800">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-medium text-white">Official Platform:</span>
            <span>{COMPANY_INFO.legalName}</span>
            <span className="hidden md:inline text-slate-500">|</span>
            <span className="hidden md:inline text-slate-400">CIN: {COMPANY_INFO.cin}</span>
          </div>
          <div className="flex items-center gap-4 text-slate-400">
            <span className="hidden sm:inline">24x7 Support:</span>
            <a href={`tel:${COMPANY_INFO.phone}`} className="hover:text-white transition flex items-center gap-1">
              <Phone size={12} />
              <span>{COMPANY_INFO.phone}</span>
            </a>
            <span className="text-slate-600">&bull;</span>
            <a href={`mailto:${COMPANY_INFO.supportEmail}`} className="hover:text-white transition flex items-center gap-1">
              <Mail size={12} />
              <span>{COMPANY_INFO.supportEmail}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Navbar */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 via-orange-500 to-orange-600 flex items-center justify-center text-white font-extrabold text-xl shadow-md shadow-orange-500/20 group-hover:scale-105 transition-transform">
              R
            </div>
            <div>
              <div className="text-2xl font-black tracking-tight text-slate-900 leading-none">
                Mr. <span className="text-orange-600">Rideo</span>
              </div>
              <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mt-0.5">
                Mobility & Taxi Network
              </div>
            </div>
          </Link>

          {/* Nav Links */}
          <nav className="hidden lg:flex items-center gap-8 text-sm font-semibold text-slate-600">
            <a href="#services" className="hover:text-orange-600 transition">Our Services</a>
            <a href="#fares" className="hover:text-orange-600 transition">Fare Estimates</a>
            <a href="#safety" className="hover:text-orange-600 transition">Safety & Trust</a>
            <a href="#driver" className="hover:text-orange-600 transition">Drive With Us</a>
            <Link to="/pricing" className="hover:text-orange-600 transition">Pricing Policy</Link>
            <Link to="/contact" className="hover:text-orange-600 transition">Contact & Grievance</Link>
          </nav>

          {/* Action CTAs */}
          <div className="flex items-center gap-3">
            <a
              href="#fares"
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-xl text-sm font-semibold bg-orange-50 text-orange-700 hover:bg-orange-100 transition border border-orange-200"
            >
              Get Fare
            </a>
            <Link
              to="/admin"
              className="inline-flex items-center justify-center px-4 py-2 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 transition shadow-sm hover:shadow"
            >
              Admin Portal
            </Link>
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28 bg-gradient-to-b from-orange-50/50 via-white to-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Hero Left Content */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-orange-100/80 text-orange-800 text-xs font-bold tracking-wide border border-orange-200/60 shadow-sm">
                <Sparkles size={14} className="text-orange-600" />
                <span>Next-Generation Ride Hailing Across India</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black text-slate-900 tracking-tight leading-[1.12]">
                Affordable, Safe & <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-600 to-amber-500">Instant Rides</span> at Your Doorstep
              </h1>

              <p className="text-lg text-slate-600 leading-relaxed max-w-2xl">
                Book commercial Cabs, Autos, and Bike Taxis with upfront transparent pricing, 100% verified driver-partners, live GPS tracking, and instant cashless NPCI UPI QR settlements.
              </p>

              {/* Service Badges */}
              <div className="grid grid-cols-3 gap-3 pt-2 max-w-lg">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm text-center">
                  <div className="text-xl font-black text-orange-600">₹8 /km</div>
                  <div className="text-xs text-slate-500 font-medium mt-0.5">Moto Bike Taxi</div>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm text-center">
                  <div className="text-xl font-black text-orange-600">₹12 /km</div>
                  <div className="text-xs text-slate-500 font-medium mt-0.5">Auto Rickshaw</div>
                </div>
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-sm text-center">
                  <div className="text-xl font-black text-orange-600">₹14 /km</div>
                  <div className="text-xs text-slate-500 font-medium mt-0.5">AC Cab / Sedan</div>
                </div>
              </div>

              {/* CTAs */}
              <div className="flex flex-wrap items-center gap-4 pt-4">
                <a
                  href="#fares"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-sm shadow-lg shadow-orange-600/25 hover:shadow-orange-600/35 transition -translate-y-0.5"
                >
                  <span>Check Trip Estimate</span>
                  <ArrowRight size={16} />
                </a>
                <Link
                  to="/terms"
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm border border-slate-200 shadow-sm transition"
                >
                  <span>Terms & Pricing</span>
                  <ExternalLink size={14} className="text-slate-400" />
                </Link>
              </div>

              {/* Trust Indicators */}
              <div className="pt-6 border-t border-slate-200/80 flex flex-wrap items-center gap-6 text-xs font-semibold text-slate-500">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck size={16} className="text-emerald-600" />
                  <span>100% KYC Verified Drivers</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CreditCard size={16} className="text-blue-600" />
                  <span>RBI-Compliant Dynamic UPI QR</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock size={16} className="text-amber-600" />
                  <span>24/7 SOS Emergency Desk</span>
                </div>
              </div>
            </div>

            {/* Hero Right: Interactive Fare Calculator Card */}
            <div className="lg:col-span-5" id="fares">
              <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-xl shadow-slate-200/60 relative">
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">Live Fare Estimator</h2>
                    <p className="text-xs text-slate-500">Transparent rates & zero surge surprises</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200">
                    Active Rates
                  </span>
                </div>

                {/* Vehicle Selector */}
                <div className="space-y-2 mb-6">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Select Vehicle Category
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {FARES.map((fare, idx) => (
                      <button
                        key={idx}
                        onClick={() => setSelectedRide(idx)}
                        className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                          selectedRide === idx
                            ? 'bg-orange-50 border-orange-500 text-orange-950 shadow-sm'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold">{fare.category}</div>
                          <div className="text-[11px] text-slate-500">{fare.perKm}</div>
                        </div>
                        {selectedRide === idx && (
                          <CheckCircle2 size={16} className="text-orange-600 flex-shrink-0" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Distance Slider */}
                <div className="mb-6 space-y-2">
                  <div className="flex justify-between items-center text-xs font-bold text-slate-700">
                    <span>Trip Distance</span>
                    <span className="text-orange-600 font-black text-sm">{estKm} km</span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="50"
                    value={estKm}
                    onChange={(e) => setEstKm(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-orange-600"
                  />
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>1 km</span>
                    <span>25 km</span>
                    <span>50 km</span>
                  </div>
                </div>

                {/* Estimate Result Box */}
                <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-5 mb-5 shadow-inner">
                  <div className="text-xs text-slate-400 uppercase font-bold tracking-wider">
                    Estimated Ride Fare
                  </div>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl sm:text-4xl font-black text-orange-400">
                      ₹{computedFare}
                    </span>
                    <span className="text-xs text-slate-400">(incl. base & distance)</span>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-700/60 text-[11px] text-slate-300 space-y-1">
                    <div className="flex justify-between">
                      <span>Base Fare:</span>
                      <span className="font-semibold text-white">{currentCategory.baseFare}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Rate per km:</span>
                      <span className="font-semibold text-white">{currentCategory.perKm}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Payment Method:</span>
                      <span className="font-semibold text-emerald-400">Cashless Dynamic UPI QR</span>
                    </div>
                  </div>
                </div>

                <Link
                  to="/refund-policy"
                  className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 text-center block transition hover:bg-slate-50"
                >
                  * Free cancellation within 3 mins &bull; View Cancellation & Refund Policy &rarr;
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SERVICE CATEGORIES GRID */}
      <section className="py-16 sm:py-24 bg-white border-y border-slate-200" id="services">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-xs uppercase font-bold text-orange-600 tracking-wider mb-2">
              Fleet & Offerings
            </h2>
            <p className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
              A Ride for Every Journey and Budget
            </p>
            <p className="text-slate-600 text-sm sm:text-base mt-3">
              Operated exclusively with registered commercial driver-partners under Door to Destination Technologies Private Limited.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {FARES.map((fare, idx) => (
              <div
                key={idx}
                className="bg-slate-50 hover:bg-white rounded-2xl p-6 border border-slate-200 hover:border-orange-300 transition-all duration-200 hover:shadow-lg hover:-translate-y-1 flex flex-col justify-between"
              >
                <div>
                  <div className="w-12 h-12 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center font-bold mb-4">
                    {idx === 3 ? <Bike size={24} /> : <Car size={24} />}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-1">{fare.category}</h3>
                  <p className="text-xs text-slate-500 mb-4">{fare.tagline}</p>

                  <div className="bg-white p-3 rounded-xl border border-slate-200 mb-4">
                    <div className="text-xs text-slate-400 font-semibold">Pricing Structure</div>
                    <div className="text-sm font-bold text-slate-800 mt-0.5">{fare.baseFare}</div>
                    <div className="text-xs font-semibold text-orange-600">{fare.perKm}</div>
                  </div>

                  <ul className="space-y-2 text-xs text-slate-600 mb-6">
                    {fare.features.map((feat, fIdx) => (
                      <li key={fIdx} className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <a
                  href="#fares"
                  onClick={() => setSelectedRide(idx)}
                  className="w-full py-2.5 rounded-xl text-center text-xs font-bold bg-white hover:bg-orange-600 hover:text-white text-slate-700 border border-slate-300 hover:border-orange-600 transition"
                >
                  Estimate Fare
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SAFETY & COMPLIANCE FIRST */}
      <section className="py-16 sm:py-24 bg-slate-900 text-white" id="safety">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                <ShieldCheck size={14} />
                <span>Safety & Regulatory Architecture</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                Your Safety is Embedded in Every Line of Code
              </h2>
              <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
                At Mr. Rideo, safety is not an afterthought. We implement multi-tier background checks, telemetry monitoring, and emergency response capabilities in compliance with Indian Motor Vehicle Aggregator Guidelines.
              </p>

              <div className="space-y-4 pt-2">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-orange-500/20 text-orange-400 flex items-center justify-center flex-shrink-0 mt-1 border border-orange-500/30">
                    <Shield size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Aadhaar & Police Background Verified Drivers</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Driver-Partners undergo biometric Aadhaar KYC verification, commercial driving license validation, and vehicle fitness inspections before their first dispatch.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center flex-shrink-0 mt-1 border border-emerald-500/30">
                    <MapPin size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Live Real-Time Telemetry & Share Trip</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Share your live moving vehicle coordinates with loved ones via WhatsApp or SMS. GPS telemetry is continuously validated against the designated route.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center flex-shrink-0 mt-1 border border-blue-500/30">
                    <CreditCard size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">PCI-DSS Tokenized UPI & Online Payments</h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Payments are processed seamlessly via our RBI-authorized partner Razorpay. Zero storage of sensitive card or bank details on company servers.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="bg-slate-800/80 border border-slate-700 rounded-3xl p-6 sm:p-8 space-y-6">
                <div className="flex items-center justify-between pb-4 border-b border-slate-700">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-red-500/20 text-red-400 flex items-center justify-center font-bold text-xs">
                      SOS
                    </div>
                    <div>
                      <div className="text-sm font-bold text-white">24x7 Emergency Assistance</div>
                      <div className="text-xs text-slate-400">Direct integration with local law enforcement (112)</div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-red-500/20 text-red-300 text-xs font-bold border border-red-500/30">
                    Priority P0
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-700/60">
                    <div className="text-slate-400 font-medium">OTP Verification</div>
                    <div className="text-base font-bold text-white mt-1">Ride-Start Guard</div>
                    <div className="text-[11px] text-slate-500 mt-1">Prevents ride mix-ups</div>
                  </div>
                  <div className="bg-slate-900/60 p-4 rounded-xl border border-slate-700/60">
                    <div className="text-slate-400 font-medium">Refund Timeline</div>
                    <div className="text-base font-bold text-emerald-400 mt-1">5-7 Working Days</div>
                    <div className="text-[11px] text-slate-500 mt-1">Direct to original source</div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/20 text-xs text-orange-200">
                  <span className="font-bold text-orange-300">Grievance Redressal Assurance: </span>
                  All rider or driver disputes are logged and acknowledged within 24 hours under the Consumer Protection (E-Commerce) Rules, 2020.
                </div>

                <div className="flex gap-3">
                  <Link
                    to="/privacy"
                    className="flex-1 py-2.5 px-4 rounded-xl text-center text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white transition"
                  >
                    Privacy Policy &rarr;
                  </Link>
                  <Link
                    to="/refund-policy"
                    className="flex-1 py-2.5 px-4 rounded-xl text-center text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-white transition"
                  >
                    Refund Policy &rarr;
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* DRIVER PARTNER EARNING SECTION */}
      <section className="py-16 sm:py-24 bg-white" id="driver">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-gradient-to-r from-orange-600 to-amber-600 rounded-3xl p-8 sm:p-12 text-white shadow-xl">
            <div className="max-w-3xl space-y-4">
              <span className="px-3 py-1 rounded-full bg-white/20 text-white text-xs font-bold uppercase tracking-wider backdrop-blur-sm">
                Driver-Partner Program
              </span>
              <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
                Drive Your Cab, Auto, or Bike & Earn with Dignity
              </h2>
              <p className="text-orange-100 text-sm sm:text-base leading-relaxed">
                Join thousands of driver-partners who trust Mr. Rideo. Enjoy daily direct bank settlements, low platform commissions, flexible hours, and 24/7 dedicated driver support.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4 border border-white/20">
                  <div className="text-2xl font-black">Daily Payouts</div>
                  <div className="text-xs text-orange-100 mt-1">Direct settlement to your bank account</div>
                </div>
                <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4 border border-white/20">
                  <div className="text-2xl font-black">₹0 Onboarding</div>
                  <div className="text-xs text-orange-100 mt-1">No registration fee to get started</div>
                </div>
                <div className="bg-white/10 backdrop-blur-sm rounded-xl p-4 border border-white/20">
                  <div className="text-2xl font-black">Dynamic QR</div>
                  <div className="text-xs text-orange-100 mt-1">Accept UPI directly on driver screen</div>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap gap-4">
                <a
                  href={`mailto:${COMPANY_INFO.supportEmail}?subject=Driver%20Partner%20Onboarding`}
                  className="px-6 py-3 rounded-xl bg-white text-orange-700 font-bold text-sm shadow-md hover:bg-orange-50 transition"
                >
                  Apply as Driver Partner
                </a>
                <a
                  href={`tel:${COMPANY_INFO.phone}`}
                  className="px-6 py-3 rounded-xl bg-orange-700/50 hover:bg-orange-700 text-white font-bold text-sm border border-white/20 transition"
                >
                  Call Driver Support
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* COMPLIANCE & LEGAL POLICY QUICK ACCESS */}
      <section className="py-16 bg-slate-100 border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <h2 className="text-xs uppercase font-bold text-orange-600 tracking-wider mb-2">
              Transparency & Legal Governance
            </h2>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Fully Compliant with Indian E-Commerce & RBI Norms
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              to="/terms"
              className="bg-white p-5 rounded-xl border border-slate-200 hover:border-orange-400 hover:shadow-md transition group"
            >
              <FileText size={20} className="text-orange-600 mb-2 group-hover:scale-110 transition-transform" />
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-orange-600 transition">
                Terms of Service &rarr;
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                User obligations, ride rules, dispatch policy, and liability limits.
              </p>
            </Link>

            <Link
              to="/privacy"
              className="bg-white p-5 rounded-xl border border-slate-200 hover:border-orange-400 hover:shadow-md transition group"
            >
              <Shield size={20} className="text-emerald-600 mb-2 group-hover:scale-110 transition-transform" />
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-orange-600 transition">
                Privacy Policy &rarr;
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                GPS telemetry usage, DPDP 2023 compliance, and account deletion.
              </p>
            </Link>

            <Link
              to="/refund-policy"
              className="bg-white p-5 rounded-xl border border-slate-200 hover:border-orange-400 hover:shadow-md transition group"
            >
              <CreditCard size={20} className="text-blue-600 mb-2 group-hover:scale-110 transition-transform" />
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-orange-600 transition">
                Refund & Cancellation &rarr;
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Free 3-min cancellation, SLA, and 5-7 business day refund timeline.
              </p>
            </Link>

            <Link
              to="/contact"
              className="bg-white p-5 rounded-xl border border-slate-200 hover:border-orange-400 hover:shadow-md transition group"
            >
              <Phone size={20} className="text-purple-600 mb-2 group-hover:scale-110 transition-transform" />
              <h3 className="font-bold text-sm text-slate-900 group-hover:text-orange-600 transition">
                Contact & Grievance &rarr;
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Corporate address, helpline, and IT Act Grievance Officer desk.
              </p>
            </Link>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-slate-950 text-slate-400 py-12 border-t border-slate-800 text-xs leading-relaxed">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 pb-10 border-b border-slate-800">
            {/* Col 1: Brand & Company */}
            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-orange-600 flex items-center justify-center text-white font-black text-sm">
                  R
                </div>
                <span className="text-lg font-black text-white">Mr. Rideo</span>
              </div>
              <p className="text-slate-400 text-xs max-w-sm">
                Mr. Rideo is an on-demand mobility aggregation platform operated by{' '}
                <strong className="text-slate-200 font-bold">{COMPANY_INFO.legalName}</strong>.
              </p>
              <div className="text-[11px] text-slate-500 space-y-1">
                <div>CIN: {COMPANY_INFO.cin}</div>
                <div>Registered Office: {COMPANY_INFO.address.line1}, {COMPANY_INFO.address.line2}, {COMPANY_INFO.address.city}, {COMPANY_INFO.address.state} - {COMPANY_INFO.address.pincode}</div>
              </div>
            </div>

            {/* Col 2: Services */}
            <div>
              <div className="text-white font-bold text-xs uppercase tracking-wider mb-3">Our Services</div>
              <ul className="space-y-2">
                <li><a href="#fares" className="hover:text-white transition">Mr. Rideo Auto</a></li>
                <li><a href="#fares" className="hover:text-white transition">Mr. Rideo Cab (AC)</a></li>
                <li><a href="#fares" className="hover:text-white transition">Mr. Rideo Moto (Bike)</a></li>
                <li><a href="#fares" className="hover:text-white transition">Rentals & Outstation</a></li>
                <li><Link to="/pricing" className="hover:text-white transition">Tariff Structure</Link></li>
              </ul>
            </div>

            {/* Col 3: Legal Policies (RBI/Razorpay Required) */}
            <div>
              <div className="text-white font-bold text-xs uppercase tracking-wider mb-3">Legal & Policies</div>
              <ul className="space-y-2">
                <li><Link to="/terms" className="hover:text-white transition">Terms & Conditions</Link></li>
                <li><Link to="/privacy" className="hover:text-white transition">Privacy Policy</Link></li>
                <li><Link to="/refund-policy" className="hover:text-white transition">Refund & Cancellation</Link></li>
                <li><Link to="/pricing" className="hover:text-white transition">Pricing & Fare Policy</Link></li>
                <li><Link to="/contact" className="hover:text-white transition">Grievance Redressal</Link></li>
              </ul>
            </div>

            {/* Col 4: Contact Support */}
            <div>
              <div className="text-white font-bold text-xs uppercase tracking-wider mb-3">Customer Support</div>
              <ul className="space-y-2">
                <li>
                  <a href={`mailto:${COMPANY_INFO.supportEmail}`} className="hover:text-white transition flex items-center gap-1.5">
                    <Mail size={13} />
                    <span>{COMPANY_INFO.supportEmail}</span>
                  </a>
                </li>
                <li>
                  <a href={`tel:${COMPANY_INFO.phone}`} className="hover:text-white transition flex items-center gap-1.5">
                    <Phone size={13} />
                    <span>{COMPANY_INFO.phone}</span>
                  </a>
                </li>
                <li className="pt-2">
                  <span className="text-slate-500 block text-[11px]">Grievance Officer:</span>
                  <span className="text-slate-300 font-medium">{COMPANY_INFO.grievanceOfficer.name}</span>
                </li>
                <li className="pt-2">
                  <Link
                    to="/admin"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white transition text-[11px]"
                  >
                    <span>Staff Portal</span>
                    <ExternalLink size={10} />
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Copyright */}
          <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-slate-500 text-[11px]">
            <div>
              &copy; {new Date().getFullYear()} {COMPANY_INFO.legalName}. All rights reserved.
            </div>
            <div className="flex items-center gap-4">
              <span>PCI-DSS Tokenized Payments via Razorpay</span>
              <span>&bull;</span>
              <span>NPCI UPI Standard</span>
              <span>&bull;</span>
              <span>Govt. of India Aggregator Guidelines Compliant</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
export default LandingPage;
