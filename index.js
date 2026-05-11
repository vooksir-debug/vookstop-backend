const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const databaseName = process.env.DATABASE_NAME;

// Helper function to query D1
async function queryD1(sql, params = []) {
    // First get database ID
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
    const database = listData.result.find(db => db.name === databaseName);
    
    if (!database) {
        throw new Error('Database not found');
    }
    
    // Execute query
    const executeResponse = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${database.uuid}/query`,
        {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ sql })
        }
    );
    
    const result = await executeResponse.json();
    
    if (!result.success) {
        throw new Error(result.errors?.[0]?.message || 'Query failed');
    }
    
    return result.result?.[0]?.results || [];
}

// Health check
app.get('/api/health', async (req, res) => {
    try {
        await queryD1('SELECT 1 as test');
        res.json({ 
            status: 'OK', 
            message: 'Vookstop API is running!',
            database: 'Cloudflare D1 connected ✅'
        });
    } catch (error) {
        res.json({ 
            status: 'OK', 
            message: 'API running, but database not connected',
            error: error.message
        });
    }
});

// Search products
app.get('/api/products/search', async (req, res) => {
    try {
        const { q, neighborhood, min_price, max_price, size, finish, color } = req.query;
        
        let sql = `
            SELECT 
                p.id,
                p.name,
                p.price,
                p.main_image_url,
                p.tile_size,
                p.tile_material,
                p.tile_finish,
                p.color_family,
                s.business_name as store_name,
                s.neighborhood,
                s.whatsapp_number,
                s.phone_number
            FROM products p
            JOIN stores s ON p.store_id = s.id
            WHERE p.in_stock = 1
        `;
        
        if (neighborhood) {
            sql += ` AND s.neighborhood = '${neighborhood}'`;
        }
        
        if (min_price) {
            sql += ` AND p.price >= ${parseInt(min_price)}`;
        }
        
        if (max_price) {
            sql += ` AND p.price <= ${parseInt(max_price)}`;
        }
        
        if (size) {
            sql += ` AND p.tile_size = '${size}'`;
        }
        
        if (finish) {
            sql += ` AND p.tile_finish = '${finish}'`;
        }
        
        if (color) {
            sql += ` AND p.color_family = '${color}'`;
        }
        
        if (q) {
            sql += ` AND p.name LIKE '%${q}%'`;
        }
        
        sql += ` LIMIT 20`;
        
        const products = await queryD1(sql);
        
        res.json({
            success: true,
            products: products,
            count: products.length
        });
        
    } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Track lead (WhatsApp/Call click)
app.post('/api/leads/track', async (req, res) => {
    try {
        const { product_id, channel } = req.body;
        
        // Get store_id from product
        const productResult = await queryD1(`SELECT store_id FROM products WHERE id = '${product_id}'`);
        
        if (productResult.length === 0) {
            return res.status(404).json({ error: 'Product not found' });
        }
        
        const store_id = productResult[0].store_id;
        
        // Insert lead
        await queryD1(`
            INSERT INTO leads (product_id, store_id, channel) 
            VALUES ('${product_id}', '${store_id}', '${channel}')
        `);
        
        // Update product lead count
        await queryD1(`UPDATE products SET lead_count = lead_count + 1 WHERE id = '${product_id}'`);
        
        // Update store total leads
        await queryD1(`UPDATE stores SET total_leads_received = total_leads_received + 1 WHERE id = '${store_id}'`);
        
        res.json({ success: true });
        
    } catch (error) {
        console.error('Lead tracking error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get all stores (for admin)
app.get('/api/stores', async (req, res) => {
    try {
        const stores = await queryD1(`SELECT id, business_name, neighborhood FROM stores`);
        res.json({ stores });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Add product (admin)
app.post('/api/admin/products', async (req, res) => {
    try {
        const { store_id, name, price, main_image_url, tile_size, tile_material, tile_finish, color_family } = req.body;
        
        await queryD1(`
            INSERT INTO products (store_id, name, price, main_image_url, tile_size, tile_material, tile_finish, color_family)
            VALUES ('${store_id}', '${name}', ${price}, '${main_image_url}', '${tile_size || ''}', '${tile_material || ''}', '${tile_finish || ''}', '${color_family || ''}')
        `);
        
        res.json({ success: true, message: 'Product added' });
        
    } catch (error) {
        console.error('Add product error:', error);
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`\n✅ Vookstop API running at http://localhost:${PORT}`);
    console.log(`🔍 Test search: http://localhost:${PORT}/api/products/search`);
    console.log(`💚 Health check: http://localhost:${PORT}/api/health\n`);
});