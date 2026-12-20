
import React, { useState, useEffect } from 'react';
import { Transaction, TransactionType, UserCategories, CreditCard, Account, SplitDetails } from '../types';
import { supabase } from '../services/supabaseClient';

interface TransactionFormProps {
  onAdd: (data: any) => Promise<boolean>;
  onUpdate?: (id: string, data: any) => Promise<boolean>;
  editingTransaction?: Transaction | null;
  categories: UserCategories;
  cards: CreditCard[];
  onCancel?: () => void;
  initialType?: TransactionType;
}

const TransactionForm: React.FC<TransactionFormProps> = ({
  onAdd,
  onUpdate,
  editingTransaction,
  categories,
  cards,
  onCancel,
  initialType = 'expense'
}) => {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<TransactionType>(initialType);
  const [category, setCategory] = useState('');
  
  const [selectedCardId, setSelectedCardId] = useState('');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [availableAccounts, setAvailableAccounts] = useState<Account[]>([]);
  
  const [installments, setInstallments] = useState(1);
  const [installmentMode, setInstallmentMode] = useState<'divide' | 'repeat'>('divide');
  const [isSplit, setIsSplit] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [isReserveWithdrawal, setIsReserveWithdrawal] = useState(false);
  const [partnerPart, setPartnerPart] = useState('');
  const [partnerName, setPartnerName] = useState(categories.payers?.[0] || 'Isa');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        supabase.from('accounts').select('*').eq('user_id', session.user.id)
          .then(({ data }) => { if (data) setAvailableAccounts(data); });
      }
    });
  }, []);

  useEffect(() => {
    if (editingTransaction) {
      const m = editingTransaction.description.match(/\((\d+)\/(\d+)\)\s*$/);
      setInstallments(m ? parseInt(m[2]) : 1);
      setDescription(editingTransaction.description.replace(/\s*\(\d+\/\d+\)\s*$/, ''));
      setAmount(maskMoney(String(Math.round(editingTransaction.amount * 100))));
      setDate(editingTransaction.date.split('T')[0]);
      setPaymentDate(editingTransaction.payment_date ? editingTransaction.payment_date.split('T')[0] : new Date().toISOString().split('T')[0]);
      setType(editingTransaction.type);
      setCategory(editingTransaction.category);
      setSelectedCardId(editingTransaction.card_id || '');
      setSelectedAccountId(editingTransaction.account_id || '');
      setIsSplit(!!editingTransaction.is_split);
      setIsPaid(editingTransaction.is_paid);
      setIsReserveWithdrawal(!!editingTransaction.is_reserve_withdrawal);
      setPartnerPart(editingTransaction.split_details ? maskMoney(String(Math.round(editingTransaction.split_details.partnerPart * 100))) : '');
      if (editingTransaction.split_details) {
        setPartnerName(editingTransaction.split_details.partnerName);
      }
    } else {
      setDescription('');
      setAmount('');
      setDate(new Date().toISOString().split('T')[0]);
      setPaymentDate(new Date().toISOString().split('T')[0]);
      setType(initialType);
      setCategory(categories[initialType][0] || 'Outros');
      setSelectedCardId('');
      setSelectedAccountId('');
      setInstallments(1);
      setInstallmentMode('divide');
      setIsSplit(false);
      setIsPaid(false);
      setIsReserveWithdrawal(false);
      setPartnerPart('');
      setPartnerName(categories.payers?.[0] || 'Isa');
    }
  }, [editingTransaction, initialType, categories]);

  const maskMoney = (v: string) => { const digits = v.replace(/\D/g, ''); if (!digits) return ''; const num = parseInt(digits, 10) / 100; return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const parseMoney = (v: string) => parseFloat(v.replace(/\./g, '').replace(',', '.')) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description || !amount || !date || loading) return;
    setLoading(true);
    
    try {
      const inputValue = parseMoney(amount);
      const getSafeISO = (dateStr: string) => new Date(dateStr + 'T12:00:00').toISOString();

      const finalCardId = selectedCardId || null;
      const finalAccountId = selectedAccountId || null;

      if (editingTransaction && onUpdate) {
        const splitInfo: SplitDetails | undefined = isSplit ? {
          userPart: inputValue - parseMoney(partnerPart),
          partnerPart: parseMoney(partnerPart),
          partnerName: partnerName
        } : undefined;

        const m = editingTransaction.description.match(/\((\d+)\/(\d+)\)\s*$/);
        const indiceAtual = m ? parseInt(m[1]) : 1;
        const totalAtual = m ? parseInt(m[2]) : 1;

        if (installments === totalAtual) {
          const res = await onUpdate(editingTransaction.id, {
            description: totalAtual > 1 ? description + ` (${indiceAtual}/${installments})` : description,
            amount: inputValue,
            type,
            category,
            date: getSafeISO(date),
            payment_date: isPaid ? getSafeISO(paymentDate) : null,
            card_id: finalCardId,
            account_id: finalAccountId,
            is_split: isSplit,
            split_details: splitInfo,
            is_paid: isPaid,
            is_reserve_withdrawal: isReserveWithdrawal
          });
          
          if (res) {
            setSuccess(true);
            setTimeout(() => { if (onCancel) onCancel(); }, 800);
          } else {
            setLoading(false);
          }
          return;
        }

        const { data: { session } } = await supabase.auth.getSession();
        const userId = session?.user?.id;
        let siblings: any[] = [];
        if (totalAtual > 1) {
          const { data } = await supabase.from('transactions').select('*').eq('user_id', userId).ilike('description', description + '%');
          const escapedDescription = description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const siblingRegex = new RegExp(`^${escapedDescription} \\(\\d+/${totalAtual}\\)$`);
          siblings = (data || []).filter((t: any) => siblingRegex.test(t.description));
        } else {
          siblings = [editingTransaction];
        }
        siblings.sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime());

        const firstDateStr = siblings[0]?.date ? String(siblings[0].date).split('T')[0] : date;
        const [firstYear, firstMonth, firstDay] = firstDateStr.split('-').map(Number);

        let allSuccess = true;
        for (let i = 0; i < installments; i++) {
          const parcelDate = new Date(firstYear, firstMonth - 1 + i, firstDay, 12, 0, 0);
          const parcelDescription = installments > 1 ? description + ` (${i + 1}/${installments})` : description;
          const baseData = {
            description: parcelDescription,
            amount: inputValue,
            type,
            category,
            date: parcelDate.toISOString(),
            card_id: finalCardId,
            account_id: finalAccountId,
            is_split: isSplit,
            split_details: splitInfo,
            is_reserve_withdrawal: isReserveWithdrawal
          };
          const sibling = siblings[i];
          if (sibling) {
            const isEditingParcel = sibling.id === editingTransaction.id;
            const res = await onUpdate(sibling.id, {
              ...baseData,
              payment_date: isEditingParcel ? (isPaid ? getSafeISO(paymentDate) : null) : (sibling.payment_date ?? null),
              is_paid: isEditingParcel ? isPaid : !!sibling.is_paid
            });
            if (!res) allSuccess = false;
          } else {
            const res = await onAdd({
              ...baseData,
              payment_date: null,
              is_paid: false
            });
            if (!res) allSuccess = false;
          }
        }

        if (siblings.length > installments) {
          for (const extra of siblings.slice(installments)) {
            await supabase.from('transactions').delete().eq('id', extra.id);
          }
        }

        if (allSuccess) {
          setSuccess(true);
          setTimeout(() => { if (onCancel) onCancel(); }, 800);
        } else {
          setLoading(false);
        }
        return;
      }

      const numInstallments = Math.max(1, installments);
      const amountPerInstallment = installmentMode === 'divide' ? inputValue / numInstallments : inputValue;
      const pPartInput = parseMoney(partnerPart);
      const pPartPerMonth = installmentMode === 'divide' ? pPartInput / numInstallments : pPartInput;
      const uPartPerMonth = amountPerInstallment - pPartPerMonth;

      const [year, month, day] = date.split('-').map(Number);
      let allSuccess = true;

      for (let i = 0; i < numInstallments; i++) {
        const targetDate = new Date(year, month - 1 + i, day, 12, 0, 0);
        const installmentLabel = numInstallments > 1 ? ` (${i + 1}/${numInstallments})` : '';
        const splitInfo: SplitDetails | undefined = isSplit ? {
          userPart: uPartPerMonth,
          partnerPart: pPartPerMonth,
          partnerName: partnerName
        } : undefined;

        const res = await onAdd({
          description: description + installmentLabel,
          amount: amountPerInstallment,
          type,
          category: category || 'Outros',
          date: targetDate.toISOString(),
          payment_date: isPaid ? targetDate.toISOString() : null,
          card_id: finalCardId,
          account_id: finalAccountId,
          is_split: isSplit,
          split_details: splitInfo,
          is_paid: isPaid,
          is_reserve_withdrawal: isReserveWithdrawal
        });
        if (!res) allSuccess = false;
      }

      if (allSuccess) {
        setSuccess(true);
        setTimeout(() => { if (onCancel) onCancel(); }, 1000);
      } else {
        setLoading(false);
      }
    } catch (err) {
      setLoading(false);
    }
  };

  const formatCurrency = (val: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  const inputClasses = "w-full h-[38px] px-3 bg-slate-50 border border-transparent focus:border-indigo-100 focus:bg-white rounded-md outline-none text-[13px] font-bold text-slate-700 transition-all";
  const labelClasses = "text-[9px] font-black text-slate-400 uppercase tracking-widest block mb-1 ml-0.5";

  return (
    <div className="bg-white p-4 md:p-7 rounded-xl shadow-2xl border border-slate-100 w-full animate-in fade-in zoom-in duration-300 relative">
      <div className="flex justify-between items-center mb-4 md:mb-6">
        <h2 className="text-lg md:text-xl font-black text-slate-900 tracking-tight">
          {editingTransaction ? 'Editar Lançamento' : 'Novo Lançamento'}
        </h2>
        {onCancel && (
          <button onClick={onCancel} className="p-1.5 text-slate-300 hover:text-slate-500 transition-all">
            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 md:space-y-4">
        {!editingTransaction && (
          <div className="flex p-1 bg-slate-100/50 rounded-lg max-w-xs">
            {(['expense', 'income'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { setType(t); setCategory(categories[t][0] || 'Outros'); }}
                className={`flex-1 py-1 rounded text-[9px] font-black tracking-widest transition-all uppercase flex items-center justify-center gap-1.5 ${type === t ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}
              >
                {t === 'expense' ? 'DESPESA' : 'RECEITA'}
              </button>
            ))}
          </div>
        )}

        <div className="space-y-3 md:space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 md:gap-4">
            <div className="lg:col-span-6">
              <label className={labelClasses}>Descrição</label>
              <input type="text" value={description} onChange={e => setDescription(e.target.value)} className={inputClasses} placeholder="O que você comprou?" required />
            </div>
            <div className="lg:col-span-3">
              <label className={labelClasses}>Data {type === 'expense' ? 'de Vencimento' : 'do Recebimento'}</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} className={inputClasses} required />
            </div>
            <div className="lg:col-span-3">
              <div className="flex items-center justify-between mb-1">
                <label className={labelClasses}>{type === 'expense' ? 'Pago?' : 'Recebido?'}</label>
                <button type="button" onClick={() => setIsPaid(!isPaid)} className={`w-9 h-5 rounded-full transition-all relative ${isPaid ? 'bg-teal-500' : 'bg-slate-200'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${isPaid ? 'left-[18px]' : 'left-0.5'}`}></div>
                </button>
              </div>
              {isPaid && (
                <input type="date" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} className={`${inputClasses} !bg-teal-50/50 border !border-teal-100`} />
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
            <div>
              <label className={labelClasses}>Valor Total</label>
              <input type="text" inputMode="decimal" value={amount} onChange={e => setAmount(maskMoney(e.target.value))} placeholder="0,00" className={`${inputClasses} !text-base font-black`} required />
            </div>
            <div>
              <label className={labelClasses}>Categoria</label>
              <select value={category} onChange={e => setCategory(e.target.value)} className={`${inputClasses} appearance-none pr-8 bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23cbd5e1%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E')] bg-[length:12px_12px] bg-[right_0.6rem_center] bg-no-repeat`}>
                {categories[type].map(cat => <option key={cat} value={cat}>{cat}</option>)}
              </select>
            </div>
            <div className="md:col-span-2 grid grid-cols-2 gap-3">
              <div>
                <label className={labelClasses}>Cartão de Crédito</label>
                <select
                  value={selectedCardId}
                  onChange={e => {
                    const newCardId = e.target.value;
                    setSelectedCardId(newCardId);
                    if (newCardId) {
                      const card = cards.find(c => c.id === newCardId);
                      if (card?.account_id) setSelectedAccountId(card.account_id);
                      else setSelectedAccountId('');
                    } else {
                      setSelectedAccountId('');
                    }
                  }}
                  disabled={type === 'income'}
                  className={`${inputClasses} ${type === 'income' ? 'opacity-40 cursor-not-allowed' : ''} appearance-none pr-8 bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23cbd5e1%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E')] bg-[length:12px_12px] bg-[right_0.6rem_center] bg-no-repeat`}
                >
                  <option value="">Não usar cartão</option>
                  {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClasses}>Conta / Carteira</label>
                <select
                  value={selectedAccountId}
                  onChange={e => setSelectedAccountId(e.target.value)}
                  disabled={!!selectedCardId}
                  className={`${inputClasses} ${!!selectedCardId ? 'opacity-70 bg-slate-100' : ''} appearance-none pr-8 bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2224%22%20height%3D%2224%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%20stroke%3D%22%23cbd5e1%22%20stroke-width%3D%222%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22%2F%3E%3C%2Fsvg%3E')] bg-[length:12px_12px] bg-[right_0.6rem_center] bg-no-repeat`}
                >
                  <option value="">Sem conta vinculada</option>
                  {availableAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <div className={`flex items-center justify-between h-full border rounded-lg px-4 py-2 transition-all ${isReserveWithdrawal ? 'bg-amber-50/50 border-amber-100' : 'border-slate-100 bg-slate-50/30'}`}>
                <div className="flex items-center gap-2">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={isReserveWithdrawal ? 'text-amber-600' : 'text-slate-400'}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
                  <span className={`text-[10px] font-black uppercase tracking-widest ${isReserveWithdrawal ? 'text-amber-700' : 'text-slate-500'}`}>
                    {type === 'expense' ? 'Usar Reserva?' : 'Enviar p/ Reserva?'}
                  </span>
                </div>
                <button type="button" onClick={() => setIsReserveWithdrawal(!isReserveWithdrawal)} className={`w-9 h-5 rounded-full transition-all relative ${isReserveWithdrawal ? 'bg-amber-500' : 'bg-slate-200'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${isReserveWithdrawal ? 'left-[18px]' : 'left-0.5'}`}></div>
                </button>
              </div>
            </div>
            <div className="md:col-start-4">
              <label className={`${labelClasses} text-indigo-500`}>Nº Meses</label>
              <input type="number" min="1" max="99" value={installments} onChange={e => setInstallments(parseInt(e.target.value) || 1)} className={`${inputClasses} border-indigo-50 bg-indigo-50/20 disabled:opacity-40`} />
            </div>
          </div>

          {installments > 1 && (
            <div className="flex flex-col sm:flex-row items-center gap-3 bg-slate-50/50 p-3 rounded-lg border border-slate-100">
              <div className="flex p-0.5 bg-white rounded-md border border-slate-100">
                <button type="button" onClick={() => setInstallmentMode('divide')} className={`px-3 py-1 rounded-sm text-[9px] font-black uppercase tracking-widest transition-all ${installmentMode === 'divide' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>Ratear</button>
                <button type="button" onClick={() => setInstallmentMode('repeat')} className={`px-3 py-1 rounded-sm text-[9px] font-black uppercase tracking-widest transition-all ${installmentMode === 'repeat' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-600'}`}>Repetir</button>
              </div>
              {amount && (
                <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest">
                  Plano: <span className="text-indigo-600">{installments}x</span> de <span className="text-indigo-600">{formatCurrency(editingTransaction ? parseMoney(amount) : (installmentMode === 'divide' ? parseMoney(amount) / installments : parseMoney(amount)))}</span>
                </p>
              )}
            </div>
          )}

          {type === 'expense' && (
            <div className={`p-3 md:p-4 rounded-lg border transition-all ${isSplit ? 'bg-indigo-50/10 border-indigo-100' : 'border-slate-100'}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded flex items-center justify-center transition-all ${isSplit ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-400'}`}>
                    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                  </div>
                  <div className="leading-none">
                    <span className="text-[10px] font-black text-slate-800 uppercase tracking-widest block mb-0.5">Dividir com alguém?</span>
                    <span className="text-[8px] font-bold text-slate-400 uppercase tracking-tight">Rateio de despesa comum</span>
                  </div>
                </div>
                <button type="button" onClick={() => setIsSplit(!isSplit)} className={`w-9 h-5 rounded-full transition-all relative ${isSplit ? 'bg-indigo-600' : 'bg-slate-200'}`}>
                  <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow-sm transition-all ${isSplit ? 'left-[18px]' : 'left-0.5'}`}></div>
                </button>
              </div>
              {isSplit && (
                <div className="mt-3 pt-3 border-t border-indigo-100/30 grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in slide-in-from-top-2">
                  <div>
                    <label className="text-[8px] font-black text-indigo-400 uppercase mb-1 block">Quem é o pagante?</label>
                    <select value={partnerName} onChange={e => setPartnerName(e.target.value)} className="w-full h-9 px-3 bg-white rounded-md border border-indigo-50 text-[11px] font-black text-indigo-600 outline-none appearance-none">
                      {Array.from(new Set([
                        ...(categories.payers || []),
                        // Garante que o nome atual apareça mesmo se não estiver na lista
                        ...(partnerName ? [partnerName] : [])
                      ])).sort().map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[8px] font-black text-indigo-400 uppercase mb-1 block">Parte dele(a)</label>
                    <input type="text" inputMode="decimal" value={partnerPart} onChange={e => setPartnerPart(maskMoney(e.target.value))} placeholder="0,00" className="w-full h-9 px-3 bg-white rounded-md border border-indigo-50 text-[11px] font-black text-indigo-600 outline-none" />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 md:pt-4 pb-2 md:pb-0">
          <button type="submit" disabled={success || loading} className={`w-full py-3.5 rounded-lg text-[10px] font-black uppercase tracking-widest text-white transition-all ${success ? 'bg-teal-500' : 'bg-indigo-600 hover:bg-indigo-700'} disabled:opacity-70 shadow-lg shadow-indigo-600/20`}>
            {loading ? 'Processando...' : (success ? '✓ Atualizado' : (editingTransaction ? 'Salvar Alterações' : 'Confirmar Lançamento'))}
          </button>
        </div>
      </form>
    </div>
  );
};

export default TransactionForm;
