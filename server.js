const express = require('express');
const mysql = require('mysql2');
const cors = require('cors');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// --- DATABASE CONNECTION ---
const db = mysql.createConnection({
    host: 'localhost',
    user: 'root',
    password: '',  // अपना XAMPP पासवर्ड यहाँ डालें
    database: 'restmagicfood'
});

db.connect(err => {
    if (err) console.log("❌ Database Error: " + err.message);
    else console.log("✅ MySQL Connected Successfully!");
});

// ==================================================
// SECTION A: AUTH & BOOKING (पुराना कोड)
// ==================================================

// 1. User Registration
app.post('/register', (req, res) => {
    const { name, phone, password } = req.body;
    const sql = "INSERT INTO users (name, phone, password) VALUES (?, ?, ?)";
    db.query(sql, [name, phone, password], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: "Error registering user" });
        res.json({ success: true, message: "User registered successfully!" });
    });
});

// 2. User Login
app.post('/login', (req, res) => {
    const { phone, password } = req.body;
    const sql = "SELECT * FROM users WHERE phone = ? AND password = ?";
    db.query(sql, [phone, password], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: "Server Error" });
        if (result.length > 0) {
            res.json({ success: true, user: result[0], message: "Login Successful" });
        } else {
            res.json({ success: false, message: "Invalid Phone or Password" });
        }
    });
});

// 3. Table Reservation
app.post('/book', (req, res) => {
    const { name, phone, date, time, guests } = req.body;
    const sql = "INSERT INTO bookings (name, phone, date, time, guests) VALUES (?, ?, ?, ?, ?)";
    db.query(sql, [name, phone, date, time, guests], (err, result) => {
        if (err) return res.status(500).json({ success: false, message: "Booking Failed" });
        res.json({ success: true, message: "Table Reserved Successfully!" });
    });
});

// ==================================================
// SECTION B: MENU, ORDERS & ANALYTICS
// ==================================================

// 4. Get Menu
app.get('/menu', (req, res) => {
    db.query("SELECT * FROM menu ORDER BY id DESC", (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result);
    });
});

// 5. Add Menu Item
app.post('/menu', (req, res) => {
    const { name, desc, category, price, image } = req.body;
    const sql = "INSERT INTO menu (name, description, category, price, image) VALUES (?, ?, ?, ?, ?)";
    db.query(sql, [name, desc, category, price, image], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true, message: "Item added successfully" });
    });
});

// 6. PLACE ORDER (Updated Logic for Persistence)
app.post('/order', (req, res) => {
    const { phone, items, total, address, method } = req.body;

    // Payment Status Logic
    let payment_status = method === 'cod' ? 'Pending' : 'Success';
    
    // 🔥 Important: Default Order Status Database me save kar rahe hain
    let order_status = 'Pending'; 

    const itemsJson = JSON.stringify(items); 

    const sql = "INSERT INTO orders (user_phone, items, total_amount, address, payment_method, payment_status, order_status) VALUES (?, ?, ?, ?, ?, ?, ?)";
    
    db.query(sql, [phone, itemsJson, total, address, method, payment_status, order_status], (err, result) => {
        if (err) {
            console.error("Order Insert Error:", err);
            return res.status(500).json({ success: false, error: err.message });
        }
        console.log(`📦 New Order Placed! ID: ${result.insertId} | Status: Pending`);
        res.json({ success: true, order_id: result.insertId });
    });
});

// 7. UPDATE ORDER STATUS (Admin Panel Live Update)
app.post('/admin/update-status', (req, res) => {
    const { orderId, status } = req.body;
    
    // Console log to check if request is coming
    console.log(`🔄 Admin updating Order #${orderId} to status: ${status}`);

    const sql = "UPDATE orders SET order_status = ? WHERE id = ?";
    db.query(sql, [status, orderId], (err, result) => {
        if (err) {
            console.error("Status Update Error:", err);
            return res.status(500).json({ success: false, error: err.message });
        }
        res.json({ success: true, message: "Status Updated Successfully" });
    });
});

// 8. Get User Specific Orders
app.post('/my-orders', (req, res) => {
    const { phone } = req.body;
    // Database se 'order_status' bhi select hoga kyunki hum * use kar rahe hain
    const sql = "SELECT * FROM orders WHERE user_phone = ? ORDER BY id DESC";
    db.query(sql, [phone], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ success: true, orders: result });
    });
});

// 9. Get All Orders (For Admin Panel)
app.get('/all-orders', (req, res) => {
    const sql = "SELECT * FROM orders ORDER BY id DESC";
    db.query(sql, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result);
    });
});

// 10. Admin Analytics
app.get('/admin/analytics', (req, res) => {
    const sql = "SELECT * FROM orders ORDER BY order_date DESC";
    db.query(sql, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });

        let totalRevenue = 0;
        let totalOrders = results.length;
        const salesMap = {}; 
        const itemMap = {}; 

        results.forEach(order => {
            totalRevenue += parseFloat(order.total_amount);
            const date = new Date(order.order_date).toISOString().split('T')[0];
            salesMap[date] = (salesMap[date] || 0) + parseFloat(order.total_amount);

            let items = [];
            try { items = typeof order.items === 'string' ? JSON.parse(order.items) : order.items; } catch (e) { }

            items.forEach(item => {
                itemMap[item.name] = (itemMap[item.name] || 0) + item.quantity;
            });
        });
        
        const salesLabels = Object.keys(salesMap).slice(-7); 
        const salesData = salesLabels.map(date => salesMap[date]);
        const itemLabels = Object.keys(itemMap).slice(0, 5);
        const itemData = Object.values(itemMap).slice(0, 5);
        const topItemName = itemLabels.length > 0 ? itemLabels[0] : "N/A";

        res.json({
            stats: { revenue: totalRevenue.toFixed(2), orders: totalOrders, topItem: topItemName },
            charts: { sales: { labels: salesLabels, data: salesData }, items: { labels: itemLabels, data: itemData } }
        });
    });
});

// --- SERVER START ---
app.listen(3000, () => {
    console.log("✅ Server running on port 3000");
});