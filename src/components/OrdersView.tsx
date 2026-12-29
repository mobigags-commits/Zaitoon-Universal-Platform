import React, { useState, useEffect } from 'react';
import {
  ShoppingBag,
  Search,
  Eye,
  PlusCircle,
  Trash2,
  Download,
  FileSpreadsheet,
  Save,
} from 'lucide-react';
import { Language, translations } from '../i18n.js';
import { OrderBooking, Website } from '../types.js';

interface OrdersViewProps {
  currentLang: Language;
  orders: OrderBooking[];
  websites: Website[];
  selectedWebsiteId: string;
  defaultCurrency?: string;
  onCreateOrder: (order: Partial<OrderBooking>) => Promise<void>;
  onUpdateOrder: (id: string, order: Partial<OrderBooking>) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
}

const CURRENCIES = ['PKR', 'USD', 'GBP', 'AED', 'SAR'];

export const OrdersView: React.FC<OrdersViewProps> = ({
  currentLang,
  orders,
  websites,
  selectedWebsiteId,
  defaultCurrency = 'PKR',
  onCreateOrder,
  onUpdateOrder,
  onDeleteOrder,
}) => {
  const t = translations[currentLang];
  const [siteFilter, setSiteFilter] = useState<string>(selectedWebsiteId);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState<string>('');
  const [inspectOrder, setInspectOrder] = useState<OrderBooking | null>(null);
  const [pendingDeleteOrder, setPendingDeleteOrder] = useState<OrderBooking | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState<OrderBooking['type']>('ecommerce_order');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerEmail, setEditCustomerEmail] = useState('');
  const [editCustomerPhone, setEditCustomerPhone] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCurrency, setEditCurrency] = useState('PKR');
  const [editNotes, setEditNotes] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState<OrderBooking['paymentStatus']>('paid');
  const [editFulfillmentStatus, setEditFulfillmentStatus] = useState<OrderBooking['fulfillmentStatus']>('confirmed');
  const [editError, setEditError] = useState<string | null>(null);
  const [isUpdatingOrder, setIsUpdatingOrder] = useState(false);

  // Create order modal state
  const [isNewOrderOpen, setIsNewOrderOpen] = useState(false);
  const [targetSiteId, setTargetSiteId] = useState(websites[0]?.id || '');
  const [orderType, setOrderType] = useState<OrderBooking['type']>('ecommerce_order');
  const [orderTitle, setOrderTitle] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(defaultCurrency);
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<OrderBooking['paymentStatus']>('paid');
  const [orderError, setOrderError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    setCurrency(defaultCurrency);
  }, [defaultCurrency]);

  useEffect(() => {
    setSiteFilter(selectedWebsiteId);
  }, [selectedWebsiteId]);

  useEffect(() => {
    if (!targetSiteId && websites.length > 0) {
      setTargetSiteId(websites[0].id);
    }
  }, [websites, targetSiteId]);

  const filtered = orders.filter((o) => {
    const matchSite = siteFilter === 'all' || o.website_id === siteFilter;
    const matchStatus = statusFilter === 'all' || o.paymentStatus === statusFilter;
    const q = search.toLowerCase();
    const matchSearch =
      o.title.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.referenceCode.toLowerCase().includes(q);
    return matchSite && matchStatus && matchSearch;
  });

  const totalAmount = filtered.reduce((acc, o) => acc + o.amount, 0);

  const handleCreateOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!targetSiteId || !orderTitle.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      setOrderError('Please select a website, provide a title, and enter a positive amount.');
      return;
    }

    setOrderError(null);
    setIsCreating(true);
    try {
      await onCreateOrder({
        website_id: targetSiteId,
        type: orderType,
        title: orderTitle.trim(),
        customerName: customerName.trim() || 'Customer',
        customerEmail: customerEmail.trim() || 'customer@zaitoon.org',
        customerPhone: customerPhone.trim() || undefined,
        amount: numericAmount,
        currency,
        paymentStatus,
        details: orderNotes.trim() ? { notes: orderNotes.trim() } : {},
      });
      setIsNewOrderOpen(false);
      setOrderTitle('');
      setCustomerName('');
      setCustomerEmail('');
      setCustomerPhone('');
      setOrderNotes('');
      setAmount('');
      setCurrency(defaultCurrency);
    } catch (err: any) {
      setOrderError(err?.message || 'Failed to record order.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <ShoppingBag className="w-6 h-6 text-[#D4AF37]" />
            {t.ordersAndBookings}
          </h1>
          <p className="text-xs text-neutral-400">
            Central ledger for wedding decor advances, store orders, tuition fees, and freelance escrow.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-[#18261A] border border-[#2A3E2D] px-4 py-2 rounded-xl text-xs flex items-center gap-2">
            <span className="text-neutral-400">Volume:</span>
            <span className="font-extrabold text-[#D4AF37] text-sm">
              PKR {totalAmount.toLocaleString()}
            </span>
          </div>

          <a
            href={`/api/v1/orders/export?format=csv&website_id=${encodeURIComponent(siteFilter)}`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2B4530] border border-[#335338] text-neutral-200 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            <span>CSV</span>
          </a>

          <a
            href={`/api/v1/orders/export?format=json&website_id=${encodeURIComponent(siteFilter)}`}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#223625] hover:bg-[#2B4530] border border-[#335338] text-neutral-200 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5 text-cyan-400" />
            <span>JSON</span>
          </a>

          <button
            onClick={() => {
              setOrderError(null);
              setIsNewOrderOpen(true);
            }}
            className="flex items-center gap-2 bg-gradient-to-r from-[#D4AF37] to-[#B8972E] hover:from-[#E5C158] hover:to-[#C5A059] text-neutral-950 font-bold px-3.5 py-2 rounded-xl text-xs shadow-md shadow-[#D4AF37]/20 transition-all cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Record Order</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-[#18261A] border border-[#2A3E2D] p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2 flex-1 min-w-[260px] bg-[#1E2E21] border border-[#2D4532] px-3 py-2 rounded-xl text-xs">
          <Search className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reference, customer name, title..."
            className="bg-transparent text-white placeholder-neutral-500 focus:outline-none w-full"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="bg-[#1E2E21] border border-[#2D4532] text-neutral-300 rounded-xl px-3 py-2 focus:outline-none cursor-pointer max-w-[220px]"
          >
            <option value="all" className="bg-[#18261A] text-white">All Websites</option>
            {websites.map((w) => (
              <option key={w.id} value={w.id} className="bg-[#18261A] text-white">
                {w.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#1E2E21] border border-[#2D4532] text-neutral-300 rounded-xl px-3 py-2 focus:outline-none cursor-pointer"
          >
            <option value="all" className="bg-[#18261A] text-white">All Payment Statuses</option>
            <option value="paid" className="bg-[#18261A] text-white">Paid</option>
            <option value="advance_paid" className="bg-[#18261A] text-white">Advance Paid (20%)</option>
            <option value="escrow" className="bg-[#18261A] text-white">Escrow Milestone</option>
            <option value="pending" className="bg-[#18261A] text-white">Pending</option>
          </select>
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-[#18261A] border border-[#2A3E2D] rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#142016] text-[#A0B0A2] uppercase tracking-wider font-semibold border-b border-[#2A3E2D] text-[10px]">
              <tr>
                <th className="py-3 px-4">Reference & Type</th>
                <th className="py-3 px-4">Transaction / Booking</th>
                <th className="py-3 px-4">Origin Website</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243526]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-neutral-400">
                    No orders or bookings matched the current filters.
                  </td>
                </tr>
              ) : (
                filtered.map((ord) => {
                  const site = websites.find((w) => w.id === ord.website_id);
                  return (
                    <tr key={ord.id} className="hover:bg-[#1E2E21]/60 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-[#D4AF37]">
                        {ord.referenceCode}
                        <span className="block text-[10px] text-neutral-400 font-sans uppercase">
                          {ord.type.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-white max-w-xs truncate">
                          {ord.title}
                        </div>
                        <div className="text-[11px] text-neutral-400">
                          {new Date(ord.createdAt).toLocaleDateString()}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-neutral-300 font-medium truncate max-w-[150px]">
                        {site ? site.name : ord.website_id}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-medium text-white">{ord.customerName}</div>
                        <div className="text-[10px] text-neutral-400">{ord.customerEmail}</div>
                      </td>

                      <td className="py-3.5 px-4 font-bold text-white">
                        {ord.currency} {ord.amount.toLocaleString()}
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            ord.paymentStatus === 'paid'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : ord.paymentStatus === 'advance_paid'
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                              : ord.paymentStatus === 'escrow'
                              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}
                        >
                          {ord.paymentStatus.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setInspectOrder(ord);
                              setEditTitle(ord.title);
                              setEditType(ord.type);
                              setEditCustomerName(ord.customerName);
                              setEditCustomerEmail(ord.customerEmail);
                              setEditCustomerPhone(ord.customerPhone || '');
                              setEditAmount(String(ord.amount));
                              setEditCurrency(ord.currency || 'PKR');
                              setEditNotes(String((ord.details && ord.details.notes) || ''));
                              setEditPaymentStatus(ord.paymentStatus);
                              setEditFulfillmentStatus(ord.fulfillmentStatus);
                              setEditError(null);
                            }}
                            className="p-1.5 rounded-lg bg-[#223625] hover:bg-[#2C4530] text-[#D4AF37] transition-colors cursor-pointer"
                            title="Inspect & Edit Order"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setPendingDeleteOrder(ord)}
                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            title="Delete Order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect & Full Edit Order Modal */}
      {inspectOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-[#D4AF37]" />
                Edit Transaction {inspectOrder.referenceCode}
              </h3>
              <button onClick={() => setInspectOrder(null)} className="text-neutral-400 hover:text-white cursor-pointer">✕</button>
            </div>

            {editError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200">
                {editError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-[10px] text-neutral-400 uppercase block mb-1">Order / Booking Title *</label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1">
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Record Type</label>
                  <select
                    value={editType}
                    onChange={(e) => setEditType(e.target.value as OrderBooking['type'])}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-2.5 py-2 text-white"
                  >
                    <option value="ecommerce_order">E-Commerce</option>
                    <option value="event_booking">Event Booking</option>
                    <option value="course_admission">Course Admission</option>
                    <option value="escrow_milestone">Escrow Milestone</option>
                    <option value="test_registration">Test Registration</option>
                    <option value="matrimonial_plan">Matrimonial Plan</option>
                    <option value="property_inquiry">Property Deposit</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Amount *</label>
                  <input
                    type="number"
                    min="1"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Currency</label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-2.5 py-2 text-white"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Customer Name</label>
                  <input
                    type="text"
                    value={editCustomerName}
                    onChange={(e) => setEditCustomerName(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Customer Email</label>
                  <input
                    type="email"
                    value={editCustomerEmail}
                    onChange={(e) => setEditCustomerEmail(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Phone</label>
                  <input
                    type="text"
                    value={editCustomerPhone}
                    onChange={(e) => setEditCustomerPhone(e.target.value)}
                    placeholder="+92 300..."
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Payment Status</label>
                  <select
                    value={editPaymentStatus}
                    onChange={(e) => setEditPaymentStatus(e.target.value as OrderBooking['paymentStatus'])}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="advance_paid">Advance Paid</option>
                    <option value="escrow">Escrow</option>
                    <option value="pending">Pending</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] text-neutral-400 uppercase block mb-1">Fulfillment Status</label>
                  <select
                    value={editFulfillmentStatus}
                    onChange={(e) => setEditFulfillmentStatus(e.target.value as OrderBooking['fulfillmentStatus'])}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  >
                    <option value="confirmed">Confirmed</option>
                    <option value="processing">Processing</option>
                    <option value="scheduled">Scheduled</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] text-neutral-400 uppercase block mb-1">Order Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional invoice, delivery, or booking notes..."
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#2C412F]">
              <button
                onClick={() => setInspectOrder(null)}
                className="px-4 py-2 rounded-xl bg-[#223625] text-neutral-300 hover:text-white cursor-pointer"
              >
                Close
              </button>
              <button
                disabled={isUpdatingOrder}
                onClick={async () => {
                  const numAmt = Number(editAmount);
                  if (!editTitle.trim() || !Number.isFinite(numAmt) || numAmt <= 0) {
                    setEditError('Title and a positive amount are required.');
                    return;
                  }
                  setEditError(null);
                  setIsUpdatingOrder(true);
                  try {
                    await onUpdateOrder(inspectOrder.id, {
                      title: editTitle.trim(),
                      type: editType,
                      customerName: editCustomerName.trim() || 'Customer',
                      customerEmail: editCustomerEmail.trim(),
                      customerPhone: editCustomerPhone.trim() || undefined,
                      amount: numAmt,
                      currency: editCurrency,
                      paymentStatus: editPaymentStatus,
                      fulfillmentStatus: editFulfillmentStatus,
                      details: { ...(inspectOrder.details || {}), notes: editNotes.trim() },
                    });
                    setInspectOrder(null);
                  } catch (err: any) {
                    setEditError(err?.message || 'Failed to save order updates.');
                  } finally {
                    setIsUpdatingOrder(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isUpdatingOrder ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Order Confirmation Modal */}
      {pendingDeleteOrder && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-xs">
            <h3 className="text-base font-bold text-rose-300">Delete Order Record?</h3>
            <p className="text-neutral-300">
              Permanently delete <strong className="text-white">{pendingDeleteOrder.referenceCode}</strong> ({pendingDeleteOrder.title})?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setPendingDeleteOrder(null)}
                className="px-4 py-2 text-neutral-400 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const id = pendingDeleteOrder.id;
                  setPendingDeleteOrder(null);
                  await onDeleteOrder(id);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Order / Booking Modal */}
      {isNewOrderOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#18261A] border border-[#2D4532] rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#2C412F]">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-[#D4AF37]" />
                Record New Order or Booking
              </h3>
              <button onClick={() => setIsNewOrderOpen(false)} className="text-neutral-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleCreateOrderSubmit} className="space-y-3">
              {orderError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200">
                  {orderError}
                </div>
              )}

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Origin Website *</label>
                <select
                  value={targetSiteId}
                  onChange={(e) => setTargetSiteId(e.target.value)}
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                >
                  {websites.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#18261A]">
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Record Type</label>
                  <select
                    value={orderType}
                    onChange={(e) => setOrderType(e.target.value as any)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  >
                    <option value="ecommerce_order">E-Commerce Order</option>
                    <option value="event_booking">Event Booking</option>
                    <option value="course_admission">Course Admission</option>
                    <option value="escrow_milestone">Escrow Milestone</option>
                    <option value="test_registration">Test Registration</option>
                    <option value="matrimonial_plan">Matrimonial Plan</option>
                    <option value="property_inquiry">Property Deposit</option>
                  </select>
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Payment Status</label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as any)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="advance_paid">Advance Paid</option>
                    <option value="escrow">Escrow</option>
                    <option value="pending">Pending</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Order / Booking Title *</label>
                <input
                  type="text"
                  required
                  value={orderTitle}
                  onChange={(e) => setOrderTitle(e.target.value)}
                  placeholder="e.g. Walima Stage Royal Package"
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Amount *</label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="25000"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Customer Email</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-neutral-300 font-semibold mb-1">Customer Phone</label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+92 300 1234567"
                    className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-neutral-300 font-semibold mb-1">Notes / Booking Details</label>
                <textarea
                  rows={2}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  placeholder="Optional reference notes, venue, or delivery info..."
                  className="w-full bg-[#1E2E21] border border-[#2D4532] rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#2C412F]">
                <button
                  type="button"
                  onClick={() => setIsNewOrderOpen(false)}
                  className="px-4 py-2 text-neutral-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E5C158] text-neutral-950 font-bold cursor-pointer disabled:opacity-50"
                >
                  {isCreating ? 'Saving...' : 'Save Record'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
