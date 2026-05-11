require('dotenv').config();

async function setupDatabase() {
    console.log('🔧 Setting up Cloudflare D1 database...');
    console.log(`📡 Account: ${process.env.CLOUDFLARE_ACCOUNT_ID?.substring(0, 10)}...`);
    
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const apiToken = process.env.CLOUDFLARE_API_TOKEN;
    const databaseName = process.env.DATABASE_NAME;
    
    if (!accountId || !apiToken) {
        console.error('❌ Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN in .env file');
        return;
    }
    
    console.log('✅ Environment variables loaded');
    
    // First, get the database ID from the name
    console.log('🔍 Finding database...');
    
    const listResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database`,
        {
            headers: {
                'Authorization': `Bearer ${apiToken}`,
                'Content-Type': 'application/json'
            }
        }
    );
    
    const listData = await listResponse.json();
    
    if (!listData.success) {
        console.error('❌ Failed to list databases:', listData.errors);
        return;
    }
    
    const database = listData.result.find(db => db.name === databaseName);
    
    if (!database) {
        console.error(`❌ Database "${databaseName}" not found`);
        return;
    }
    
    console.log(`✅ Found database: ${database.name} (ID: ${database.uuid})`);
    
    // SQL to create tables
    const sql = `
        CREATE TABLE IF NOT EXISTS stores (
            id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
            business_name TEXT NOT NULL,
            phone_number TEXT NOT NULL,
            whatsapp_number TEXT NOT NULL,
            location_name TEXT NOT NULL,
            neighborhood TEXT NOT NULL,
            city TEXT DEFAULT 'Nairobi',
            verified INTEGER DEFAULT 0,
            total_leads_received INTEGER DEFAULT 0,
            created_at INTEGER DEFAULT (strftime('%s', 'now'))
        );
        
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
            store_id TEXT NOT NULL,
            name TEXT NOT NULL,
            price INTEGER NOT NULL,
            main_image_url TEXT NOT NULL,
            tile_size TEXT,
            tile_material TEXT,
            tile_finish TEXT,
            color_family TEXT,
            in_stock INTEGER DEFAULT 1,
            lead_count INTEGER DEFAULT 0,
            created_at INTEGER DEFAULT (strftime('%s', 'now')),
            FOREIGN KEY (store_id) REFERENCES stores(id)
        );
        
        CREATE TABLE IF NOT EXISTS leads (
            id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
            product_id TEXT NOT NULL,
            store_id TEXT NOT NULL,
            channel TEXT NOT NULL,
            created_at INTEGER DEFAULT (strftime('%s', 'now'))
        );
        
        INSERT OR IGNORE INTO stores (id, business_name, phone_number, whatsapp_number, location_name, neighborhood)
        VALUES ('store_test_001', 'Kilimani Hardware', '254712345678', '254712345678', 'Ngong Road', 'Kilimani');
        
        INSERT OR IGNORE INTO products (id, store_id, name, price, main_image_url, tile_size, tile_material, tile_finish, color_family)
        VALUES ('prod_test_001', 'store_test_001', 'Premium 60x60 Glossy White Tile', 1850, 'https://placehold.co/400x400', '60x60', 'vitrified', 'glossy', 'white');
    `;
    
    console.log('📝 Creating tables...');
    
    const executeResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${database.uuid}/query`,
        {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                sql: sql
            })
        }
    );
    
    const result = await executeResponse.json();
    
    if (result.success) {
        console.log('✅ Database setup complete!');
        console.log('\n📋 Sample store ID: store_test_001');
        console.log('📋 Sample product ID: prod_test_001');
    } else {
        console.error('❌ Error creating tables:', result.errors);
    }
}

setupDatabase();