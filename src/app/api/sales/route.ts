
// src/app/api/sales/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { getPool, query as executeQuery } from '@/lib/db';
import { z } from 'zod';
import type { Sale, SaleItem, Product } from '@/lib/mockData';
import { format, isValid, parseISO, startOfDay, endOfDay } from 'date-fns';

// Helper to parse Sale and SaleItem from DB
const parseSaleFromDB = (dbSale: any, items: SaleItem[]): Sale => {
  return {
    id: dbSale.id,
    date: new Date(dbSale.date).toISOString(),
    items: items,
    total_amount: parseFloat(dbSale.total_amount),
    // subtotal and taxAmount are no longer fetched or used
    customer_id: dbSale.customer_id,
    customer_name: dbSale.customer_name,
    payment_method: dbSale.payment_method,
    cashier_id: dbSale.cashier_id,
    created_at: dbSale.created_at ? new Date(dbSale.created_at).toISOString() : undefined,
    updated_at: dbSale.updated_at ? new Date(dbSale.updated_at).toISOString() : undefined,
  };
};

const parseSaleItemFromDB = (dbItem: any): SaleItem => {
  return {
    product_id: dbItem.product_id,
    product_name: dbItem.product_name,
    quantity: parseInt(dbItem.quantity, 10),
    unit_price: parseFloat(dbItem.unit_price),
    cost_price: dbItem.cost_price !== null ? parseFloat(dbItem.cost_price) : 0,
    total_price: parseFloat(dbItem.total_price),
    category: dbItem.category,
  };
};

