import React from 'react';
import { Bell, CheckCheck, Megaphone, Sparkles, TrendingUp, X } from 'lucide-react';
import type { AdminBroadcastNotification } from '../shared/trading';

interface NotificationsPopoverProps {
  open: boolean;
  notifications: AdminBroadcastNotification[];
  readIds: string[];
  activeTradesCount?: number;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onOpenActiveTrades?: () => void;
}

function formatNotifTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export const NotificationsPopover: React.FC<NotificationsPopoverProps> = ({
  open,
  notifications,
  readIds,
  activeTradesCount = 0,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenActiveTrades,
}) => {
  if (!open) return null;

  const readSet = new Set(readIds);
  const unreadCount = notifications.filter((n) => !readSet.has(n.id)).length;

  return (
    <>
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[1px] z-40 sm:hidden"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-label="Notifications"
        data-testid="notifications-popover"
        className="fixed inset-x-3 top-[54px] mx-auto w-auto max-w-md sm:mx-0 sm:max-w-none sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[375px] bg-[#151a23] border border-white/[0.12] rounded-2xl shadow-2xl shadow-black/80 z-50 flex flex-col overflow-hidden max-h-[76vh]"
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-[#181f2b]">
          <div className="flex items-center gap-2 min-w-0">
            <Bell className="w-4 h-4 text-[#ff5238] shrink-0" aria-hidden="true" />
            <span className="text-sm font-bold text-white truncate">Notifications</span>
            {unreadCount > 0 && (
              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#ff5238] text-white text-[10.5px] font-bold font-mono tabular-nums flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                data-testid="mark-all-notifications-read"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-semibold text-slate-200 cursor-pointer transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#00e676]" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {activeTradesCount > 0 && onOpenActiveTrades && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenActiveTrades();
            }}
            className="lg:hidden px-4 py-2.5 border-b border-white/[0.07] bg-[#00c853]/10 hover:bg-[#00c853]/15 flex items-center justify-between text-xs font-semibold text-[#00e676] cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activeTradesCount} Active Trade{activeTradesCount === 1 ? '' : 's'}
              </span>
            </span>
            <span>View →</span>
          </button>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/[0.06]">
          {notifications.length === 0 ? (
            <div
              data-testid="notifications-empty-state"
              className="px-5 py-9 text-center flex flex-col items-center gap-2"
            >
              <div className="w-10 h-10 rounded-full bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-slate-400">
                <Megaphone className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <div className="text-xs font-semibold text-slate-200">No announcements yet</div>
              <p className="text-[11px] text-slate-400 max-w-[240px] leading-relaxed">
                Platform updates, promo alerts, and admin notices will appear here instantly.
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const isRead = readSet.has(item.id);
              const badgeCls =
                item.category === 'IMPORTANT'
                  ? 'bg-[#ff5238]/18 text-[#ff7863] border-[#ff5238]/35'
                  : item.category === 'PROMO'
                    ? 'bg-[#00e676]/15 text-[#00e676] border-[#00e676]/30'
                    : 'bg-sky-500/15 text-sky-300 border-sky-400/30';

              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`user-notif-item-${item.id}`}
                  onClick={() => onMarkRead(item.id)}
                  className={`w-full text-left px-4 py-3.5 flex flex-col gap-1.5 transition-colors cursor-pointer ${
                    isRead ? 'hover:bg-white/[0.02]' : 'bg-white/[0.04] hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {!isRead && (
                        <span
                          aria-label="Unread"
                          className="w-2 h-2 rounded-full bg-[#ff5238] shrink-0"
                        />
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase tracking-wider shrink-0 inline-flex items-center gap-1 ${badgeCls}`}
                      >
                        {item.category === 'PROMO' && (
                          <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                        )}
                        {item.category}
                      </span>
                      <span className="text-xs font-bold text-white truncate">{item.title}</span>
                    </div>
                    <span className="text-[10.5px] font-mono text-slate-400 shrink-0">
                      {formatNotifTime(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {item.message}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>
    </>
  );
};
