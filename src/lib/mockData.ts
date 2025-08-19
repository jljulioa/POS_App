
export interface Product {
  id: string;
  name: string;
  code: string;
  reference: string;
  barcode?: string | null;
  stock: number;
  category: string; // This is the category NAME, derived from category_id
  category_id?: number; // Foreign key to ProductCategories.id
  brand: string;
  min_stock: number;
  max_stock: number;
  cost: number;
  price: number;
  image_url?: string | null;
  data_ai_hint?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface SaleItem {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
  cost_price: number; // Cost of the item at time of sale
  total_price: number;
  category?: string; // Product category name
}

export interface Sale {
  id: string;
  date: string; // ISO string
  items: SaleItem[];
  total_amount: number; // Grand total
  customer_id?: string | null;
  customer_name?: string | null;
  payment_method: 'cash' | 'credit_card' | 'debit_card' | 'other' | 'transfer';
  cashier_id: number;
  created_at?: string;
  updated_at?: string;
}

export interface Customer {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  identification_number?: string | null;
  purchase_history_count: number;
  total_spent: number;
  credit_limit?: number | null;
  outstanding_balance?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface PurchaseInvoicePayment {
  id: number;
  purchase_invoice_id: string;
  payment_date: string; // ISO string
  amount: number;
  payment_method: string;
  notes?: string | null;
  created_at: string; // ISO string
}

export interface PurchaseInvoiceItem {
  productId: string;
  productName: string;
  productCode: string; // Added for barcode generation
  quantity: number;
  costPrice: number;
  totalCost: number;
  newSellingPrice?: number;
}

export interface PurchaseInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  supplierName: string;
  total_amount: number;
  paymentTerms: 'Credit' | 'Cash';
  paymentStatus: 'Unpaid' | 'Partially Paid' | 'Paid';
  balanceDue: number;
  processed: boolean;
  items?: PurchaseInvoiceItem[];
  payments?: PurchaseInvoicePayment[];
  created_at?: string;
  updated_at?: string;
}

export type ExpenseCategoryEnum =
    | 'Rent'
    | 'Utilities'
    | 'Supplies'
    | 'Salaries'
    | 'Marketing'
    | 'Maintenance'
    | 'Office'
    | 'Travel'
    | 'Taxes'
    | 'Insurance'
    | 'Bank Fees'
    | 'Shipping'
    | 'Meals & Entertainment'
    | 'Other';

export const expenseCategories: ExpenseCategoryEnum[] = [ 
    'Rent', 'Utilities', 'Supplies', 'Salaries', 'Marketing', 'Maintenance',
    'Office', 'Travel', 'Taxes', 'Insurance', 'Bank Fees', 'Shipping', 'Meals & Entertainment', 'Other'
];


export interface DailyExpense {
  id: number;
  expenseDate: string; // YYYY-MM-DD
  description: string;
  category: ExpenseCategoryEnum;
  amount: number;
  notes?: string | null;
  created_at: string; // ISO string
  updated_at: string; // ISO string
}

export type UserRole = 'admin' | 'cashier';

export interface User {
  id: number;
  email: string;
  role: UserRole;
  full_name?: string | null;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
  supabase_user_id?: string | null;
}

export interface InvoiceSettings {
  id?: number; // Will be 1 for the single row
  companyName: string;
  nit: string; // Tax ID or similar identifier
  address: string;
  footerMessage: string;
  updated_at?: string;
}
// TaxSetting interface removed
