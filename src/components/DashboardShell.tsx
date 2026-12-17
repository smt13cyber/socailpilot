import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Calendar,
  Clock,
  CreditCard,
  FileText,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  Moon,
  PenSquare,
  Send,
  Settings,
  Shield,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { markNotificationRead } from '../services/firestoreService';
import type { PostDoc, SocialPlatformId } from '../types/socialpilot';
import { AdminDashboardView } from './AdminDashboardView';
import { AiAssistantView } from './AiAssistantView';
import { AnalyticsView } from './AnalyticsView';
import { ContentCalendarView } from './ContentCalendarView';
import { OverviewView, type DashboardSection } from './OverviewView';
import { PostComposerView } from './PostComposerView';
import { PostListView } from './PostListView';
import { SettingsBillingView } from './SettingsBillingView';
import { SocialAccountsView } from './SocialAccountsView';

const NAV_ITEMS: Array<{ id: DashboardSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'accounts', label: 'Social Accounts', icon: Link2 },
  { id: 'create', label: 'Create Post', icon: PenSquare },
  { id: 'calendar', label: 'Content Calendar', icon: Calendar },
  { id: 'scheduled', label: 'Scheduled Posts', icon: Clock },
  { id: 'published', label: 'Published Posts', icon: Send },
  { id: 'drafts', label: 'Drafts', icon: FileText },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'ai', label: 'AI Assistant', icon: Sparkles },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'billing', label: 'Billing', icon: CreditCard },
];

export function DashboardShell() {
  const { user, profile, workspace, notifications, isAdmin, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<PostDoc | null>(null);
  const [aiPrefill, setAiPrefill] = useState<{
    content: string;
    hashtagsText: string;
    platform?: SocialPlatformId;
  } | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleSelectSection = (section: DashboardSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
    if (section !== 'create') {
      setEditingPost(null);
      setAiPrefill(null);
    }
  };

  const handleEditPost = (post: PostDoc) => {
    setEditingPost(post);
    setAiPrefill(null);
    setActiveSection('create');
  };

  const handleAiToComposer = (payload: {
    content: string;
    hashtagsText: string;
    platform?: SocialPlatformId;
  }) => {
    setEditingPost(null);
    setAiPrefill(payload);
    setActiveSection('create');
  };

  const allNavItems = isAdmin
    ? [...NAV_ITEMS, { id: 'admin' as DashboardSection, label: 'Admin Console', icon: Shield }]
    : NAV_ITEMS;

  const currentLabel = allNavItems.find((item) => item.id === activeSection)?.label || 'Overview';

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          SocialPilot
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {allNavItems.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
            {profile?.displayName || user?.displayName || 'Creator'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {user?.email}
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full z-10">
            {SidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-8 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
              <span>{workspace?.name || 'Workspace'}</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{currentLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle light or dark theme"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Workspace notifications"
              className="relative p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-bold leading-none tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">Notifications</span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-xs text-slate-500 hover:text-slate-900"
                  >
                    Close
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">No notifications yet.</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {notifications.slice(0, 8).map((n) => (
                      <div
                        key={n.id}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{n.title}</span>
                          {!n.read && (
                            <button
                              type="button"
                              onClick={() => void markNotificationRead(n.id)}
                              className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-slate-400">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {activeSection === 'overview' && (
            <OverviewView onNavigate={handleSelectSection} onEditPost={handleEditPost} />
          )}
          {activeSection === 'accounts' && <SocialAccountsView />}
          {activeSection === 'create' && (
            <PostComposerView
              editingPost={editingPost}
              prefillContent={aiPrefill}
              onClearEditing={() => {
                setEditingPost(null);
                setAiPrefill(null);
              }}
              onDone={(target) => handleSelectSection(target)}
            />
          )}
          {activeSection === 'calendar' && (
            <ContentCalendarView
              onEditPost={handleEditPost}
              onCreateNew={() => handleSelectSection('create')}
            />
          )}
          {activeSection === 'scheduled' && (
            <PostListView
              mode="scheduled"
              onEditPost={handleEditPost}
              onCreateNew={() => handleSelectSection('create')}
            />
          )}
          {activeSection === 'published' && (
            <PostListView
              mode="published"
              onEditPost={handleEditPost}
              onCreateNew={() => handleSelectSection('create')}
            />
          )}
          {activeSection === 'drafts' && (
            <PostListView
              mode="drafts"
              onEditPost={handleEditPost}
              onCreateNew={() => handleSelectSection('create')}
            />
          )}
          {activeSection === 'analytics' && <AnalyticsView />}
          {activeSection === 'ai' && <AiAssistantView onSendToComposer={handleAiToComposer} />}
          {activeSection === 'settings' && <SettingsBillingView tab="settings" />}
          {activeSection === 'billing' && <SettingsBillingView tab="billing" />}
          {activeSection === 'admin' && <AdminDashboardView />}
        </main>
      </div>
    </div>
  );
}
