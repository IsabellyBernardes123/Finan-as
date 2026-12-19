
import { useState, useEffect, useCallback } from 'react';
import { Transaction, Summary, UserCategories, CreditCard, Account } from '../types';
import { supabase } from '../services/supabaseClient';

const DEFAULT_CATEGORIES: UserCategories = {
  expense: ['Alimentação', 'Moradia', 'Transporte', 'Lazer', 'Saúde', 'Cartão', 'Outros'],
  income: ['Salário', 'Freelance', 'Investimentos', 'Presentes', 'Outros'],
  payers: ['Isa'],
  colors: {},
  icons: {}
};

export const useFinanceData = (userId: string | null) => {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cards, setCards] = useState<CreditCard[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<UserCategories>(DEFAULT_CATEGORIES);
  const [loading, setLoading] = useState(false);

  const fetchData = useCallback(async () => {
    if (!userId) return;
    setLoading(true);

    try {
      const { data: profile } = await supabase
        .from('profiles')
        .select('categories')
        .eq('id', userId)
        .maybeSingle();

      if (profile?.categories) {
        const cats = profile.categories as unknown as UserCategories;
        setCategories({
          ...DEFAULT_CATEGORIES,
          ...cats,
          payers: cats.payers || DEFAULT_CATEGORIES.payers,
          colors: cats.colors || {},
          icons: cats.icons || {}
        });
      }

      const { data: cardsData } = await supabase.from('credit_cards').select('*').eq('user_id', userId);
      setCards(cardsData || []);

      const { data: accountsData } = await supabase.from('accounts').select('*').eq('user_id', userId);
      setAccounts(accountsData || []);
      const  PAGE_SIZE=1000;
      const  allTransactions:  Transaction[]  =  [];
      let  from  =  0;
      while  (true)  {
      const { data: transData, error: transError } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at',  {  ascending:  false  })
        .range(from,  from  +  PAGE_SIZE  -  1);

      if (transError) throw transError;
      if  (!transData  ||  transData.length  ===  0)  break;
        allTransactions.push(...transData);
        if  (transData.length  <  PAGE_SIZE)  break;
        from  +=  PAGE_SIZE;
      }
      setTransactions(allTransactions);
    } catch (err) {
      console.error('Erro ao sincronizar dados:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const addTransaction = useCallback(async (transaction: Omit<Transaction, 'id'>) => {
    if (!userId) return false;
    try {
      const { data, error } = await supabase
        .from('transactions')
        .insert([{ ...transaction, user_id: userId, is_paid: transaction.is_paid ?? true }])
        .select();
      
      if (error) throw error;
      if (data && data.length > 0) {
        setTransactions(prev => [data[0], ...prev]);
        return true;
      }
      return false;
    } catch (err) { 
      console.error('Erro ao adicionar transação:', err);
      return false;
    }
  }, [userId]);

  const updateTransaction = useCallback(async (id: string, updates: Partial<Transaction>) => {
    if (!userId || !id) return false;
    try {
      const allowedKeys = [
        'description', 'amount', 'type', 'category', 'date', 
        'payment_date', 'card_id', 'account_id', 'is_split', 
        'split_details', 'is_paid', 'is_reserve_withdrawal'
      ];
      const payload = Object.fromEntries(
        Object.entries(updates).filter(([key]) => allowedKeys.includes(key))
      );

      const { data, error } = await supabase
        .from('transactions')
        .update(payload)
        .eq('id', id)
        .eq('user_id', userId)
        .select();
      
      if (error) return false;
      if (data && data.length > 0) {
        setTransactions(prev => prev.map(t => t.id === id ? data[0] : t));
        return true;
      }
      return false;
    } catch (err) { 
      console.error('Erro no update:', err);
      return false;
    }
  }, [userId]);

  const togglePaid = useCallback(async (id: string, currentStatus: boolean, paymentDate?: string | null) => {
    if (!userId) return;
    try {
      const updates: any = { is_paid: !currentStatus };
      if (!currentStatus) {
        updates.payment_date = paymentDate || new Date().toISOString();
      } else {
        updates.payment_date = null;
      }

      const { data, error } = await supabase
        .from('transactions')
        .update(updates)
        .eq('id', id)
        .eq('user_id', userId)
        .select();
      
      if (!error && data && data.length > 0) {
        setTransactions(prev => prev.map(t => t.id === id ? data[0] : t));
      }
    } catch (err) { console.error('Erro ao alternar status:', err); }
  }, [userId]);

  const addCard = async (card: Omit<CreditCard, 'id'>) => {
    if (!userId) return;
    const { data, error } = await supabase.from('credit_cards').insert([{ ...card, user_id: userId }]).select();
    if (!error && data && data.length > 0) setCards(prev => [...prev, data[0]]);
  };

  const updateCard = async (id: string, updates: Partial<CreditCard>) => {
    if (!userId) return;
    const { data, error } = await supabase
      .from('credit_cards')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select();
    
    if (!error && data && data.length > 0) {
      setCards(prev => prev.map(c => c.id === id ? data[0] : c));
    }
  };

  const deleteCard = async (id: string) => {
    if (!userId) return;
    const { error } = await supabase.from('credit_cards').delete().eq('id', id).eq('user_id', userId);
    if (!error) setCards(prev => prev.filter(c => c.id !== id));
  };

  const addAccount = async (account: Omit<Account, 'id'>) => {
    if (!userId) return false;
    try {
      const { data, error } = await supabase.from('accounts').insert([{ ...account, user_id: userId }]).select();
      if (error) throw error;
      if (data && data.length > 0) {
        setAccounts(prev => [...prev, data[0]]);
        return true;
      }
      return false;
    } catch (err) {
      console.error('Erro ao adicionar conta. Tabela existe?', err);
      return false;
    }
  };

  const deleteAccount = async (id: string) => {
    if (!userId) return;
    const { error } = await supabase.from('accounts').delete().eq('id', id).eq('user_id', userId);
    if (!error) setAccounts(prev => prev.filter(a => a.id !== id));
  };

  const deleteTransaction = useCallback(async (id: string) => {
    if (!userId) return;
    const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId);
    if (!error) setTransactions(prev => prev.filter(t => t.id !== id));
  }, [userId]);

  const persistCategories = async (newCats: UserCategories) => {
    if (!userId) return;
    const { error } = await supabase.from('profiles').update({ categories: newCats }).eq('id', userId);
    if (!error) setCategories(newCats);
  };

  const addCategory = (type: 'income' | 'expense' | 'payers', name: string, color?: string, icon?: string) => {
    const target = type === 'payers' ? 'payers' : type;
    const newColors = { ...categories.colors, [name]: color || '#64748b' };
    const newIcons = { ...categories.icons, [name]: icon || 'other' };
    
    const newCats = { 
      ...categories, 
      [target]: [...new Set([...categories[target as keyof UserCategories] as string[], name])],
      colors: type !== 'payers' ? newColors : categories.colors,
      icons: type !== 'payers' ? newIcons : categories.icons
    };
    persistCategories(newCats);
  };

  const updateCategory = async (type: 'income' | 'expense', oldName: string, newName: string, newColor: string, newIcon: string) => {
    if (!userId) return;
    const target = type === 'expense' ? 'expense' : 'income';
    const newList = [...categories[target]];
    const index = newList.indexOf(oldName);
    
    if (index !== -1) {
      newList[index] = newName;
    } else {
      newList.push(newName);
    }

    const newColors = { ...categories.colors };
    const newIcons = { ...categories.icons };

    if (oldName !== newName) {
      delete newColors[oldName];
      delete newIcons[oldName];
    }
    
    newColors[newName] = newColor;
    newIcons[newName] = newIcon;

    const newCats = {
      ...categories,
      [target]: newList,
      colors: newColors,
      icons: newIcons
    };
    
    await persistCategories(newCats);
  };

  const deleteCategory = (type: 'income' | 'expense' | 'payers', name: string) => {
    const target = type === 'payers' ? 'payers' : type;
    const newColors = { ...categories.colors };
    const newIcons = { ...categories.icons };
    delete newColors[name];
    delete newIcons[name];
    
    const newCats = { 
      ...categories, 
      [target]: (categories[target as keyof UserCategories] as string[]).filter(cat => cat !== name),
      colors: type !== 'payers' ? newColors : categories.colors,
      icons: type !== 'payers' ? newIcons : categories.icons
    };
    persistCategories(newCats);
  };

  const syncPayers = useCallback(async () => {
    if (!userId || transactions.length === 0) return;
    
    const transactionPayers = Array.from(new Set(
      transactions
        .filter(t => t.is_split && t.split_details?.partnerName)
        .map(t => t.split_details!.partnerName)
    ));
    
    const missingPayers = transactionPayers.filter(p => !categories.payers.includes(p));
    
    if (missingPayers.length > 0) {
      const newPayers = [...categories.payers, ...missingPayers];
      const newCats = { ...categories, payers: newPayers };
      await persistCategories(newCats);
      return true;
    }
    return false;
  }, [userId, transactions, categories, persistCategories]);

  return {
    transactions, cards, accounts, categories,
    addTransaction, updateTransaction, deleteTransaction, togglePaid,
    addCard, updateCard, deleteCard,
    addAccount, deleteAccount,
    addCategory, updateCategory, deleteCategory, syncPayers,
    loading
  };
};
