import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'db.json');

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'otaku-realm-super-secret-key-1337';
const PORT = process.env.PORT || 5000;

// Helper function to read DB
const readDB = () => {
  try {
    const data = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database file:', error);
    return { users: [], products: [], orders: [] };
  }
};

// Helper function to write DB
const writeDB = (data) => {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error writing to database file:', error);
  }
};

// Auto-hash plain text passwords in db.json on startup
const autoHashPasswords = () => {
  const db = readDB();
  let updated = false;

  db.users = db.users.map(user => {
    // If password doesn't look like a bcrypt hash, hash it
    if (user.password && !user.password.startsWith('$2a$')) {
      const salt = bcrypt.genSaltSync(10);
      user.password = bcrypt.hashSync(user.password, salt);
      updated = true;
      console.log(`Hashed password for user: ${user.email}`);
    }
    return user;
  });

  if (updated) {
    writeDB(db);
  }
};

autoHashPasswords();

// AUTHENTICATION MIDDLEWARES
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ message: 'Access denied. No token provided.' });
  }

  try {
    const verified = jwt.verify(token, JWT_SECRET);
    req.user = verified;
    next();
  } catch (error) {
    res.status(403).json({ message: 'Invalid or expired token.' });
  }
};

const isAdmin = (req, res, next) => {
  if (req.user && req.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ message: 'Access denied. Admins only.' });
  }
};

// API ROUTES

// 1. Auth Routes
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: 'Please provide name, email, and password.' });
  }

  const db = readDB();
  const existingUser = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existingUser) {
    return res.status(400).json({ message: 'User already exists with this email.' });
  }

  const salt = bcrypt.genSaltSync(10);
  const hashedPassword = bcrypt.hashSync(password, salt);

  const newUser = {
    id: 'u_' + Date.now(),
    name,
    email: email.toLowerCase(),
    password: hashedPassword,
    role: 'user' // Default role
  };

  db.users.push(newUser);
  writeDB(db);

  const token = jwt.sign({ id: newUser.id, name: newUser.name, email: newUser.email, role: newUser.role }, JWT_SECRET, { expiresIn: '24h' });
  res.status(201).json({
    token,
    user: {
      id: newUser.id,
      name: newUser.name,
      email: newUser.email,
      role: newUser.role
    }
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: 'Please provide email and password.' });
  }

  const db = readDB();
  const user = db.users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user) {
    return res.status(400).json({ message: 'Invalid email or password.' });
  }

  const validPassword = bcrypt.compareSync(password, user.password);
  if (!validPassword) {
    return res.status(400).json({ message: 'Invalid email or password.' });
  }

  const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    }
  });
});

app.get('/api/auth/me', authenticateToken, (req, res) => {
  const db = readDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ message: 'User not found' });
  }
  res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  });
});

// 2. Product Routes
app.get('/api/products', (req, res) => {
  const db = readDB();
  let filtered = [...db.products];
  const { search, category, anime, minPrice, maxPrice, sort } = req.query;

  if (search) {
    const q = search.toLowerCase();
    filtered = filtered.filter(p => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q));
  }

  if (category) {
    filtered = filtered.filter(p => p.category.toLowerCase() === category.toLowerCase());
  }

  if (anime) {
    filtered = filtered.filter(p => p.anime.toLowerCase() === anime.toLowerCase());
  }

  if (minPrice) {
    filtered = filtered.filter(p => p.price >= parseFloat(minPrice));
  }

  if (maxPrice) {
    filtered = filtered.filter(p => p.price <= parseFloat(maxPrice));
  }

  if (sort) {
    if (sort === 'price_asc') {
      filtered.sort((a, b) => a.price - b.price);
    } else if (sort === 'price_desc') {
      filtered.sort((a, b) => b.price - a.price);
    } else if (sort === 'name_asc') {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    }
  }

  res.json(filtered);
});

app.get('/api/products/:id', (req, res) => {
  const db = readDB();
  const product = db.products.find(p => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ message: 'Product not found' });
  }
  res.json(product);
});

