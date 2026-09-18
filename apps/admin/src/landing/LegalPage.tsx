import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  FileText,
  Shield,
  RefreshCw,
  Phone,
  DollarSign,
  ArrowLeft,
  CheckCircle2,
  Building2,
  Mail,
} from 'lucide-react';
import {
  COMPANY_INFO,
  TERMS_AND_CONDITIONS,
  PRIVACY_POLICY,
  REFUND_POLICY,
  CONTACT_POLICY,
  PRICING_POLICY,
  PolicySection,
} from './landingData';

interface LegalPageProps {
  initialTab?: 'terms' | 'privacy' | 'refund' | 'contact' | 'pricing';
}

const TAB_CONFIG = [
  { id: 'terms', label: 'Terms of Service', icon: FileText, data: TERMS_AND_CONDITIONS },
  { id: 'privacy', label: 'Privacy Policy', icon: Shield, data: PRIVACY_POLICY },
  { id: 'refund', label: 'Refund & Cancellation', icon: RefreshCw, data: REFUND_POLICY },
  { id: 'pricing', label: 'Pricing & Fare Policy', icon: DollarSign, data: PRICING_POLICY },
  { id: 'contact', label: 'Contact & Grievance', icon: Phone, data: CONTACT_POLICY },
];

export const LegalPage: React.FC<LegalPageProps> = ({ initialTab = 'terms' }) => {
  const location = useLocation();
  const navigate = useNavigate();

  // Determine active tab from URL path if possible
  const getTabFromPath = (): string => {
    const path = location.pathname.toLowerCase();
    if (path.includes('privacy')) return 'privacy';
    if (path.includes('refund') || path.includes('cancellation')) return 'refund';
    if (path.includes('contact')) return 'contact';
    if (path.includes('pricing')) return 'pricing';
    return initialTab;
  };

  const [activeTab, setActiveTab] = useState<string>(getTabFromPath());

  useEffect(() => {
    setActiveTab(getTabFromPath());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname, initialTab]);

  const currentTab = TAB_CONFIG.find((t) => t.id === activeTab) || TAB_CONFIG[0];
  const policyData: PolicySection = currentTab.data;

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    let targetPath = '/terms';
    if (tabId === 'privacy') targetPath = '/privacy';
    if (tabId === 'refund') targetPath = '/refund-policy';
    if (tabId === 'contact') targetPath = '/contact';
    if (tabId === 'pricing') targetPath = '/pricing';
    navigate(targetPath);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] font-sans antialiased flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="flex items-center gap-2 text-slate-600 hover:text-slate-900 transition-colors mr-2 text-sm font-medium"
            >
              <ArrowLeft size={18} />
              <span>Back to Home</span>
            </Link>
            <div className="h-4 w-px bg-slate-200 hidden sm:block" />
            <Link to="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-white font-bold text-lg shadow-sm">
                R
              </div>
              <span className="text-xl font-bold tracking-tight text-slate-900">
                Mr. <span className="text-orange-600">Rideo</span>
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 size={13} />
              Official RBI & Intermediary Compliance
            </span>
            <Link
              to="/admin"
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 transition shadow-sm"
            >
              Admin Portal
            </Link>
          </div>
        </div>
      </header>

      {/* Sub-Header Banner */}
      <div className="bg-slate-900 text-white py-8 px-4 sm:px-6 lg:px-8 border-b border-slate-800">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-orange-500/20 text-orange-300 text-xs font-medium mb-2 border border-orange-500/30">
                <Building2 size={13} />
                <span>{COMPANY_INFO.legalName}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {policyData.title}
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Last updated: <span className="text-slate-200">{policyData.lastUpdated}</span> | Version 2.0 (RBI & DPDP 2026 Compliant)
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={`mailto:${COMPANY_INFO.supportEmail}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition border border-slate-700"
              >
                <Mail size={13} />
                <span>{COMPANY_INFO.supportEmail}</span>
              </a>
              <a
                href={`tel:${COMPANY_INFO.phone}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition border border-slate-700"
              >
                <Phone size={13} />
                <span>{COMPANY_INFO.phone}</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Main Layout with Sidebar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
          {/* Policy Navigation Sidebar */}
          <nav className="lg:col-span-1 bg-white p-3 rounded-2xl border border-slate-200 shadow-sm sticky top-24 space-y-1">
            <div className="px-3 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Legal Documents
            </div>
            {TAB_CONFIG.map((tab) => {
              const Icon = tab.icon;
              const isActive = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleTabChange(tab.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition text-left ${
                    isActive
                      ? 'bg-orange-50 text-orange-700 border border-orange-200 shadow-sm'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                  }`}
                >
                  <Icon
                    size={18}
                    className={isActive ? 'text-orange-600' : 'text-slate-400'}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}

            <div className="pt-4 mt-4 border-t border-slate-100 px-3">
              <div className="text-xs text-slate-500 font-medium mb-1">Corporate Details:</div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                CIN: {COMPANY_INFO.cin}
                <br />
                Door to Destination Technologies Pvt Ltd
                <br />
                Noida, UP, India
              </p>
            </div>
          </nav>

          {/* Policy Content Viewer */}
          <main className="lg:col-span-3 bg-white p-6 sm:p-10 rounded-2xl border border-slate-200 shadow-sm">
            {/* Document Summary Box */}
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 sm:p-5 mb-8 text-amber-900 text-sm leading-relaxed">
              <div className="font-semibold text-amber-950 mb-1 flex items-center gap-2">
                <CheckCircle2 size={16} className="text-amber-600" />
                <span>Executive Summary</span>
              </div>
              {policyData.summary}
            </div>

            {/* Document Body */}
            <div className="space-y-8">
              {policyData.content.map((sec, idx) => (
                <section key={idx} className="border-b border-slate-100 pb-7 last:border-0 last:pb-0">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 mb-3 tracking-tight">
                    {sec.heading}
                  </h2>
                  <div className="space-y-3 text-slate-600 text-sm sm:text-[15px] leading-relaxed">
                    {sec.paragraphs.map((p, pIdx) => (
                      <p key={pIdx}>{p}</p>
                    ))}
                  </div>

                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="mt-3.5 space-y-2 pl-5 list-disc text-slate-600 text-sm sm:text-[15px] leading-relaxed">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="pl-1">
                          {b}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            {/* Grievance & Compliance Box */}
            <div className="mt-10 pt-8 border-t border-slate-200">
              <div className="bg-slate-50 rounded-xl p-5 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Questions or Grievances?
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Our compliance desk responds to all inquiries within 24 hours.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <a
                    href={`mailto:${COMPANY_INFO.supportEmail}?subject=Legal%20Policy%20Inquiry`}
                    className="px-4 py-2 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-500 transition shadow-sm"
                  >
                    Email Grievance Officer
                  </a>
                  <button
                    onClick={() => handleTabChange('contact')}
                    className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 transition"
                  >
                    Contact Details
                  </button>
                </div>
              </div>
            </div>
          </main>
        </div>
      </div>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-6 mt-12 text-center text-xs text-slate-500">
        <p>
          &copy; {new Date().getFullYear()} {COMPANY_INFO.legalName} (Brand: {COMPANY_INFO.brandName}). All rights reserved.
        </p>
        <div className="mt-2 flex justify-center gap-4 text-slate-400">
          <button onClick={() => handleTabChange('terms')} className="hover:text-slate-600">Terms of Service</button>
          <span>&middot;</span>
          <button onClick={() => handleTabChange('privacy')} className="hover:text-slate-600">Privacy Policy</button>
          <span>&middot;</span>
          <button onClick={() => handleTabChange('refund')} className="hover:text-slate-600">Refund & Cancellation</button>
          <span>&middot;</span>
          <button onClick={() => handleTabChange('contact')} className="hover:text-slate-600">Contact Us</button>
        </div>
      </footer>
    </div>
  );
};
export default LegalPage;
