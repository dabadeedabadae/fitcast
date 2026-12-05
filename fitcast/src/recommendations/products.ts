import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Product {
  id: string; type: string; color: string; wear: 'men' | 'women' | 'unisex';
  name: string; price: number; currency: string; shop: string; url: string; image: string;
}

const CATALOG_PATHS = [join(__dirname, 'products.json'), join(process.cwd(), 'src', 'recommendations', 'products.json')];
let catalog: Product[] | null = null;

export function loadCatalog(): Product[] {
  if (!catalog) {
    const path = CATALOG_PATHS.find((p) => existsSync(p));
    catalog = path ? (JSON.parse(readFileSync(path, 'utf8')) as Product[]) : [];
  }
  return catalog;
}

export function findProducts(type: string, color: string, wear: 'men' | 'women' | 'all' = 'all', limit = 3): Product[] {
  return loadCatalog()
    .filter((p) => p.type === type && p.color === color && (wear === 'all' || p.wear === wear || p.wear === 'unisex'))
    .sort((a, b) => a.price - b.price)
    .slice(0, limit);
}
