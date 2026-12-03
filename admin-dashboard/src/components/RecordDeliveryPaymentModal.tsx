import React, { useState } from "react";
import { Icon } from "@iconify/react";
import { toast } from "sonner";
import { Delivery } from "@/types";
import { deliveryApi } from "@/api/delivery.api";

interface RecordDeliveryPaymentModalProps {
  delivery: Delivery | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const RecordDeliveryPaymentModal: React.FC<RecordDeliveryPaymentModalProps> = ({
  delivery,
  onClose,
  onSuccess,
}) => {
  const totalFare = Math.round(delivery?.estimatedPrice || 0);
  const amountPaid = Math.round(delivery?.amountPaid || 0);
  const balanceDue = Math.max(0, totalFare - amountPaid);

  const [amount, setAmount] = useState<string>(balanceDue > 0 ? String(balanceDue) : "");
  const [method, setMethod] = useState<"BANK_TRANSFER" | "CASH" | "POS">("BANK_TRANSFER");
  const [collectedBy, setCollectedBy] = useState<"COMPANY_DIRECT" | "DRIVER">("COMPANY_DIRECT");
  const [reference, setReference] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  if (!delivery) return null;

  const setPercentOfFare = (pct: number) => {
    if (totalFare <= 0) return;
    const suggested = Math.round((totalFare * pct) / 100);
    setAmount(String(suggested));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("Please enter a valid Naira amount greater than 0.");
      return;
    }

    setSubmitting(true);
    try {
      await deliveryApi.recordPayment(delivery.id, {
        amount: numAmount,
        method,
        collectedBy,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(`₦${numAmount.toLocaleString()} payment recorded successfully!`);
      onSuccess();
      onClose();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30">
              <Icon icon="solar:wallet-money-bold-duotone" className="text-xl" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Record Payment / Confirm Bank Alert
              </h3>
              <p className="text-[11px] text-slate-500">
                Waybill #{delivery.id.slice(0, 8)} • {delivery.recipientName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <Icon icon="solar:close-circle-bold" className="text-xl" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Fare Summary Strip */}
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3">
              <span className="block text-[10px] uppercase font-bold text-slate-500">Total Fare</span>
              <span className="text-sm font-black text-slate-900 dark:text-slate-100">
                ₦{totalFare.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3">
              <span className="block text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">
                Paid So Far
              </span>
              <span className="text-sm font-black text-emerald-700 dark:text-emerald-300">
                ₦{amountPaid.toLocaleString()}
              </span>
            </div>
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3">
              <span className="block text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">
                Balance Due
              </span>
              <span className="text-sm font-black text-amber-700 dark:text-amber-300">
                ₦{balanceDue.toLocaleString()}
              </span>
            </div>
          </div>

          {delivery.codItemValue && delivery.codItemValue > 0 ? (
            <div className="rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/50 px-3.5 py-2.5 text-xs text-sky-800 dark:text-sky-200 flex items-center justify-between">
              <span className="font-semibold">Vendor COD Goods Value (separate from fare):</span>
              <span className="font-black">₦{Math.round(delivery.codItemValue).toLocaleString()}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Amount input (ANY custom amount + quick percentage/balance chips) */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Amount Received (₦) — Any Custom Amount
              </label>
              <input
                type="number"
                min="1"
                step="any"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Enter exact Naira amount (e.g. 2500, 35000, 150000)"
                className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-sm font-bold text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
              />
              {totalFare > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {balanceDue > 0 && (
                    <button
                      type="button"
                      onClick={() => setAmount(String(balanceDue))}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-teal-500/15 text-teal-700 dark:text-teal-300 border border-teal-500/30 hover:bg-teal-500/25 cursor-pointer"
                    >
                      Full Balance (₦{balanceDue.toLocaleString()})
                    </button>
                  )}
                  {[50, 60, 70].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setPercentOfFare(pct)}
                      className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-teal-500/50 cursor-pointer"
                    >
                      {pct}% (₦{Math.round((totalFare * pct) / 100).toLocaleString()})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Method & Who Collected */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Payment Channel
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as any)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                >
                  <option value="BANK_TRANSFER">Bank Transfer (Alert Confirmed)</option>
                  <option value="CASH">Cash</option>
                  <option value="POS">POS Terminal</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Received Into
                </label>
                <select
                  value={collectedBy}
                  onChange={(e) => setCollectedBy(e.target.value as any)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                >
                  <option value="COMPANY_DIRECT">Company Bank / Office Directly</option>
                  <option value="DRIVER">Driver Hand (Adds to Remittance)</option>
                </select>
              </div>
            </div>

            {/* Reference & Notes */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Bank Ref / Session ID (Optional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="e.g. OPAY-849201"
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Balance alert confirmed before offload"
                  className="w-full rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>

            {/* Existing Payment History */}
            {delivery.payments && delivery.payments.length > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Recorded Installments ({delivery.payments.length})
                </span>
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {delivery.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          ₦{Math.round(p.amount).toLocaleString()}
                        </span>
                        <span className="text-slate-500">
                          • {p.method} ({p.collectedBy === "DRIVER" ? "Driver" : "Company Bank"})
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(p.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-2 shadow-md disabled:opacity-60 cursor-pointer"
              >
                <Icon icon={submitting ? "lucide:loader-2" : "solar:check-circle-bold"} className={submitting ? "animate-spin" : ""} />
                {submitting ? "Saving..." : "Confirm Payment"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

