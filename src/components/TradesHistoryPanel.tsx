import React, { useEffect, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Clock, Minus, Plus } from 'lucide-react';
import {
  evaluateFloatingOutcome,
  formatAssetPrice,
  formatCountdown,
  formatCurrency,
  type ActiveTrade,
  type AssetSymbol,
  type ClosedTrade,
} from '../shared/trading';
import type { TickerQuote } from './AssetSelector';

interface TradesHistoryPanelProps {
  activeTrades: ActiveTrade[];
  closedTrades: ClosedTrade[];
  quotes: Record<AssetSymbol, TickerQuote>;
  defaultTab?: 'active' | 'closed';
  drawerMode?: boolean;
}

export const TradesHistoryPanel: React.FC<TradesHistoryPanelProps> = ({
  activeTrades,
  closedTrades,
  quotes,
  defaultTab = 'active',
  drawerMode = false,
}) => {
  const [tab, setTab] = useState<'active' | 'closed'>(defaultTab);
  const [isExpanded, setIsExpanded] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  return (
    <section
      aria-label="Trades History"
      data-expanded={isExpanded ? 'true' : 'false'}
      className={`bg-[#151a21] flex flex-col transition-[height] duration-150 ${
        drawerMode
          ? 'flex-1 min-h-0'
          : `border-t border-white/[0.07] shrink-0 ${
              isExpanded ? 'h-[220px] sm:h-[235px]' : 'h-[45px]'
            }`
      }`}
    >
      {/* Tabs Header */}
      <div
        className={`px-4 py-1.5 flex items-center justify-between gap-4 h-[44px] shrink-0 ${
          isExpanded ? 'border-b border-white/[0.07]' : ''
        }`}
      >
        <div role="tablist" aria-label="Trade history tabs" className="flex items-center gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'active'}
            onClick={() => {
              setTab('active');
              setIsExpanded(true);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              tab === 'active'
                ? 'bg-[#0b0e11] text-white border border-white/[0.12]'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <span>Active Trades</span>
            <span className="font-mono tabular-nums text-[11px] text-[#00c853]">
              {activeTrades.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'closed'}
            onClick={() => {
              setTab('closed');
              setIsExpanded(true);
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2 ${
              tab === 'closed'
                ? 'bg-[#0b0e11] text-white border border-white/[0.12]'
                : 'text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            <span>Closed Trades</span>
            <span className="font-mono tabular-nums text-[11px] text-slate-400">
              {closedTrades.length}
            </span>
          </button>
        </div>

        {!drawerMode && (
        <div
          role="group"
          aria-label="Trades panel height controls"
          className="flex items-center gap-1 p-0.5 bg-[#0b0e11] border border-white/[0.08] rounded-lg shrink-0"
        >
          <button
            type="button"
            onClick={() => setIsExpanded(false)}
            aria-label="Collapse trades panel"
            aria-pressed={!isExpanded}
            title="Collapse panel"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              !isExpanded
                ? 'bg-white/[0.14] text-white'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            aria-label="Expand trades panel"
            aria-pressed={isExpanded}
            title="Expand panel"
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
              isExpanded
                ? 'bg-[#00c853]/18 text-[#00c853]'
                : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
        )}
      </div>

      {/* Table Body */}
      {isExpanded && (
      <div className="flex-1 overflow-auto">
        {tab === 'active' ? (
          activeTrades.length === 0 ? (
            <div className="h-full min-h-[120px] flex items-center justify-center px-4 text-center text-xs text-slate-400">
              No active trades open. Select an expiration and click UP or DOWN to open a position.
            </div>
          ) : (
            <>
              <div className="lg:hidden divide-y divide-white/[0.06]">
                {activeTrades.map((trade) => {
                  const livePrice = quotes[trade.symbol]?.price ?? trade.entryPrice;
                  const floating = evaluateFloatingOutcome(
                    trade.direction,
                    trade.entryPrice,
                    livePrice,
                    trade.amount,
                    trade.payoutPercent
                  );
                  const remainingMs = Math.max(0, trade.expiresAt - nowMs);
                  const isUp = trade.direction === 'UP';
                  return (
                    <div key={`mob-act-${trade.id}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{trade.pair}</span>
                          <span
                            className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${
                              isUp ? 'text-[#00c853]' : 'text-[#ff1744]'
                            }`}
                          >
                            {isUp ? (
                              <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                            )}
                            {trade.direction}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                          {formatAssetPrice(trade.entryPrice, trade.symbol)} → {formatAssetPrice(livePrice, trade.symbol)}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`text-xs font-mono tabular-nums font-bold ${
                            floating.outcome === 'WON'
                              ? 'text-[#00c853]'
                              : floating.outcome === 'LOST'
                                ? 'text-[#ff1744]'
                                : 'text-slate-300'
                          }`}
                        >
                          {floating.outcome === 'WON'
                            ? `WIN ${formatCurrency(floating.profitLoss, true)}`
                            : floating.outcome === 'LOST'
                              ? `LOSS ${formatCurrency(floating.profitLoss, true)}`
                              : 'TIE $0.00'}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center justify-end gap-1 mt-0.5">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {formatCountdown(remainingMs)} · {formatCurrency(trade.amount)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <table className="hidden lg:table w-full text-left border-collapse min-w-[540px]">
              <thead className="sticky top-0 bg-[#151a21] text-[11px] font-medium text-slate-400 border-b border-white/[0.06]">
                <tr>
                  <th className="py-2 px-3">Asset</th>
                  <th className="py-2 px-2">Direction</th>
                  <th className="py-2 px-2 text-right">Amount</th>
                  <th className="py-2 px-2 text-right">Entry</th>
                  <th className="py-2 px-2 text-right">Live</th>
                  <th className="py-2 px-2 text-right">Time</th>
                  <th className="py-2 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05] text-xs">
                {activeTrades.map((trade) => {
                  const livePrice = quotes[trade.symbol]?.price ?? trade.entryPrice;
                  const floating = evaluateFloatingOutcome(
                    trade.direction,
                    trade.entryPrice,
                    livePrice,
                    trade.amount,
                    trade.payoutPercent
                  );
                  const remainingMs = Math.max(0, trade.expiresAt - nowMs);
                  const isUp = trade.direction === 'UP';

                  return (
                    <tr key={trade.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-2 px-3 font-semibold text-white whitespace-nowrap">
                        {trade.pair}
                      </td>
                      <td className="py-2 px-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            isUp ? 'text-[#00c853]' : 'text-[#ff1744]'
                          }`}
                        >
                          {isUp ? (
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          {trade.direction}
                        </span>
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-200">
                        {formatCurrency(trade.amount)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-300">
                        {formatAssetPrice(trade.entryPrice, trade.symbol)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-white">
                        {formatAssetPrice(livePrice, trade.symbol)}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-200">
                        <span className="inline-flex items-center justify-end gap-1">
                          <Clock className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          {formatCountdown(remainingMs)}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        <span
                          className={
                            floating.outcome === 'WON'
                              ? 'text-[#00c853]'
                              : floating.outcome === 'LOST'
                                ? 'text-[#ff1744]'
                                : 'text-slate-300'
                          }
                        >
                          {floating.outcome === 'WON'
                            ? `Win ${formatCurrency(floating.profitLoss, true)}`
                            : floating.outcome === 'LOST'
                              ? `Out ${formatCurrency(floating.profitLoss, true)}`
                              : 'Tie $0.00'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </>
          )
        ) : closedTrades.length === 0 ? (
          <div className="h-full min-h-[120px] flex items-center justify-center px-4 text-center text-xs text-slate-400">
            No settled trades yet. Completed trades and final Win / Loss results will appear here automatically.
          </div>
        ) : (
          <>
            <div className="lg:hidden divide-y divide-white/[0.06]" data-testid="mobile-closed-trades-list">
              {closedTrades.map((trade) => {
                const isUp = trade.direction === 'UP';
                const timeText = new Date(trade.settledAt).toLocaleTimeString('en-US', {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                const isWin = trade.outcome === 'WON';
                const isLoss = trade.outcome === 'LOST';
                return (
                  <div key={`mob-cls-${trade.id}`} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">{trade.pair}</span>
                        <span
                          className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${
                            isUp ? 'text-[#00c853]' : 'text-[#ff1744]'
                          }`}
                        >
                          {isUp ? (
                            <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                          ) : (
                            <ArrowDownRight className="w-3 h-3" aria-hidden="true" />
                          )}
                          {trade.direction}
                        </span>
                        <span className="text-[10px] font-mono text-slate-500">{timeText}</span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                        {formatAssetPrice(trade.entryPrice, trade.symbol)} →{' '}
                        <span className="text-slate-200">{formatAssetPrice(trade.closePrice, trade.symbol)}</span>
                        {' · '}
                        <span>{formatCurrency(trade.amount)}</span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                          isWin
                            ? 'bg-[#00c853]/15 text-[#00c853]'
                            : isLoss
                              ? 'bg-[#ff1744]/15 text-[#ff1744]'
                              : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {isWin ? 'WIN' : isLoss ? 'LOSS' : 'REFUND'}
                      </span>
                      <div
                        className={`text-xs font-mono tabular-nums font-bold mt-0.5 ${
                          trade.profitLoss > 0
                            ? 'text-[#00c853]'
                            : trade.profitLoss < 0
                              ? 'text-[#ff1744]'
                              : 'text-slate-300'
                        }`}
                      >
                        {formatCurrency(trade.profitLoss, true)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <table className="hidden lg:table w-full text-left border-collapse min-w-[540px]">
            <thead className="sticky top-0 bg-[#151a21] text-[11px] font-medium text-slate-400 border-b border-white/[0.06]">
              <tr>
                <th className="py-2 px-3">Time</th>
                <th className="py-2 px-2">Asset</th>
                <th className="py-2 px-2">Direction</th>
                <th className="py-2 px-2 text-right">Amount</th>
                <th className="py-2 px-2 text-right">Entry → Close</th>
                <th className="py-2 px-2 text-right">Result</th>
                <th className="py-2 px-3 text-right">Final P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-xs">
              {closedTrades.map((trade) => {
                const isUp = trade.direction === 'UP';
                const timeText = new Date(trade.settledAt).toLocaleTimeString('en-US', {
                  hour12: false,
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                });
                return (
                  <tr key={trade.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {timeText}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-white whitespace-nowrap">
                      {trade.pair}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          isUp ? 'text-[#00c853]' : 'text-[#ff1744]'
                        }`}
                      >
                        {isUp ? (
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        {trade.direction}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-200">
                      {formatCurrency(trade.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {formatAssetPrice(trade.entryPrice, trade.symbol)} →{' '}
                      <span className="text-white">
                        {formatAssetPrice(trade.closePrice, trade.symbol)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                      <span
                        className={
                          trade.outcome === 'WON'
                            ? 'text-[#00c853]'
                            : trade.outcome === 'LOST'
                              ? 'text-[#ff1744]'
                              : 'text-slate-300'
                        }
                      >
                        {trade.outcome === 'WON'
                          ? 'Won'
                          : trade.outcome === 'LOST'
                            ? 'Lost'
                            : 'Refund'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap">
                      <span
                        className={
                          trade.profitLoss > 0
                            ? 'text-[#00c853]'
                            : trade.profitLoss < 0
                              ? 'text-[#ff1744]'
                              : 'text-slate-300'
                        }
                      >
                        {formatCurrency(trade.profitLoss, true)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            </table>
          </>
        )}
      </div>
      )}
    </section>
  );
};