// GET handler to fetch sales with their items, supports date range and period filters
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const period = searchParams.get('period');
  const startDateParam = searchParams.get('startDate');
  const endDateParam = searchParams.get('endDate');

  let dateFilterClauses: string[] = [];
  const queryParams: any[] = [];
  let paramIndex = 1;

  if (period === 'today') {
    const todayStart = format(startOfDay(new Date()), "yyyy-MM-dd'T'HH:mm:ss.SSSXXX");
    const todayEnd = format(endOfDay(new Date()), "yyyy-MM-dd'T'HH:mm:ss.SSSXXX");
    dateFilterClauses.push(`s.date >= $${paramIndex++}`);
    queryParams.push(todayStart);
    dateFilterClauses.push(`s.date <= $${paramIndex++}`);
    queryParams.push(todayEnd);
  } else if (startDateParam && endDateParam) {
    try {
      const startDate = startOfDay(parseISO(startDateParam));
      const endDate = endOfDay(parseISO(endDateParam));
      if (isValid(startDate) && isValid(endDate)) {
        dateFilterClauses.push(`s.date >= $${paramIndex++}`);
        queryParams.push(format(startDate, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"));
        dateFilterClauses.push(`s.date <= $${paramIndex++}`);
        queryParams.push(format(endDate, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"));
      } else {
        console.warn("Invalid date parameters received:", { startDateParam, endDateParam });
      }
    } catch (e) {
        console.error("Error parsing date parameters for sales GET:", e);
        return NextResponse.json({ message: 'Invalid date format in query parameters.', error: (e as Error).message }, { status: 400 });
    }
  } else if (startDateParam) { 
    try {
        const startDate = startOfDay(parseISO(startDateParam));
        if (isValid(startDate)) {
            dateFilterClauses.push(`s.date >= $${paramIndex++}`);
            queryParams.push(format(startDate, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"));
        }
    } catch (e) {
         console.error("Error parsing start date parameter for sales GET:", e);
         return NextResponse.json({ message: 'Invalid start date format in query parameter.', error: (e as Error).message }, { status: 400 });
    }
  } else if (endDateParam) { 
    try {
        const endDate = endOfDay(parseISO(endDateParam));
        if (isValid(endDate)) {
            dateFilterClauses.push(`s.date <= $${paramIndex++}`);
            queryParams.push(format(endDate, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX"));
        }
    } catch (e) {
         console.error("Error parsing end date parameter for sales GET:", e);
         return NextResponse.json({ message: 'Invalid end date format in query parameter.', error: (e as Error).message }, { status: 400 });
    }
  }


  const whereClause = dateFilterClauses.length > 0 ? `WHERE ${dateFilterClauses.join(' AND ')}` : '';

  try {
    const salesSql = `
      SELECT s.id, s.date, s.total_amount, s.customer_id, s.customer_name, s.payment_method, s.cashier_id, s.created_at, s.updated_at
      FROM sales s
      ${whereClause}
      ORDER BY s.date DESC
    `;
    const salesResults = await executeQuery(salesSql, queryParams);

    const saleIds = salesResults.map(s => s.id);
    let saleItemsResults: any[] = [];

    if (saleIds.length > 0) {
        const itemPlaceholders = saleIds.map((_, index) => `$${index + 1}`).join(',');
        const itemsSql = `
            SELECT
                si.sale_id, si.product_id, si.product_name, si.quantity,
                si.unit_price, si.cost_price, si.total_price,
                pc.name AS category
            FROM sale_items si
            LEFT JOIN products p ON si.product_id = p.id
            LEFT JOIN product_categories pc ON p.category_id = pc.id
            WHERE si.sale_id IN (${itemPlaceholders})
        `;
        saleItemsResults = await executeQuery(itemsSql, saleIds);
    }

    const itemsBySaleId = new Map<string, SaleItem[]>();
    saleItemsResults.forEach(dbItem => {
      const item = parseSaleItemFromDB(dbItem);
      if (!itemsBySaleId.has(dbItem.sale_id)) {
        itemsBySaleId.set(dbItem.sale_id, []);
      }
      itemsBySaleId.get(dbItem.sale_id)!.push(item);
    });

    const sales: Sale[] = salesResults.map(dbSale => {
      return parseSaleFromDB(dbSale, itemsBySaleId.get(dbSale.id) || []);
    });

    return NextResponse.json(sales);
  } catch (error) {
    console.error('Failed to fetch sales:', error);
    return NextResponse.json({ message: 'Failed to fetch sales', error: (error as Error).message }, { status: 500 });
  }
}

// Zod schema for SaleItem input from POS
const SaleItemSchema = z.object({
  product_id: z.string(),
  product_name: z.string(),
  quantity: z.number().int().min(1),
  unit_price: z.number().min(0),
  cost_price: z.number().min(0),
  total_price: z.number().min(0),
});

// Zod schema for the entire sale creation request
const CreateSaleSchema = z.object({
  items: z.array(SaleItemSchema).min(1, { message: "Sale must have at least one item." }),
  total_amount: z.number().min(0), // This is the grand total
  customer_id: z.string().optional().nullable(),
  customer_name: z.string().optional().nullable(),
  payment_method: z.enum(['cash', 'credit_card', 'debit_card', 'transfer', 'other']), // Updated to match db.sql ENUM
  cashier_id: z.number().min(0),
});


// POST handler to create a new sale
export async function POST(request: NextRequest) {
  const pool = await getPool();
  const client = await pool.connect();

  try {
    const body = await request.json();
    const validation = CreateSaleSchema.safeParse(body);

    if (!validation.success) {
      console.error("Sale creation validation error:", validation.error.format());
      return NextResponse.json({ message: 'Invalid sale data', errors: validation.error.format() }, { status: 400 });
    }

    const { items, total_amount, customer_id, customer_name, payment_method, cashier_id } = validation.data;
    const saleId = `S${Date.now()}${Math.random().toString(36).substring(2, 7)}`;
    const saleDate = new Date();

    await client.query('BEGIN');

    const saleInsertSql = `
      INSERT INTO sales (id, date, total_amount, customer_id, customer_name, payment_method, cashier_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING *
    `;
    // subtotal and taxamount are removed from params
    const saleInsertParams = [saleId, saleDate, total_amount, customer_id || null, customer_name || null, payment_method, cashier_id];
    const saleResult = await client.query(saleInsertSql, saleInsertParams);
    const newSaleDb = saleResult.rows[0];

    const createdSaleItems: SaleItem[] = [];
    for (const item of items) {
      const saleItemInsertSql = `
        INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price, cost_price, total_price)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *
      `;
      const saleItemInsertParams = [saleId, item.product_id, item.product_name, item.quantity, item.unit_price, item.cost_price, item.total_price];
      const saleItemResult = await client.query(saleItemInsertSql, saleItemInsertParams);
      
      const productInfoResult = await client.query('SELECT name, stock FROM products WHERE id = $1 FOR UPDATE', [item.product_id]);
      if (productInfoResult.rowCount === 0) {
          await client.query('ROLLBACK');
          client.release();
          return NextResponse.json({ message: `Product ${item.product_name} (ID: ${item.product_id}) not found during sale processing.` }, { status: 404 });
      }
      const productInfo = productInfoResult.rows[0];
      const stockBefore = productInfo.stock;

      if (stockBefore < item.quantity) {
        await client.query('ROLLBACK');
        client.release();
        return NextResponse.json({ message: `Insufficient stock for product ${productInfo.name} (ID: ${item.product_id}). Available: ${stockBefore}, Requested: ${item.quantity}.` }, { status: 409 });
      }

      const stockAfter = stockBefore - item.quantity;
      const updateStockSql = `UPDATE products SET stock = $1 WHERE id = $2;`;
      await client.query(updateStockSql, [stockAfter, item.product_id]);

      const transactionSql = `
        INSERT INTO inventory_transactions (product_id, product_name, transaction_type, quantity_change, stock_before, stock_after, related_document_id, notes)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `;
      await client.query(transactionSql, [
        item.product_id, productInfo.name, 'sale', -item.quantity, stockBefore, stockAfter, saleId, `Sale of ${item.quantity} units.`
      ]);
      
      const saleItemDb = saleItemResult.rows[0];
      const createdSaleItemResult = await client.query(`
        SELECT si.*, pc.name as category 
        FROM sale_items si 
        LEFT JOIN products p ON si.product_id = p.id
        LEFT JOIN product_categories pc ON p.category_id = pc.id
        WHERE si.id = $1
      `, [saleItemDb.id]);

      const createdSaleItem = parseSaleItemFromDB(createdSaleItemResult.rows[0]);
      createdSaleItems.push(createdSaleItem);
    }

    await client.query('COMMIT');

    const createdSale: Sale = parseSaleFromDB(newSaleDb, createdSaleItems);
    return NextResponse.json(createdSale, { status: 201 });

  } catch (error) {
    await client.query('ROLLBACK').catch(err => console.error('Rollback failed on main error:', err));
    console.error('Failed to create sale:', error);
    if (error instanceof Error && (error as any).code === '23503' && (error as any).constraint?.includes('saleitems_product_id_fkey')) {
         return NextResponse.json({ message: 'Failed to create sale: One or more products do not exist.', error: (error as Error).message }, { status: 400 });
    }
    return NextResponse.json({ message: 'Failed to create sale', error: (error as Error).message }, { status: 500 });
  } finally {
    client.release();
  }
}
