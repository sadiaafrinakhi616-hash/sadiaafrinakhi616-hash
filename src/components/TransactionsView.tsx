import React, { useMemo, useState } from 'react';
import { formatCurrency, type WalletTransaction } from '../shared/trading';

interface TransactionsViewProps {
  transactions: WalletTransaction[];
}

type TxFilter = 'ALL' | 'DEPOSIT' | 'WITHDRAWAL' | 'TRADES';

export const TransactionsView: React.FC<TransactionsViewProps> = ({ transactions }) => {
  const [filter, setFilter] = useState<TxFilter>('ALL');

  const filtered = useMemo(() => {
    if (filter === 'ALL') return transactions;
    if (filter === 'DEPOSIT') return transactions.filter((t) => t.type === 'DEPOSIT');
    if (filter === 'WITHDRAWAL') return transactions.filter((t) => t.type === 'WITHDRAWAL');
    return transactions.filter((t) => t.type.startsWith('TRADE_'));
  }, [transactions, filter]);

  return (
    <div className="flex-1 overflow-auto p-6 lg:p-10">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h1
              className="text-2xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Transactions
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Complete ledger of deposits, withdrawals, and settled trade payouts.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter transactions"
            className="flex items-center gap-1 p-1 bg-[#151a21] border border-white/[0.08] rounded-xl"
          >
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'DEPOSIT', label: 'Deposits' },
                { id: 'WITHDRAWAL', label: 'Withdrawals' },
                { id: 'TRADES', label: 'Trades' },
              ] as { id: TxFilter; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filter === btn.id
                    ? 'bg-white/[0.12] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-[#151a21] border border-white/[0.08] rounded-2xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No transactions match this filter yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[640px]">
                <thead className="border-b border-white/[0.07] text-xs font-medium text-slate-400">
                  <tr>
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Method / Asset</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Details</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Balance After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-xs">
                  {filtered.map((tx) => {
                    const isPositive = tx.amount > 0;
                    const typeLabel =
                      tx.type === 'DEPOSIT'
                        ? 'Deposit'
                        : tx.type === 'WITHDRAWAL'
                          ? 'Withdrawal'
                          : tx.type === 'TRADE_WIN'
                            ? 'Trade Payout'
                            : tx.type === 'TRADE_TIE'
                              ? 'Trade Refund'
                              : 'Trade Loss';

                    const statusBadgeClass =
                      tx.status === 'COMPLETED'
                        ? 'bg-[#00c853]/15 text-[#00c853]'
                        : tx.status === 'REJECTED'
                          ? 'bg-[#ff1744]/15 text-[#ff6b81]'
                          : 'bg-amber-400/15 text-amber-300';

                    return (
                      <tr key={tx.id} className="hover:bg-white/[0.03] transition-colors">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {new Date(tx.timestamp).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            hour12: false,
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </td>
                        <td className="py-3 px-4 font-semibold text-white whitespace-nowrap">
                          {typeLabel}
                        </td>
                        <td className="py-3 px-4 text-slate-300 whitespace-nowrap">
                          {tx.methodOrAsset}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${statusBadgeClass}`}
                          >
                            {tx.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-400">{tx.note}</td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            isPositive
                              ? 'text-[#00c853]'
                              : tx.amount < 0
                                ? 'text-[#ff1744]'
                                : 'text-slate-300'
                          }`}
                        >
                          {formatCurrency(tx.amount, true)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-200 whitespace-nowrap">
                          {formatCurrency(tx.balanceAfter)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
