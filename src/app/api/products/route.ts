
// src/app/api/products/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { z } from 'zod';
import type { Product } from '@/lib/mockData';
// ProductCategory is not directly used here but implies product_categories table exists
// import type { ProductCategory } from '@/app/api/categories/route';

const ProductCreateSchema = z.object({
  name: z.string().min(3),
  code: z.string().min(3),
  reference: z.string().min(3),
  barcode: z.string().optional().or(z.literal('')),
  stock: z.coerce.number().int().min(0),
  category_id: z.coerce.number().int().positive({ message: "Category is required." }), // Now category_id
  brand: z.string().min(2),
  min_stock: z.coerce.number().int().min(0),
  max_stock: z.coerce.number().int().min(0).optional().default(0), // Added default
  cost: z.coerce.number().min(0),
  price: z.coerce.number().min(0),
  image_url: z.string().url().optional().or(z.literal('')),
  data_ai_hint: z.string().max(50).optional(),
});

// Helper function to parse product fields from DB strings to numbers, now including category name from join
const parseProductFromDB = (dbProduct: any): Product => {
  // Ensure that numeric fields are parsed correctly and default to 0 if NaN or missing
  const stock = parseInt(String(dbProduct.stock), 10);
  const min_stock = parseInt(String(dbProduct.min_stock), 10);
  const maxStockValue = dbProduct.max_stock !== null && dbProduct.max_stock !== undefined ? String(dbProduct.max_stock) : '0';
  const max_stock = parseInt(maxStockValue, 10);
  const cost = parseFloat(String(dbProduct.cost));
  const price = parseFloat(String(dbProduct.price));
  const category_id = dbProduct.category_id !== null && dbProduct.category_id !== undefined ? parseInt(String(dbProduct.category_id), 10) : undefined;

  return {
    id: String(dbProduct.id),
    name: dbProduct.name,
    code: dbProduct.code,
    reference: dbProduct.reference,
    barcode: dbProduct.barcode || null, // Ensure barcode is null if empty string from DB
    stock: !isNaN(stock) ? stock : 0,
    category: dbProduct.category_name || 'N/A', // Use joined category_name
    category_id: category_id,
    brand: dbProduct.brand,
    min_stock: !isNaN(min_stock) ? min_stock : 0,
    max_stock: !isNaN(max_stock) ? max_stock : 0,
    cost: !isNaN(cost) ? cost : 0,
    price: !isNaN(price) ? price : 0,
    image_url: dbProduct.image_url || null,
    data_ai_hint: dbProduct.data_ai_hint || null,
    created_at: dbProduct.created_at ? new Date(dbProduct.created_at).toISOString() : undefined,
    updated_at: dbProduct.updated_at ? new Date(dbProduct.updated_at).toISOString() : undefined,
  };
};

// GET handler to fetch all products
export async function GET(request: NextRequest) {
  try {
    // Join with product_categories to get the category name
    const sql = `
      SELECT
        p.id, p.name, p.code, p.reference, p.barcode, p.stock,
        p.category_id, pc.name AS category_name,
        p.brand, p.min_stock, p.max_stock, p.cost, p.price,
        p.image_url, p.data_ai_hint, p.created_at, p.updated_at
      FROM products p
      LEFT JOIN product_categories pc ON p.category_id = pc.id
      ORDER BY p.name ASC
    `;
    const dbProducts = await query(sql);
    const products: Product[] = dbProducts.map(parseProductFromDB);
    return NextResponse.json(products);
  } catch (error) {
    console.error('Failed to fetch products:', error);
    return NextResponse.json({ message: 'Failed to fetch products', error: (error as Error).message }, { status: 500 });
  }
}

// POST handler to add a new product
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validation = ProductCreateSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json({ message: 'Invalid product data', errors: validation.error.format() }, { status: 400 });
    }

    const {
        name, code, reference, barcode, stock, category_id, brand, // use category_id
        min_stock, max_stock, cost, price, image_url, data_ai_hint
    } = validation.data;

    const finalimage_url = image_url || `https://placehold.co/100x100.png?text=${name.substring(0,3)}`;
    const finaldata_ai_hint = data_ai_hint || (name.split(' ').slice(0,2).join(' ') || "product");

    const id = `P${Date.now()}${Math.random().toString(36).substring(2, 7)}`;

    const sqlInsert = `
      INSERT INTO products (id, name, code, reference, barcode, stock, category_id, brand, min_stock, max_stock, cost, price, image_url, data_ai_hint)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING id -- Only return ID, then fetch full product with category name
    `;
    const params = [
        id, name, code, reference, barcode ?? null, stock, category_id, brand,
        min_stock, max_stock ?? 0, cost, price, // Use max_stock ?? 0
        finalimage_url, finaldata_ai_hint
    ];

    const result = await query(sqlInsert, params);
    if (result.length === 0 || !result[0].id) {
      throw new Error("Product creation failed, no ID returned.");
    }
    const newProductId = result[0].id;

    // Fetch the newly created product along with its category name for accurate response
    const newProductWithCategorySql = `
      SELECT
        p.id, p.name, p.code, p.reference, p.barcode, p.stock,
        p.category_id, pc.name AS category_name,
        p.brand, p.min_stock, p.max_stock, p.cost, p.price,
        p.image_url, p.data_ai_hint, p.created_at, p.updated_at
      FROM products p
      LEFT JOIN product_categories pc ON p.category_id = pc.id
      WHERE p.id = $1
    `;
    const newProductData = await query(newProductWithCategorySql, [newProductId]);
    if (newProductData.length === 0) {
      throw new Error("Failed to fetch newly created product with category details.");
    }
    const newProduct: Product = parseProductFromDB(newProductData[0]);

    return NextResponse.json(newProduct, { status: 201 });

  } catch (error) {
    console.error('Failed to create product:', error);
    if (error instanceof Error && (error as any).code === '23505') { // PostgreSQL unique_violation
        let field = 'code or reference';
        if ((error as Error).message.includes('products_code_key')) field = 'code';
        return NextResponse.json({ message: `Failed to create product: Product ${field} might already exist.`, error: (error as Error).message }, { status: 409 });
    }
    return NextResponse.json({ message: 'Failed to create product', error: (error as Error).message }, { status: 500 });
  }
}
