import { useI18n } from '../i18n';
import type { ViewMode } from '../types';
import { YtBellIcon, YtHomeIcon, YtSettingsIcon, YtSubscriptionsIcon } from './Icons';

interface MobileBottomNavProps {
  activeView: ViewMode;
  isAdmin: boolean;
  newTotal: number;
  onNavigate: (view: ViewMode) => void;
}

export function MobileBottomNav({
  activeView,
  isAdmin,
  newTotal,
  onNavigate,
}: MobileBottomNavProps) {
  const { t } = useI18n();
  const items: Array<{
    id: ViewMode;
    label: string;
    renderIcon: (active: boolean) => React.ReactNode;
    badge?: number;
  }> = [
    {
      id: 'home',
      label: t.navHome,
      renderIcon: (active) => <YtHomeIcon className="w-6 h-6" filled={active} />,
    },
    {
      id: 'updates',
      label: t.navUpdatesShort,
      renderIcon: (active) => <YtBellIcon className="w-6 h-6" filled={active} />,
      badge: newTotal,
    },
    {
      id: 'channels',
      label: t.navChannels,
      renderIcon: (active) => <YtSubscriptionsIcon className="w-6 h-6" filled={active} />,
    },
  ];
  if (isAdmin) {
    items.push({
      id: 'admin',
      label: t.navAdminShort,
      renderIcon: (active) => <YtSettingsIcon className="w-6 h-6" filled={active} />,
    });
  }

  return (
    <nav
      aria-label={t.mobileNavAria}
      className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 dark:bg-[#0f0f0f]/95 backdrop-blur-md border-t border-black/[0.08] dark:border-white/[0.1] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="h-14 flex items-center justify-around px-1">
        {items.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative flex-1 min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                active
                  ? 'text-[#0f0f0f] dark:text-[#f1f1f1]'
                  : 'text-[#606060] dark:text-[#aaaaaa]'
              }`}
            >
              <span className="relative">
                {item.renderIcon(active)}
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-0.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#ff0033] text-white text-[10px] font-bold flex items-center justify-center font-mono-tabular">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                ) : null}
              </span>
              <span
                className={`text-[10px] leading-tight whitespace-nowrap ${
                  active ? 'font-semibold' : 'font-normal'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
