-- =============================================
-- FOX_POS: Esquema de Punto de Venta (POS)
-- Base de datos para inventario, ventas, clientes,
-- gastos, compras y gestión de usuarios
-- =============================================

-- =============================================
-- 1. Tipos ENUM (reemplazamos USER-DEFINED)
-- =============================================

-- Método de pago
CREATE TYPE payment_method AS ENUM ('cash', 'credit_card', 'debit_card', 'transfer', 'other');

-- Estado de pago
CREATE TYPE payment_status AS ENUM ('paid', 'unpaid', 'partial');

-- Tipo de transacción de inventario
CREATE TYPE inventory_transaction_type AS ENUM ('purchase', 'sale', 'adjustment', 'return');

-- Rol de usuario
CREATE TYPE user_role AS ENUM ('admin', 'cashier', 'manager');

-- Estado de ticket de venta
CREATE TYPE ticket_status AS ENUM ('open', 'closed', 'canceled');

-- =============================================
-- 2. Tablas
-- =============================================

-- Categorías de productos
CREATE TABLE product_categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Productos
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  reference TEXT NOT NULL,
  barcode TEXT,
  brand TEXT,
  category_id INTEGER REFERENCES product_categories(id),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  min_stock INTEGER NOT NULL DEFAULT 0,
  max_stock INTEGER NOT NULL DEFAULT 0,
  cost NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (cost >= 0),
  price NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (price >= 0),
  taxable BOOLEAN NOT NULL DEFAULT FALSE,
  tax_rate NUMERIC(4,2) DEFAULT 0.00,
  image_url TEXT,
  data_ai_hint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índices para productos
CREATE INDEX idx_products_code ON products(code);
CREATE INDEX idx_products_barcode ON products(barcode);
CREATE INDEX idx_products_category ON products(category_id);

-- Clientes
CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE,
  phone TEXT,
  address TEXT,
  identification_number TEXT,
  purchase_history_count INTEGER NOT NULL DEFAULT 0,
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  credit_limit NUMERIC(10,2),
  outstanding_balance NUMERIC(10,2) DEFAULT 0.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por nombre y email
CREATE INDEX idx_customers_name ON customers(name);
CREATE INDEX idx_customers_email ON customers(email);

-- Usuarios del sistema
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  role user_role NOT NULL DEFAULT 'cashier',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  supabase_user_id TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Facturas de compra
CREATE TABLE purchase_invoices (
  id TEXT PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  supplier_name TEXT NOT NULL,
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  balance_due NUMERIC(12,2) NOT NULL CHECK (balance_due >= 0),
  payment_terms TEXT,
  payment_status payment_status NOT NULL DEFAULT 'unpaid',
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por número de factura
CREATE INDEX idx_purchase_invoices_number ON purchase_invoices(invoice_number);

-- Ítems de factura de compra
CREATE TABLE purchase_invoice_items (
  id SERIAL PRIMARY KEY,
  purchase_invoice_id TEXT NOT NULL REFERENCES purchase_invoices(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  cost_price NUMERIC(10,2) NOT NULL CHECK (cost_price >= 0),
  total_cost NUMERIC(12,2) NOT NULL CHECK (total_cost >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Pagos de facturas de compra
CREATE TABLE purchase_invoice_payments (
  id SERIAL PRIMARY KEY,
  purchase_invoice_id TEXT NOT NULL REFERENCES purchase_invoices(id) ON DELETE CASCADE,
  payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  payment_method payment_method NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ventas (facturas)
CREATE TABLE sales (
  id TEXT PRIMARY KEY,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_amount NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT,
  payment_method payment_method NOT NULL,
  cashier_id INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por fecha y cliente
CREATE INDEX idx_sales_date ON sales(date);
CREATE INDEX idx_sales_customer ON sales(customer_id);

-- Ítems de venta
CREATE TABLE sale_items (
  id SERIAL PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  category TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  cost_price NUMERIC(10,2) NOT NULL DEFAULT 0.00,
  total_price NUMERIC(12,2) NOT NULL CHECK (total_price >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Gastos diarios
CREATE TABLE daily_expenses (
  id SERIAL PRIMARY KEY,
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT NOT NULL,
  category TEXT NOT NULL,  -- Podrías usar ENUM si categorías son fijas
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por fecha
CREATE INDEX idx_daily_expenses_date ON daily_expenses(expense_date);

-- Transacciones de inventario
CREATE TABLE inventory_transactions (
  id SERIAL PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id),
  product_name TEXT NOT NULL,
  transaction_type inventory_transaction_type NOT NULL,
  quantity_change INTEGER NOT NULL,
  stock_before INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  related_document_id TEXT,  -- ID de venta, compra, ajuste
  notes TEXT,
  transaction_date TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por producto y fecha
CREATE INDEX idx_inventory_transactions_product ON inventory_transactions(product_id);
CREATE INDEX idx_inventory_transactions_date ON inventory_transactions(transaction_date);

-- Configuración de factura (empresa)
CREATE TABLE invoice_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  company_name TEXT NOT NULL,
  nit TEXT NOT NULL,  -- Número de identificación tributaria
  address TEXT NOT NULL,
  footer_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Tickets de venta (carritos abiertos)
CREATE TABLE sales_tickets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id),
  customer_name TEXT,
  cart_items JSONB NOT NULL,
  status ticket_status NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Devoluciones de ventas (Posible para borrar)
CREATE TABLE sales_returns (
  id SERIAL PRIMARY KEY,
  sale_id TEXT NOT NULL REFERENCES sales(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  reason TEXT,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Índice por venta y producto
CREATE INDEX idx_sales_returns_sale_id ON sales_returns(sale_id);
CREATE INDEX idx_sales_returns_product_id ON sales_returns(product_id);


-- Índice por estado
CREATE INDEX idx_sales_tickets_status ON sales_tickets(status);

-- =============================================
-- 3. Trigger para actualizar "updated_at"
-- =============================================

-- Función para actualizar updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

-- Aplicar a tablas que tienen updated_at
CREATE TRIGGER update_product_categories_updated_at
  BEFORE UPDATE ON product_categories
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_products_updated_at
  BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_customers_updated_at
  BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_purchase_invoices_updated_at
  BEFORE UPDATE ON purchase_invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sales_updated_at
  BEFORE UPDATE ON sales
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_daily_expenses_updated_at
  BEFORE UPDATE ON daily_expenses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_invoice_settings_updated_at
  BEFORE UPDATE ON invoice_settings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sales_tickets_updated_at
  BEFORE UPDATE ON sales_tickets
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_sales_returns_updated_at
  BEFORE UPDATE ON sales_returns
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();