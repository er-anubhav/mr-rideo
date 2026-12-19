import React from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  COMPANY_INFO, TERMS_AND_CONDITIONS, PRIVACY_POLICY, REFUND_POLICY,
  PRICING_POLICY, CONTACT_POLICY,
} from './landingData';
import { PublicLayout, policyLinks } from './PublicLayout';

const documents = {
  terms: TERMS_AND_CONDITIONS,
  privacy: PRIVACY_POLICY,
  refund: REFUND_POLICY,
  pricing: PRICING_POLICY,
  contact: CONTACT_POLICY,
};

export default function LegalPage({ initialTab = 'terms' }: { initialTab?: keyof typeof documents }) {
  const policy = documents[initialTab];
  const navigate = useNavigate();
  return (
    <PublicLayout>
      <div className="rr-document-heading"><div className="rr-wrap">
        <Link className="rr-text-link" to="/"><ArrowLeft size={16} /> Back to home</Link>
        <p className="rr-eyebrow">Policies &amp; help</p>
        <h1>{policy.title}</h1>
        <p className="rr-document-date">Updated {policy.lastUpdated} · Version 2.0</p>
      </div></div>
      <div className="rr-wrap rr-document-layout">
        <nav className="rr-document-nav" aria-label="Policy documents">
          <ul>{policyLinks.map(link => <li key={link.id}>
            <Link aria-current={initialTab === link.id ? 'page' : undefined} to={link.path}>{link.label}</Link>
          </li>)}</ul>
          <label className="rr-document-select">Choose a document
            <select value={policyLinks.find(link => link.id === initialTab)?.path} onChange={e => navigate(e.target.value)}>
              {policyLinks.map(link => <option key={link.id} value={link.path}>{link.label}</option>)}
            </select>
          </label>
        </nav>
        <article className="rr-document">
          <p className="rr-document-summary">{policy.summary}</p>
          {policy.content.map(section => <section key={section.heading}>
            <h2>{section.heading}</h2>
            {section.paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            {section.bullets && <ul>{section.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}</ul>}
          </section>)}
          <aside className="rr-document-help"><h2>Questions or grievances?</h2>
            <p>Contact the grievance officer for help with a policy or an unresolved issue.</p>
            <div><a className="rr-btn rr-primary" href={`mailto:${COMPANY_INFO.grievanceEmail}?subject=Legal%20Policy%20Inquiry`}>Email the officer <ArrowUpRight size={16} /></a>
              {initialTab !== 'contact' && <Link className="rr-text-link" to="/contact">Contact details <ArrowUpRight size={16} /></Link>}</div>
          </aside>
        </article>
      </div>
    </PublicLayout>
  );
}
