import React, { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Layers,
  Moon,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import type { AuthModalMode } from './AuthModal';

interface LandingPageProps {
  onOpenAuth: (mode: AuthModalMode) => void;
}

const FAQS = [
  {
    q: 'What is included in the SocialPilot Free Plan?',
    a: 'You can connect up to 3 social channels, publish up to 5 posts per connected account per day, save unlimited drafts, plan with the content calendar, and use the Gemini AI assistant within monthly usage allowances.',
  },
  {
    q: 'How does automatic publishing work?',
    a: 'Scheduled posts are stored in Firestore and registered with our server-side background scheduler. When the scheduled timestamp arrives in your timezone, the worker dispatches your content to the official platform API, retries temporary network failures safely, and records the verified post ID.',
  },
  {
    q: 'How are my social media OAuth credentials secured?',
    a: 'OAuth 2.0 tokens and platform client secrets are stored strictly server-side and are never written to client-readable documents or exposed in browser bundles.',
  },
  {
    q: 'Can I preview platform limits before scheduling?',
    a: 'Yes. The composer validates character counts (such as 280 characters on X) and media requirements (such as required video on TikTok and YouTube) before allowing you to schedule or publish.',
  },
];

const INFO_PAGES: Record<string, { title: string; body: string }> = {
  about: {
    title: 'About SocialPilot',
    body: 'SocialPilot is built for creators, influencers, freelancers, digital marketing agencies, and small businesses who need a single workspace to draft, schedule, and publish social content reliably across major networks.',
  },
  contact: {
    title: 'Contact Support',
    body: 'Reach our product and integration engineering desk at support@socialpilot.app or open your workspace Help panel once signed in for OAuth setup guidance.',
  },
  privacy: {
    title: 'Privacy Policy',
    body: 'Your workspace posts, schedules, and account profiles are isolated per user via Firebase Authentication and Firestore security rules. OAuth access tokens remain strictly on the server and are deleted immediately when you disconnect a channel.',
  },
  terms: {
    title: 'Terms of Service',
    body: 'SocialPilot integrates exclusively with official social platform APIs. Publishing adheres to each network’s rate limits, media policies, and permission scopes.',
  },
  help: {
    title: 'Help Center & OAuth Setup',
    body: 'To connect Instagram, Facebook Pages, LinkedIn, YouTube, Pinterest, TikTok, or X, register your app callback URL in the developer portal and configure the corresponding Client ID and Client Secret in Settings > Secrets.',
  },
};

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const { theme, toggleTheme } = useTheme();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [infoModalKey, setInfoModalKey] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'composer' | 'calendar' | 'queue'>('composer');

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-slate-50/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            SocialPilot
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#features" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#pricing" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#about" className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors whitespace-nowrap shrink-0"
            >
              Login
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('signup')}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Get Started Free
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="flex items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400 mb-4">
                <span>Multi-Channel Publishing</span>
                <span aria-hidden="true">·</span>
                <span>Server-Side Scheduler</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                </button>
              </div>

              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-[1.08]"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)', textWrap: 'balance' }}
              >
                Manage All Your Social Media From One Place
              </h1>

              <p className="mt-5 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                Create, schedule, publish, and manage your social media content with SocialPilot.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  Start Free
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Explore Features
                </a>
              </div>

              <div className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-6">
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">7</div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Official platform APIs</div>
                </div>
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">3 / 5</div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Free accounts &amp; posts/day</div>
                </div>
                <div>
                  <div className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">24/7</div>
                  <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">Timezone queue worker</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                <img
                  src="/src/assets/images/hero_socialpilot_workspace_1797481467783.jpg"
                  alt="SocialPilot command studio workspace showing multi-channel analytics and scheduling"
                  referrerPolicy="no-referrer"
                  className="w-full h-72 sm:h-96 lg:h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Dashboard Preview Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                One workspace built for daily publishing
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
                Switch between writing posts with platform previews, dragging schedules across your calendar, and inspecting live server worker statuses.
              </p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0">
              {(['composer', 'calendar', 'queue'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPreviewTab(tab)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors whitespace-nowrap ${
                    previewTab === tab
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 p-6 space-y-5">
                <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Workspace Preview · {previewTab === 'composer' ? 'Multi-Network Composer' : previewTab === 'calendar' ? 'Timezone Calendar' : 'Scheduler Queue'}
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {previewTab === 'composer' && 'Validate character limits and media formats before publishing'}
                  {previewTab === 'calendar' && 'Visual weekly and monthly schedule with status filters'}
                  {previewTab === 'queue' && 'Automatic retries and verified API response tracking'}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {previewTab === 'composer' && 'Write once, tailor captions with Gemini AI, inspect X (280 chars) vs LinkedIn (3,000 chars) live previews, and attach images or videos.'}
                  {previewTab === 'calendar' && 'Inspect upcoming scheduled slots, edit drafts in place, reschedule dates, or cancel queued jobs across every connected channel.'}
                  {previewTab === 'queue' && 'Every scheduled post creates an idempotent server job. Posts never flip to Published without a real 2xx platform API confirmation.'}
                </p>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Open live workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
              <div className="lg:col-span-8 p-6 sm:p-8 bg-slate-50/70 dark:bg-slate-950/50">
                {previewTab === 'composer' && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                      <span>Target: LinkedIn · X · Instagram</span>
                      <span className="font-mono tabular-nums">148 / 280 chars (X)</span>
                    </div>
                    <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      Shipping our Q4 release workflow today: automated social scheduling with verified OAuth connections and zero manual spreadsheet tracking.
                      <div className="mt-2 text-indigo-600 dark:text-indigo-400 font-medium">
                        #SocialMediaManagement #CreatorWorkflow #ProductLaunch
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Free Plan: 3 accounts · 5 published posts/account/day</span>
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Ready to schedule · America/Los_Angeles</span>
                    </div>
                  </div>
                )}

                {previewTab === 'calendar' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {[
                      { day: 'Mon · 09:00', title: 'Product walkthrough reel', platform: 'Instagram · TikTok', state: 'Scheduled' },
                      { day: 'Wed · 11:30', title: 'Founder Q&A thread', platform: 'X · LinkedIn', state: 'Published' },
                      { day: 'Fri · 15:00', title: 'Weekly customer digest', platform: 'Facebook Pages', state: 'Draft' },
                    ].map((slot) => (
                      <div
                        key={slot.day}
                        className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                      >
                        <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">{slot.day}</div>
                        <div className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">{slot.title}</div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">{slot.platform}</div>
                        <div className="mt-3 text-xs font-medium text-indigo-600 dark:text-indigo-400">{slot.state}</div>
                      </div>
                    ))}
                  </div>
                )}

                {previewTab === 'queue' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                          <th className="pb-2 font-medium">Channel</th>
                          <th className="pb-2 font-medium">Run At</th>
                          <th className="pb-2 font-medium">Status</th>
                          <th className="pb-2 font-medium text-right">Attempts</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                        <tr>
                          <td className="py-3 font-medium">LinkedIn Page</td>
                          <td className="py-3 font-mono tabular-nums">Dec 18 · 09:00 UTC</td>
                          <td className="py-3 text-indigo-600 dark:text-indigo-400 font-medium">Pending</td>
                          <td className="py-3 text-right font-mono tabular-nums">0 / 3</td>
                        </tr>
                        <tr>
                          <td className="py-3 font-medium">X Account</td>
                          <td className="py-3 font-mono tabular-nums">Dec 16 · 14:30 UTC</td>
                          <td className="py-3 text-emerald-600 dark:text-emerald-400 font-medium">Published</td>
                          <td className="py-3 text-right font-mono tabular-nums">1 / 3</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Platform Integrations Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Official integrations for 7 major social channels
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
              Connect accounts via OAuth 2.0 with server-side token storage, automatic refresh handling, and strict adherence to each platform’s media specifications.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
            {[
              { name: 'Instagram', spec: 'Image / Video' },
              { name: 'Facebook Pages', spec: 'Text / Media' },
              { name: 'LinkedIn', spec: 'Text / Media' },
              { name: 'YouTube', spec: 'Video API v3' },
              { name: 'Pinterest', spec: 'Pins API v5' },
              { name: 'TikTok', spec: 'Content API v2' },
              { name: 'X', spec: 'API v2 · 280c' },
            ].map((item) => (
              <div
                key={item.name}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.name}</div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.spec}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Features Asymmetric Bento Grid */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Built for creators, agencies, and lean marketing teams
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-2 p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  <Clock className="w-4 h-4" />
                  <span>01. Background Auto-Scheduler</span>
                </div>
                <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
                  Reliable server-side publishing with automatic retries
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                  Posts are queued in Firestore with timezone awareness. Our background worker checks due jobs, applies idempotency locks to prevent duplicate publishing, retries transient errors, and logs verified API responses.
                </p>
              </div>
              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-6 text-xs text-slate-600 dark:text-slate-400">
                <span>Draft · Scheduled · Processing · Published · Failed · Cancelled</span>
              </div>
            </div>

            <div className="p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-medium text-purple-600 dark:text-purple-400">
                <Sparkles className="w-4 h-4" />
                <span>02. Gemini AI Assistant</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                Captions, hashtags, and 5-day calendars
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Generate platform-tailored captions, hashtags, calls to action, and grammar improvements securely via our server-side Gemini integration.
              </p>
            </div>

            <div className="p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                <Calendar className="w-4 h-4" />
                <span>03. Content Calendar</span>
              </div>
              <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                Monthly, weekly, and daily views
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Filter scheduled and published posts by social network or status, reschedule dates, and edit upcoming posts before publication.
              </p>
            </div>

            <div className="md:col-span-2 p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-6 items-center">
              <div>
                <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>04. Real Analytics &amp; Token Security</span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-slate-100">
                  Zero fake numbers. Strict account isolation.
                </h3>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Every user accesses only their own Firestore records. Engagement metrics are synced strictly from authorized platform APIs—never simulated.
                </p>
              </div>
              <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800">
                <img
                  src="/src/assets/images/creator_studio_collab_1797481470661.jpg"
                  alt="Social media strategists reviewing scheduled campaign content"
                  referrerPolicy="no-referrer"
                  className="w-full h-44 object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="about" className="max-w-7xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                How SocialPilot works
              </h2>
              <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Go from idea to scheduled cross-platform campaign in three clear steps without losing visibility over permissions or quotas.
              </p>
              <div className="mt-8 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center gap-4">
                <img
                  src="/src/assets/images/avatar_founder_portrait_1797481468662.jpg"
                  alt="Elena Vance, Creative Director at Northstar Digital"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-full object-cover shrink-0"
                />
                <div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    “Moving our weekly client queues into SocialPilot cut scheduling handoffs by 6 hours per week across 12 managed channels.”
                  </p>
                  <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Elena Vance · Creative Director, Northstar Digital
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              {[
                {
                  step: '01',
                  icon: Layers,
                  title: 'Connect your official social channels',
                  desc: 'Authorize Instagram, Facebook Pages, LinkedIn, YouTube, Pinterest, TikTok, or X via OAuth 2.0. Missing credentials display clear Integration Setup instructions.',
                },
                {
                  step: '02',
                  icon: Sparkles,
                  title: 'Draft, refine with Gemini AI, and preview',
                  desc: 'Upload images or videos, generate captions and hashtags in your brand voice, and verify character limits across every selected network.',
                },
                {
                  step: '03',
                  icon: Send,
                  title: 'Schedule across timezones or publish now',
                  desc: 'Pick your date and timezone on the content calendar. Our server worker handles due posts automatically with safe retry tracking.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-5"
                >
                  <div className="font-mono text-sm font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums pt-0.5">
                    {item.step}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{item.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="max-w-7xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-2xl mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Transparent plans as your channels grow
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
              Start immediately on the Free Plan. Pro and Agency plans are configurable once payment billing is connected.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                name: 'Free',
                audience: 'For solo creators & testing workflows',
                price: '$0',
                cadence: 'forever',
                cta: 'Start Free',
                featured: true,
                limits: [
                  '3 connected social channels',
                  '5 published posts per account per day',
                  'Unlimited saved drafts',
                  'Monthly, weekly & daily calendar',
                  'Gemini AI assistant (25 runs/month)',
                ],
              },
              {
                name: 'Pro',
                audience: 'For growing brands & influencers',
                price: '$29',
                cadence: 'per month · billing setup required',
                cta: 'Join Waitlist / Preview',
                featured: false,
                limits: [
                  'Up to 25 connected social channels',
                  '2,000 scheduled posts per cycle',
                  'Advanced cross-channel analytics',
                  'Expanded Gemini AI content calendar',
                  'Priority retry queue',
                ],
              },
              {
                name: 'Agency',
                audience: 'For teams & client workspaces',
                price: '$79',
                cadence: 'per month · billing setup required',
                cta: 'Join Waitlist / Preview',
                featured: false,
                limits: [
                  'Up to 100 connected social channels',
                  'Multiple isolated client workspaces',
                  'Team collaboration & approval roles',
                  'Client-level audit trails',
                  'Configurable admin limits',
                ],
              },
            ].map((tier) => (
              <div
                key={tier.name}
                className={`p-7 rounded-2xl bg-white dark:bg-slate-900 border flex flex-col justify-between ${
                  tier.featured
                    ? 'border-indigo-600 dark:border-indigo-500'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{tier.name}</h3>
                    {tier.featured && (
                      <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Active Now</span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tier.audience}</p>
                  <div className="mt-5 flex items-baseline gap-2">
                    <span className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {tier.price}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{tier.cadence}</span>
                  </div>
                  <ul className="mt-6 space-y-3">
                    {tier.limits.map((lim) => (
                      <li key={lim} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                        <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <span>{lim}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className={`mt-8 w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors ${
                    tier.featured
                      ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      : 'border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tier.cta}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ Section */}
        <section className="max-w-4xl mx-auto px-4 sm:px-8 py-16 border-t border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 mb-8">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
            {FAQS.map((item, idx) => {
              const expanded = openFaq === idx;
              return (
                <div key={item.q} className="py-4">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(expanded ? null : idx)}
                    aria-expanded={expanded}
                    className="w-full flex items-center justify-between gap-4 text-left py-1 text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 text-slate-500 transition-transform ${
                        expanded ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {expanded && (
                    <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed pr-8">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <div className="font-display text-base font-bold text-slate-900 dark:text-slate-100">SocialPilot</div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              © {new Date().getFullYear()} SocialPilot. All rights reserved.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-400">
            <button type="button" onClick={() => setInfoModalKey('about')} className="hover:text-indigo-600 dark:hover:text-indigo-400">
              About
            </button>
            <button type="button" onClick={() => setInfoModalKey('contact')} className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Contact
            </button>
            <button type="button" onClick={() => setInfoModalKey('privacy')} className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Privacy Policy
            </button>
            <button type="button" onClick={() => setInfoModalKey('terms')} className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Terms of Service
            </button>
            <button type="button" onClick={() => setInfoModalKey('help')} className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Help Center
            </button>
          </div>
        </div>
      </footer>

      {infoModalKey && INFO_PAGES[infoModalKey] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {INFO_PAGES[infoModalKey].title}
              </h3>
              <button
                type="button"
                onClick={() => setInfoModalKey(null)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {INFO_PAGES[infoModalKey].body}
            </p>
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoModalKey(null)}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
