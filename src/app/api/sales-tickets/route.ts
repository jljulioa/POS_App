
// src/app/api/sales-tickets/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { z } from 'zod';

// Ensure SaleItem type includes cost_price if it's not already globally defined and imported
// For consistency, let's define SaleItem locally here for tickets, ensuring cost_price is present.
export interface SaleItemForTicket {
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number; // This will be the effective/discounted unit price
  original_unit_price: number; // The price before any discount
  cost_price: number;
  discount_percentage: number; // Discount applied to this item
  total_price: number; // Effective total price (quantity * unit_price)
}

// Zod schema for SaleItem (consistent with POS page and sales API)
const SaleItemSchema = z.object({
  product_id: z.string(),
  product_name: z.string(),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  unit_price: z.number().min(0), 
  original_unit_price: z.number().min(0),
  cost_price: z.number().min(0), 
  discount_percentage: z.number().min(0).max(100).default(0),
  total_price: z.number().min(0),
});

// Zod schema for SalesTicket creation
const SalesTicketCreateSchema = z.object({
  name: z.string().min(1, { message: "Ticket name cannot be empty." }),
  cart_items: z.array(SaleItemSchema).optional().default([]),
  status: z.enum(['open', 'closed', 'canceled']),
  customer_id: z.string().optional().nullable(),
  customer_name: z.string().optional().nullable(),
});

// Interface for SalesTicket matching the DB schema
export interface SalesTicketDB {
  id: string;
  name: string;
  cart_items: SaleItemForTicket[]; 
  status: 'open' | 'closed' | 'canceled';
  customer_id?: string | null;
  customer_name?: string | null;
  created_at: string;
  updated_at: string;
}

// Helper function to parse SalesTicket from DB, with robust cart_item parsing
const parseSalesTicketFromDB = (dbTicket: any): SalesTicketDB => {
  const parsedCartItems = (dbTicket.cart_items || []).map((item: any): SaleItemForTicket | null => {
    const quantity = parseInt(String(item.quantity || '0'), 10);
    const product_id = String(item.product_id || '');

    if (!product_id || quantity < 1) {
      return null; 
    }

    const original_unit_price = parseFloat(String(item.original_unit_price || item.unit_price || '0')) || 0; // Fallback to unit_price if original is missing
    const discount_percentage = parseFloat(String(item.discount_percentage || '0')) || 0;
    const unit_price = parseFloat(String(item.unit_price || '0')) || (original_unit_price * (1 - discount_percentage / 100));


    return {
      product_id: product_id,
      product_name: String(item.product_name || 'Unknown Product'),
      quantity: quantity,
      unit_price: unit_price,
      original_unit_price: original_unit_price,
      cost_price: parseFloat(String(item.cost_price || '0')) || 0,
      discount_percentage: discount_percentage,
      total_price: parseFloat(String(item.total_price || '0')) || (unit_price * quantity),
    };
  }).filter((item: SaleItemForTicket | null): item is SaleItemForTicket => item !== null); 

  return {
    id: String(dbTicket.id),
    name: String(dbTicket.name || 'Unnamed Ticket'),
    cart_items: parsedCartItems,
    status: dbTicket.status || 'open',
    customer_id: dbTicket.customer_id || null,
    customer_name: dbTicket.customer_name || null,
    created_at: new Date(dbTicket.created_at || Date.now()).toISOString(),
    updated_at: new Date(dbTicket.updated_at || Date.now()).toISOString(),
  };
};

// GET handler to fetch all sales tickets
export async function GET(request: NextRequest) {
  try {
    const dbTickets = await query('SELECT id, name, cart_items, status, customer_id, customer_name, created_at, updated_at FROM sales_tickets ORDER BY updated_at DESC');
    const tickets: SalesTicketDB[] = dbTickets.map(parseSalesTicketFromDB);
    return NextResponse.json(tickets);
  } catch (error) {
    console.error('Failed to fetch sales tickets:', error);
    return NextResponse.json({ message: 'Failed to fetch sales tickets', error: (error as Error).message }, { status: 500 });
  }
}

// POST handler to create a new sales ticket
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validation = SalesTicketCreateSchema.safeParse(body);

    if (!validation.success) {
      console.error("SalesTicketCreateSchema validation error:", validation.error.format());
      return NextResponse.json({ message: 'Invalid sales ticket data', errors: validation.error.format() }, { status: 400 });
    }

    const { name, cart_items, status, customer_id, customer_name } = validation.data;
    const id = `T${Date.now()}${Math.random().toString(36).substring(2, 7)}`; 

    const sql = `
      INSERT INTO sales_tickets (id, name, cart_items, status, customer_id, customer_name)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id, name, cart_items, status, customer_id, customer_name, created_at, updated_at
    `;
    const params = [id, name, JSON.stringify(cart_items || []), status, customer_id || null, customer_name || null];
    
    const result = await query(sql, params);
    if (result.length === 0) {
        throw new Error("Ticket creation failed, no data returned from DB.");
    }
    const newTicket: SalesTicketDB = parseSalesTicketFromDB(result[0]);

    return NextResponse.json(newTicket, { status: 201 });

  } catch (error) {
    console.error('Failed to create sales ticket:', error);
    return NextResponse.json({ message: 'Failed to create sales ticket', error: (error as Error).message }, { status: 500 });
  }
}
