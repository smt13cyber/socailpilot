import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Save, Send, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  logAuditEvent,
  savePostDocument,
  syncUsageCounters,
} from '../services/firestoreService';
import type { SocialPlatformId } from '../types/socialpilot';

type AiMode =
  | 'generate_caption'
  | 'generate_hashtags'
  | 'post_ideas'
  | 'rewrite_caption'
  | 'improve_grammar'
  | 'content_calendar'
  | 'suggest_topics';

interface AiResult {
  caption: string;
  hashtags: string[];
  suggestedCta: string;
  ideas: Array<{ title: string; angle: string; caption: string; hashtags: string[]; cta: string }>;
  calendarEntries: Array<{
    day: string;
    platform: string;
    topic: string;
    caption: string;
    hashtags: string[];
    cta: string;
  }>;
}

interface AiAssistantViewProps {
  onSendToComposer: (payload: { content: string; hashtagsText: string; platform?: SocialPlatformId }) => void;
}

export function AiAssistantView({ onSendToComposer }: AiAssistantViewProps) {
  const { user, workspace, usage, subscription, adminSettings, apiFetch } = useAuth();
  const [mode, setMode] = useState<AiMode>('generate_caption');
  const [topic, setTopic] = useState('');
  const [platform, setPlatform] = useState<SocialPlatformId>('linkedin');
  const [language, setLanguage] = useState('English');
  const [tone, setTone] = useState('Professional & Engaging');
  const [targetAudience, setTargetAudience] = useState('Founders, creators & marketing teams');
  const [existingDraft, setExistingDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [editableCaption, setEditableCaption] = useState('');
  const [editableHashtags, setEditableHashtags] = useState('');
  const [editableCta, setEditableCta] = useState('');
  const [result, setResult] = useState<AiResult | null>(null);

  const activePlan = subscription?.planId || 'free';
  const aiUsed = usage?.aiGenerationsCount ?? 0;
  const aiLimit = activePlan === 'free' ? adminSettings.freeAiMonthlyLimit : 500;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError(null);
    setSavedNotice(null);

    if (aiUsed >= aiLimit) {
      setError(`Monthly AI assistant limit reached (${aiUsed} / ${aiLimit}).`);
      return;
    }

    setLoading(true);
    try {
      const data = await apiFetch<{ result: AiResult }>('/api/ai/generate', {
        method: 'POST',
        body: JSON.stringify({
          mode,
          topic,
          platform,
          language,
          tone,
          targetAudience,
          existingDraft: existingDraft || undefined,
        }),
      });

      setResult(data.result);
      setEditableCaption(data.result.caption || '');
      setEditableHashtags((data.result.hashtags || []).join(' '));
      setEditableCta(data.result.suggestedCta || '');

      await syncUsageCounters(user.uid, {
        aiGenerationsCount: aiUsed + 1,
      });
      await logAuditEvent({
        ownerId: user.uid,
        actorEmail: user.email || '',
        action: 'AI_CONTENT_GENERATED',
        resourceType: 'ai',
        resourceId: mode,
        details: `Generated ${mode} for ${platform}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI generation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDraft = async (captionText: string, tagsText: string, ctaText: string) => {
    if (!user) return;
    const combined = ctaText ? `${captionText}\n\n${ctaText}` : captionText;
    await savePostDocument({
      ownerId: user.uid,
      workspaceId: workspace?.id || `${user.uid}_default`,
      content: combined,
      hashtagsText: tagsText,
      mediaUrl: '',
      mediaType: 'none',
      platforms: [platform],
      targetAccountIds: [],
      status: 'Draft',
      scheduledFor: '',
      timezone: workspace?.timezone || 'UTC',
    });
    setSavedNotice('Saved generated post to Drafts.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            AI Content Assistant
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Generate captions, hashtags, post ideas, and content calendars ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {aiUsed} / {aiLimit}
            </span>{' '}
            monthly runs used
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
        >
          <div>
            <label htmlFor="ai-mode" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Assistant Task
            </label>
            <select
              id="ai-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as AiMode)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              <option value="generate_caption">Generate Captions</option>
              <option value="generate_hashtags">Generate Hashtags</option>
              <option value="post_ideas">Generate Post Ideas</option>
              <option value="rewrite_caption">Rewrite Caption</option>
              <option value="improve_grammar">Improve Grammar</option>
              <option value="content_calendar">Generate 5-Day Content Calendar</option>
              <option value="suggest_topics">Suggest Content Topics</option>
            </select>
          </div>

          <div>
            <label htmlFor="ai-topic" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Topic or Campaign Brief
            </label>
            <input
              id="ai-topic"
              type="text"
              required
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Launching our automated workflow update for agencies"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-platform" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Platform
              </label>
              <select
                id="ai-platform"
                value={platform}
                onChange={(e) => setPlatform(e.target.value as SocialPlatformId)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="linkedin">LinkedIn</option>
                <option value="instagram">Instagram</option>
                <option value="x">X</option>
                <option value="facebook">Facebook Pages</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="pinterest">Pinterest</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-lang" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Language
              </label>
              <input
                id="ai-lang"
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-tone" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Tone
              </label>
              <input
                id="ai-tone"
                type="text"
                value={tone}
                onChange={(e) => setTone(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="ai-audience" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Target Audience
              </label>
              <input
                id="ai-audience"
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {(mode === 'rewrite_caption' || mode === 'improve_grammar') && (
            <div>
              <label htmlFor="ai-draft" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Existing Caption Draft
              </label>
              <textarea
                id="ai-draft"
                rows={4}
                required
                value={existingDraft}
                onChange={(e) => setExistingDraft(e.target.value)}
                placeholder="Paste your draft here..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Generating with Gemini...' : 'Generate Content'}
          </button>
        </form>

        {/* Editable Output Column */}
        <div className="lg:col-span-7 space-y-5">
          {!result ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Enter your topic, platform, tone, and target audience to generate editable captions, hashtags, CTAs, and content plans.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">Editable Primary Output</h2>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Caption</label>
                  <textarea
                    rows={4}
                    value={editableCaption}
                    onChange={(e) => setEditableCaption(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Hashtags</label>
                  <input
                    type="text"
                    value={editableHashtags}
                    onChange={(e) => setEditableHashtags(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-indigo-600 dark:text-indigo-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Suggested CTA</label>
                  <input
                    type="text"
                    value={editableCta}
                    onChange={(e) => setEditableCta(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveDraft(editableCaption, editableHashtags, editableCta)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save to Drafts
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onSendToComposer({
                        content: editableCta ? `${editableCaption}\n\n${editableCta}` : editableCaption,
                        hashtagsText: editableHashtags,
                        platform,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Use in Composer
                  </button>
                </div>
              </div>

              {result.ideas.length > 0 && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Post Ideas &amp; Topics</h3>
                  <div className="space-y-3">
                    {result.ideas.map((idea, idx) => (
                      <div key={idx} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{idea.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{idea.angle}</div>
                        <p className="text-xs text-slate-700 dark:text-slate-300">{idea.caption}</p>
                        <button
                          type="button"
                          onClick={() =>
                            onSendToComposer({
                              content: `${idea.caption}\n\n${idea.cta}`,
                              hashtagsText: idea.hashtags.join(' '),
                              platform,
                            })
                          }
                          className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          Open in Composer
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.calendarEntries.length > 0 && (
                <div className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Generated Content Calendar</h3>
                  <div className="space-y-3">
                    {result.calendarEntries.map((entry, idx) => (
                      <div key={idx} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
                        <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {entry.day} · {entry.platform} · {entry.topic}
                        </div>
                        <p className="text-xs text-slate-800 dark:text-slate-200">{entry.caption}</p>
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleSaveDraft(entry.caption, entry.hashtags.join(' '), entry.cta)}
                            className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                          >
                            Save Draft
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onSendToComposer({
                                content: `${entry.caption}\n\n${entry.cta}`,
                                hashtagsText: entry.hashtags.join(' '),
                                platform,
                              })
                            }
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            Schedule in Composer
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
