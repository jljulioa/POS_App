
// src/app/api/customers/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { z } from 'zod';
import type { Customer } from '@/lib/mockData';

const CustomerCreateSchema = z.object({
  name: z.string().min(2, { message: "Name must be at least 2 characters." }),
  email: z.string().email({ message: "Invalid email address." }).optional().or(z.literal('')),
  phone: z.string().optional().or(z.literal('')),
  address: z.string().optional().or(z.literal('')),
  identification_number: z.string().optional().or(z.literal('')), // Added new field
  purchase_history_count: z.coerce.number().int().min(0).optional().default(0),
  total_spent: z.coerce.number().min(0).optional().default(0),
  credit_limit: z.coerce.number().min(0).optional(),
  outstanding_balance: z.coerce.number().optional(),
});

// Helper function to parse customer fields from DB (PostgreSQL often returns numbers as strings)
const parseCustomerFromDB = (dbCustomer: any): Customer => {
  return {
    id: dbCustomer.id,
    name: dbCustomer.name,
    email: dbCustomer.email,
    phone: dbCustomer.phone,
    address: dbCustomer.address,
    identification_number: dbCustomer.identification_number,
    purchase_history_count: parseInt(dbCustomer.purchase_history_count, 10) || 0,
    total_spent: parseFloat(dbCustomer.total_spent) || 0,
    credit_limit: dbCustomer.credit_limit !== null ? parseFloat(dbCustomer.credit_limit) : undefined,
    outstanding_balance: dbCustomer.outstanding_balance !== null ? parseFloat(dbCustomer.outstanding_balance) : undefined,
  };
};

// GET handler to fetch all customers
export async function GET(request: NextRequest) {
  try {
    const dbCustomers = await query('SELECT id, name, email, phone, address, identification_number, purchase_history_count, total_spent, credit_limit, outstanding_balance FROM customers ORDER BY name ASC');
    const customers: Customer[] = dbCustomers.map(parseCustomerFromDB);
    return NextResponse.json(customers);
  } catch (error) {
    console.error('Failed to fetch customers:', error);
    return NextResponse.json({ message: 'Failed to fetch customers', error: (error as Error).message }, { status: 500 });
  }
}

// POST handler to add a new customer
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validation = CustomerCreateSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ message: 'Invalid customer data', errors: validation.error.format() }, { status: 400 });
    }

    const {
        name, email, phone, address, identification_number, purchase_history_count,
        total_spent, credit_limit, outstanding_balance
    } = validation.data;

    const id = `C${Date.now()}${Math.random().toString(36).substring(2, 7)}`;

    const sql = `
      INSERT INTO customers (id, name, email, phone, address, identification_number, purchase_history_count, total_spent, credit_limit, outstanding_balance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;
    const params = [
        id, name, email || null, phone || null, address || null, identification_number || null,
        purchase_history_count, total_spent, credit_limit ?? null, outstanding_balance ?? null
    ];

    const result = await query(sql, params);
    const newCustomer: Customer = parseCustomerFromDB(result[0]);

    return NextResponse.json(newCustomer, { status: 201 });

  } catch (error) {
    console.error('Failed to create customer:', error);
     if (error instanceof Error && (error as any).code === '23505') { // PostgreSQL unique_violation (e.g. for email if unique constraint added)
        let field = 'email or identification number';
        if ((error as Error).message.includes('customers_email_key')) field = 'email';
        if ((error as Error).message.includes('customers_identification_number_key')) field = 'identification number'; // Assuming unique constraint name
        return NextResponse.json({ message: `Failed to create customer: The ${field} might already exist.`, error: (error as Error).message }, { status: 409 });
    }
    return NextResponse.json({ message: 'Failed to create customer', error: (error as Error).message }, { status: 500 });
  }
}
