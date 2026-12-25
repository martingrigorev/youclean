import { useI18n } from '../i18n';
import type { Category, ChannelUpdateSummary, ViewMode } from '../types';
import { ChannelAvatar } from './ChannelAvatar';
import { YtBellIcon, YtHomeIcon, YtSettingsIcon, YtSubscriptionsIcon } from './Icons';

interface SidebarProps {
  expanded: boolean;
  isAdmin: boolean;
  activeView: ViewMode;
  selectedCategoryId: number | null;
  selectedChannelId: string | null;
  categories: Category[];
  channelUpdates: ChannelUpdateSummary[];
  newTotal: number;
  onNavigate: (view: ViewMode, opts?: { categoryId?: number | null; channelId?: string | null }) => void;
}

export function Sidebar({
  expanded,
  isAdmin,
  activeView,
  selectedCategoryId,
  selectedChannelId,
  categories,
  channelUpdates,
  newTotal,
  onNavigate,
}: SidebarProps) {
  const { t, translateCategoryName } = useI18n();
  const navItems: Array<{
    id: ViewMode;
    label: string;
    shortLabel: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'home',
      label: t.navHome,
      shortLabel: t.navHome,
      renderIcon: (active) => <YtHomeIcon className="w-6 h-6 shrink-0" filled={active} />,
    },
    {
      id: 'updates',
      label: t.navUpdates,
      shortLabel: t.navUpdatesShort,
      renderIcon: (active) => <YtBellIcon className="w-6 h-6 shrink-0" filled={active} />,
      badge: newTotal,
    },
    {
      id: 'channels',
      label: t.navChannels,
      shortLabel: t.navChannels,
      renderIcon: (active) => <YtSubscriptionsIcon className="w-6 h-6 shrink-0" filled={active} />,
    },
  ];
  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: t.navAdmin,
      shortLabel: t.navAdminShort,
      renderIcon: (active) => <YtSettingsIcon className="w-6 h-6 shrink-0" filled={active} />,
    });
  }

  return (
    <aside
      className={`hidden md:block shrink-0 sticky top-14 h-[calc(100vh-3.5rem)] bg-white dark:bg-[#0f0f0f] transition-[width] duration-150 overflow-y-auto ${
        expanded ? 'w-60' : 'w-[72px]'
      }`}
    >
      {expanded ? (
        <div className="flex flex-col py-3 px-3">
          <nav className="flex flex-col gap-0.5">
            {navItems.map((item) => {
              const isActive = activeView === item.id && !selectedCategoryId && !selectedChannelId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id, { categoryId: null, channelId: null })}
                  className={`flex items-center justify-between px-3 h-10 rounded-[10px] text-[14px] transition-colors cursor-pointer whitespace-nowrap ${
                    isActive
                      ? 'bg-black/[0.06] dark:bg-white/[0.1] font-semibold'
                      : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                  }`}
                >
                  <span className="flex items-center gap-5 min-w-0">
                    {item.renderIcon(isActive)}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="text-[12px] font-semibold font-mono-tabular text-[#ff0033]">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {categories.length > 0 && (
            <>
              <div className="my-3 border-t border-black/[0.08] dark:border-white/[0.1]" />
              <div className="px-3 pb-1.5 text-[14px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                {t.categoriesTitle}
              </div>
              <div className="flex flex-col gap-0.5">
                {categories.map((cat) => {
                  const active = activeView === 'home' && selectedCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => onNavigate('home', { categoryId: cat.id, channelId: null })}
                      className={`flex items-center justify-between px-3 h-9 rounded-[10px] text-[14px] transition-colors cursor-pointer text-left ${
                        active
                          ? 'bg-black/[0.06] dark:bg-white/[0.1] font-semibold'
                          : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="truncate">{translateCategoryName(cat.name)}</span>
                      {(cat.channelCount ?? 0) > 0 && (
                        <span className="text-[12px] text-[#606060] dark:text-[#888888] font-mono-tabular">
                          {cat.channelCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {channelUpdates.length > 0 && (
            <>
              <div className="my-3 border-t border-black/[0.08] dark:border-white/[0.1]" />
              <div className="px-3 pb-1.5 text-[14px] font-semibold text-[#0f0f0f] dark:text-[#f1f1f1]">
                {t.subscriptionsTitle}
              </div>
              <div className="flex flex-col gap-0.5">
                {channelUpdates.slice(0, 20).map((ch) => {
                  const isSelected = activeView === 'home' && selectedChannelId === ch.channelId;
                  return (
                    <button
                      key={ch.channelId}
                      type="button"
                      onClick={() => onNavigate('home', { categoryId: null, channelId: ch.channelId })}
                      className={`flex items-center justify-between gap-2 px-3 h-10 rounded-[10px] text-[14px] transition-colors cursor-pointer text-left ${
                        isSelected
                          ? 'bg-black/[0.06] dark:bg-white/[0.1] font-semibold'
                          : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <ChannelAvatar src={ch.avatarUrl} name={ch.title} size="xs" />
                        <span className="truncate">{ch.title}</span>
                      </span>
                      {ch.newCount > 0 && (
                        <span className="text-[11px] font-bold font-mono-tabular text-[#ff0033] shrink-0">
                          +{ch.newCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      ) : (
        <nav className="flex flex-col items-center gap-1 py-2 px-1">
          {navItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id, { categoryId: null, channelId: null })}
                className={`relative w-16 py-3.5 rounded-[10px] flex flex-col items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-black/[0.06] dark:bg-white/[0.1] font-semibold'
                    : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]'
                }`}
              >
                <span className="relative">
                  {item.renderIcon(isActive)}
                  {item.badge && item.badge > 0 ? (
                    <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#ff0033] text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  ) : null}
                </span>
                <span className="text-[10px] leading-tight whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </nav>
      )}
    </aside>
  );
}