// Admin Add Product
app.post('/api/products', authenticateToken, isAdmin, (req, res) => {
  const { name, category, anime, price, stock, image, description, rarity } = req.body;
  if (!name || !category || !anime || !price) {
    return res.status(400).json({ message: 'Name, Category, Anime, and Price are required.' });
  }

  const db = readDB();
  const newProduct = {
    id: 'p_' + Date.now(),
    name,
    category,
    anime,
    price: parseFloat(price),
    stock: parseInt(stock) || 0,
    image: image || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.0.3',
    description: description || '',
    rarity: rarity || 'Standard'
  };

  db.products.push(newProduct);
  writeDB(db);
  res.status(201).json(newProduct);
});

// Admin Update Product
app.put('/api/products/:id', authenticateToken, isAdmin, (req, res) => {
  const db = readDB();
  const index = db.products.findIndex(p => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: 'Product not found' });
  }

  const updatedProduct = {
    ...db.products[index],
    ...req.body,
    price: req.body.price ? parseFloat(req.body.price) : db.products[index].price,
    stock: req.body.stock !== undefined ? parseInt(req.body.stock) : db.products[index].stock
  };

  db.products[index] = updatedProduct;
  writeDB(db);
  res.json(updatedProduct);
});

// Admin Delete Product
app.delete('/api/products/:id', authenticateToken, isAdmin, (req, res) => {
  const db = readDB();
  const index = db.products.findIndex(p => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ message: 'Product not found' });
  }

  const deleted = db.products.splice(index, 1);
  writeDB(db);
  res.json({ message: 'Product deleted successfully', product: deleted[0] });
});

// 3. Order Routes

// Checkout (Create Order)
app.post('/api/orders', authenticateToken, (req, res) => {
  const { items, totalAmount } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: 'No items in order.' });
  }

  const db = readDB();

  // Validate stock and deduct
  for (const item of items) {
    const product = db.products.find(p => p.id === item.productId);
    if (!product) {
      return res.status(404).json({ message: `Product ${item.name} not found.` });
    }
    if (product.stock < item.quantity) {
      return res.status(400).json({ message: `Insufficient stock for ${product.name}. Only ${product.stock} left.` });
    }
  }

  // Deduct stock
  items.forEach(item => {
    const product = db.products.find(p => p.id === item.productId);
    product.stock -= item.quantity;
  });

  const newOrder = {
    id: 'o_' + Date.now(),
    userId: req.user.id,
    userEmail: req.user.email,
    userName: req.user.name,
    products: items,
    totalAmount: parseFloat(totalAmount),
    status: 'Processing',
    date: new Date().toISOString()
  };

  db.orders.push(newOrder);
  writeDB(db);
  res.status(201).json(newOrder);
});

// Get Current User's Orders
app.get('/api/orders/my-orders', authenticateToken, (req, res) => {
  const db = readDB();
  const myOrders = db.orders.filter(o => o.userId === req.user.id);
  res.json(myOrders.reverse()); // Show newest first
});

// Admin: Get All Orders
app.get('/api/orders/all', authenticateToken, isAdmin, (req, res) => {
  const db = readDB();
  res.json(db.orders.reverse());
});

// Admin: Update Order Status
app.put('/api/orders/:id/status', authenticateToken, isAdmin, (req, res) => {
  const { status } = req.body;
  const validStatuses = ['Processing', 'Shipped', 'Delivered'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
  }

  const db = readDB();
  const order = db.orders.find(o => o.id === req.params.id);
  if (!order) {
    return res.status(404).json({ message: 'Order not found' });
  }

  order.status = status;
  writeDB(db);
  res.json(order);
});

// Admin: Get All Users
app.get('/api/users', authenticateToken, isAdmin, (req, res) => {
  const db = readDB();
  const safeUsers = db.users.map(u => ({ id: u.id, name: u.name, email: u.email, role: u.role }));
  res.json(safeUsers);
});

// Serve frontend dist static assets
const distPath = path.join(__dirname, '../frontend/dist');
app.use(express.static(distPath));

// Fallback index.html for React SPA state routing
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  const indexFile = path.join(distPath, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.sendFile(indexFile);
  } else {
    res.send('Otaku Realm API operational. Serve frontend build or run frontend dev server.');
  }
});

app.listen(PORT, () => {
  console.log(`==========================================`);
  console.log(`  OTAKU REALM BACKEND RUNNING ON PORT ${PORT} `);
  console.log(`==========================================`);
});
